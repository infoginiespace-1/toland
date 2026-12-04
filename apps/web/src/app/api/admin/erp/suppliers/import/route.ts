import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { round2 } from '@/lib/accounting';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const GST_STATE_CODES: Record<string, string> = {
  '07': 'delhi',
  '09': 'uttar pradesh',
  '10': 'bihar',
  '19': 'west bengal',
  '20': 'jharkhand',
  '24': 'gujarat',
  '27': 'maharashtra',
  '29': 'karnataka',
  '33': 'tamil nadu',
};

function parseJsonSafe(rawText: string): any {
  const clean = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(clean);
}

function normPhone10(raw: unknown): string {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length >= 10) return d.slice(-10);
  return d;
}

function checkGstStateMismatch(gst: string, state: string): string | null {
  const g = String(gst || '').trim().toUpperCase();
  const s = String(state || '').trim().toLowerCase();
  if (!g || g.length < 2 || !s) return null;
  const code = g.slice(0, 2);
  const expectedState = GST_STATE_CODES[code];
  if (expectedState && !s.includes(expectedState)) {
    return `GSTIN starts with ${code} (${expectedState.toUpperCase()}), but State is "${state}"`;
  }
  return null;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_suppliers', 'erp_payables']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const contentType = request.headers.get('content-type') || '';

    // -------------------------------------------------------------------------
    // MODE 1: Confirm & Sync Suppliers (+ Opening Payable into erp_supplier_ledger)
    // -------------------------------------------------------------------------
    if (contentType.includes('application/json')) {
      const body = await request.json();
      if (body.action !== 'confirm_sync') {
        return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
      }

      const items = Array.isArray(body.suppliers) ? body.suppliers : [];
      const updateExisting = body.update_existing !== false;
      const syncOpeningPayable = body.sync_opening_payable !== false;

      if (items.length === 0) {
        return NextResponse.json({ error: 'No suppliers selected to sync' }, { status: 400 });
      }

      let added = 0;
      let updated = 0;
      let skipped = 0;
      let payablesPosted = 0;

      for (const s of items) {
        if (s.selected === false || !String(s.name || '').trim()) continue;
        const name = String(s.name).trim();
        const phone = String(s.phone || '').trim() || null;
        const gst = String(s.gst_number || '').trim().toUpperCase() || null;
        const email = String(s.email || '').trim() || null;

        const metaParts = [
          s.supplier_type ? `Type: ${s.supplier_type}` : null,
          Number(s.payment_terms_days || 0) > 0 ? `Terms: ${s.payment_terms_days}d` : null,
        ].filter(Boolean);
        const contactPerson =
          String(s.contact_person || '').trim() || metaParts.join(' · ') || null;

        const addrParts = [
          s.address ? String(s.address).trim() : null,
          s.district && !String(s.address || '').toLowerCase().includes(String(s.district).toLowerCase())
            ? String(s.district).trim()
            : null,
          s.state && !String(s.address || '').toLowerCase().includes(String(s.state).toLowerCase())
            ? String(s.state).trim()
            : null,
          s.bank_details ? `Bank: ${String(s.bank_details).trim()}` : null,
        ].filter(Boolean);
        const fullAddress = addrParts.join(' | ') || null;

        let supplierId: string | null = s.existing_id || null;
        if (supplierId) {
          if (updateExisting) {
            const { error: updErr } = await supabase
              .from('suppliers')
              .update({
                name,
                contact_person: contactPerson,
                phone,
                email,
                gst_number: gst,
                address: fullAddress,
              })
              .eq('id', supplierId);
            if (!updErr) updated++;
          } else {
            skipped++;
          }
        } else {
          const { data: created, error: insErr } = await supabase
            .from('suppliers')
            .insert({
              name,
              contact_person: contactPerson,
              phone,
              email,
              gst_number: gst,
              address: fullAddress,
            })
            .select('id')
            .single();
          if (insErr) throw insErr;
          supplierId = created?.id || null;
          added++;
        }

        // Post Opening Payable into erp_supplier_ledger if > 0
        const openingPayable = round2(Math.max(0, Number(s.opening_payable || 0)));
        if (syncOpeningPayable && openingPayable > 0 && supplierId) {
          const entryDate =
            s.opening_as_of && /^\d{4}-\d{2}-\d{2}$/.test(s.opening_as_of)
              ? s.opening_as_of
              : new Date().toISOString().split('T')[0];

          const { error: ledErr } = await supabase.from('erp_supplier_ledger').insert({
            supplier_id: supplierId,
            supplier_name: name,
            supplier_gstin: gst,
            entry_date: entryDate,
            doc_type: 'opening_balance',
            doc_no: 'OPENING-MIGRATION',
            debit_amount: 0,
            credit_amount: openingPayable,
            balance: openingPayable,
            notes: s.migration_ref
              ? `Migration Ref: ${s.migration_ref}`
              : 'Opening payable imported from Supplier Profile',
          });
          if (!ledErr) payablesPosted++;
        }
      }

      revalidatePath('/admin/erp/suppliers');
      revalidatePath('/admin/erp/payables');

      return NextResponse.json({
        success: true,
        summary: { added, updated, skipped, payables_posted: payablesPosted },
      });
    }

    // -------------------------------------------------------------------------
    // MODE 2: Multipart Image/PDF -> Gemini Vision OCR + Duplicate & GST Check
    // -------------------------------------------------------------------------
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'Supplier screenshot or PDF is required' }, { status: 400 });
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

    const prompt = `You are an expert OCR parser for supplier/vendor master profile screenshots and PDF lists.
Extract ALL supplier records visible in this image or PDF and return ONLY valid JSON (no markdown fences).

Return JSON with this exact schema:
{
  "suppliers": [
    {
      "name": "string",
      "supplier_type": "e.g. Fabric, Trims, Packaging",
      "contact_person": "string or empty",
      "phone": "10-digit mobile if possible",
      "email": "string or empty",
      "gst_number": "15-char GSTIN or empty",
      "state": "string",
      "district": "string",
      "address": "string",
      "payment_terms_days": 0,
      "bank_details": "full bank name, A/C, IFSC, branch if shown",
      "opening_payable": 0,
      "opening_as_of": "YYYY-MM-DD or empty",
      "migration_ref": "string or empty",
      "status": "Active or Inactive"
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

    const { data: existingSuppliers } = await supabase
      .from('suppliers')
      .select('id, name, phone, gst_number');
    const existingList: any[] = existingSuppliers || [];

    const enriched = (Array.isArray(parsed.suppliers) ? parsed.suppliers : []).map(
      (s: any, idx: number) => {
        const cleanName = String(s.name || '').trim();
        const phone10 = normPhone10(s.phone);
        const gst = String(s.gst_number || '').trim().toUpperCase();
        const state = String(s.state || '').trim();

        const match = existingList.find((ex) => {
          const exPhone = normPhone10(ex.phone);
          if (phone10 && exPhone && phone10 === exPhone) return true;
          return ex.name && cleanName && ex.name.toLowerCase() === cleanName.toLowerCase();
        });

        return {
          row_id: idx + 1,
          selected: true,
          name: cleanName,
          supplier_type: String(s.supplier_type || ''),
          contact_person: String(s.contact_person || ''),
          phone: phone10 || String(s.phone || ''),
          email: String(s.email || ''),
          gst_number: gst,
          state,
          district: String(s.district || ''),
          address: String(s.address || ''),
          payment_terms_days: Number(s.payment_terms_days || 0),
          bank_details: String(s.bank_details || ''),
          opening_payable: Number(s.opening_payable || 0),
          opening_as_of: String(s.opening_as_of || ''),
          migration_ref: String(s.migration_ref || ''),
          existing_id: match?.id || null,
          duplicate: Boolean(match),
          gst_warning: checkGstStateMismatch(gst, state),
        };
      }
    );

    return NextResponse.json({ success: true, suppliers: enriched });
  } catch (err: any) {
    console.error('[Suppliers Import Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
