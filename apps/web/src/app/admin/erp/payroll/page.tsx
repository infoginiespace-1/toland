import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { safeSupabaseQuery } from '@/lib/accounting';
import { computeAdvanceBalance } from '@/lib/payroll-calc';
import { HrPayrollHub } from '@/components/admin/erp/hr-payroll-hub';

export const dynamic = 'force-dynamic';

export default async function AdminErpPayrollPage() {
  const supabase = createClient() as any;

  const [
    employeesRes,
    empAttRes,
    leavesRes,
    empAdvRes,
    slipsRes,
    profilesRes,
    hrSettingsRes,
    karigarsRes,
    ratesRes,
    kAttRes,
    kWagesRes,
  ] = await Promise.all([
    safeSupabaseQuery(supabase.from('erp_employees').select('*').order('name', { ascending: true })),
    safeSupabaseQuery(
      supabase
        .from('erp_employee_attendance')
        .select('*, employee:erp_employees(id, emp_code, name, department, designation)')
        .order('date', { ascending: false })
        .limit(2000)
    ),
    safeSupabaseQuery(
      supabase
        .from('erp_leave_requests')
        .select('*, employee:erp_employees(id, emp_code, name, department, designation, phone)')
        .order('created_at', { ascending: false })
        .limit(150)
    ),
    safeSupabaseQuery(
      supabase
        .from('erp_employee_advances')
        .select('*, employee:erp_employees(id, emp_code, name, department)')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(300)
    ),
    safeSupabaseQuery(
      supabase
        .from('erp_salary_slips')
        .select('*, employee:erp_employees(id, emp_code, name, department, designation, phone, upi_id, bank_account_no, ifsc_code)')
        .order('salary_month', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(300)
    ),
    safeSupabaseQuery(
      supabase.from('profiles').select('id, name, phone, role').neq('role', 'customer').order('name')
    ),
    safeSupabaseQuery(supabase.from('erp_hr_settings').select('*').eq('id', 'default').maybeSingle()),
    supabase.from('erp_karigars').select('*').order('name', { ascending: true }),
    supabase.from('erp_karigar_rates').select('*').order('category', { ascending: true }),
    supabase
      .from('erp_karigar_attendance')
      .select('*, karigar:erp_karigars(id, name, phone, department)')
      .order('date', { ascending: false })
      .limit(200),
    supabase
      .from('erp_karigar_wages')
      .select('*, karigar:erp_karigars(id, name, phone, department)')
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  const advances = (empAdvRes.data || []) as any[];
  const advMap = new Map<string, any[]>();
  for (const a of advances) {
    const list = advMap.get(a.employee_id) || [];
    list.push(a);
    advMap.set(a.employee_id, list);
  }

  const employees = ((employeesRes.data || []) as any[]).map((e) => ({
    ...e,
    advance_balance: computeAdvanceBalance(advMap.get(e.id) || []),
  }));

  return (
    <div className="space-y-6">
      <HrPayrollHub
        initialEmployees={employees}
        initialAttendance={(empAttRes.data || []) as any[]}
        initialLeaves={(leavesRes.data || []) as any[]}
        initialAdvances={advances}
        initialSalarySlips={(slipsRes.data || []) as any[]}
        initialHrSettings={hrSettingsRes?.data || null}
        profiles={(profilesRes.data || []) as any[]}
        karigars={(karigarsRes.data || []) as any[]}
        rates={(ratesRes.data || []) as any[]}
        karigarAttendance={(kAttRes.data || []) as any[]}
        karigarWages={(kWagesRes.data || []) as any[]}
      />
    </div>
  );
}
