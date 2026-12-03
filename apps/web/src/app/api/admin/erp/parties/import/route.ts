import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

interface PartyImportRow {
  party_id?: string;
  name: string;
  party_class?: string;
  mobile?: string;
  district?: string;
  outstanding?: number;
  credit_limit?: number;
  status?: string;
}

function normalizePhone10(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length > 10) return digits.slice(-10);
  return '';
}

function mapStage(partyClass?: string): 'active_buyer' | 'prospect' | 'lead' {
  const c = String(partyClass || '').toLowerCase();
  if (c === 'retailer' || c === 'wholesaler' || c === 'outlet') return 'active_buyer';
  if (c === 'direct') return 'prospect';
  return 'prospect';
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission([
      'erp_accounting',
      'erp_invoices',
      'crm_customers',
      'erp_overview',
    ]);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawParties: PartyImportRow[] = Array.isArray(body.parties) ? body.parties : [];
    const reportDate =
      typeof body.report_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.report_date)
        ? body.report_date
        : new Date().toISOString().split('T')[0];

    const saveToLedger = body.save_to_ledger !== false;
    const saveToCrm = body.save_to_crm !== false;
    const includeZeroOutstanding = Boolean(body.include_zero_outstanding);
    const includeOtherStaff = Boolean(body.include_other_staff);

    if (rawParties.length === 0) {
      return NextResponse.json({ error: 'No party rows provided to import' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;

    const eligibleParties = rawParties.filter((p) => {
      const name = String(p.name || '').trim();
      if (!name) return false;
      const isOther = String(p.party_class || '').trim().toLowerCase() === 'other';
      if (!includeOtherStaff && isOther) return false;
      return true;
    });

    let ledgerInserted = 0;
    let ledgerSkippedExisting = 0;
    let crmUpserted = 0;
    let crmSkippedNoPhone = 0;
    let crmMergedDuplicates = 0;

    // 1. Save Opening Balances to ERP Party Ledger (erp_party_ledger)
    if (saveToLedger) {
      const ledgerCandidates = eligibleParties.filter((p) => {
        const amt = Number(p.outstanding || 0);
        return includeZeroOutstanding ? amt >= 0 : amt > 0;
      });

      const docNos = ledgerCandidates.map((p, idx) => {
        const code = String(p.party_id || `ROW-${idx + 1}`).trim().toUpperCase();
        return `OPENING-${code}`;
      });

      let existingDocNos = new Set<string>();
      if (docNos.length > 0) {
        const { data: existing } = await adminDb
          .from('erp_party_ledger')
          .select('doc_no')
          .in('doc_no', docNos);
        if (Array.isArray(existing)) {
          existingDocNos = new Set(existing.map((r: any) => String(r.doc_no)));
        }
      }

      const toInsert: any[] = [];
      ledgerCandidates.forEach((p, idx) => {
        const code = String(p.party_id || `ROW-${idx + 1}`).trim().toUpperCase();
        const docNo = `OPENING-${code}`;
        if (existingDocNos.has(docNo)) {
          ledgerSkippedExisting += 1;
          return;
        }
        const amt = Math.max(0, Number(p.outstanding || 0));
        const noteParts = [
          p.party_class ? `Class: ${p.party_class}` : '',
          p.district ? `District: ${p.district}` : '',
          p.mobile ? `Mobile: ${p.mobile}` : '',
          Number(p.credit_limit || 0) > 0 ? `Limit: ₹${Number(p.credit_limit).toLocaleString('en-IN')}` : '',
          'Imported from Party List PDF/Image',
        ].filter(Boolean);

        toInsert.push({
          party_name: String(p.name).trim(),
          entry_date: reportDate,
          doc_type: 'invoice',
          doc_no: docNo,
          debit_amount: amt,
          credit_amount: 0,
          balance: amt,
          notes: noteParts.join(' | '),
        });
      });

      if (toInsert.length > 0) {
        const { error: ledgerErr } = await adminDb.from('erp_party_ledger').insert(toInsert);
        if (ledgerErr) {
          throw new Error(`Party ledger insert failed: ${ledgerErr.message}`);
        }
        ledgerInserted = toInsert.length;
      }
    }

    // 2. Save Contact Directory to CRM Customers (customers_crm)
    if (saveToCrm) {
      const crmMap = new Map<string, any>();

      for (const p of eligibleParties) {
        const phone10 = normalizePhone10(p.mobile);
        if (!phone10) {
          crmSkippedNoPhone += 1;
          continue;
        }

        const tags = Array.from(
          new Set(
            [p.party_class, p.district, p.party_id]
              .map((t) => String(t || '').trim())
              .filter(Boolean)
          )
        );

        const noteLine = [
          p.party_id ? `ID: ${p.party_id}` : '',
          p.party_class ? `Class: ${p.party_class}` : '',
          p.district ? `District: ${p.district}` : '',
          Number(p.outstanding || 0) > 0 ? `Opening Bal: ₹${Number(p.outstanding).toLocaleString('en-IN')}` : '',
          Number(p.credit_limit || 0) > 0 ? `Limit: ₹${Number(p.credit_limit).toLocaleString('en-IN')}` : '',
        ]
          .filter(Boolean)
          .join(' | ');

        if (crmMap.has(phone10)) {
          crmMergedDuplicates += 1;
          const prev = crmMap.get(phone10);
          prev.tags = Array.from(new Set([...(prev.tags || []), ...tags]));
          prev.notes = [prev.notes, `${p.name} (${noteLine})`].filter(Boolean).join('\n');
        } else {
          crmMap.set(phone10, {
            phone: phone10,
            name: String(p.name).trim(),
            source: 'pdf_import',
            stage: mapStage(p.party_class),
            tags,
            notes: noteLine || null,
            opt_in_whatsapp: true,
          });
        }
      }

      const crmRows = Array.from(crmMap.values());
      if (crmRows.length > 0) {
        const { error: crmErr } = await adminDb
          .from('customers_crm')
          .upsert(crmRows, { onConflict: 'phone' });
        if (crmErr) {
          throw new Error(`CRM customers upsert failed: ${crmErr.message}`);
        }
        crmUpserted = crmRows.length;
      }
    }

    return NextResponse.json({
      success: true,
      processed_rows: eligibleParties.length,
      ledger_inserted: ledgerInserted,
      ledger_skipped_existing: ledgerSkippedExisting,
      crm_upserted: crmUpserted,
      crm_skipped_no_phone: crmSkippedNoPhone,
      crm_merged_duplicates: crmMergedDuplicates,
    });
  } catch (err: any) {
    console.error('[Parties Import Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to import parties' },
      { status: 500 }
    );
  }
}
