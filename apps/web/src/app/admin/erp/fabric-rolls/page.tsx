import React from 'react';
import { createAdminClient } from '@/lib/supabase/admin';
import { safeSupabaseQuery } from '@/lib/accounting';
import { FabricRollsManager } from '@/components/admin/erp/fabric-rolls-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpFabricRollsPage() {
  const supabase = createAdminClient() as any;

  const [rollsRes, rawMatRes] = await Promise.all([
    safeSupabaseQuery(
      supabase
        .from('erp_fabric_rolls')
        .select(`
          *,
          raw_material:raw_materials(id, name, type, unit, stock_qty)
        `)
        .order('created_at', { ascending: false })
        .limit(300)
    ),
    safeSupabaseQuery(
      supabase
        .from('raw_materials')
        .select('id, name, type, unit, stock_qty')
        .eq('type', 'fabric')
        .order('name', { ascending: true })
    ),
  ]);

  return (
    <div className="space-y-6">
      <FabricRollsManager
        initialRolls={(rollsRes.data || []) as any[]}
        initialRawMaterials={(rawMatRes.data || []) as any[]}
      />
    </div>
  );
}
