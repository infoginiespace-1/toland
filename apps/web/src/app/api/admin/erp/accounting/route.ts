import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import {
  computeTruePnlSnapshot,
  postAccountingVoucher,
  round2,
  safeSupabaseQuery,
} from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_accounting', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const range = searchParams.get('range') || 'all';

    let cutoffDate: string | null = null;
    if (range === '30d') {
      cutoffDate = new Date(Date.now() - 30 * 86400 * 1000).toISOString().split('T')[0];
    } else if (range === '90d') {
      cutoffDate = new Date(Date.now() - 90 * 86400 * 1000).toISOString().split('T')[0];
    } else if (range === 'month') {
      const now = new Date();
      cutoffDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    }

    const [
      ordersRes,
      b2bRes,
      mktOrdersRes,
      mktSettleRes,
      poRes,
      expRes,
      wagesRes,
      jwRes,
      notesRes,
      vouchersRes,
      accountsRes,
    ] = await Promise.all([
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('orders').select('id, order_no, total, tax, status, payment_method, created_at').gte('created_at', cutoffDate)
          : supabase.from('orders').select('id, order_no, total, tax, status, payment_method, created_at')
      ),
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('erp_b2b_invoices').select('*').gte('invoice_date', cutoffDate)
          : supabase.from('erp_b2b_invoices').select('*')
      ),
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('erp_marketplace_orders').select('*').gte('order_date', cutoffDate)
          : supabase.from('erp_marketplace_orders').select('*')
      ),
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('erp_marketplace_settlements').select('*').gte('period_end', cutoffDate)
          : supabase.from('erp_marketplace_settlements').select('*')
      ),
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('purchase_orders').select('id, po_no, status, total_amount, gst_amount, paid_amount, created_at').gte('created_at', cutoffDate)
          : supabase.from('purchase_orders').select('id, po_no, status, total_amount, gst_amount, paid_amount, created_at')
      ),
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('erp_expenses').select('*, category:erp_expense_categories(id, name, is_direct_cost)').gte('expense_date', cutoffDate)
          : supabase.from('erp_expenses').select('*, category:erp_expense_categories(id, name, is_direct_cost)')
      ),
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('erp_karigar_wages').select('*').gte('week_end_date', cutoffDate)
          : supabase.from('erp_karigar_wages').select('*')
      ),
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('erp_job_work_challans').select('*').gte('issued_date', cutoffDate)
          : supabase.from('erp_job_work_challans').select('*')
      ),
      safeSupabaseQuery(
        cutoffDate
          ? supabase.from('erp_credit_debit_notes').select('*').gte('note_date', cutoffDate)
          : supabase.from('erp_credit_debit_notes').select('*')
      ),
      safeSupabaseQuery(
        (cutoffDate
          ? supabase
              .from('erp_accounting_vouchers')
              .select('*, account:erp_financial_accounts!erp_accounting_vouchers_account_id_fkey(id, name, code)')
              .gte('voucher_date', cutoffDate)
          : supabase
              .from('erp_accounting_vouchers')
              .select('*, account:erp_financial_accounts!erp_accounting_vouchers_account_id_fkey(id, name, code)')
        )
          .order('voucher_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(300)
      ),
      safeSupabaseQuery(
        supabase.from('erp_financial_accounts').select('*').eq('is_active', true).order('code')
      ),
    ]);

    const pnl = computeTruePnlSnapshot({
      d2cOrders: (ordersRes.data || []) as any[],
      b2bInvoices: (b2bRes.data || []) as any[],
      marketplaceOrders: (mktOrdersRes.data || []) as any[],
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

    const migrationMissing =
      vouchersRes.migrationMissing || accountsRes.migrationMissing || notesRes.migrationMissing;

    return NextResponse.json({
      success: true,
      migrationMissing,
      pnl,
      vouchers: (vouchersRes.data || []) as any[],
      accounts,
      liquidity: {
        totalLiquidFunds,
        totalClearingFunds,
      },
    });
  } catch (err: any) {
    console.error('[Admin ERP Accounting GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_accounting', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();

    const {
      voucher_type = 'journal',
      voucher_date,
      account_id,
      contra_account_id,
      party_type = 'internal',
      party_name,
      party_gstin,
      taxable_amount,
      gst_amount = 0,
      tds_amount = 0,
      total_amount,
      payment_mode = 'bank_transfer',
      utr_ref,
      notes,
    } = body;

    if (!total_amount || Number(total_amount) <= 0) {
      return NextResponse.json({ error: 'Positive voucher amount is required' }, { status: 400 });
    }

    const res = await postAccountingVoucher(supabase, {
      voucher_type,
      voucher_date,
      account_id: account_id || null,
      contra_account_id: contra_account_id || null,
      party_type,
      party_name: party_name || 'Manual Accounting Entry',
      party_gstin: party_gstin || null,
      taxable_amount: Number(taxable_amount || total_amount),
      gst_amount: Number(gst_amount || 0),
      tds_amount: Number(tds_amount || 0),
      total_amount: Number(total_amount),
      payment_mode,
      utr_ref: utr_ref || null,
      source_module: 'erp_accounting_manual',
      notes: notes || null,
      is_reconciled: payment_mode === 'cash',
    });

    if (!res.success) {
      return NextResponse.json({ error: res.error || 'Failed to save voucher' }, { status: 400 });
    }

    return NextResponse.json({ success: true, voucher: res.voucher });
  } catch (err: any) {
    console.error('[Admin ERP Accounting POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_accounting', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Voucher ID required' }, { status: 400 });

    const { error } = await supabase.from('erp_accounting_vouchers').delete().eq('id', id);
    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[Admin ERP Accounting DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
