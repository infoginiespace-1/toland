import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_production');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const { searchParams } = new URL(request.url);
    const productionOrderId = searchParams.get('production_order_id');
    const status = searchParams.get('status');
    const station = searchParams.get('station');

    // 1. Fetch Operations Master
    const { data: operations, error: opErr } = await supabase
      .from('erp_production_operations')
      .select('*')
      .eq('is_active', true)
      .order('sequence_order', { ascending: true });

    if (opErr) throw opErr;

    // 2. Fetch Bundles
    let bundleQuery = supabase
      .from('erp_production_bundles')
      .select(`
        *,
        production_order:production_orders (id, order_no, planned_qty, completed_qty, product_id, product:products(id, name, slug)),
        operation:erp_production_operations (id, code, name, default_station, piece_rate, sequence_order)
      `)
      .order('created_at', { ascending: false });

    if (productionOrderId && productionOrderId !== 'all') {
      bundleQuery = bundleQuery.eq('production_order_id', productionOrderId);
    }
    if (status && status !== 'all') {
      bundleQuery = bundleQuery.eq('status', status);
    }
    if (station && station !== 'all') {
      bundleQuery = bundleQuery.eq('current_station', station);
    }

    const { data: bundles, error: bndErr } = await bundleQuery;
    if (bndErr) throw bndErr;

    // 3. Fetch Recent Scans (last 50)
    let scansQuery = supabase
      .from('erp_bundle_scans')
      .select(`
        *,
        bundle:erp_production_bundles (id, bundle_no, size, piece_qty, production_order_id),
        operation:erp_production_operations (id, code, name, piece_rate, sequence_order)
      `)
      .order('scanned_at', { ascending: false })
      .limit(50);

    const { data: recentScans } = await scansQuery;

    // 4. Fetch Active Karigars & Machines for scanner selection
    const { data: karigars } = await supabase
      .from('erp_karigars')
      .select('id, name, phone, skill_level, active')
      .eq('active', true)
      .order('name');

    const { data: machines } = await supabase
      .from('erp_machines')
      .select('id, machine_code, name, machine_type, floor_location, status')
      .eq('status', 'running')
      .order('machine_code');

    // 5. Fetch Production Orders for filtering
    const { data: productionOrders } = await supabase
      .from('production_orders')
      .select('id, order_no, planned_qty, completed_qty, status, size_allocations, product:products(id, name)')
      .in('status', ['in_progress', 'planned'])
      .order('created_at', { ascending: false });

    // 6. Compute Real-Time WIP Line Balancing Metrics
    const allBundles = bundles || [];
    const totalBundles = allBundles.length;
    const totalPcsInWip = allBundles
      .filter((b: any) => b.status === 'in_progress' || b.status === 'cut_ready')
      .reduce((sum: number, b: any) => sum + (Number(b.piece_qty) || 0), 0);
    const completedBundles = allBundles.filter((b: any) => b.status === 'completed').length;
    const holdDefectBundles = allBundles.filter((b: any) => b.status === 'hold_defect').length;

    // Station Distribution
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
      // Flag bottleneck if pieces waiting at this station > 120 or bundle count > 4
      const isBottleneck = stats.pieces >= 120 && stationName !== 'Finishing & Packing Completed';
      return {
        station: stationName,
        operationName: stats.operationName,
        bundleCount: stats.count,
        totalPieces: stats.pieces,
        isBottleneck,
      };
    });

    return NextResponse.json({
      success: true,
      bundles: allBundles,
      operations: operations || [],
      recentScans: recentScans || [],
      karigars: karigars || [],
      machines: machines || [],
      productionOrders: productionOrders || [],
      metrics: {
        totalBundles,
        totalPcsInWip,
        completedBundles,
        holdDefectBundles,
        stationBalancing,
      },
    });
  } catch (err: any) {
    console.error('[Admin Bundles GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_production');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const body = await request.json();
    const { action } = body;

    // -------------------------------------------------------------
    // ACTION 1: Generate Bundles from Cutting Lay
    // -------------------------------------------------------------
    if (action === 'generate_bundles') {
      const {
        production_order_id,
        lot_no = 'LOT-01',
        bundle_size = 20, // 20, 25, 30, or 50 pcs
      } = body;

      if (!production_order_id) {
        return NextResponse.json({ error: 'production_order_id is required' }, { status: 400 });
      }

      // Fetch production order
      const { data: order, error: ordErr } = await supabase
        .from('production_orders')
        .select('*, product:products(*)')
        .eq('id', production_order_id)
        .single();

      if (ordErr || !order) {
        return NextResponse.json({ error: 'Production order not found' }, { status: 404 });
      }

      // Fetch first operation (OP-01)
      const { data: firstOp } = await supabase
        .from('erp_production_operations')
        .select('*')
        .eq('is_active', true)
        .order('sequence_order', { ascending: true })
        .limit(1)
        .single();

      const { data: totalOps } = await supabase
        .from('erp_production_operations')
        .select('id')
        .eq('is_active', true);
      const totalOpsCount = totalOps?.length || 10;

      const defaultBundleSize = Math.max(5, Number(bundle_size) || 20);
      const bundlesToInsert: any[] = [];
      const orderNoClean = order.order_no.replace(/[^a-zA-Z0-9-]/g, '');

      // Check existing bundles count to maintain serial number
      const { count: existingCount } = await supabase
        .from('erp_production_bundles')
        .select('*', { count: 'exact', head: true })
        .eq('production_order_id', production_order_id);

      let bundleSeq = (existingCount || 0) + 1;

      // Check if order has size allocations
      if (Array.isArray(order.size_allocations) && order.size_allocations.length > 0) {
        for (const alloc of order.size_allocations) {
          const allocQty = Number(alloc.planned_qty || 0);
          if (allocQty <= 0) continue;

          let remainingQty = allocQty;
          while (remainingQty > 0) {
            const thisBundleQty = Math.min(remainingQty, defaultBundleSize);
            const bundleNo = `BND-${orderNoClean}-S${alloc.size}-${String(bundleSeq).padStart(3, '0')}`;
            const qrPayload = `TLD-BND:${bundleNo}:${alloc.size}:${thisBundleQty}`;

            bundlesToInsert.push({
              bundle_no: bundleNo,
              production_order_id: order.id,
              product_id: order.product_id,
              variant_id: alloc.variant_id || order.variant_id || null,
              size: String(alloc.size || '32'),
              lot_no: String(lot_no).trim(),
              piece_qty: thisBundleQty,
              qr_code: qrPayload,
              current_operation_id: firstOp?.id || null,
              current_station: 'Cutting Table',
              status: 'cut_ready',
              completed_operations_count: 0,
              total_operations_count: totalOpsCount,
            });

            remainingQty -= thisBundleQty;
            bundleSeq += 1;
          }
        }
      } else {
        // Single size fallback
        let remainingQty = Number(order.planned_qty || 100);
        while (remainingQty > 0) {
          const thisBundleQty = Math.min(remainingQty, defaultBundleSize);
          const bundleNo = `BND-${orderNoClean}-S32-${String(bundleSeq).padStart(3, '0')}`;
          const qrPayload = `TLD-BND:${bundleNo}:32:${thisBundleQty}`;

          bundlesToInsert.push({
            bundle_no: bundleNo,
            production_order_id: order.id,
            product_id: order.product_id,
            variant_id: order.variant_id || null,
            size: '32',
            lot_no: String(lot_no).trim(),
            piece_qty: thisBundleQty,
            qr_code: qrPayload,
            current_operation_id: firstOp?.id || null,
            current_station: 'Cutting Table',
            status: 'cut_ready',
            completed_operations_count: 0,
            total_operations_count: totalOpsCount,
          });

          remainingQty -= thisBundleQty;
          bundleSeq += 1;
        }
      }

      if (bundlesToInsert.length === 0) {
        return NextResponse.json({ error: 'No quantities available to generate bundles' }, { status: 400 });
      }

      const { data: insertedBundles, error: insErr } = await supabase
        .from('erp_production_bundles')
        .insert(bundlesToInsert)
        .select('*');

      if (insErr) throw insErr;

      return NextResponse.json({
        success: true,
        message: `Successfully generated ${insertedBundles.length} bundles for batch ${order.order_no}`,
        bundles: insertedBundles,
      });
    }

    // -------------------------------------------------------------
    // ACTION 2: Scan Bundle at Workstation / Operation
    // -------------------------------------------------------------
    if (action === 'scan_bundle') {
      const {
        bundle_code, // Can be bundle_no or full QR string
        operation_id,
        scanned_by_karigar_id,
        karigar_name,
        machine_id,
        pass_qty,
        defect_qty = 0,
        defect_reason,
        station_name,
        notes,
      } = body;

      if (!bundle_code) {
        return NextResponse.json({ error: 'Bundle QR code or bundle number is required' }, { status: 400 });
      }

      // Look up bundle
      let cleanedCode = String(bundle_code).trim();
      if (cleanedCode.startsWith('TLD-BND:')) {
        const parts = cleanedCode.split(':');
        cleanedCode = parts[1] || cleanedCode;
      }

      const { data: bundle, error: bndErr } = await supabase
        .from('erp_production_bundles')
        .select('*, production_order:production_orders(order_no)')
        .or(`bundle_no.eq.${cleanedCode},qr_code.eq.${cleanedCode}`)
        .single();

      if (bndErr || !bundle) {
        return NextResponse.json({ error: `Bundle "${cleanedCode}" not found` }, { status: 404 });
      }

      // Lookup target operation
      let targetOpId = operation_id || bundle.current_operation_id;
      let targetOp: any = null;

      if (targetOpId) {
        const { data: opData } = await supabase
          .from('erp_production_operations')
          .select('*')
          .eq('id', targetOpId)
          .single();
        targetOp = opData;
      }

      if (!targetOp) {
        // Fallback to first active operation
        const { data: opData } = await supabase
          .from('erp_production_operations')
          .select('*')
          .eq('is_active', true)
          .order('sequence_order', { ascending: true })
          .limit(1)
          .single();
        targetOp = opData;
      }

      if (!targetOp) {
        return NextResponse.json({ error: 'No active production operations found' }, { status: 400 });
      }

      const effectivePassQty = Number(pass_qty ?? bundle.piece_qty);
      const effectiveDefectQty = Number(defect_qty || 0);
      const effectiveStation = station_name || targetOp.default_station || 'Stitching Station';

      // 1. Record Scan Log
      const { data: scanRecord, error: scanErr } = await supabase
        .from('erp_bundle_scans')
        .insert({
          bundle_id: bundle.id,
          operation_id: targetOp.id,
          station_name: effectiveStation,
          scanned_by_karigar_id: scanned_by_karigar_id || null,
          karigar_name: karigar_name || null,
          machine_id: machine_id || null,
          pass_qty: effectivePassQty,
          defect_qty: effectiveDefectQty,
          defect_reason: effectiveDefectQty > 0 ? defect_reason || 'Alteration required' : null,
          notes: notes || null,
        })
        .select('*')
        .single();

      if (scanErr) throw scanErr;

      // 2. Determine Next Operation in Sequence
      const { data: nextOps } = await supabase
        .from('erp_production_operations')
        .select('*')
        .eq('is_active', true)
        .gt('sequence_order', targetOp.sequence_order)
        .order('sequence_order', { ascending: true })
        .limit(1);

      const nextOp = nextOps && nextOps.length > 0 ? nextOps[0] : null;
      const completedCount = (bundle.completed_operations_count || 0) + 1;
      const isFinished = !nextOp || completedCount >= (bundle.total_operations_count || 10);

      const nextStatus = effectiveDefectQty > 0 ? 'hold_defect' : isFinished ? 'completed' : 'in_progress';
      const nextStation = isFinished ? 'Finishing & Packing Completed' : nextOp ? nextOp.default_station : 'Next Station';

      // 3. Update Bundle
      const { data: updatedBundle, error: updErr } = await supabase
        .from('erp_production_bundles')
        .update({
          current_operation_id: nextOp ? nextOp.id : targetOp.id,
          current_station: nextStation,
          status: nextStatus,
          completed_operations_count: completedCount,
          started_at: bundle.started_at || new Date().toISOString(),
          completed_at: isFinished ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', bundle.id)
        .select('*, operation:erp_production_operations(*)')
        .single();

      if (updErr) throw updErr;

      // Sync completed bundle piece count with parent production_orders.completed_qty
      if (isFinished && bundle.production_order_id) {
        const [{ data: doneBundles }, { data: parentPo }] = await Promise.all([
          supabase
            .from('erp_production_bundles')
            .select('piece_qty')
            .eq('production_order_id', bundle.production_order_id)
            .eq('status', 'completed'),
          supabase
            .from('production_orders')
            .select('completed_qty')
            .eq('id', bundle.production_order_id)
            .maybeSingle(),
        ]);

        const bundleCompletedTotal = (doneBundles || []).reduce(
          (sum: number, b: any) => sum + (Number(b.piece_qty) || 0),
          0
        );
        const nextCompleted = Math.max(Number(parentPo?.completed_qty || 0), bundleCompletedTotal);
        if (nextCompleted > Number(parentPo?.completed_qty || 0)) {
          await supabase
            .from('production_orders')
            .update({ completed_qty: nextCompleted, updated_at: new Date().toISOString() })
            .eq('id', bundle.production_order_id);
        }
      }

      return NextResponse.json({
        success: true,
        message: isFinished
          ? `Bundle ${bundle.bundle_no} has completed all assembly operations!`
          : `Station scan saved! Handed over to: ${nextStation}`,
        scan: scanRecord,
        bundle: updatedBundle,
        completedAll: isFinished,
      });
    }

    // -------------------------------------------------------------
    // ACTION 3: Quick Status Change (e.g. Defect Release / Manual Override)
    // -------------------------------------------------------------
    if (action === 'update_status') {
      const { bundle_id, status: newStatus, current_station } = body;
      if (!bundle_id || !newStatus) {
        return NextResponse.json({ error: 'bundle_id and status are required' }, { status: 400 });
      }

      const updatePayload: any = {
        status: newStatus,
        updated_at: new Date().toISOString(),
      };
      if (current_station) updatePayload.current_station = current_station;

      const { data: updated, error } = await supabase
        .from('erp_production_bundles')
        .update(updatePayload)
        .eq('id', bundle_id)
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, bundle: updated });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin Bundles POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_bundles');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();
    const { id, ...updates } = body;
    if (!id) return NextResponse.json({ error: 'Bundle ID required' }, { status: 400 });

    delete updates.created_at;
    updates.updated_at = new Date().toISOString();

    const { data, error } = await supabase
      .from('erp_production_bundles')
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, bundle: data });
  } catch (err: any) {
    console.error('[Admin Bundles PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_bundles');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Bundle ID required' }, { status: 400 });

    const { error } = await supabase.from('erp_production_bundles').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Bundle deleted' });
  } catch (err: any) {
    console.error('[Admin Bundles DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
