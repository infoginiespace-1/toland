import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { safeSupabaseQuery } from '@/lib/accounting';
import { PayablesManager } from '@/components/admin/erp/payables-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpPayablesPage() {
  const supabase = createClient() as any;

  const [suppliersRes, poRes, supplierLedgerRes, karigarsRes, advancesRes, notesRes, accountsRes, invoicesRes] =
    await Promise.all([
      safeSupabaseQuery(supabase.from('suppliers').select('*').order('name')),
      safeSupabaseQuery(
        supabase
          .from('purchase_orders')
          .select('id, po_no, supplier_id, total_amount, paid_amount, gst_amount, status, payment_status, supplier_invoice_no, created_at')
          .order('created_at', { ascending: false })
      ),
      safeSupabaseQuery(
        supabase
          .from('erp_supplier_ledger')
          .select('*')
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(300)
      ),
      safeSupabaseQuery(supabase.from('erp_karigars').select('*').order('name')),
      safeSupabaseQuery(
        supabase
          .from('erp_karigar_advances')
          .select('*, karigar:erp_karigars(id, name, phone, department)')
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeSupabaseQuery(
        supabase
          .from('erp_credit_debit_notes')
          .select('*')
          .order('note_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeSupabaseQuery(
        supabase
          .from('erp_financial_accounts')
          .select('id, code, name, account_type, current_balance')
          .in('account_type', ['cash', 'bank', 'upi'])
          .order('name')
      ),
      safeSupabaseQuery(
        supabase.from('erp_b2b_invoices').select('id, invoice_no, party_name, party_gstin, party_state, grand_total').order('created_at', { ascending: false }).limit(100)
      ),
    ]);

  return (
    <div className="space-y-6">
      <PayablesManager
        initialData={{
          migrationMissing: supplierLedgerRes.migrationMissing || advancesRes.migrationMissing || notesRes.migrationMissing,
          suppliers: (suppliersRes.data || []) as any[],
          purchaseOrders: (poRes.data || []) as any[],
          supplierLedger: (supplierLedgerRes.data || []) as any[],
          karigars: (karigarsRes.data || []) as any[],
          karigarAdvances: (advancesRes.data || []) as any[],
          creditDebitNotes: (notesRes.data || []) as any[],
          accounts: (accountsRes.data || []) as any[],
          b2bInvoices: (invoicesRes.data || []) as any[],
        }}
      />
    </div>
  );
}
