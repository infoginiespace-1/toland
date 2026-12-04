import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

interface DayBookVoucherRow {
  voucher_no: string;
  voucher_date?: string;
  voucher_kind?: string;
  description?: string;
  party_name?: string;
  bank_cash_account?: string;
  expense_category?: string;
  taxable_amount?: number;
  gst_amount?: number;
  total_amount: number;
  payment_mode?: string;
}

function mapVoucherType(kind?: string, voucherNo?: string): string {
  const k = String(kind || '').toLowerCase();
  const vNo = String(voucherNo || '').toUpperCase();
  if (k === 'payment' || vNo.startsWith('PAY-')) return 'payment';
  if (k === 'purchase' || vNo.startsWith('PUR-')) return 'purchase';
  if (k === 'expense' || vNo.startsWith('EXP-')) return 'expense';
  if (k === 'sale' || vNo.startsWith('SALE-')) return 'sales';
  return 'journal';
}

function mapPartyType(vType: string, kind?: string): string | null {
  if (vType === 'sales' || kind === 'opening_party') return 'customer';
  if (vType === 'purchase' || vType === 'payment') return 'supplier';
  if (vType === 'expense' || kind === 'opening_fund') return 'internal';
  return 'internal';
}

function inferAccountType(name: string): 'cash' | 'bank' | 'upi' {
  const lower = name.toLowerCase();
  if (lower.includes('cash')) return 'cash';
  if (lower.includes('upi')) return 'upi';
  return 'bank';
}

