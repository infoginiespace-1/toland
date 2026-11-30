import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { MachinesManager } from '@/components/admin/erp/machines-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpMachinesPage() {
  const supabase = createClient() as any;

  const [
    { data: machines },
    { data: downtimes },
    { data: karigars },
  ] = await Promise.all([
    supabase
      .from('erp_machines')
      .select(`
        *,
        assigned_karigar:erp_karigars(id, name, phone, department)
      `)
      .order('line_number', { ascending: true })
      .order('machine_code', { ascending: true }),
    supabase
      .from('erp_machine_downtime')
      .select(`
        *,
        machine:erp_machines(id, machine_code, machine_type, brand)
      `)
      .order('created_at', { ascending: false })
      .limit(100),
    supabase.from('erp_karigars').select('id, name, department').order('name', { ascending: true }),
  ]);

  return (
    <div className="space-y-6">
      <MachinesManager
        initialMachines={(machines || []) as any[]}
        initialDowntimes={(downtimes || []) as any[]}
        initialKarigars={(karigars || []) as any[]}
      />
    </div>
  );
}
