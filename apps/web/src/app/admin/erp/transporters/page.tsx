import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { TransportersManager } from '@/components/admin/erp/transporters-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpTransportersPage() {
  const supabase = createClient() as any;

  const [
    { data: transporters },
    { data: bilties },
    { data: invoices },
    { data: wholesaleOrders },
  ] = await Promise.all([
    supabase.from('erp_transporters').select('*').order('name', { ascending: true }),
    supabase
      .from('erp_shipment_bilty')
      .select(`
        *,
        transporter:erp_transporters(id, name, phone, tracking_url),
        invoice:erp_b2b_invoices(id, invoice_no, grand_total)
      `)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('erp_b2b_invoices')
      .select('id, invoice_no, party_name, grand_total, party_state')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('erp_wholesale_orders')
      .select('id, quote_no, buyer_name, buyer_company, buyer_phone, buyer_address, status')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  return (
    <div className="space-y-6">
      <TransportersManager
        initialTransporters={(transporters || []) as any[]}
        initialBilties={(bilties || []) as any[]}
        initialInvoices={(invoices || []) as any[]}
        initialWholesaleOrders={(wholesaleOrders || []) as any[]}
      />
    </div>
  );
}
