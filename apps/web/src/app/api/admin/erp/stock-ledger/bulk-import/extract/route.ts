import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { callGeminiVisionJson } from '@/lib/gemini-vision';
import { parseLotMetadata } from '@/lib/sku-helper';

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

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_stock_ledger', 'erp_warehouse_bins', 'products']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY is not configured' }, { status: 500 });
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No PDF or image uploaded' }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const base64Data = buffer.toString('base64');
    const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');

    const prompt = `You are a high-precision garment inventory & closing-stock table extractor for TOLAND.
Extract EVERY SINGLE ROW across ALL PAGES of this Closing Stock / Lot-Color-Size PDF or Image. Do NOT skip any page or row.

Use compact JSON keys so all rows fit cleanly:
{
  "stock_date": "YYYY-MM-DD",
  "size_columns": ["26","28","30","32","34","36","38","S","M","L","XL","XXL","MIX"],
  "rows": [
    {
      "l": "Lot DM001",
      "f": "Regular",
      "c": "Dark Blue",
      "loc": "Outlet Store",
      "s": { "30": 1, "38": 2 },
      "t": 3,
      "cv": 692.52,
      "mv": 4047
    }
  ]
}

Rules:
- "l": exact Lot label (e.g. "Lot DM001", "Lot HP030", "03").
- "f": Fit (e.g. "Regular", "Straight", "Baggy", "Simple Cargo"). Default "Regular".
- "c": Colour (e.g. "Dark Blue", "Mid Blue", "B Grey", "Z Black").
- "loc": Location (e.g. "Outlet Store", "Room 1", "Room 2"). Default "Room 1" if missing.
- "s": object containing ONLY non-zero size quantities for that row (e.g. {"28": 5, "32": 10}).
- "t": row Total quantity integer.
- "cv": Total Value at cost (number, 0 if blank/0).
- "mv": MRP value (number, 0 if blank/0).
- Return ONLY valid JSON.`;

    const { rawText } = await callGeminiVisionJson({
      apiKey,
      prompt,
      mimeType,
      base64Data,
      maxOutputTokens: 32768,
    });

    const parsed = parseJsonSafe(rawText);
    const rawRows = Array.isArray(parsed?.rows) ? parsed.rows : [];

    const sizeSet = new Set<string>(
      Array.isArray(parsed?.size_columns)
        ? parsed.size_columns.map((x: any) => String(x).trim()).filter(Boolean)
        : []
    );

    const rows = rawRows
      .map((r: any, idx: number) => {
        const lotRaw = String(r?.l || r?.lot_raw || `${idx + 1}`).trim();
        const fit = String(r?.f || r?.fit || 'Regular').trim() || 'Regular';
        const color = String(r?.c || r?.color || 'Indigo').trim() || 'Indigo';
        const location = String(r?.loc || r?.location || 'Room 1').trim() || 'Room 1';
        const meta = parseLotMetadata(lotRaw);

        const sizes: Record<string, number> = {};
        const rawSizes = r?.s || r?.sizes || {};
        for (const [sz, qRaw] of Object.entries(rawSizes)) {
          const cleanSz = String(sz).trim();
          const qty = Math.max(0, Math.round(Number(qRaw) || 0));
          if (cleanSz && qty > 0) {
            sizes[cleanSz] = qty;
            sizeSet.add(cleanSz);
          }
        }

        const calcTotal = Object.values(sizes).reduce((sum, n) => sum + n, 0);
        const reportedTotal = Math.max(0, Math.round(Number(r?.t ?? r?.total ?? calcTotal) || 0));
        const denom = reportedTotal > 0 ? reportedTotal : calcTotal;
        const costVal = Number(r?.cv ?? r?.cost_value ?? 0) || 0;
        const mrpVal = Number(r?.mv ?? r?.mrp_value ?? 0) || 0;

        return {
          row_index: idx + 1,
          lot_raw: lotRaw,
          lot_code: meta.lotCode,
          garment_type: meta.garmentType,
          fit,
          color,
          location,
          sizes,
          reported_row_total: reportedTotal || calcTotal,
          unit_cost: denom > 0 && costVal > 0 ? Math.round((costVal / denom) * 100) / 100 : 0,
          unit_mrp: denom > 0 && mrpVal > 0 ? Math.round((mrpVal / denom) * 100) / 100 : 0,
        };
      })
      .filter((row: any) => Object.keys(row.sizes).length > 0);

    const orderedSizes = Array.from(sizeSet).sort((a, b) => {
      const na = Number(a);
      const nb = Number(b);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      if (Number.isFinite(na)) return -1;
      if (Number.isFinite(nb)) return 1;
      return a.localeCompare(b);
    });

    return NextResponse.json({
      success: true,
      stock_date:
        parsed?.stock_date && /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.stock_date))
          ? String(parsed.stock_date)
          : new Date().toISOString().split('T')[0],
      size_columns: orderedSizes.length > 0 ? orderedSizes : ['28', '30', '32', '34', '36', '38'],
      rows,
    });
  } catch (err: any) {
    console.error('[Closing Stock Extract Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to extract closing stock sheet' },
      { status: 500 }
    );
  }
}
