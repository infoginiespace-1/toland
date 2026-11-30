import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { BundlesManager } from '@/components/admin/erp/bundles-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpBundlesPage() {
  const supabase = createClient() as any;

  const [
    { data: bundles },
    { data: operations },
    { data: scans },
    { data: karigars },
    { data: machines },
    { data: productionOrders },
  ] = await Promise.all([
    supabase
      .from('erp_production_bundles')
      .select(`
        *,
        production_order:production_orders (id, order_no, planned_qty, completed_qty, product_id, product:products(id, name, slug)),
        operation:erp_production_operations (id, code, name, default_station, piece_rate, sequence_order)
      `)
      .order('created_at', { ascending: false })
      .limit(200),
    supabase
      .from('erp_production_operations')
      .select('*')
      .eq('is_active', true)
      .order('sequence_order', { ascending: true }),
    supabase
      .from('erp_bundle_scans')
      .select(`
        *,
        bundle:erp_production_bundles (id, bundle_no, size, piece_qty, production_order_id),
        operation:erp_production_operations (id, code, name, piece_rate, sequence_order)
      `)
      .order('scanned_at', { ascending: false })
      .limit(50),
    supabase
      .from('erp_karigars')
      .select('id, name, phone, skill_level, active')
      .eq('active', true)
      .order('name'),
    supabase
      .from('erp_machines')
      .select('id, machine_code, name, machine_type, floor_location, status')
      .eq('status', 'running')
      .order('machine_code'),
    supabase
      .from('production_orders')
      .select('id, order_no, planned_qty, completed_qty, status, size_allocations, product:products(id, name)')
      .in('status', ['in_progress', 'planned'])
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  // Compute metrics
  const allBundles = bundles || [];
  const totalBundles = allBundles.length;
  const totalPcsInWip = allBundles
    .filter((b: any) => b.status === 'in_progress' || b.status === 'cut_ready')
    .reduce((sum: number, b: any) => sum + (Number(b.piece_qty) || 0), 0);
  const completedBundles = allBundles.filter((b: any) => b.status === 'completed').length;
  const holdDefectBundles = allBundles.filter((b: any) => b.status === 'hold_defect').length;

  const stationMap: Record<string, { count: number; pieces: number; operationName: string }> = {};
  for (const op of operations || []) {
    const stName = op.default_station || op.name;
    stationMap[stName] = { count: 0, pieces: 0, operationName: op.name };
  }
  stationMap['Cutting Table'] = { count: 0, pieces: 0, operationName: 'Cutting Out' };
  stationMap['Finishing & Packing Completed'] = { count: 0, pieces: 0, operationName: 'Completed Out' };

  for (const b of allBundles) {
    const st = b.current_station || 'Cutting Table';
    if (!stationMap[st]) {
      stationMap[st] = { count: 0, pieces: 0, operationName: st };
    }
    stationMap[st].count += 1;
    stationMap[st].pieces += Number(b.piece_qty) || 0;
  }

  const stationBalancing = Object.entries(stationMap).map(([stationName, stats]) => {
    const isBottleneck = stats.pieces >= 120 && stationName !== 'Finishing & Packing Completed';
    return {
      station: stationName,
      operationName: stats.operationName,
      bundleCount: stats.count,
      totalPieces: stats.pieces,
      isBottleneck,
    };
  });

  return (
    <div className="space-y-6">
      <BundlesManager
        initialBundles={allBundles}
        operations={operations || []}
        initialScans={scans || []}
        karigars={karigars || []}
        machines={machines || []}
        productionOrders={productionOrders || []}
        initialMetrics={{
          totalBundles,
          totalPcsInWip,
          completedBundles,
          holdDefectBundles,
          stationBalancing,
        }}
      />
    </div>
  );
}
