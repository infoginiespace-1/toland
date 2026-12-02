import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { safeSupabaseQuery } from '@/lib/accounting';
import { CashBankManager } from '@/components/admin/erp/cash-bank-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpCashBankPage() {
  const supabase = createClient() as any;

  const [accountsRes, vouchersRes, settlementsRes, d2cRes] = await Promise.all([
    safeSupabaseQuery(supabase.from('erp_financial_accounts').select('*').order('account_type').order('name')),
    safeSupabaseQuery(
      supabase
        .from('erp_accounting_vouchers')
        .select(
          '*, account:erp_financial_accounts!erp_accounting_vouchers_account_id_fkey(id, name, code), contra_account:erp_financial_accounts!erp_accounting_vouchers_contra_account_id_fkey(id, name, code)'
        )
        .order('voucher_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200)
    ),
    safeSupabaseQuery(
      supabase.from('erp_marketplace_settlements').select('*').order('period_end', { ascending: false }).limit(100)
    ),
    safeSupabaseQuery(
      supabase
        .from('orders')
        .select('id, order_no, total, payment_method, payment_status, status, created_at')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(150)
    ),
  ]);

  return (
    <div className="space-y-6">
      <CashBankManager
        initialData={{
          migrationMissing: accountsRes.migrationMissing || vouchersRes.migrationMissing,
          accounts: (accountsRes.data || []) as any[],
          vouchers: (vouchersRes.data || []) as any[],
          settlements: (settlementsRes.data || []) as any[],
          d2cOrders: (d2cRes.data || []) as any[],
        }}
      />
    </div>
  );
}
