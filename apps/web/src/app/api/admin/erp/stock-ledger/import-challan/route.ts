import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { buildTolandVariantSku, normalizeSkuToken, parseLotMetadata } from '@/lib/sku-helper';
import { resolveOrCreateProductCategoryId } from '@/lib/category-resolver';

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

function deterministicChallanUuid(challanNo: string, lotNo: string): string {
  const key = `TOLAND_CHALLAN_${norm(challanNo)}_${norm(lotNo)}`;
  const h = crypto.createHash('md5').update(key).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function resolveColorAlias(slipColor: string): string[] {
  const c = norm(slipColor);
  const aliases: Record<string, string[]> = {
    cement: ['cement', 'lightgrey', 'midgrey', 'grey'],
    darkgree: ['darkgreen'],
    dgreen: ['darkgreen'],
    dblue: ['darkblue', 'indianblue'],
    iblue: ['indianblue', 'darkblue'],
    sblue: ['skyblue', 'slateblue', 'darkblue'],
    sky: ['sky', 'skyblue'],
    khaki: ['khaki'],
  };
  return aliases[c] || [c];
}

function findMatchingVariant(prodVars: any[], color: string, size: string): any | null {
  const targetSize = norm(size);
  const colorCandidates = resolveColorAlias(color);
  for (const v of prodVars) {
    if (norm(v.size) !== targetSize) continue;
    const vc = norm(v.color);
    const vSku = norm(v.sku);
    if (colorCandidates.some((cc) => vc === cc || vc.includes(cc) || vSku.includes(cc))) {
      return v;
    }
  }
  return null;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_stock_ledger', 'erp_production', 'products']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const contentType = request.headers.get('content-type') || '';

    // -------------------------------------------------------------------------
    // MODE 1: Confirm & Sync Challan into product_variants + stock_ledger
    // -------------------------------------------------------------------------
    if (contentType.includes('application/json')) {
      const body = await request.json();
      if (body.action !== 'confirm_sync') {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
      }

      const {
        challan_no,
        department = 'Press & Pack',
        challan_date,
        lot_no,
        product_id,
        auto_create_variants = true,
        allow_duplicate = false,
        is_damage = false,
        karigar_id = '',
        rate_per_piece = 0,
        process_stage = 'packing',
        rows = [],
      } = body;

      if ((!product_id && !lot_no) || !Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json(
          { error: 'Matched Lot Product (or Lot No) and at least one color row are required' },
          { status: 400 }
        );
      }

      let resolvedProductId = String(product_id || '').trim();
      let product: any = null;

      if (!resolvedProductId || resolvedProductId === '__CREATE_NEW__') {
        const cleanLot = String(lot_no || '').trim();
        if (!cleanLot) {
          return NextResponse.json({ error: 'Lot No. is required to create a new product' }, { status: 400 });
        }
        const meta = parseLotMetadata(cleanLot);
        const defaultCatId = await resolveOrCreateProductCategoryId(supabase, {
          name: meta.defaultProductName || cleanLot,
          garmentType: meta.garmentType,
        });
        const slugBase = norm(meta.defaultSlug || `toland-denim-lot-${cleanLot}`) || `lot-${norm(cleanLot)}`;
        const uniqueSlug = `${slugBase}-${Date.now().toString(36).slice(-4)}`;

        const baseName = meta.defaultProductName || `TOLAND Denim — Lot ${cleanLot}`;
        const { data: newProd, error: createProdErr } = await supabase
          .from('products')
          .insert({
            name: is_damage && !baseName.toUpperCase().includes('DAMAGE') ? `${baseName} / DAMAGE` : baseName,
            slug: uniqueSlug,
            category_id: defaultCatId,
            base_price: 999,
            mrp: 1599,
            gst_percent: 5,
            is_active: !is_damage,
          })
          .select('id, name, base_price')
          .single();

        if (createProdErr || !newProd) {
          return NextResponse.json(
            { error: createProdErr?.message || 'Failed to auto-create Lot product' },
            { status: 500 }
          );
        }
        product = newProd;
        resolvedProductId = newProd.id;
      }

      const refUuid = challan_no
        ? deterministicChallanUuid(String(challan_no), String(lot_no || resolvedProductId))
        : crypto.randomUUID();

      if (challan_no && !allow_duplicate) {
        const { data: existing } = await supabase
          .from('stock_ledger')
          .select('id')
          .eq('ref_id', refUuid)
          .limit(1);
        if (existing && existing.length > 0) {
          return NextResponse.json(
            {
              error: `Challan #${challan_no} (Lot ${lot_no}) is already synced in Stock Ledger. Enable "Allow Re-import" if intentional.`,
              duplicate: true,
            },
            { status: 409 }
          );
        }
      }

      if (!product) {
        const { data: fetchedProd, error: prodErr } = await supabase
          .from('products')
          .select('id, name, base_price')
          .eq('id', resolvedProductId)
          .single();
        if (prodErr || !fetchedProd) {
          return NextResponse.json({ error: 'Selected Lot product not found' }, { status: 404 });
        }
        product = fetchedProd;
      }

      const { data: existingVars } = await supabase
        .from('product_variants')
        .select('id, product_id, sku, size, color, price, stock_qty')
        .eq('product_id', resolvedProductId);

      const prodVars: any[] = existingVars || [];
      const lotMeta = parseLotMetadata(product.name);
      const rawLotToken = normalizeSkuToken(lot_no || lotMeta.lotCode, 'LOT');
      const lotToken = is_damage && !rawLotToken.endsWith('DAMAGE') ? `${rawLotToken}DAMAGE` : rawLotToken;

      let totalPiecesAdded = 0;
      let variantsUpdated = 0;
      let variantsCreated = 0;
      let skippedCells = 0;
      const ledgerEntries: any[] = [];

      for (const row of rows) {
        if (row.selected === false) continue;
        const colorLabel = String(row.color || '').trim();
        const sizesObj: Record<string, number> = row.sizes || {};

        for (const [sizeKey, rawQty] of Object.entries(sizesObj)) {
          const qty = Math.round(Number(rawQty || 0));
          if (qty <= 0) continue;

          const sizeLabel = String(sizeKey).trim();
          let variant = findMatchingVariant(prodVars, colorLabel, sizeLabel);

          if (!variant && auto_create_variants) {
            const sku = buildTolandVariantSku({
              color: colorLabel || 'INDIGO',
              size: sizeLabel,
              lot: lotToken,
            });

            const { data: createdVar, error: varErr } = await supabase
              .from('product_variants')
              .insert({
                product_id: resolvedProductId,
                sku,
                size: sizeLabel,
                color: colorLabel || null,
                price: Number(product.base_price || 999),
                stock_qty: 0,
              })
              .select('*')
              .single();

            if (!varErr && createdVar) {
              variant = createdVar;
              prodVars.push(createdVar);
              variantsCreated++;
            }
          }

          if (!variant) {
            skippedCells++;
            continue;
          }

          const nextStock = Math.max(0, Number(variant.stock_qty || 0) + qty);
          await supabase
            .from('product_variants')
            .update({ stock_qty: nextStock, updated_at: new Date().toISOString() })
            .eq('id', variant.id);

          variant.stock_qty = nextStock;
          variantsUpdated++;
          totalPiecesAdded += qty;

          ledgerEntries.push({
            item_type: 'finished_variant',
            item_id: variant.id,
            change: qty,
            reason: 'production_in',
            ref_id: refUuid,
          });
        }
      }

      if (ledgerEntries.length > 0) {
        const { error: ledErr } = await supabase.from('stock_ledger').insert(ledgerEntries);
        if (ledErr) throw ledErr;
      }

      // Best-effort update matching production_orders finishing/packing stage if any exists
      let productionUpdated = false;
      if (lot_no) {
        const { data: prodOrders } = await supabase
          .from('production_orders')
          .select('id')
          .eq('product_id', resolvedProductId)
          .neq('status', 'completed')
          .limit(5);

        if (prodOrders && prodOrders.length > 0) {
          for (const po of prodOrders) {
            await supabase
              .from('production_stages')
              .update({
                status: 'completed',
                completed_at: new Date().toISOString(),
                notes: `${department} Challan #${challan_no || '-'} (${totalPiecesAdded} pcs on ${challan_date || ''})`,
              })
              .eq('production_order_id', po.id)
              .in('stage_name', ['finishing', 'packing']);
          }
          productionUpdated = true;
        }
      }

      // Assign to Karigar Work (erp_job_work_challans) if requested
      let karigarAssigned = false;
      if (karigar_id && totalPiecesAdded > 0) {
        const rateNum = Math.max(0, Number(rate_per_piece || 0));
        const totalWage = Math.round(totalPiecesAdded * rateNum * 100) / 100;
        const jwNo = challan_no
          ? `TLD-JW-${String(challan_no).trim()}-LOT${lotToken}`
          : `TLD-JW-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

        const { error: jwErr } = await supabase.from('erp_job_work_challans').insert({
          challan_no: jwNo,
          karigar_id,
          production_order_id: null,
          process_stage: String(process_stage || 'packing'),
          qty_issued: totalPiecesAdded,
          qty_returned: totalPiecesAdded,
          qty_rejected: 0,
          rate_per_piece: rateNum,
          total_wage: totalWage,
          paid_amount: 0,
          payment_status: 'unpaid',
          status: 'completed',
          notes: `${department} Challan #${challan_no || '-'} — Lot ${lot_no || ''} (${totalPiecesAdded} pcs, ${challan_date || ''})`,
        });
        if (!jwErr) karigarAssigned = true;
      }

      // Log QC Rejection if marked as Damage Lot
      let qcLogged = false;
      if (is_damage && totalPiecesAdded > 0) {
        const { data: seqQc } = await supabase.rpc('next_erp_doc_no', { doc_type: 'QC' });
        const qcNo = seqQc ? String(seqQc) : `TLD-QC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const { error: qcErr } = await supabase.from('erp_qc_inspections').insert({
          qc_no: qcNo,
          inspection_type: 'stage',
          stage_name: 'packing',
          inspected_qty: totalPiecesAdded,
          pass_qty: 0,
          rework_qty: 0,
          reject_qty: totalPiecesAdded,
          defect_reason: `${department} Challan #${challan_no || '-'} — Lot ${lot_no || ''} Damage`,
          status: 'failed',
          notes: `Imported as Damage Lot via Press & Pack Challan (${totalPiecesAdded} pcs)`,
        });
        if (!qcErr) qcLogged = true;
      }

      revalidatePath('/admin/erp/stock-ledger');
      revalidatePath('/admin/erp/job-work');
      revalidatePath('/admin/erp/qc');
      revalidatePath('/admin/products');
      revalidatePath('/shop');

      return NextResponse.json({
        success: true,
        syncSummary: {
          challan_no: challan_no || null,
          product_name: product.name,
          total_pieces_added: totalPiecesAdded,
          variants_updated: variantsUpdated,
          variants_created: variantsCreated,
          ledger_entries: ledgerEntries.length,
          skipped_cells: skippedCells,
          production_updated: productionUpdated,
          karigar_assigned: karigarAssigned,
          qc_logged: qcLogged,
        },
      });
    }

    // -------------------------------------------------------------------------
    // MODE 2: Multipart Image/PDF -> Gemini Vision OCR + Math Check + Lot Match
    // -------------------------------------------------------------------------
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Challan image or PDF is required' }, { status: 400 });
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

    const prompt = `You are an expert OCR parser for TOLAND JNS internal factory Press & Pack / R.F.D Challan slips.
Extract ALL structured details from this handwritten challan and return ONLY valid JSON (no markdown fences).

CRITICAL RULES:
1. Read the stamped/handwritten Challan number (e.g. "884"), Department (e.g. "R.F.D / Toland Press & Pack"), Date (convert to YYYY-MM-DD, e.g. 4/12/26 -> 2026-12-04), and Lot No (e.g. "62" from "LOT 62").
2. Each color block has a Color name at the top (e.g. "Sky", "Dark Green", "Khaki", "Cement", "I. Blue" or "D. Blue"), followed by size/qty pairs written as fractions like 28/11, 30/12, 32/10, 34/12, 36/7, and a row total in the Quantity column (e.g. 52).
3. If a number is overwritten/corrected (e.g. 8 overwritten to 13), verify against the row total (13+11+9+14+4 = 51) and output the corrected value!
4. Read the Grand Total at the bottom (e.g. 281).

Return JSON with this exact schema:
{
  "challan_no": "string",
  "department": "string",
  "challan_date": "YYYY-MM-DD",
  "lot_no": "string (e.g. 62)",
  "printed_grand_total": 0,
  "color_blocks": [
    {
      "color": "string",
      "printed_row_total": 0,
      "sizes": {
        "28": 0,
        "30": 0,
        "32": 0,
        "34": 0,
        "36": 0
      }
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

    const lotNoRaw = String(parsed.lot_no || '').trim();
    const lotDigits = lotNoRaw.replace(/\D/g, '');
    const challanNo = String(parsed.challan_no || '').trim();

    const [{ data: products }, { data: variants }, { data: karigars }] = await Promise.all([
      supabase.from('products').select('id, name, base_price'),
      supabase.from('product_variants').select('id, product_id, sku, size, color, stock_qty'),
      supabase
        .from('erp_karigars')
        .select('id, name, department, rate_per_piece')
        .order('name', { ascending: true }),
    ]);

    const prodList: any[] = products || [];
    const varList: any[] = variants || [];
    const varsByProd = new Map<string, any[]>();
    for (const v of varList) {
      if (!varsByProd.has(v.product_id)) varsByProd.set(v.product_id, []);
      varsByProd.get(v.product_id)!.push(v);
    }

    // Match Lot Product (prefer exact lot match with existing variants)
    const candidateProds = lotDigits
      ? prodList.filter((p) => {
          const meta = parseLotMetadata(p.name);
          const pLotDigits = meta.lotCode.replace(/\D/g, '');
          return pLotDigits === lotDigits || pLotDigits.endsWith(lotDigits);
        })
      : [];

    candidateProds.sort((a, b) => {
      const aDmg = String(a.name || '').toUpperCase().includes('DAMAGE') ? 1 : 0;
      const bDmg = String(b.name || '').toUpperCase().includes('DAMAGE') ? 1 : 0;
      if (aDmg !== bDmg) return aDmg - bDmg;
      const aVars = (varsByProd.get(a.id) || []).length;
      const bVars = (varsByProd.get(b.id) || []).length;
      return bVars - aVars;
    });

    const matchedProduct = candidateProds[0] || null;
    const prodVars = matchedProduct ? varsByProd.get(matchedProduct.id) || [] : [];

    // Check duplicate challan in stock_ledger
    let duplicateSynced = false;
    if (challanNo && (lotNoRaw || matchedProduct?.id)) {
      const refUuid = deterministicChallanUuid(challanNo, lotNoRaw || matchedProduct.id);
      const { data: existing } = await supabase
        .from('stock_ledger')
        .select('id')
        .eq('ref_id', refUuid)
        .limit(1);
      duplicateSynced = Boolean(existing && existing.length > 0);
    }

    const blocks = Array.isArray(parsed.color_blocks) ? parsed.color_blocks : [];
    const enrichedRows = blocks.map((b: any, idx: number) => {
      const sizes: Record<string, number> = {};
      for (const [k, v] of Object.entries(b.sizes || {})) {
        const n = Math.max(0, Math.round(Number(v || 0)));
        if (n > 0 || ['28', '30', '32', '34', '36'].includes(String(k))) {
          sizes[String(k)] = n;
        }
      }
      const computedTotal = Object.values(sizes).reduce((s, n) => s + n, 0);
      const printedTotal = Number(b.printed_row_total || computedTotal);
      const colorName = String(b.color || '').trim();

      let matchedCount = 0;
      let missingCount = 0;
      for (const [sz, qty] of Object.entries(sizes)) {
        if (qty <= 0) continue;
        if (findMatchingVariant(prodVars, colorName, sz)) matchedCount++;
        else missingCount++;
      }

      return {
        row_id: idx + 1,
        selected: true,
        color: colorName,
        sizes,
        computed_total: computedTotal,
        printed_row_total: printedTotal,
        math_ok: computedTotal === printedTotal,
        matched_variants: matchedCount,
        missing_variants: missingCount,
      };
    });

    const computedGrandTotal = enrichedRows.reduce((s: number, r: any) => s + r.computed_total, 0);
    const printedGrandTotal = Number(parsed.printed_grand_total || computedGrandTotal);

    return NextResponse.json({
      success: true,
      extracted: {
        challan_no: challanNo,
        department: String(parsed.department || 'Press & Pack'),
        challan_date: normalizeDateIso(parsed.challan_date),
        lot_no: lotNoRaw,
        matched_product_id: matchedProduct?.id || '',
        matched_product_name: matchedProduct?.name || '',
        candidate_products: prodList.map((p) => ({ id: p.id, name: p.name })),
        karigars: (karigars || []).map((k: any) => ({
          id: k.id,
          name: k.name,
          department: k.department || 'packing',
          rate_per_piece: Number(k.rate_per_piece || 0),
        })),
        duplicate_synced: duplicateSynced,
        printed_grand_total: printedGrandTotal,
        computed_grand_total: computedGrandTotal,
        grand_math_ok: computedGrandTotal === printedGrandTotal,
        rows: enrichedRows,
      },
    });
  } catch (err: any) {
    console.error('[Stock Ledger Import Challan Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
