import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { computeTruePnlSnapshot, round2, safeSupabaseQuery } from '@/lib/accounting';
import { AccountingHubManager } from '@/components/admin/erp/accounting-hub-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpAccountingPage() {
  const supabase = createClient() as any;

  const [
    ordersRes,
    b2bRes,
    mktOrdRes,
    mktSettleRes,
    poRes,
    expRes,
    wagesRes,
    jwRes,
    notesRes,
    vouchersRes,
    accountsRes,
  ] = await Promise.all([
    safeSupabaseQuery(supabase.from('orders').select('id, order_no, total, tax, status, payment_method, created_at')),
    safeSupabaseQuery(supabase.from('erp_b2b_invoices').select('*')),
    safeSupabaseQuery(supabase.from('erp_marketplace_orders').select('*')),
    safeSupabaseQuery(supabase.from('erp_marketplace_settlements').select('*')),
    safeSupabaseQuery(supabase.from('purchase_orders').select('id, po_no, status, total_amount, gst_amount, paid_amount, created_at')),
    safeSupabaseQuery(supabase.from('erp_expenses').select('*, category:erp_expense_categories(id, name, is_direct_cost)')),
    safeSupabaseQuery(supabase.from('erp_karigar_wages').select('*')),
    safeSupabaseQuery(supabase.from('erp_job_work_challans').select('*')),
    safeSupabaseQuery(supabase.from('erp_credit_debit_notes').select('*')),
    safeSupabaseQuery(
      supabase
        .from('erp_accounting_vouchers')
        .select('*, account:erp_financial_accounts!erp_accounting_vouchers_account_id_fkey(id, name, code)')
        .order('voucher_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(300)
    ),
    safeSupabaseQuery(supabase.from('erp_financial_accounts').select('*').eq('is_active', true).order('code')),
  ]);

  const pnl = computeTruePnlSnapshot({
    d2cOrders: (ordersRes.data || []) as any[],
    b2bInvoices: (b2bRes.data || []) as any[],
    marketplaceOrders: (mktOrdRes.data || []) as any[],
    marketplaceSettlements: (mktSettleRes.data || []) as any[],
    purchaseOrders: (poRes.data || []) as any[],
    expenses: (expRes.data || []) as any[],
    karigarWages: (wagesRes.data || []) as any[],
    jobWorkChallans: (jwRes.data || []) as any[],
    creditDebitNotes: (notesRes.data || []) as any[],
  });

  const accounts = (accountsRes.data || []) as any[];
  const totalLiquidFunds = round2(
    accounts
      .filter((a) => ['cash', 'bank', 'upi'].includes(a.account_type))
      .reduce((s, a) => s + (Number(a.current_balance) || 0), 0)
  );
  const totalClearingFunds = round2(
    accounts
      .filter((a) => !['cash', 'bank', 'upi'].includes(a.account_type))
      .reduce((s, a) => s + (Number(a.current_balance) || 0), 0)
  );

  return (
    <div className="space-y-6">
      <AccountingHubManager
        initialData={{
          migrationMissing: vouchersRes.migrationMissing || accountsRes.migrationMissing || notesRes.migrationMissing,
          pnl,
          vouchers: (vouchersRes.data || []) as any[],
          accounts,
          liquidity: { totalLiquidFunds, totalClearingFunds },
        }}
      />
    </div>
  );
}
