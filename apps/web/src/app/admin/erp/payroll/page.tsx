import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { PayrollManager } from '@/components/admin/erp/payroll-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpPayrollPage() {
  const supabase = createClient() as any;

  const [
    { data: karigars },
    { data: rates },
    { data: attendance },
    { data: wages },
  ] = await Promise.all([
    supabase.from('erp_karigars').select('*').order('name', { ascending: true }),
    supabase.from('erp_karigar_rates').select('*').order('category', { ascending: true }),
    supabase
      .from('erp_karigar_attendance')
      .select(`
        *,
        karigar:erp_karigars(id, name, phone, department)
      `)
      .order('date', { ascending: false })
      .limit(200),
    supabase
      .from('erp_karigar_wages')
      .select(`
        *,
        karigar:erp_karigars(id, name, phone, department)
      `)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  return (
    <div className="space-y-6">
      <PayrollManager
        initialKarigars={(karigars || []) as any[]}
        initialRates={(rates || []) as any[]}
        initialAttendance={(attendance || []) as any[]}
        initialWages={(wages || []) as any[]}
      />
    </div>
  );
}
