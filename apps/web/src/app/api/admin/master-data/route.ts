import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin } from '@/lib/rbac';
import {
  ALLOWED_MASTER_TABLES,
  MASTER_DATA_TABLES,
} from '@/lib/master-data-registry';
import { deleteRowsWithCascade } from '@/lib/cascade-delete';

export const dynamic = 'force-dynamic';

async function requireSoleSuperAdmin() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, status: 401 as const, error: 'Unauthorized' };
  }
  if (!isPrimarySuperAdmin(user)) {
    return {
      ok: false as const,
      status: 403 as const,
      error: 'Forbidden: Strictly restricted to Primary Super Admin',
    };
  }
  return { ok: true as const, user };
}

export async function GET(request: NextRequest) {
  try {
    const guard = await requireSoleSuperAdmin();
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }

    const adminDb = createAdminClient() as any;
    const { searchParams } = new URL(request.url);

    // 1. Return live row counts across all registered modules
    if (searchParams.get('summary') === 'true') {
      const counts: Record<string, number | null> = {};
      const CHUNK = 10;
      for (let i = 0; i < MASTER_DATA_TABLES.length; i += CHUNK) {
        const slice = MASTER_DATA_TABLES.slice(i, i + CHUNK);
        const results = await Promise.all(
          slice.map(async (meta) => {
            try {
              const { count, error } = await adminDb
                .from(meta.table)
                .select('*', { count: 'exact', head: true });
              return { table: meta.table, count: error ? null : (count ?? 0) };
            } catch {
              return { table: meta.table, count: null };
            }
          })
        );
        for (const r of results) {
          counts[r.table] = r.count;
        }
      }
      return NextResponse.json({ success: true, counts });
    }

    // 2. Fetch records for a selected table
    const table = String(searchParams.get('table') || 'erp_marketplace_orders').trim();
    if (!ALLOWED_MASTER_TABLES.has(table)) {
      return NextResponse.json({ error: 'Table is not allowed or protected' }, { status: 400 });
    }

    const limit = Math.min(200, Math.max(10, Number(searchParams.get('limit') || 100)));
    let { data, error } = await adminDb
      .from(table)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    // Fallback ordering if table has no created_at column
    if (error && (error.code === '42703' || String(error.message || '').includes('created_at'))) {
      const retry = await adminDb.from(table).select('*').limit(limit);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      return NextResponse.json({ error: error.message || 'Query failed' }, { status: 400 });
    }

    return NextResponse.json({ success: true, table, rows: data || [] });
  } catch (err: any) {
    console.error('[Master Data GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireSoleSuperAdmin();
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }

    const adminDb = createAdminClient() as any;
    const body = await request.json();

    // Special Action: Bulk Clear Selected Tables (with typed confirmation)
    if (body.action === 'bulk_clear_tables') {
      const tables: string[] = Array.isArray(body.tables) ? body.tables : [];
      const confirmToken = String(body.confirm || '').trim();
      if (confirmToken !== 'CLEAR') {
        return NextResponse.json(
          { error: 'Typed confirmation "CLEAR" is required' },
          { status: 400 }
        );
      }

      const validTables = tables.filter((t) => ALLOWED_MASTER_TABLES.has(t));
      if (validTables.length === 0) {
        return NextResponse.json({ error: 'No valid tables selected' }, { status: 400 });
      }

      const cleared: Array<{ table: string; status: string; error?: string }> = [];
      for (const tbl of validTables) {
        try {
          await deleteRowsWithCascade(adminDb, tbl, null);
          cleared.push({ table: tbl, status: 'cleared' });
        } catch (e: any) {
          cleared.push({ table: tbl, status: 'error', error: e?.message || 'Error' });
        }
      }

      const failed = cleared.filter((c) => c.status === 'error');
      return NextResponse.json({
        success: failed.length === 0,
        cleared,
        failed_count: failed.length,
        message:
          failed.length === 0
            ? `Cleared ${cleared.length} module table(s) cleanly.`
            : `Cleared ${cleared.length - failed.length} table(s); ${failed.length} failed: ${failed
                .map((f) => `${f.table} (${f.error})`)
                .join(', ')}`,
      });
    }

    // Standard Create Record
    const table = String(body.table || '').trim();
    const record = body.record;
    if (!ALLOWED_MASTER_TABLES.has(table)) {
      return NextResponse.json({ error: 'Table is not allowed or protected' }, { status: 400 });
    }
    if (!record || typeof record !== 'object') {
      return NextResponse.json({ error: 'Valid record object required' }, { status: 400 });
    }

    const cleanRecord = { ...record };
    if (!cleanRecord.id) delete cleanRecord.id;
    delete cleanRecord.created_at;

    const { data, error } = await adminDb.from(table).insert(cleanRecord).select().single();
    if (error) throw error;

    return NextResponse.json({ success: true, record: data });
  } catch (err: any) {
    console.error('[Master Data POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to create record' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const guard = await requireSoleSuperAdmin();
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }

    const adminDb = createAdminClient() as any;
    const body = await request.json();
    const table = String(body.table || '').trim();
    const id = String(body.id || '').trim();
    const updates = body.updates;

    if (!ALLOWED_MASTER_TABLES.has(table)) {
      return NextResponse.json({ error: 'Table is not allowed or protected' }, { status: 400 });
    }
    if (!id || !updates || typeof updates !== 'object') {
      return NextResponse.json({ error: 'Record ID and updates object required' }, { status: 400 });
    }

    const cleanUpdates = { ...updates };
    delete cleanUpdates.id;
    delete cleanUpdates.created_at;

    const { data, error } = await adminDb
      .from(table)
      .update(cleanUpdates)
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, record: data });
  } catch (err: any) {
    console.error('[Master Data PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to update record' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const guard = await requireSoleSuperAdmin();
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }

    const adminDb = createAdminClient() as any;
    const { searchParams } = new URL(request.url);
    const table = String(searchParams.get('table') || '').trim();

    if (!ALLOWED_MASTER_TABLES.has(table)) {
      return NextResponse.json({ error: 'Table is not allowed or protected' }, { status: 400 });
    }

    const idsParam = searchParams.get('ids');
    const id = searchParams.get('id');

    if (idsParam) {
      const idList = idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (idList.length === 0) {
        return NextResponse.json({ error: 'No IDs provided' }, { status: 400 });
      }
      await deleteRowsWithCascade(adminDb, table, idList);
      return NextResponse.json({ success: true, deleted_count: idList.length });
    }

    if (!id) {
      return NextResponse.json({ error: 'Record ID or IDs required' }, { status: 400 });
    }

    await deleteRowsWithCascade(adminDb, table, [id]);
    return NextResponse.json({ success: true, message: 'Record deleted' });
  } catch (err: any) {
    console.error('[Master Data DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to delete record' }, { status: 500 });
  }
}
