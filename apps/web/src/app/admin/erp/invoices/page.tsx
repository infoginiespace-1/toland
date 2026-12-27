import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { safeSupabaseQuery } from '@/lib/accounting';
import { InvoicesManager } from '@/components/admin/erp/invoices-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpInvoicesPage({
  searchParams,
}: {
  searchParams?: { tab?: string };
}) {
  const supabase = createClient() as any;
  const initialTab = searchParams?.tab === 'ledger' ? 'ledger' : 'invoices';

  const [invRes, ledRes, whoRes] = await Promise.all([
    safeSupabaseQuery(
      supabase.from('erp_b2b_invoices').select('*').order('created_at', { ascending: false }).limit(200)
    ),
    safeSupabaseQuery(
      supabase.from('erp_party_ledger').select('*').order('entry_date', { ascending: false }).limit(300)
    ),
    safeSupabaseQuery(
      supabase
        .from('erp_wholesale_orders')
        .select('id, quote_no, buyer_name, buyer_phone, total_amount, status')
        .order('created_at', { ascending: false })
        .limit(100)
    ),
  ]);

  return (
    <div className="space-y-6">
      <InvoicesManager
        initialInvoices={(invRes.data || []) as any[]}
        initialLedger={(ledRes.data || []) as any[]}
        initialWholesaleOrders={(whoRes.data || []) as any[]}
        initialTab={initialTab}
      />
    </div>
  );
}
