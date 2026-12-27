import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { deleteRowsWithCascade } from '@/lib/cascade-delete';
import { verifyApiPermission } from '@/lib/admin-auth';
import { pushRecordToProductionTrackerSheet } from '@/lib/google-sheets-sync';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_raw_materials');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type');

    let query = supabase
      .from('raw_materials')
      .select('*')
      .order('created_at', { ascending: false });

    if (type && type !== 'all') {
      query = query.eq('type', type);
    }

    const { data: materials, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, materials: materials || [] });
  } catch (err: any) {
    console.error('[Admin Raw Materials GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_raw_materials');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const body = await request.json();
    const {
      name,
      type,
      unit,
      stock_qty = 0,
      reorder_level = 10,
      unit_price = 0,
      batch_lot_no,
      gsm,
      shade,
    } = body;

    if (!name || !type || !unit) {
      return NextResponse.json({ error: 'Name, type, and unit are required' }, { status: 400 });
    }

    const gsmValue = gsm !== undefined && gsm !== null && gsm !== '' ? Number(gsm) : null;

    const { data: material, error } = (await (supabase.from('raw_materials') as any)
      .insert({
        name: String(name).trim(),
        type,
        unit,
        stock_qty: Number(stock_qty || 0),
        reorder_level: Number(reorder_level || 0),
        unit_price: Number(unit_price || 0),
        batch_lot_no: batch_lot_no ? String(batch_lot_no).trim() : null,
        gsm: Number.isFinite(gsmValue) ? gsmValue : null,
        shade: shade ? String(shade).trim() : null,
      })
      .select('*')
      .single()) as any;

    if (error) throw error;

    if (Number(stock_qty) > 0) {
      await (supabase.from('stock_ledger') as any).insert({
        item_type: 'raw_material',
        item_id: material.id,
        change: Number(stock_qty),
        reason: 'initial_stock_onboarding',
      });
    }

    void pushRecordToProductionTrackerSheet({
      entity: 'raw_material',
      recordId: material.id,
      rowKey: material.name,
      fields: {
        name: material.name,
        type: material.type,
        unit: material.unit,
        stock_qty: material.stock_qty,
        unit_price: material.unit_price,
        reorder_level: material.reorder_level,
        shade: material.shade,
        batch_lot_no: material.batch_lot_no,
      },
    });

    return NextResponse.json({ success: true, material });
  } catch (err: any) {
    console.error('[Admin Raw Materials POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_raw_materials');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const body = await request.json();
    const {
      id,
      name,
      type,
      unit,
      stock_qty,
      reorder_level,
      unit_price,
      batch_lot_no,
      gsm,
      shade,
      adjust_change,
      adjust_reason,
    } = body;

    if (!id) {
      return NextResponse.json({ error: 'Material ID is required' }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = (await supabase
      .from('raw_materials')
      .select('*')
      .eq('id', id)
      .single()) as any;

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Material not found' }, { status: 404 });
    }

    let nextStock = existing.stock_qty;

    if (adjust_change !== undefined && adjust_change !== null) {
      const changeNum = Number(adjust_change);
      nextStock = Math.max(0, Number(existing.stock_qty) + changeNum);

      await (supabase.from('stock_ledger') as any).insert({
        item_type: 'raw_material',
        item_id: id,
        change: changeNum,
        reason: adjust_reason || 'manual_stock_adjustment',
      });
    } else if (stock_qty !== undefined) {
      nextStock = Number(stock_qty);
    }

    const updatePayload: any = {
      updated_at: new Date().toISOString(),
      stock_qty: nextStock,
    };

    if (name) updatePayload.name = String(name).trim();
    if (type) updatePayload.type = type;
    if (unit) updatePayload.unit = unit;
    if (reorder_level !== undefined) updatePayload.reorder_level = Number(reorder_level);
    if (unit_price !== undefined) updatePayload.unit_price = Number(unit_price);
    if (batch_lot_no !== undefined) {
      updatePayload.batch_lot_no = batch_lot_no ? String(batch_lot_no).trim() : null;
    }
    if (shade !== undefined) {
      updatePayload.shade = shade ? String(shade).trim() : null;
    }
    if (gsm !== undefined) {
      const g = gsm !== null && gsm !== '' ? Number(gsm) : null;
      updatePayload.gsm = Number.isFinite(g) ? g : null;
    }

    const { data: updated, error: updateErr } = (await (supabase.from('raw_materials') as any)
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single()) as any;

    if (updateErr) throw updateErr;

    void pushRecordToProductionTrackerSheet({
      entity: 'raw_material',
      recordId: updated.id,
      rowKey: updated.name,
      fields: {
        name: updated.name,
        type: updated.type,
        unit: updated.unit,
        stock_qty: updated.stock_qty,
        unit_price: updated.unit_price,
        reorder_level: updated.reorder_level,
        shade: updated.shade,
        batch_lot_no: updated.batch_lot_no,
      },
    });

    return NextResponse.json({ success: true, material: updated });
  } catch (err: any) {
    console.error('[Admin Raw Materials PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_raw_materials');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const adminDb = createAdminClient() as any;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Material ID is required' }, { status: 400 });
    }

    await deleteRowsWithCascade(adminDb, 'raw_materials', [id]);

    return NextResponse.json({ success: true, message: 'Material deleted' });
  } catch (err: any) {
    console.error('[Admin Raw Materials DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