function slugCode(name: string): string {
  return (
    'ACC-' +
    name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 20)
  );
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_accounting', 'erp_cash_bank', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawVouchers: DayBookVoucherRow[] = Array.isArray(body.vouchers) ? body.vouchers : [];

    const syncAccounts = body.sync_accounts !== false;
    const syncVouchers = body.sync_vouchers !== false;
    const syncExpenses = body.sync_expenses !== false;
    const syncSuppliers = body.sync_suppliers !== false;
    const syncParties = body.sync_parties !== false;

    if (rawVouchers.length === 0) {
      return NextResponse.json({ error: 'No vouchers provided to import' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;

    let accountsUpserted = 0;
    let vouchersUpserted = 0;
    let expensesUpserted = 0;
    let supplierLedgerInserted = 0;
    let partyLedgerInserted = 0;

    // 1. Load/Sync Financial Accounts (erp_financial_accounts)
    const { data: existingAccounts } = await adminDb
      .from('erp_financial_accounts')
      .select('id, code, name');

    const accountIdByName = new Map<string, string>();
    const accountIdByCode = new Map<string, string>();
    for (const acc of existingAccounts || []) {
      accountIdByName.set(String(acc.name || '').trim().toLowerCase(), acc.id);
      accountIdByCode.set(String(acc.code || '').trim().toUpperCase(), acc.id);
    }

    if (syncAccounts) {
      const fundVouchers = rawVouchers.filter(
        (v) =>
          String(v.voucher_kind || '') === 'opening_fund' ||
          String(v.voucher_no || '').toUpperCase().startsWith('OPEN-FUND-')
      );

      for (const fv of fundVouchers) {
        const accName = String(fv.bank_cash_account || fv.party_name || '').trim();
        if (!accName) continue;
        const code = String(fv.voucher_no || slugCode(accName)).trim().toUpperCase();
        const bal = Math.max(0, Number(fv.total_amount || 0));
        const existingId =
          accountIdByName.get(accName.toLowerCase()) || accountIdByCode.get(code);

        if (existingId) {
          accountIdByName.set(accName.toLowerCase(), existingId);
        } else {
          const { data: created } = await adminDb
            .from('erp_financial_accounts')
            .upsert(
              {
                code,
                name: accName,
                account_type: inferAccountType(accName),
                opening_balance: bal,
                current_balance: bal,
                is_active: true,
                notes: 'Imported from Day Book PDF',
              },
              { onConflict: 'code' }
            )
            .select('id, name, code')
            .single();
          if (created?.id) {
            accountsUpserted += 1;
            accountIdByName.set(String(created.name).trim().toLowerCase(), created.id);
            accountIdByCode.set(String(created.code).trim().toUpperCase(), created.id);
          }
        }
      }
    }

    // 2. Sync Unified Accounting Vouchers (erp_accounting_vouchers)
    if (syncVouchers) {
      const voucherPayloads = rawVouchers
        .filter((v) => String(v.voucher_no || '').trim())
        .map((v) => {
          const vNo = String(v.voucher_no).trim().toUpperCase();
          const vType = mapVoucherType(v.voucher_kind, vNo);
          const accName = String(v.bank_cash_account || '').trim().toLowerCase();
          const accountId = accName ? accountIdByName.get(accName) || null : null;
          const total = Math.max(0, Number(v.total_amount || 0));
          const gst = Math.max(0, Number(v.gst_amount || 0));
          const taxable = Math.max(0, Number(v.taxable_amount || total - gst));
          const modeRaw = String(v.payment_mode || '').toLowerCase();
          const paymentMode = ['cash', 'bank_transfer', 'upi', 'cheque', 'credit', 'adjustment'].includes(modeRaw)
            ? modeRaw
            : accName.includes('cash')
            ? 'cash'
            : vType === 'purchase' || vType === 'sales'
            ? 'credit'
            : 'bank_transfer';

          return {
            voucher_no: vNo,
            voucher_date:
              v.voucher_date && /^\d{4}-\d{2}-\d{2}$/.test(v.voucher_date)
                ? v.voucher_date
                : new Date().toISOString().split('T')[0],
            voucher_type: vType,
            account_id: accountId,
            party_type: mapPartyType(vType, v.voucher_kind),
            party_name: String(v.party_name || v.bank_cash_account || '').trim() || null,
            taxable_amount: taxable,
            gst_amount: gst,
            total_amount: total,
            payment_mode: paymentMode,
            source_module: 'daybook_pdf_import',
            notes: String(v.description || '').trim() || 'Imported from Day Book PDF',
          };
        });

      const BATCH = 100;
      for (let i = 0; i < voucherPayloads.length; i += BATCH) {
        const chunk = voucherPayloads.slice(i, i + BATCH);
        const { error: vErr } = await adminDb
          .from('erp_accounting_vouchers')
          .upsert(chunk, { onConflict: 'voucher_no' });
        if (vErr) {
          throw new Error(`Accounting vouchers upsert failed: ${vErr.message}`);
        }
        vouchersUpserted += chunk.length;
      }
    }

    // 3. Sync Expenses (erp_expenses)
    if (syncExpenses) {
      const expRows = rawVouchers
        .filter(
          (v) =>
            (String(v.voucher_kind || '') === 'expense' ||
              String(v.voucher_no || '').toUpperCase().startsWith('EXP-')) &&
            Number(v.total_amount || 0) > 0
        )
        .map((v) => {
          const accName = String(v.bank_cash_account || '').toLowerCase();
          const payMode = accName.includes('cash') ? 'cash' : 'bank_transfer';
          return {
            voucher_no: String(v.voucher_no).trim().toUpperCase(),
            category_name: String(v.expense_category || 'Misc.').trim(),
            expense_date:
              v.voucher_date && /^\d{4}-\d{2}-\d{2}$/.test(v.voucher_date)
                ? v.voucher_date
                : new Date().toISOString().split('T')[0],
            title: String(v.description || v.expense_category || 'Expense').trim(),
            amount: Number(v.total_amount),
            payment_mode: payMode,
            payee_vendor: String(v.party_name || '').trim() || null,
            notes: `Account: ${v.bank_cash_account || 'Bank/Cash'} | Imported from Day Book PDF`,
          };
        });

      if (expRows.length > 0) {
        const { error: expErr } = await adminDb
          .from('erp_expenses')
          .upsert(expRows, { onConflict: 'voucher_no' });
        if (expErr) {
          throw new Error(`Expenses upsert failed: ${expErr.message}`);
        }
        expensesUpserted = expRows.length;
      }
    }

    // 4. Sync Supplier Ledger (erp_supplier_ledger) idempotently by doc_no
    if (syncSuppliers) {
      const supCandidates = rawVouchers.filter(
        (v) =>
          (String(v.voucher_kind || '') === 'payment' ||
            String(v.voucher_kind || '') === 'purchase' ||
            String(v.voucher_no || '').toUpperCase().startsWith('PAY-') ||
            String(v.voucher_no || '').toUpperCase().startsWith('PUR-')) &&
          String(v.party_name || '').trim() &&
          Number(v.total_amount || 0) > 0
      );

      if (supCandidates.length > 0) {
        const docNos = supCandidates.map((v) => String(v.voucher_no).trim().toUpperCase());
        const { data: existingSup } = await adminDb
          .from('erp_supplier_ledger')
          .select('doc_no')
          .in('doc_no', docNos);
        const existingSet = new Set((existingSup || []).map((r: any) => String(r.doc_no)));

        const toInsert = supCandidates
          .filter((v) => !existingSet.has(String(v.voucher_no).trim().toUpperCase()))
          .map((v) => {
            const vNo = String(v.voucher_no).trim().toUpperCase();
            const isPurchase = String(v.voucher_kind || '') === 'purchase' || vNo.startsWith('PUR-');
            const amt = Number(v.total_amount);
            return {
              supplier_name: String(v.party_name).trim(),
              entry_date:
                v.voucher_date && /^\d{4}-\d{2}-\d{2}$/.test(v.voucher_date)
                  ? v.voucher_date
                  : new Date().toISOString().split('T')[0],
              doc_type: isPurchase ? 'purchase_bill' : 'payment',
              doc_no: vNo,
              debit_amount: isPurchase ? 0 : amt,
              credit_amount: isPurchase ? amt : 0,
              balance: 0,
              payment_mode: isPurchase ? 'credit' : 'bank_transfer',
              notes: String(v.description || '').trim() || 'Imported from Day Book PDF',
            };
          });

        if (toInsert.length > 0) {
          const { error: supErr } = await adminDb.from('erp_supplier_ledger').insert(toInsert);
          if (supErr) {
            throw new Error(`Supplier ledger insert failed: ${supErr.message}`);
          }
          supplierLedgerInserted = toInsert.length;
        }
      }
    }

    // 5. Sync Party Receivables Ledger (erp_party_ledger) idempotently by doc_no
    if (syncParties) {
      const partyCandidates = rawVouchers.filter(
        (v) =>
          (String(v.voucher_kind || '') === 'opening_party' ||
            String(v.voucher_kind || '') === 'sale' ||
            String(v.voucher_no || '').toUpperCase().startsWith('OPEN-PTY-') ||
            String(v.voucher_no || '').toUpperCase().startsWith('SALE-')) &&
          String(v.party_name || '').trim() &&
          Number(v.total_amount || 0) > 0
      );

      if (partyCandidates.length > 0) {
        const mappedDocs = partyCandidates.map((v) => {
          const vNo = String(v.voucher_no).trim().toUpperCase();
          // Normalize OPEN-PTY-000003 -> OPENING-PTY-000003 so it deduplicates with Parties List importer
          const normalizedDocNo = vNo.startsWith('OPEN-PTY-')
            ? vNo.replace(/^OPEN-PTY-/, 'OPENING-PTY-')
            : vNo;
          return { v, docNo: normalizedDocNo };
        });

        const docNos = mappedDocs.map((m) => m.docNo);
        const { data: existingParty } = await adminDb
          .from('erp_party_ledger')
          .select('doc_no')
          .in('doc_no', docNos);
        const existingSet = new Set((existingParty || []).map((r: any) => String(r.doc_no)));

        const toInsert = mappedDocs
          .filter((m) => !existingSet.has(m.docNo))
          .map(({ v, docNo }) => {
            const amt = Number(v.total_amount);
            return {
              party_name: String(v.party_name).trim(),
              entry_date:
                v.voucher_date && /^\d{4}-\d{2}-\d{2}$/.test(v.voucher_date)
                  ? v.voucher_date
                  : new Date().toISOString().split('T')[0],
              doc_type: 'invoice',
              doc_no: docNo,
              debit_amount: amt,
              credit_amount: 0,
              balance: amt,
              notes: String(v.description || '').trim() || 'Imported from Day Book PDF',
            };
          });

        if (toInsert.length > 0) {
          const { error: pErr } = await adminDb.from('erp_party_ledger').insert(toInsert);
          if (pErr) {
            throw new Error(`Party ledger insert failed: ${pErr.message}`);
          }
          partyLedgerInserted = toInsert.length;
        }
      }
    }

    return NextResponse.json({
      success: true,
      accounts_upserted: accountsUpserted,
      vouchers_upserted: vouchersUpserted,
      expenses_upserted: expensesUpserted,
      supplier_ledger_inserted: supplierLedgerInserted,
      party_ledger_inserted: partyLedgerInserted,
    });
  } catch (err: any) {
    console.error('[Day Book Import Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to import Day Book' },
      { status: 500 }
    );
  }
}
