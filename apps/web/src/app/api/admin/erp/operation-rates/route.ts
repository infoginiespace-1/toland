import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { callGeminiVisionJson } from '@/lib/gemini-vision';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type OperationSection = 'cutting' | 'stitching' | 'finishing' | 'packing' | 'washing';
type RateMode = 'sectional' | 'full_piece';

interface NormalizedOperationInput {
  sequence_order: number;
  name: string;
  section: OperationSection;
  rate_mode: RateMode;
  piece_rate: number;
  default_station: string;
  machine_type: string;
  standard_smv: number;
}

function parseJsonSafe(rawText: string): any {
  const clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(clean);
}

function normName(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function toOpCode(name: string, seq: number): string {
  const slug = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  if (slug) return `OP-${slug}`;
  return `OP-${String(seq).padStart(2, '0')}`;
}

function parseRate(raw: unknown): number {
  const cleaned = String(raw ?? '').replace(/[^\d.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

function inferSection(name: string, rawSection?: unknown): OperationSection {
  const s = String(rawSection || '').toLowerCase().trim();
  if (s === 'cutting' || s === 'stitching' || s === 'finishing' || s === 'packing' || s === 'washing') {
    return s;
  }
  const n = name.toLowerCase();
  if (n.includes('cut') && !n.includes('thread')) return 'cutting';
  if (n.includes('wash') || n.includes('enzyme') || n.includes('laundry')) return 'washing';
  if (n.includes('pack') || n.includes('polybag') || n.includes('carton')) return 'packing';
  if (
    n.includes('thread') ||
    n.includes('press') ||
    n.includes('iron') ||
    n.includes('tag') ||
    n.includes('finish') ||
    n.includes('check') ||
    n.includes('qc') ||
    n.includes('trim')
  ) {
    return 'finishing';
  }
  return 'stitching';
}

function inferRateMode(name: string, rawMode?: unknown): RateMode {
  const m = String(rawMode || '').toLowerCase().trim();
  if (m === 'full_piece' || m === 'sectional') return m;
  const n = name.toLowerCase();
  if (n.includes('full piece') || n.includes('full_piece') || n.includes('complete piece')) {
    return 'full_piece';
  }
  return 'sectional';
}

function inferDefaultStation(section: OperationSection, name: string): string {
  switch (section) {
    case 'cutting':
      return 'Cutting Table';
    case 'washing':
      return 'Washing Plant';
    case 'finishing':
      return name.toLowerCase().includes('press') ? 'Pressing Table' : 'Finishing Station';
    case 'packing':
      return 'Packing Table';
    default:
      return name.toLowerCase().includes('full') ? 'Full Piece Line' : 'Stitching Line';
  }
}

export async function GET() {
  try {
    const auth = await verifyApiPermission('erp_job_work');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { data: operations, error } = await supabase
      .from('erp_production_operations')
      .select('*')
      .eq('is_active', true)
      .order('sequence_order', { ascending: true });

    if (error) throw error;

    return NextResponse.json({ success: true, operations: operations || [] });
  } catch (err: any) {
    console.error('[Operation Rates GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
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
    const contentType = request.headers.get('content-type') || '';

    // -------------------------------------------------------------------------
    // MODE 1: Confirm & Sync Operation Rates into erp_production_operations
    // -------------------------------------------------------------------------
    if (contentType.includes('application/json')) {
      const body = await request.json();
      if (body.action !== 'confirm_sync') {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
      }

      const rawOps = Array.isArray(body.operations) ? body.operations : [];
      const syncKarigarZeroRates = body.sync_karigar_zero_rates !== false;

      if (rawOps.length === 0) {
        return NextResponse.json({ error: 'Select at least one operation to sync' }, { status: 400 });
      }

      // Deduplicate incoming rows by normalized name (last wins)
      const dedupedMap = new Map<string, NormalizedOperationInput>();
      rawOps.forEach((op: any, idx: number) => {
        const name = String(op?.name || '').trim();
        if (!name) return;
        const seq = Math.max(1, Math.round(Number(op?.sequence_order) || idx + 1));
        const section = inferSection(name, op?.section);
        const rateMode = inferRateMode(name, op?.rate_mode);
        const pieceRate = parseRate(op?.piece_rate);
        dedupedMap.set(normName(name), {
          sequence_order: seq,
          name,
          section,
          rate_mode: rateMode,
          piece_rate: pieceRate,
          default_station: String(op?.default_station || '').trim() || inferDefaultStation(section, name),
          machine_type: String(op?.machine_type || '').trim() || (section === 'stitching' ? 'Sewing Machine' : 'Manual / Utility'),
          standard_smv: Number(op?.standard_smv) > 0 ? Number(op.standard_smv) : 1.5,
        });
      });

      const opsToSync = Array.from(dedupedMap.values());
      if (opsToSync.length === 0) {
        return NextResponse.json({ error: 'No valid operations found to sync' }, { status: 400 });
      }

      // Fetch existing operations to match without creating duplicates
      const { data: existingOps, error: existingErr } = await supabase
        .from('erp_production_operations')
        .select('id, code, name, piece_rate, section, sequence_order');
      if (existingErr) throw existingErr;

      const byNormName = new Map<string, any>();
      const byCode = new Map<string, any>();
      for (const ex of existingOps || []) {
        byNormName.set(normName(ex.name), ex);
        byCode.set(String(ex.code || '').toUpperCase(), ex);
      }

      let created = 0;
      let updated = 0;

      for (const op of opsToSync) {
        const code = toOpCode(op.name, op.sequence_order);
        const existing = byNormName.get(normName(op.name)) || byCode.get(code.toUpperCase());

        if (existing?.id) {
          const { error: updErr } = await supabase
            .from('erp_production_operations')
            .update({
              name: op.name,
              section: op.section,
              default_station: op.default_station,
              piece_rate: op.piece_rate,
              sequence_order: op.sequence_order,
              is_active: true,
            })
            .eq('id', existing.id);
          if (updErr) throw updErr;
          updated++;
        } else {
          // Ensure unique code in case of collision
          let finalCode = code;
          if (byCode.has(finalCode.toUpperCase())) {
            finalCode = `${code.slice(0, 40)}-${op.sequence_order}`;
          }
          const { data: insData, error: insErr } = await supabase
            .from('erp_production_operations')
            .insert({
              code: finalCode,
              name: op.name,
              section: op.section,
              default_station: op.default_station,
              machine_type: op.machine_type,
              standard_smv: op.standard_smv,
              piece_rate: op.piece_rate,
              sequence_order: op.sequence_order,
              is_active: true,
            })
            .select('id, code, name')
            .single();
          if (insErr) throw insErr;
          if (insData) {
            byNormName.set(normName(insData.name), insData);
            byCode.set(String(insData.code).toUpperCase(), insData);
          }
          created++;
        }
      }

      // Optionally auto-fill rate_per_piece on active karigars whose rate is currently 0
      let karigarsUpdated = 0;
      if (syncKarigarZeroRates) {
        const cuttingOp = opsToSync.find((o) => o.section === 'cutting');
        const fullStitchOp = opsToSync.find((o) => o.rate_mode === 'full_piece' && o.section === 'stitching');
        const sectionalStitchSum = opsToSync
          .filter((o) => o.section === 'stitching' && o.rate_mode === 'sectional')
          .reduce((s, o) => s + o.piece_rate, 0);
        const finishingSum = opsToSync
          .filter((o) => o.section === 'finishing')
          .reduce((s, o) => s + o.piece_rate, 0);
        const packingOp = opsToSync.find((o) => o.section === 'packing');

        const deptDefaultRate: Record<string, number> = {
          cutting: cuttingOp?.piece_rate || 0,
          stitching: fullStitchOp?.piece_rate || sectionalStitchSum || 0,
          finishing: finishingSum || 0,
          packing: packingOp?.piece_rate || 0,
        };

        const { data: zeroKarigars } = await supabase
          .from('erp_karigars')
          .select('id, department, rate_per_piece')
          .or('rate_per_piece.is.null,rate_per_piece.lte.0');

        for (const k of zeroKarigars || []) {
          const dept = String(k.department || 'stitching').toLowerCase();
          const newRate = deptDefaultRate[dept] || 0;
          if (newRate > 0) {
            const { error: kUpdErr } = await supabase
              .from('erp_karigars')
              .update({ rate_per_piece: Math.round(newRate * 100) / 100 })
              .eq('id', k.id);
            if (!kUpdErr) karigarsUpdated++;
          }
        }
      }

      revalidatePath('/admin/erp/job-work');
      revalidatePath('/admin/erp/bundles');
      revalidatePath('/admin/erp/costing');
      revalidatePath('/admin/erp/production');

      return NextResponse.json({
        success: true,
        summary: {
          created,
          updated,
          karigars_updated: karigarsUpdated,
          operations_total: opsToSync.length,
        },
      });
    }

    // -------------------------------------------------------------------------
    // MODE 2: AI Extraction from Operation Rates Image / PDF
    // -------------------------------------------------------------------------
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not configured' }, { status: 500 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No image or PDF uploaded' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Data = buffer.toString('base64');
    const mimeType = file.type || 'image/jpeg';

    const prompt = `You are a garment factory industrial engineering & piece-rate extractor for TOLAND.
Analyze this Operation Rates sheet / table (image or PDF) and extract EVERY operation row.

Return ONLY valid JSON with this exact structure:
{
  "title": "Operation Rates",
  "operations": [
    {
      "sequence_order": 1,
      "name": "Front Stitching",
      "section": "stitching",
      "rate_mode": "sectional",
      "piece_rate": 6
    }
  ]
}

Rules:
- Preserve exact operation names and numeric rates (including decimals like 1.5).
- "section" MUST be one of: "cutting", "stitching", "finishing", "packing", "washing".
  - Examples: Cutting -> "cutting"; Front/Back Stitching, Side Seam, Waistband, Bartack, Loop Attach, Button/Rivet Fixing, Full Piece Stitching -> "stitching"; Thread Cutting, Pressing, Tagging -> "finishing"; Packing -> "packing".
- "rate_mode" MUST be "full_piece" if the row is "Full Piece Stitching" (or similar consolidated full-garment stitching), otherwise "sectional".
- Do NOT skip any row.`;

    const { rawText } = await callGeminiVisionJson({
      apiKey,
      prompt,
      mimeType,
      base64Data,
      maxOutputTokens: 4096,
    });

    const parsed = parseJsonSafe(rawText);
    const rawList = Array.isArray(parsed?.operations) ? parsed.operations : [];

    // Load existing operations to annotate New vs Update
    const { data: existingOps } = await supabase
      .from('erp_production_operations')
      .select('id, code, name, piece_rate, section');

    const byNorm = new Map<string, any>();
    for (const ex of existingOps || []) {
      byNorm.set(normName(ex.name), ex);
    }

    const operations = rawList
      .map((item: any, idx: number) => {
        const name = String(item?.name || '').trim();
        if (!name) return null;
        const seq = Math.max(1, Math.round(Number(item?.sequence_order) || idx + 1));
        const section = inferSection(name, item?.section);
        const rate_mode = inferRateMode(name, item?.rate_mode);
        const piece_rate = parseRate(item?.piece_rate);
        const match = byNorm.get(normName(name));

        return {
          row_id: idx + 1,
          selected: true,
          sequence_order: seq,
          name,
          section,
          rate_mode,
          piece_rate,
          default_station: inferDefaultStation(section, name),
          existing_id: match?.id || null,
          existing_rate: match ? Number(match.piece_rate || 0) : null,
        };
      })
      .filter(Boolean);

    return NextResponse.json({
      success: true,
      title: String(parsed?.title || 'Operation Rates'),
      operations,
    });
  } catch (err: any) {
    console.error('[Operation Rates POST Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to extract operation rates' },
      { status: 500 }
    );
  }
}
