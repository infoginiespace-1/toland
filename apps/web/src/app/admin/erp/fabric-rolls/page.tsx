import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { FabricRollsManager } from '@/components/admin/erp/fabric-rolls-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpFabricRollsPage() {
  const supabase = createClient() as any;

  const [
    { data: rolls },
    { data: rawMaterials },
  ] = await Promise.all([
    supabase
      .from('erp_fabric_rolls')
      .select(`
        *,
        raw_material:erp_raw_materials(id, name, code, unit, stock_qty)
      `)
      .order('created_at', { ascending: false })
      .limit(300),
    supabase
      .from('erp_raw_materials')
      .select('id, name, code, category, stock_qty')
      .eq('category', 'fabric')
      .order('name', { ascending: true }),
  ]);

  return (
    <div className="space-y-6">
      <FabricRollsManager
        initialRolls={(rolls || []) as any[]}
        initialRawMaterials={(rawMaterials || []) as any[]}
      />
    </div>
  );
}
