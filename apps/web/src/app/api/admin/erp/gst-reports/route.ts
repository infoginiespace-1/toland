import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { computeGstComplianceSnapshot, safeSupabaseQuery } from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_gst_reports', 'erp_accounting', 'erp_invoices']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('start_date') || '';
    const endDate = searchParams.get('end_date') || '';

    const applyRange = (q: any, col: string) => {
      let next = q;
      if (startDate) next = next.gte(col, startDate);
      if (endDate) next = next.lte(col, endDate);
      return next;
    };

    const [b2bRes, d2cRes, mktOrdRes, poRes, expRes, settleRes, notesRes] = await Promise.all([
      safeSupabaseQuery(
        applyRange(
          supabase.from('erp_b2b_invoices').select('*').order('invoice_date', { ascending: false }),
          'invoice_date'
        )
      ),
      safeSupabaseQuery(
        applyRange(
          supabase
            .from('orders')
            .select('id, order_no, total, tax, subtotal, status, address_snapshot, created_at')
            .order('created_at', { ascending: false }),
          'created_at'
        )
      ),
      safeSupabaseQuery(
        applyRange(
          supabase.from('erp_marketplace_orders').select('*').order('order_date', { ascending: false }),
          'order_date'
        )
      ),
      safeSupabaseQuery(
        applyRange(
          supabase
            .from('purchase_orders')
            .select('id, po_no, supplier_invoice_no, total_amount, gst_amount, status, created_at, supplier:suppliers(name, gst_number)')
            .order('created_at', { ascending: false }),
          'created_at'
        )
      ),
      safeSupabaseQuery(
        applyRange(
          supabase
            .from('erp_expenses')
            .select('id, voucher_no, expense_date, title, amount, payee_vendor, invoice_bill_no, gst_rate, gst_amount, supplier_gstin, is_itc_eligible, tds_amount')
            .order('expense_date', { ascending: false }),
          'expense_date'
        )
      ),
      safeSupabaseQuery(
        applyRange(
          supabase
            .from('erp_marketplace_settlements')
            .select('*')
            .order('period_end', { ascending: false }),
          'period_end'
        )
      ),
      safeSupabaseQuery(
        applyRange(
          supabase.from('erp_credit_debit_notes').select('*').order('note_date', { ascending: false }),
          'note_date'
        )
      ),
    ]);

    const b2bInvoices = (b2bRes.data || []) as any[];
    const d2cOrders = (d2cRes.data || []) as any[];
    const marketplaceOrders = (mktOrdRes.data || []) as any[];
    const purchaseOrders = (poRes.data || []) as any[];
    const expenses = (expRes.data || []) as any[];
    const marketplaceSettlements = (settleRes.data || []) as any[];
    const creditDebitNotes = (notesRes.data || []) as any[];

    const summary = computeGstComplianceSnapshot({
      b2bInvoices,
      d2cOrders,
      marketplaceOrders,
      purchaseOrders,
      expenses,
      marketplaceSettlements,
      creditDebitNotes,
    });

    // State-wise B2C aggregation (D2C + Marketplace) for GSTR-1 Table 7
    const b2cStateMap: Record<string, { state: string; orders: number; taxable: number; tax: number }> = {};
    for (const ord of d2cOrders) {
      const st = String(ord.status || '').toLowerCase();
      if (st === 'cancelled' || st === 'returned' || st === 'rto') continue;
      const stateName = ord.address_snapshot?.state || 'Bihar';
      const total = Number(ord.total) || 0;
      const rate = total > 1000 ? 0.12 : 0.05;
      const tax = Number(ord.tax) > 0 ? Number(ord.tax) : Math.round((total - total / (1 + rate)) * 100) / 100;
      if (!b2cStateMap[stateName]) b2cStateMap[stateName] = { state: stateName, orders: 0, taxable: 0, tax: 0 };
      b2cStateMap[stateName].orders += 1;
      b2cStateMap[stateName].taxable += Math.round((total - tax) * 100) / 100;
      b2cStateMap[stateName].tax += tax;
    }
    for (const mo of marketplaceOrders) {
      const st = String(mo.order_status || '').toLowerCase();
      if (st === 'cancelled' || st === 'returned' || st === 'rto') continue;
      const stateName = mo.customer_state || 'Other / Marketplace';
      const val = Number(mo.total_order_value) || 0;
      const rate = (Number(mo.selling_price) || val) > 1000 ? 0.12 : 0.05;
      const tax = Math.round((val - val / (1 + rate)) * 100) / 100;
      if (!b2cStateMap[stateName]) b2cStateMap[stateName] = { state: stateName, orders: 0, taxable: 0, tax: 0 };
      b2cStateMap[stateName].orders += 1;
      b2cStateMap[stateName].taxable += Math.round((val - tax) * 100) / 100;
      b2cStateMap[stateName].tax += tax;
    }

    const migrationMissing = b2bRes.migrationMissing || notesRes.migrationMissing || expRes.migrationMissing;

    return NextResponse.json({
      success: true,
      migrationMissing,
      summary,
      b2bInvoices: b2bInvoices.filter((i) => i.status !== 'cancelled'),
      b2cStateSummary: Object.values(b2cStateMap).sort((a, b) => b.taxable - a.taxable),
      itcPurchaseOrders: purchaseOrders.filter((p) => Number(p.gst_amount) > 0 && p.status !== 'cancelled'),
      itcExpenses: expenses.filter((e) => e.is_itc_eligible && Number(e.gst_amount) > 0),
      marketplaceSettlements,
      creditDebitNotes,
    });
  } catch (err: any) {
    console.error('[Admin ERP GST Reports GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
