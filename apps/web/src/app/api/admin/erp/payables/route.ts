import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import {
  calculateGstSplit,
  generateAccountingDocNo,
  postAccountingVoucher,
  round2,
  safeSupabaseQuery,
} from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_payables', 'erp_purchase_orders', 'erp_payroll', 'erp_invoices']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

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

    const migrationMissing =
      supplierLedgerRes.migrationMissing || advancesRes.migrationMissing || notesRes.migrationMissing;

    return NextResponse.json({
      success: true,
      migrationMissing,
      suppliers: (suppliersRes.data || []) as any[],
      purchaseOrders: (poRes.data || []) as any[],
      supplierLedger: (supplierLedgerRes.data || []) as any[],
      karigars: (karigarsRes.data || []) as any[],
      karigarAdvances: (advancesRes.data || []) as any[],
      creditDebitNotes: (notesRes.data || []) as any[],
      accounts: (accountsRes.data || []) as any[],
      b2bInvoices: (invoicesRes.data || []) as any[],
    });
  } catch (err: any) {
    console.error('[Admin ERP Payables GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payables', 'erp_purchase_orders', 'erp_payroll', 'erp_invoices']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Record Supplier Bill or Payment in Vendor Khata
    if (body.action === 'supplier_entry') {
      const {
        supplier_id,
        supplier_name,
        supplier_gstin,
        doc_type = 'payment',
        doc_no,
        po_id,
        amount,
        entry_date = new Date().toISOString().split('T')[0],
        payment_mode = 'bank_transfer',
        account_id,
        utr_ref,
        notes,
      } = body;

      const amt = round2(Number(amount) || 0);
      if (!supplier_name || amt <= 0) {
        return NextResponse.json({ error: 'Supplier name and positive amount required' }, { status: 400 });
      }

      const isBill = doc_type === 'purchase_bill' || doc_type === 'opening_balance';

      let prevQuery = supabase
        .from('erp_supplier_ledger')
        .select('balance')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1);
      prevQuery = supplier_id ? prevQuery.eq('supplier_id', supplier_id) : prevQuery.eq('supplier_name', supplier_name);
      const { data: prevRow } = await prevQuery.maybeSingle();

      const prevBal = Number(prevRow?.balance) || 0;
      const nextBal = round2(isBill ? prevBal + amt : prevBal - amt);

      const { data: entry, error } = await supabase
        .from('erp_supplier_ledger')
        .insert({
          supplier_id: supplier_id || null,
          supplier_name,
          supplier_gstin: supplier_gstin || null,
          entry_date,
          doc_type,
          doc_no: doc_no || utr_ref || 'SUP-ENTRY',
          po_id: po_id || null,
          debit_amount: isBill ? 0 : amt,
          credit_amount: isBill ? amt : 0,
          balance: nextBal,
          payment_mode: isBill ? 'credit' : payment_mode,
          utr_ref: utr_ref || null,
          notes: notes || null,
        })
        .select('*')
        .single();

      if (error) throw error;

      // Update PO payment status if linked to PO payment
      if (!isBill && po_id) {
        const { data: po } = await supabase
          .from('purchase_orders')
          .select('total_amount, paid_amount')
          .eq('id', po_id)
          .single();
        if (po) {
          const nextPoPaid = round2((Number(po.paid_amount) || 0) + amt);
          const nextStatus = nextPoPaid >= Number(po.total_amount || 0) ? 'paid' : 'partial';
          await supabase
            .from('purchase_orders')
            .update({ paid_amount: nextPoPaid, payment_status: nextStatus })
            .eq('id', po_id);
        }
      }

      await postAccountingVoucher(supabase, {
        voucher_type: isBill ? 'purchase' : 'payment',
        voucher_date: entry_date,
        account_id: isBill ? null : account_id || null,
        party_type: 'supplier',
        party_id: supplier_id || null,
        party_name: supplier_name,
        party_gstin: supplier_gstin || null,
        taxable_amount: amt,
        total_amount: amt,
        payment_mode: isBill ? 'credit' : payment_mode,
        utr_ref: utr_ref || doc_no || null,
        source_module: 'erp_payables',
        source_id: entry.id,
        notes: notes || `${doc_type} for ${supplier_name}`,
        skipBalanceUpdate: isBill,
      });

      return NextResponse.json({ success: true, entry });
    }

    // 2. Karigar Advance / Refund Entry
    if (body.action === 'karigar_advance') {
      const {
        karigar_id,
        entry_type = 'advance_given',
        amount,
        entry_date = new Date().toISOString().split('T')[0],
        payment_mode = 'cash',
        account_id,
        utr_ref,
        notes,
      } = body;

      const amt = round2(Number(amount) || 0);
      if (!karigar_id || amt <= 0) {
        return NextResponse.json({ error: 'Karigar and positive amount required' }, { status: 400 });
      }

      const entryNo = await generateAccountingDocNo(supabase, 'ADV', 'TLD-ADV');
      const { data: adv, error } = await supabase
        .from('erp_karigar_advances')
        .insert({
          entry_no: entryNo,
          karigar_id,
          entry_date,
          entry_type,
          amount: amt,
          account_id: account_id || null,
          payment_mode,
          utr_ref: utr_ref || null,
          notes: notes || null,
        })
        .select('*, karigar:erp_karigars(id, name, phone, department)')
        .single();

      if (error) throw error;

      if (entry_type === 'advance_given' || entry_type === 'cash_refund') {
        await postAccountingVoucher(supabase, {
          voucher_type: entry_type === 'advance_given' ? 'payment' : 'receipt',
          voucher_date: entry_date,
          account_id: account_id || null,
          party_type: 'karigar',
          party_id: karigar_id,
          party_name: adv.karigar?.name || 'Karigar',
          taxable_amount: amt,
          total_amount: amt,
          payment_mode,
          utr_ref: entryNo,
          source_module: 'erp_karigar_advances',
          source_id: adv.id,
          notes: notes || `${entry_type} (${entryNo})`,
        });
      }

      return NextResponse.json({ success: true, advance: adv });
    }

    // 3. Issue Credit Note (Sales Return) or Debit Note (Purchase Return)
    if (body.action === 'create_note') {
      const {
        note_type = 'credit_note',
        party_type = note_type === 'credit_note' ? 'customer' : 'supplier',
        party_name,
        party_gstin,
        party_state = 'Bihar',
        ref_doc_no,
        ref_invoice_id,
        ref_po_id,
        note_date = new Date().toISOString().split('T')[0],
        reason,
        taxable_value,
        gst_rate = 5,
      } = body;

      const taxable = round2(Number(taxable_value) || 0);
      if (!party_name || !reason || taxable <= 0) {
        return NextResponse.json({ error: 'Party name, reason, and positive taxable value required' }, { status: 400 });
      }

      const split = calculateGstSplit({
        taxableAmount: taxable,
        gstRate: Number(gst_rate) || 0,
        partyState: party_state,
      });

      const prefix = note_type === 'credit_note' ? 'CN' : 'DN';
      const noteNo = await generateAccountingDocNo(supabase, prefix, `TLD-${prefix}`);

      const { data: note, error } = await supabase
        .from('erp_credit_debit_notes')
        .insert({
          note_no: noteNo,
          note_type,
          party_type,
          party_name,
          party_gstin: party_gstin ? String(party_gstin).toUpperCase() : null,
          party_state,
          ref_doc_no: ref_doc_no || null,
          ref_invoice_id: ref_invoice_id || null,
          ref_po_id: ref_po_id || null,
          note_date,
          reason,
          taxable_value: split.taxableAmount,
          gst_rate: split.gstRate,
          cgst_amount: split.cgst,
          sgst_amount: split.sgst,
          igst_amount: split.igst,
          total_tax: split.totalTax,
          grand_total: split.grandTotal,
          status: 'issued',
        })
        .select('*')
        .single();

      if (error) throw error;

      // Adjust Party Khata (Customer Credit Note reduces receivable) or Supplier Ledger (Debit Note reduces payable)
      if (party_type === 'customer') {
        const { data: prev } = await supabase
          .from('erp_party_ledger')
          .select('balance')
          .eq('party_name', party_name)
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        const nextBal = round2((Number(prev?.balance) || 0) - split.grandTotal);
        await supabase.from('erp_party_ledger').insert({
          party_name,
          party_gstin: party_gstin ? String(party_gstin).toUpperCase() : null,
          entry_date: note_date,
          doc_type: 'credit_note',
          doc_no: noteNo,
          debit_amount: 0,
          credit_amount: split.grandTotal,
          balance: nextBal,
          notes: `Credit Note: ${reason}`,
        });
      } else {
        const { data: prev } = await supabase
          .from('erp_supplier_ledger')
          .select('balance')
          .eq('supplier_name', party_name)
          .order('entry_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        const nextBal = round2((Number(prev?.balance) || 0) - split.grandTotal);
        await supabase.from('erp_supplier_ledger').insert({
          supplier_name: party_name,
          supplier_gstin: party_gstin ? String(party_gstin).toUpperCase() : null,
          entry_date: note_date,
          doc_type: 'debit_note',
          doc_no: noteNo,
          po_id: ref_po_id || null,
          debit_amount: split.grandTotal,
          credit_amount: 0,
          balance: nextBal,
          notes: `Debit Note: ${reason}`,
        });
      }

      await postAccountingVoucher(supabase, {
        voucher_type: note_type === 'credit_note' ? 'credit_note' : 'debit_note',
        voucher_date: note_date,
        party_type,
        party_name,
        party_gstin: party_gstin ? String(party_gstin).toUpperCase() : null,
        taxable_amount: split.taxableAmount,
        gst_rate: split.gstRate,
        cgst_amount: split.cgst,
        sgst_amount: split.sgst,
        igst_amount: split.igst,
        gst_amount: split.totalTax,
        total_amount: split.grandTotal,
        payment_mode: 'adjustment',
        utr_ref: noteNo,
        source_module: 'erp_credit_debit_notes',
        source_id: note.id,
        notes: `${noteNo}: ${reason}`,
        skipBalanceUpdate: true,
      });

      return NextResponse.json({ success: true, note });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Payables POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_payables');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'supplier_ledger';
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Record ID is required' }, { status: 400 });
    }

    const tableMap: Record<string, string> = {
      supplier_ledger: 'erp_supplier_ledger',
      karigar_advance: 'erp_karigar_advances',
      note: 'erp_credit_debit_notes',
    };
    const table = tableMap[target];
    if (!table) {
      return NextResponse.json({ error: 'Invalid target type' }, { status: 400 });
    }

    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Payable record deleted' });
  } catch (err: any) {
    console.error('[Admin ERP Payables DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
