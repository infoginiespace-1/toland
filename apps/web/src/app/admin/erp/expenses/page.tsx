import React from 'react';
import { createClient } from '@/lib/supabase/server';
import ExpensesManager from '@/components/admin/erp/expenses-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpExpensesPage() {
  const supabase = createClient() as any;

  const [
    { data: expenses },
    { data: categories },
  ] = await Promise.all([
    supabase
      .from('erp_expenses')
      .select(`
        *,
        category:erp_expense_categories(id, code, name, is_direct_cost)
      `)
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('erp_expense_categories')
      .select('*')
      .order('display_order', { ascending: true }),
  ]);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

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

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <ExpensesManager
        initialExpenses={expenses || []}
        initialCategories={categories || []}
        initialStats={{
          totalSpent,
          thisMonthSpent,
          cashSpent,
          bankSpent,
          upiSpent,
          directCostTotal,
          indirectOverheadTotal,
          count: (expenses || []).length,
          categoryBreakdown,
        }}
      />
    </div>
  );
}
