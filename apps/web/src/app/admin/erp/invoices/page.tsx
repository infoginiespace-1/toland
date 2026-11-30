import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { InvoicesManager } from '@/components/admin/erp/invoices-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpInvoicesPage() {
  const supabase = createClient() as any;

  const [
    { data: invoices },
    { data: ledger },
    { data: wholesaleOrders },
  ] = await Promise.all([
    supabase.from('erp_b2b_invoices').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.from('erp_party_ledger').select('*').order('entry_date', { ascending: false }).limit(300),
    supabase
      .from('wholesale_orders')
      .select('id, quote_no, buyer_name, buyer_phone, total_amount, status')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  return (
    <div className="space-y-6">
      <InvoicesManager
        initialInvoices={(invoices || []) as any[]}
        initialLedger={(ledger || []) as any[]}
        initialWholesaleOrders={(wholesaleOrders || []) as any[]}
      />
    </div>
  );
}
