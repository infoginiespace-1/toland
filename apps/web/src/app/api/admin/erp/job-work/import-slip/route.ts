import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { parseLotMetadata } from '@/lib/sku-helper';
import {
  findMatchingProductionOrderForLot,
  resolveOrderLotNumber,
  syncChallanToProductionStage,
} from '@/lib/challan-stage-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function parseJsonSafe(rawText: string): any {
  const clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(clean);
}

function norm(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseQtyInt(raw: unknown): number {
  const digits = String(raw ?? '').replace(/[^\d.]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

function normalizeDateIso(raw: unknown): string {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmy) {
    const [, d, m, yRaw] = dmy;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return new Date().toISOString().split('T')[0];
}

function inferProcessStage(workType: string): string {
  const w = String(workType || '').toLowerCase();
  if (w.includes('cut') && !w.includes('thread')) return 'cutting';
  if (w.includes('stitch') || w.includes('silai')) return 'stitching';
  if (w.includes('wash')) return 'washing';
  if (w.includes('finish') || w.includes('check') || w.includes('thread') || w.includes('tag') || w.includes('press')) return 'finishing';
  return 'packing';
}

function inferOperationRateFromList(workType: string, stage: string, ops: Array<{ name: string; section: string; piece_rate: number }>): number {
  const w = String(workType || '').toLowerCase();
  const findRate = (kw: string) => {
    const m = ops.find((o) => String(o.name || '').toLowerCase().includes(kw));
    return m ? Number(m.piece_rate || 0) : 0;
  };
  if (w.includes('press') && w.includes('pack')) {
    const sum = findRate('press') + findRate('pack');
    if (sum > 0) return Math.round(sum * 100) / 100;
  }
  if (w.includes('tag')) return findRate('tag') || 1;
  if (w.includes('thread')) return findRate('thread') || 1;
  if (w.includes('press') || w.includes('iron')) return findRate('press') || 2;
  if (w.includes('pack')) return findRate('pack') || 1.5;
  if (w.includes('cut')) return findRate('cutting') || 2;
  if (w.includes('stitch') || w.includes('silai')) return findRate('full piece') || 28;
  const directMatch = ops.find((o) => w.includes(String(o.name || '').toLowerCase()));
  if (directMatch) return Number(directMatch.piece_rate || 0);
  const secMatch = ops.find((o) => String(o.section || '').toLowerCase() === stage);
  return secMatch ? Number(secMatch.piece_rate || 0) : 0;
}

function buildWorkSlipChallanNo(workerName: string, dateIso: string, lotNo: string, qty: number): string {
  const hash = crypto
    .createHash('md5')
    .update(`${norm(workerName)}|${dateIso}|${norm(lotNo)}|${qty}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `TLD-WS-${hash}`;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_job_work');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const adminDb = createAdminClient() as any;
    const contentType = request.headers.get('content-type') || '';

    // -------------------------------------------------------------------------
    // MODE 1: Confirm & Sync Work Slips into erp_karigars + erp_job_work_challans
    // -------------------------------------------------------------------------
    if (contentType.includes('application/json')) {
      const body = await request.json();
      if (body.action !== 'confirm_sync') {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
      }

      const slips = Array.isArray(body.slips) ? body.slips : [];
      const allowDuplicate = Boolean(body.allow_duplicate);
      if (slips.length === 0) {
        return NextResponse.json({ error: 'Select at least one work slip to sync' }, { status: 400 });
      }

      let karigarsCreated = 0;
      let challansCreated = 0;
      let skippedDuplicates = 0;
      let stagesSynced = 0;
      const createdKarigarCache = new Map<string, string>();

      const [{ data: activeOrders }, { data: varSkus }] = await Promise.all([
        adminDb
          .from('production_orders')
          .select('id, product_id, order_no, batch_no, status, product:products(id, name, slug)')
          .neq('status', 'cancelled')
          .order('created_at', { ascending: false })
          .range(0, 1999),
        adminDb
          .from('product_variants')
          .select('product_id, sku')
          .range(0, 4999),
      ]);
      const poList: any[] = activeOrders || [];
      const skusByProductId = new Map<string, string[]>();
      for (const v of varSkus || []) {
        if (!v?.product_id || !v?.sku) continue;
        const pid = String(v.product_id);
        if (!skusByProductId.has(pid)) skusByProductId.set(pid, []);
        skusByProductId.get(pid)!.push(String(v.sku));
      }

      for (const s of slips) {
        if (s.selected === false) continue;
        const workerName = String(s.worker_name || '').trim();
        const qty = parseQtyInt(s.qty);
        if (!workerName || qty <= 0) continue;

        const workDate = normalizeDateIso(s.work_date);
        const lotNo = String(s.lot_no || '').trim();
        const workType = String(s.work_type || 'Piece Work').trim();
        const stage = String(s.process_stage || inferProcessStage(workType));
        const rate = Math.max(0, Number(s.rate_per_piece || 0));

        // Resolve or auto-create Karigar
        let karigarId = String(s.karigar_id || '').trim();
        if (!karigarId || karigarId === '__CREATE_NEW__') {
          const cacheKey = norm(workerName);
          if (createdKarigarCache.has(cacheKey)) {
            karigarId = createdKarigarCache.get(cacheKey)!;
          } else {
            const { data: existingK } = await supabase
              .from('erp_karigars')
              .select('id')
              .ilike('name', workerName)
              .limit(1)
              .maybeSingle();

            if (existingK?.id) {
              karigarId = existingK.id;
            } else {
              const { data: newK, error: kErr } = await supabase
                .from('erp_karigars')
                .insert({
                  name: workerName,
                  department: stage,
                  rate_per_piece: rate,
                })
                .select('id')
                .single();
              if (kErr || !newK) throw kErr || new Error('Failed to create karigar');
              karigarId = newK.id;
              karigarsCreated++;
            }
            createdKarigarCache.set(cacheKey, karigarId);
          }
        }

        const challanNo = buildWorkSlipChallanNo(workerName, workDate, lotNo, qty);
        if (!allowDuplicate) {
          const { data: dup } = await supabase
            .from('erp_job_work_challans')
            .select('id')
            .eq('challan_no', challanNo)
            .maybeSingle();
          if (dup?.id) {
            skippedDuplicates++;
            continue;
          }
        }

        const finalChallanNo = allowDuplicate
          ? `${challanNo}-${Math.floor(10 + Math.random() * 89)}`
          : challanNo;
        const totalWage = Math.round(qty * rate * 100) / 100;

        const explicitPoId = String(s.production_order_id || '').trim();
        const matchedPo =
          explicitPoId && explicitPoId !== '__NONE__'
            ? poList.find((o) => o.id === explicitPoId) || { id: explicitPoId }
            : explicitPoId === '__NONE__'
            ? null
            : findMatchingProductionOrderForLot(lotNo, poList, skusByProductId);
        const productionOrderId = matchedPo?.id || null;

        const { error: chErr } = await supabase.from('erp_job_work_challans').insert({
          challan_no: finalChallanNo,
          karigar_id: karigarId,
          production_order_id: productionOrderId,
          process_stage: stage,
          qty_issued: qty,
          qty_returned: qty,
          qty_rejected: 0,
          rate_per_piece: rate,
          total_wage: totalWage,
          paid_amount: 0,
          payment_status: 'unpaid',
          status: 'completed',
          notes: `${workType}${lotNo ? ` | Lot ${lotNo}` : ''} | Date ${workDate}`,
        });
        if (chErr) throw chErr;
        challansCreated++;

        if (productionOrderId) {
          const synced = await syncChallanToProductionStage(supabase, {
            productionOrderId,
            stage,
            karigarName: workerName,
            deltaIn: qty,
            deltaOut: qty,
            markStarted: true,
          });
          if (synced) stagesSynced++;
        }
      }

      revalidatePath('/admin/erp/job-work');
      revalidatePath('/admin/erp/production');

      return NextResponse.json({
        success: true,
        summary: {
          karigars_created: karigarsCreated,
          challans_created: challansCreated,
          skipped_duplicates: skippedDuplicates,
          stages_synced: stagesSynced,
        },
      });
    }

    // -------------------------------------------------------------------------
    // MODE 2: Multipart Image/PDF -> Gemini Vision OCR + Karigar & Lot Match
    // -------------------------------------------------------------------------
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Work slip image or PDF is required' }, { status: 400 });
    }

    const apiKey =
      process.env.GEMINI_API_KEY || process.env.OCR_API_KEY || process.env.GOOGLE_API_KEY || '';
    if (!apiKey) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured on the server' },
        { status: 500 }
      );
    }

    const bytes = await file.arrayBuffer();
    const base64Data = Buffer.from(bytes).toString('base64');
    const mimeType =
      file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

    const prompt = `You are an OCR parser for garment factory Karigar / Piece-Rate Work Slips (e.g., Jeans Tag Attaching Work, Washing, Stitching, Finishing).
Extract ALL work slip entries from this image or PDF and return ONLY valid JSON (no markdown fences).

Return JSON with this exact schema:
{
  "slips": [
    {
      "worker_name": "string",
      "work_date": "YYYY-MM-DD",
      "lot_no": "string (e.g. 63)",
      "work_type": "string (e.g. Jeans Tag Attaching)",
      "qty": 0,
      "rate_per_piece": 0
    }
  ]
}`;

    const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
    let parsed: any = null;
    let lastErr = '';

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        lastErr = await res.text();
        continue;
      }

      const data = await res.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (rawText) {
        try {
          parsed = parseJsonSafe(rawText);
          break;
        } catch (e: any) {
          lastErr = e?.message || 'JSON parse failed';
        }
      }
    }

    if (!parsed) {
      return NextResponse.json(
        { error: `AI extraction failed: ${lastErr || 'No response from Gemini'}` },
        { status: 500 }
      );
    }

    const [{ data: karigars }, { data: products }, { data: existingChallans }, { data: operations }, { data: productionOrders }, { data: varSkus }] = await Promise.all([
      supabase.from('erp_karigars').select('id, name, department, rate_per_piece').order('name'),
      adminDb.from('products').select('id, name').range(0, 1999),
      supabase.from('erp_job_work_challans').select('challan_no'),
      supabase.from('erp_production_operations').select('name, section, piece_rate').eq('is_active', true),
      adminDb
        .from('production_orders')
        .select('id, product_id, order_no, batch_no, status, product:products(id, name, slug)')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .range(0, 1999),
      adminDb
        .from('product_variants')
        .select('product_id, sku')
        .range(0, 4999),
    ]);

    const kList: any[] = karigars || [];
    const pList: any[] = products || [];
    const opList: any[] = operations || [];
    const poList: any[] = productionOrders || [];
    const skusByProductId = new Map<string, string[]>();
    for (const v of varSkus || []) {
      if (!v?.product_id || !v?.sku) continue;
      const pid = String(v.product_id);
      if (!skusByProductId.has(pid)) skusByProductId.set(pid, []);
      skusByProductId.get(pid)!.push(String(v.sku));
    }
    const existingNoSet = new Set((existingChallans || []).map((c: any) => c.challan_no));

    const enriched = (Array.isArray(parsed.slips) ? parsed.slips : []).map((s: any, idx: number) => {
      const workerName = String(s.worker_name || '').trim();
      const workDate = normalizeDateIso(s.work_date);
      const lotNo = String(s.lot_no || '').trim();
      const lotDigits = lotNo.replace(/\D/g, '');
      const workType = String(s.work_type || 'Piece Work').trim();
      const qty = parseQtyInt(s.qty);
      const stage = inferProcessStage(workType);

      const matchedK = kList.find((k) => norm(k.name) === norm(workerName));
      const matchedP = lotDigits
        ? pList.find((p) => {
            const d = parseLotMetadata(p.name).lotCode.replace(/\D/g, '');
            return d === lotDigits || d.endsWith(lotDigits);
          })
        : null;

      const slipChallanNo = buildWorkSlipChallanNo(workerName, workDate, lotNo, qty);
      const rate =
        Number(s.rate_per_piece || 0) ||
        inferOperationRateFromList(workType, stage, opList) ||
        Number(matchedK?.rate_per_piece || 0);

      const matchedPo = findMatchingProductionOrderForLot(lotNo, poList, skusByProductId);

      return {
        row_id: idx + 1,
        selected: true,
        worker_name: workerName,
        work_date: workDate,
        lot_no: lotNo,
        matched_lot_name: matchedP?.name || '',
        production_order_id: matchedPo?.id || '__NONE__',
        matched_batch_no: matchedPo?.batch_no || matchedPo?.order_no || '',
        work_type: workType,
        process_stage: stage,
        qty,
        rate_per_piece: rate,
        karigar_id: matchedK?.id || '__CREATE_NEW__',
        karigar_matched: Boolean(matchedK),
        duplicate: existingNoSet.has(slipChallanNo),
      };
    });

    return NextResponse.json({
      success: true,
      slips: enriched,
      karigars: kList,
      batches: poList.map((o) => ({
        id: o.id,
        batch_no: o.batch_no || o.order_no,
        status: o.status,
        product_name: o.product?.name || '',
        lot_number: resolveOrderLotNumber(o, skusByProductId),
      })),
    });
  } catch (err: any) {
    console.error('[Job Work Import Slip Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
