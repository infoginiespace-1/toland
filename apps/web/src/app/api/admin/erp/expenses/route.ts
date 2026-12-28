import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { postAccountingVoucher, round2 } from '@/lib/accounting';
import { logUserActivity } from '@/lib/activity-logger';
import { getDirectorForUser } from '@/lib/rbac';
import { maybeTriggerThresholdApproval } from '@/lib/director-approvals';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_expenses', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const categoryId = searchParams.get('category_id');
    const paymentMode = searchParams.get('payment_mode');
    const search = searchParams.get('search');
    const startDate = searchParams.get('start_date');
    const endDate = searchParams.get('end_date');

    // 1. Fetch Categories
    const { data: categories, error: catErr } = await supabase
      .from('erp_expense_categories')
      .select('*')
      .order('display_order', { ascending: true });

    if (catErr) throw catErr;

    // 2. Query Expenses
    let expQuery = supabase
      .from('erp_expenses')
      .select(`
        *,
        category:erp_expense_categories(id, code, name, is_direct_cost)
      `)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (categoryId && categoryId !== 'all') {
      expQuery = expQuery.eq('category_id', categoryId);
    }
    if (paymentMode && paymentMode !== 'all') {
      expQuery = expQuery.eq('payment_mode', paymentMode);
    }
    if (startDate) {
      expQuery = expQuery.gte('expense_date', startDate);
    }
    if (endDate) {
      expQuery = expQuery.lte('expense_date', endDate);
    }
    if (search && search.trim() !== '') {
      const q = search.trim();
      expQuery = expQuery.or(`title.ilike.%${q}%,voucher_no.ilike.%${q}%,payee_vendor.ilike.%${q}%,invoice_bill_no.ilike.%${q}%`);
    }

    const { data: expenses, error: expErr } = await expQuery;
    if (expErr) throw expErr;

    // 3. Compute Aggregates & Analytics
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-indexed

    let totalSpent = 0;
    let thisMonthSpent = 0;
    let cashSpent = 0;
    let bankSpent = 0;
    let upiSpent = 0;
    let directCostTotal = 0;
    let indirectOverheadTotal = 0;

    const catMap: Record<string, number> = {};

    (expenses || []).forEach((e: any) => {
      const amt = Number(e.amount) || 0;
      totalSpent += amt;

      const d = new Date(e.expense_date);
      if (d.getFullYear() === currentYear && d.getMonth() === currentMonth) {
        thisMonthSpent += amt;
      }

      if (e.payment_mode === 'cash') {
        cashSpent += amt;
      } else if (e.payment_mode === 'bank_transfer') {
        bankSpent += amt;
      } else if (e.payment_mode === 'upi') {
        upiSpent += amt;
      }

      const isDirect = e.category?.is_direct_cost ?? false;
      if (isDirect) {
        directCostTotal += amt;
      } else {
        indirectOverheadTotal += amt;
      }

      const cName = e.category_name || e.category?.name || 'Other';
      catMap[cName] = (catMap[cName] || 0) + amt;
    });

    const categoryBreakdown = Object.entries(catMap)
      .map(([name, amount]) => ({
        name,
        amount,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    return NextResponse.json({
      success: true,
      expenses: expenses || [],
      categories: categories || [],
      stats: {
        totalSpent,
        thisMonthSpent,
        cashSpent,
        bankSpent,
        upiSpent,
        directCostTotal,
        indirectOverheadTotal,
        count: (expenses || []).length,
        categoryBreakdown,
      },
    });
  } catch (error: any) {
    console.error('Error fetching ERP expenses:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to fetch expenses' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_expenses', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();

    const {
      title,
      amount,
      category_id,
      category_name,
      expense_date,
      payment_mode,
      payee_vendor,
      invoice_bill_no,
      batch_reference,
      notes,
      gst_rate = 0,
      gst_amount = 0,
      supplier_gstin,
      hsn_sac_code,
      is_itc_eligible = false,
      tds_amount = 0,
      account_id = null,
    } = body;

    if (!title || !amount || Number(amount) <= 0) {
      return NextResponse.json(
        { error: 'Valid title and positive amount are required' },
        { status: 400 }
      );
    }

    // Auto-generate voucher number if missing
    const dateStr = expense_date || new Date().toISOString().split('T')[0];
    const yearMonth = dateStr.replace(/-/g, '').slice(0, 6);
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const voucher_no = body.voucher_no || `EXP-${yearMonth}-${randSuffix}`;

    const totalAmt = round2(Number(amount));
    const safeGstAmt = round2(Number(gst_amount) || 0);
    const safeGstRate = round2(Number(gst_rate) || 0);
    const safeTdsAmt = round2(Number(tds_amount) || 0);

    const newExpense: Record<string, any> = {
      voucher_no,
      title: title.trim(),
      amount: totalAmt,
      category_id: category_id || null,
      category_name: category_name || 'General Factory Overhead',
      expense_date: dateStr,
      payment_mode: payment_mode || 'cash',
      payee_vendor: payee_vendor ? payee_vendor.trim() : null,
      invoice_bill_no: invoice_bill_no ? invoice_bill_no.trim() : null,
      batch_reference: batch_reference ? batch_reference.trim() : null,
      notes: notes ? notes.trim() : null,
      created_by: auth.user?.id || null,
      gst_rate: safeGstRate,
      gst_amount: safeGstAmt,
      supplier_gstin: supplier_gstin ? String(supplier_gstin).trim().toUpperCase() : null,
      hsn_sac_code: hsn_sac_code ? String(hsn_sac_code).trim() : null,
      is_itc_eligible: Boolean(is_itc_eligible),
      tds_amount: safeTdsAmt,
      account_id: account_id || null,
    };

    let { data, error } = await supabase
      .from('erp_expenses')
      .insert(newExpense)
      .select(`
        *,
        category:erp_expense_categories(id, code, name, is_direct_cost)
      `)
      .single();

    // Backward-compatible retry if new GST columns aren't migrated yet
    if (error && String(error.message || '').toLowerCase().includes('column')) {
      const { gst_rate: _1, gst_amount: _2, supplier_gstin: _3, hsn_sac_code: _4, is_itc_eligible: _5, tds_amount: _6, account_id: _7, ...legacyExpense } = newExpense;
      const retry = await supabase
        .from('erp_expenses')
        .insert(legacyExpense)
        .select(`*, category:erp_expense_categories(id, code, name, is_direct_cost)`)
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;

    // Auto-post Expense Voucher & update Cash/Bank account balance
    await postAccountingVoucher(supabase, {
      voucher_type: 'expense',
      voucher_date: dateStr,
      account_id: account_id || null,
      party_type: 'supplier',
      party_name: payee_vendor ? payee_vendor.trim() : 'Factory Expense',
      party_gstin: supplier_gstin ? String(supplier_gstin).trim().toUpperCase() : null,
      taxable_amount: round2(Math.max(0, totalAmt - safeGstAmt)),
      gst_rate: safeGstRate,
      gst_amount: safeGstAmt,
      tds_amount: safeTdsAmt,
      total_amount: totalAmt,
      payment_mode: payment_mode || 'cash',
      utr_ref: invoice_bill_no || voucher_no,
      source_module: 'erp_expenses',
      source_id: data.id,
      notes: `${title.trim()} (${newExpense.category_name})`,
    });

    await logUserActivity({
      user: auth.user,
      entityType: 'expense',
      entityId: data.id,
      action: 'expense_recorded',
      description: `Recorded expense "${title.trim()}" (₹${totalAmt}) via ${payment_mode || 'cash'}`,
      metadata: body.proof_doc?.path
        ? {
            proof_path: body.proof_doc.path,
            proof_name: body.proof_doc.fileName,
            proof_type: body.proof_doc.contentType,
          }
        : undefined,
    });

    let approvalRequest: any = null;
    try {
      const currentDirector = getDirectorForUser(auth.user);
      approvalRequest = await maybeTriggerThresholdApproval({
        ruleKey: 'expense_high',
        amount: totalAmt,
        title: `Expense ${voucher_no}: ${title.trim()} (₹${totalAmt.toLocaleString('en-IN')})`,
        description: `Category: ${newExpense.category_name} | Mode: ${payment_mode || 'cash'}`,
        entityType: 'expense',
        entityId: data.id,
        userId: auth.user?.id,
        userName: currentDirector?.name || auth.user?.phone || auth.user?.email || 'Team',
        director: currentDirector,
      });
    } catch {
      // Non-blocking approval trigger
    }

    return NextResponse.json({
      success: true,
      expense: data,
      approval_request_id: approvalRequest?.id || null,
    });
  } catch (error: any) {
    console.error('Error recording expense:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to record expense' },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_expenses', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();
    const {
      id,
      title,
      amount,
      category_id,
      category_name,
      expense_date,
      payment_mode,
      payee_vendor,
      invoice_bill_no,
      batch_reference,
      notes,
      gst_rate = 0,
      gst_amount = 0,
      supplier_gstin,
      is_itc_eligible = false,
      tds_amount = 0,
    } = body;

    if (!id || !title || !amount || Number(amount) <= 0) {
      return NextResponse.json(
        { error: 'Valid voucher ID, title, and positive amount are required' },
        { status: 400 }
      );
    }

    const updatePayload: Record<string, any> = {
      title: String(title).trim(),
      amount: round2(Number(amount)),
      category_id: category_id || null,
      category_name: category_name || 'General Factory Overhead',
      expense_date: expense_date || new Date().toISOString().split('T')[0],
      payment_mode: payment_mode || 'cash',
      payee_vendor: payee_vendor ? String(payee_vendor).trim() : null,
      invoice_bill_no: invoice_bill_no ? String(invoice_bill_no).trim() : null,
      batch_reference: batch_reference ? String(batch_reference).trim() : null,
      notes: notes ? String(notes).trim() : null,
      gst_rate: round2(Number(gst_rate) || 0),
      gst_amount: round2(Number(gst_amount) || 0),
      supplier_gstin: supplier_gstin ? String(supplier_gstin).trim().toUpperCase() : null,
      is_itc_eligible: Boolean(is_itc_eligible),
      tds_amount: round2(Number(tds_amount) || 0),
      updated_at: new Date().toISOString(),
    };

    let { data, error } = await supabase
      .from('erp_expenses')
      .update(updatePayload)
      .eq('id', id)
      .select(`*, category:erp_expense_categories(id, code, name, is_direct_cost)`)
      .single();

    if (error && String(error.message || '').toLowerCase().includes('column')) {
      const { gst_rate: _1, gst_amount: _2, supplier_gstin: _3, is_itc_eligible: _4, tds_amount: _5, updated_at: _6, ...legacyUpdate } = updatePayload;
      const retry = await supabase
        .from('erp_expenses')
        .update(legacyUpdate)
        .eq('id', id)
        .select(`*, category:erp_expense_categories(id, code, name, is_direct_cost)`)
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw error;

    await logUserActivity({
      user: auth.user,
      entityType: 'expense',
      entityId: id,
      action: 'expense_updated',
      description: `Updated expense voucher "${updatePayload.title}" (₹${updatePayload.amount})`,
    });

    return NextResponse.json({ success: true, expense: data });
  } catch (error: any) {
    console.error('Error updating expense:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update expense' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_expenses', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Expense ID required' }, { status: 400 });
    }

    const supabase = createClient() as any;
    const { error } = await supabase.from('erp_expenses').delete().eq('id', id);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting expense:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete expense' },
      { status: 500 }
    );
  }
}
