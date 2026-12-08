import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin } from '@/lib/rbac';
import { runMasterCatalogSync } from '@/lib/master-catalog-sync';
import { logUserActivity } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !isPrimarySuperAdmin(user)) {
      return NextResponse.json(
        { error: 'Forbidden: Strictly restricted to Primary Super Admin' },
        { status: user ? 403 : 401 }
      );
    }

    let cleanReset = false;
    try {
      const body = await request.json();
      cleanReset = Boolean(body?.cleanReset);
    } catch {
      cleanReset = false;
    }

    const adminDb = createAdminClient() as any;
    const summary = await runMasterCatalogSync(adminDb, { cleanReset });

    await logUserActivity({
      user,
      entityType: 'master_catalog_sync',
      entityId: cleanReset ? 'clean_reset_and_rebuild' : '18_fabrics_89_lots',
      action: cleanReset ? 'master_catalog_clean_reset' : 'master_catalog_synced',
      description: `${cleanReset ? 'Clean Reset & Rebuild' : 'Synced'} 18 fabrics & 89 lots (Ready Stock: ${summary.ready_stock_pcs} pcs, BOMs: ${summary.boms_linked}, Production: ${summary.production_orders_synced})`,
    });

    return NextResponse.json({
      success: true,
      summary,
      message: `${cleanReset ? 'Clean Reset & Rebuild complete: ' : 'Synced '}${summary.fabrics_synced} fabrics, ${summary.products_created + summary.products_updated} lots (${summary.ready_stock_pcs} ready pcs), ${summary.boms_linked} BOMs & ${summary.production_orders_synced} production batches!`,
    });
  } catch (err: any) {
    console.error('[Sync Master Catalog Error]:', err);
    return NextResponse.json({ error: err?.message || 'Master catalog sync failed' }, { status: 500 });
  }
}
