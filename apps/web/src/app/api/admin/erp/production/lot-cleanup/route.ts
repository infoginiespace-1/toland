import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { logUserActivity } from '@/lib/activity-logger';
import {
  BatchCleanupDecision,
  evaluateBatchForCleanup,
} from '@/lib/lot-classification';

export const dynamic = 'force-dynamic';

async function runAudit(
  adminDb: any,
  opts: { minLot: number; maxLot: number; onlyRange: boolean }
) {
  const [{ data: orders, error: ordErr }, { data: challans }, { data: qcs }] =
    await Promise.all([
      adminDb
        .from('production_orders')
        .select(
          `
          id,
          order_no,
          batch_no,
          status,
          planned_qty,
          completed_qty,
          created_at,
          product:products (id, name, slug),
          stages:production_stages (stage, qty_in, qty_out, wastage, assigned_to, started_at, ended_at)
        `
        )
        .order('created_at', { ascending: false }),
      adminDb
        .from('erp_job_work_challans')
        .select('production_order_id')
        .not('production_order_id', 'is', null),
      adminDb
        .from('erp_qc_inspections')
        .select('production_order_id')
        .not('production_order_id', 'is', null),
    ]);

  if (ordErr) throw ordErr;

  const linkedOrderIds = new Set<string>();
  for (const c of challans || []) {
    if (c?.production_order_id) linkedOrderIds.add(String(c.production_order_id));
  }
  for (const q of qcs || []) {
    if (q?.production_order_id) linkedOrderIds.add(String(q.production_order_id));
  }

  const decisions: BatchCleanupDecision[] = (orders || []).map((o: any) =>
    evaluateBatchForCleanup(
      {
        id: o.id,
        order_no: o.order_no,
        batch_no: o.batch_no,
        status: o.status,
        planned_qty: o.planned_qty,
        completed_qty: o.completed_qty,
        product_name: o.product?.name || 'Unnamed Lot',
        stages: o.stages || [],
      },
      {
        minLot: opts.minLot,
        maxLot: opts.maxLot,
        onlyRange: opts.onlyRange,
        linkedOrderIds,
      }
    )
  );

  const keep = decisions.filter((d) => d.action === 'keep');
  const remove = decisions.filter((d) => d.action === 'remove');

  const byCategory: Record<string, { keep: number; remove: number }> = {};
  for (const d of decisions) {
    const k = d.category.label;
    if (!byCategory[k]) byCategory[k] = { keep: 0, remove: 0 };
    byCategory[k][d.action]++;
  }

  return {
    total: decisions.length,
    keepCount: keep.length,
    removeCount: remove.length,
    byCategory,
    keep,
    remove,
  };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_production');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const { searchParams } = new URL(request.url);
    const minLot = Math.max(1, Number(searchParams.get('minLot') || 1));
    const maxLot = Math.max(minLot, Number(searchParams.get('maxLot') || 79));
    const onlyRange = searchParams.get('onlyRange') !== 'false';

    const adminDb = createAdminClient() as any;
    const audit = await runAudit(adminDb, { minLot, maxLot, onlyRange });

    return NextResponse.json({ success: true, ...audit });
  } catch (err: any) {
    console.error('[Lot Cleanup Audit GET Error]:', err);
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

    const body = await request.json().catch(() => ({}));
    const minLot = Math.max(1, Number(body.minLot || 1));
    const maxLot = Math.max(minLot, Number(body.maxLot || 79));
    const onlyRange = body.onlyRange !== false;
    const requestedIds: string[] | null = Array.isArray(body.batchIds)
      ? body.batchIds.map((x: unknown) => String(x))
      : null;

    const adminDb = createAdminClient() as any;
    const audit = await runAudit(adminDb, { minLot, maxLot, onlyRange });

    const targetBatches = requestedIds
      ? audit.remove.filter((d) => requestedIds.includes(d.id))
      : audit.remove;

    const targetIds = targetBatches.map((d) => d.id);

    if (targetIds.length === 0) {
      return NextResponse.json({
        success: true,
        removedCount: 0,
        keptCount: audit.keepCount,
        message: 'No inactive/unrecorded batches found to remove.',
      });
    }

    // 1. Stock-Ledger Safety: detach ref_id so NO stock_ledger or product_variants rows are deleted
    await adminDb
      .from('stock_ledger')
      .update({ ref_id: null })
      .in('ref_id', targetIds);

    // 2. Remove empty production_stages for these batches
    await adminDb
      .from('production_stages')
      .delete()
      .in('production_order_id', targetIds);

    // 3. Remove inactive production_orders
    const { error: delErr } = await adminDb
      .from('production_orders')
      .delete()
      .in('id', targetIds);

    if (delErr) throw delErr;

    await logUserActivity({
      user: auth.user,
      entityType: 'production_order',
      action: 'lot_batch_cleanup',
      description: `Cleaned ${targetIds.length} inactive batches (Lot ${minLot}-${maxLot}); kept ${audit.keepCount} active batches. Stock ledger preserved.`,
    });

    revalidatePath('/admin/erp/production');
    revalidatePath('/admin/erp/stock-ledger');

    return NextResponse.json({
      success: true,
      removedCount: targetIds.length,
      keptCount: audit.keepCount,
      removedBatches: targetBatches.map((b) => ({
        id: b.id,
        batchLabel: b.batchLabel,
        productName: b.productName,
        category: b.category.label,
      })),
      message: `${targetIds.length} inactive batches removed from Production (Stock Ledger 100% safe).`,
    });
  } catch (err: any) {
    console.error('[Lot Cleanup POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
