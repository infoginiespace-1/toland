import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import {
  adjustFinancialAccountBalance,
  postAccountingVoucher,
  round2,
  safeSupabaseQuery,
} from '@/lib/accounting';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_cash_bank', 'erp_accounting', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;

    const [accountsRes, vouchersRes, settlementsRes, d2cRes] = await Promise.all([
      safeSupabaseQuery(
        supabase.from('erp_financial_accounts').select('*').order('account_type').order('name')
      ),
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
        supabase
          .from('erp_marketplace_settlements')
          .select('*')
          .order('period_end', { ascending: false })
          .limit(100)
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

    return NextResponse.json({
      success: true,
      migrationMissing: accountsRes.migrationMissing || vouchersRes.migrationMissing,
      accounts: (accountsRes.data || []) as any[],
      vouchers: (vouchersRes.data || []) as any[],
      settlements: (settlementsRes.data || []) as any[],
      d2cOrders: (d2cRes.data || []) as any[],
    });
  } catch (err: any) {
    console.error('[Admin ERP Cash Bank GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_cash_bank', 'erp_accounting']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();

    if (body.action === 'create_account') {
      const { code, name, account_type = 'bank', bank_name, account_number, ifsc_code, opening_balance = 0, notes } = body;
      if (!name) return NextResponse.json({ error: 'Account name required' }, { status: 400 });

      const cleanCode =
        code?.trim().toUpperCase() ||
        `${String(account_type).slice(0, 4).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
      const openBal = round2(opening_balance);

      const { data, error } = await supabase
        .from('erp_financial_accounts')
        .insert({
          code: cleanCode,
          name: String(name).trim(),
          account_type,
          bank_name: bank_name || null,
          account_number: account_number || null,
          ifsc_code: ifsc_code ? String(ifsc_code).toUpperCase() : null,
          opening_balance: openBal,
          current_balance: openBal,
          notes: notes || null,
        })
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, account: data });
    }

    if (body.action === 'contra_transfer') {
      const { from_account_id, to_account_id, amount, voucher_date, utr_ref, notes } = body;
      if (!from_account_id || !to_account_id || from_account_id === to_account_id) {
        return NextResponse.json({ error: 'Two different accounts are required for Contra transfer' }, { status: 400 });
      }
      if (!amount || Number(amount) <= 0) {
        return NextResponse.json({ error: 'Positive transfer amount required' }, { status: 400 });
      }

      const res = await postAccountingVoucher(supabase, {
        voucher_type: 'contra',
        voucher_date,
        account_id: from_account_id,
        contra_account_id: to_account_id,
        party_type: 'internal',
        party_name: 'Internal Bank/Cash Transfer',
        total_amount: Number(amount),
        payment_mode: 'bank_transfer',
        utr_ref: utr_ref || 'CONTRA',
        source_module: 'erp_cash_bank',
        is_reconciled: true,
        notes: notes || 'Contra transfer between Cash & Bank',
      });

      if (!res.success) return NextResponse.json({ error: res.error }, { status: 400 });
      return NextResponse.json({ success: true, voucher: res.voucher });
    }

    if (body.action === 'record_entry') {
      const { voucher_type = 'receipt', account_id, amount, voucher_date, party_name, payment_mode = 'cash', utr_ref, notes } = body;
      if (!account_id || !amount || Number(amount) <= 0) {
        return NextResponse.json({ error: 'Account and positive amount are required' }, { status: 400 });
      }

      const res = await postAccountingVoucher(supabase, {
        voucher_type: voucher_type === 'payment' ? 'payment' : 'receipt',
        voucher_date,
        account_id,
        party_type: 'internal',
        party_name: party_name || (voucher_type === 'payment' ? 'Cash/Bank Payment' : 'Cash/Bank Receipt'),
        total_amount: Number(amount),
        payment_mode,
        utr_ref: utr_ref || null,
        source_module: 'erp_cash_bank',
        is_reconciled: true,
        notes: notes || null,
      });

      if (!res.success) return NextResponse.json({ error: res.error }, { status: 400 });
      return NextResponse.json({ success: true, voucher: res.voucher });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Cash Bank POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_cash_bank', 'erp_accounting']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();

    if (body.action === 'reconcile_voucher') {
      const { id, is_reconciled = true, utr_ref } = body;
      if (!id) return NextResponse.json({ error: 'Voucher ID required' }, { status: 400 });

      const { data, error } = await supabase
        .from('erp_accounting_vouchers')
        .update({
          is_reconciled: Boolean(is_reconciled),
          reconciled_at: is_reconciled ? new Date().toISOString() : null,
          ...(utr_ref ? { utr_ref } : {}),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, voucher: data });
    }

    if (body.action === 'reconcile_settlement') {
      const { settlement_id, bank_account_id, bank_reference_utr } = body;
      if (!settlement_id) return NextResponse.json({ error: 'Settlement ID required' }, { status: 400 });

      const { data: settlement, error } = await supabase
        .from('erp_marketplace_settlements')
        .update({
          payout_status: 'credited',
          is_reconciled: true,
          reconciled_at: new Date().toISOString(),
          account_id: bank_account_id || null,
          ...(bank_reference_utr ? { bank_reference_utr } : {}),
        })
        .eq('id', settlement_id)
        .select('*')
        .single();

      if (error) throw error;

      if (bank_account_id && Number(settlement?.net_bank_payout || 0) > 0) {
        await adjustFinancialAccountBalance(supabase, bank_account_id, Number(settlement.net_bank_payout));
      }

      return NextResponse.json({ success: true, settlement });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Cash Bank PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_cash_bank');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'transaction';
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Record ID required' }, { status: 400 });

    const table = target === 'account' ? 'erp_financial_accounts' : 'erp_bank_transactions';
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Record deleted' });
  } catch (err: any) {
    console.error('[Admin ERP Cash Bank DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
