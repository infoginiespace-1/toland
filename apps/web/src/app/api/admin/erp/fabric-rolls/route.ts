import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { adjustRawMaterialStock } from '@/lib/stock-helper';
import { logUserActivity } from '@/lib/activity-logger';

export const dynamic = 'force-dynamic';

const LEGACY_STATUS_MAP: Record<string, string> = {
  in_stock: 'available',
  on_cutting_table: 'in_cutting',
  rejected: 'damaged',
};

const NORMALIZE_STATUS_MAP: Record<string, string> = {
  available: 'in_stock',
  in_cutting: 'on_cutting_table',
  damaged: 'rejected',
};

function normalizeRoll(row: any) {
  if (!row) return row;
  return {
    ...row,
    status: NORMALIZE_STATUS_MAP[row.status] || row.status,
  };
}

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_fabric_rolls', 'erp_raw_materials']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createAdminClient() as any;

    const [{ data: rolls, error: rErr }, { data: rawMaterials, error: mErr }] = await Promise.all([
      supabase
        .from('erp_fabric_rolls')
        .select(`
          *,
          raw_material:raw_materials(id, name, type, unit, stock_qty)
        `)
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('raw_materials')
        .select('id, name, type, unit, stock_qty')
        .eq('type', 'fabric')
        .order('name', { ascending: true }),
    ]);

    if (rErr) throw rErr;
    if (mErr) throw mErr;

    return NextResponse.json({
      success: true,
      rolls: (rolls || []).map(normalizeRoll),
      rawMaterials: rawMaterials || [],
    });
  } catch (err: any) {
    console.error('[Admin ERP Fabric Rolls GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_fabric_rolls', 'erp_raw_materials']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createAdminClient() as any;
    const body = await request.json();

    // 1. Create a single Fabric Roll
    if (body.action === 'create_roll') {
      const {
        roll_no,
        raw_material_id,
        mill_name,
        lot_no,
        shade,
        initial_meters,
        shrinkage_length_percent = 0,
        shrinkage_width_percent = 0,
        gsm = 380,
        width_inches = 58,
      } = body;

      if (!mill_name || !lot_no || !shade || !initial_meters) {
        return NextResponse.json(
          { error: 'Mill name, Lot no, Shade and Initial meters are required' },
          { status: 400 }
        );
      }

      const cleanRollNo =
        roll_no ||
        `ROL-${mill_name.slice(0, 3).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
      const meters = Number(initial_meters) || 0;

      const singlePayload = {
        roll_no: cleanRollNo,
        raw_material_id: raw_material_id || null,
        mill_name,
        lot_no,
        shade,
        initial_meters: meters,
        current_meters: meters,
        shrinkage_length_percent: Number(shrinkage_length_percent) || 0,
        shrinkage_width_percent: Number(shrinkage_width_percent) || 0,
        gsm: Number(gsm) || 380,
        width_inches: Number(width_inches) || 58,
        status: 'in_stock',
      };

      let { data, error } = await supabase
        .from('erp_fabric_rolls')
        .insert(singlePayload)
        .select(`*, raw_material:raw_materials(id, name, type)`)
        .single();

      if (error && String(error.message || '').includes('erp_fabric_rolls_status_check')) {
        const retry = await supabase
          .from('erp_fabric_rolls')
          .insert({ ...singlePayload, status: 'available' })
          .select(`*, raw_material:raw_materials(id, name, type)`)
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;
      return NextResponse.json({ success: true, roll: normalizeRoll(data) });
    }

    // 2. Bulk Add Rolls for a Mill Lot
    if (body.action === 'bulk_add_lot') {
      const {
        raw_material_id,
        mill_name,
        lot_no,
        shade,
        rolls_count = 5,
        avg_meters_per_roll = 100,
        shrinkage_length_percent = 0,
        shrinkage_width_percent = 0,
        gsm = 380,
        width_inches = 58,
      } = body;

      if (!mill_name || !lot_no || !shade) {
        return NextResponse.json({ error: 'Mill, Lot and Shade required' }, { status: 400 });
      }

      const count = Math.min(20, Math.max(1, Number(rolls_count) || 1));
      const millCode = mill_name.slice(0, 3).toUpperCase();
      const newRolls = [];

      for (let i = 1; i <= count; i++) {
        const rollSuffix = Math.floor(1000 + Math.random() * 9000);
        const rNo = `ROL-${millCode}-${lot_no}-${i}-${rollSuffix}`;
        const meters = Number(avg_meters_per_roll) || 100;
        newRolls.push({
          roll_no: rNo,
          raw_material_id: raw_material_id || null,
          mill_name,
          lot_no,
          shade,
          initial_meters: meters,
          current_meters: meters,
          shrinkage_length_percent: Number(shrinkage_length_percent) || 0,
          shrinkage_width_percent: Number(shrinkage_width_percent) || 0,
          gsm: Number(gsm) || 380,
          width_inches: Number(width_inches) || 58,
          status: 'in_stock',
        });
      }

      let { data, error } = await supabase
        .from('erp_fabric_rolls')
        .insert(newRolls)
        .select(`*, raw_material:raw_materials(id, name, type)`);

      if (error && String(error.message || '').includes('erp_fabric_rolls_status_check')) {
        const legacyRolls = newRolls.map((r) => ({
          ...r,
          status: LEGACY_STATUS_MAP[r.status] || 'available',
        }));
        const retry = await supabase
          .from('erp_fabric_rolls')
          .insert(legacyRolls)
          .select(`*, raw_material:raw_materials(id, name, type)`);
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;
      await logUserActivity({
        user: auth.user,
        entityType: 'fabric_roll',
        entityId: data?.[0]?.id || null,
        action: 'fabric_rolls_added',
        description: `Added ${newRolls.length} fabric roll(s) from ${mill_name} (Lot: ${lot_no}, Shade: ${shade})`,
      });
      return NextResponse.json({ success: true, rolls: (data || []).map(normalizeRoll) });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Fabric Rolls POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_fabric_rolls', 'erp_raw_materials']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createAdminClient() as any;
    const body = await request.json();

    // 1. Update Roll Status or Meters
    if (body.action === 'update_roll') {
      const { id, status, current_meters, shrinkage_length_percent, shrinkage_width_percent } = body;
      if (!id) return NextResponse.json({ error: 'Roll ID is required' }, { status: 400 });

      const { data: existingRoll } = await supabase
        .from('erp_fabric_rolls')
        .select('id, raw_material_id, current_meters')
        .eq('id', id)
        .maybeSingle();

      const updates: any = {};
      if (status) updates.status = status;
      if (current_meters !== undefined) {
        updates.current_meters = Math.max(0, Number(current_meters));
        if (updates.current_meters === 0) updates.status = 'consumed';
      }
      if (shrinkage_length_percent !== undefined) {
        updates.shrinkage_length_percent = Number(shrinkage_length_percent);
      }
      if (shrinkage_width_percent !== undefined) {
        updates.shrinkage_width_percent = Number(shrinkage_width_percent);
      }

      let { data, error } = await supabase
        .from('erp_fabric_rolls')
        .update(updates)
        .eq('id', id)
        .select(`*, raw_material:raw_materials(id, name, type)`)
        .single();

      if (error && updates.status && String(error.message || '').includes('erp_fabric_rolls_status_check')) {
        const retry = await supabase
          .from('erp_fabric_rolls')
          .update({
            ...updates,
            status: LEGACY_STATUS_MAP[updates.status] || updates.status,
          })
          .eq('id', id)
          .select(`*, raw_material:raw_materials(id, name, type)`)
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      // Sync roll meter delta with linked raw_materials stock_qty & stock_ledger
      if (current_meters !== undefined && existingRoll?.raw_material_id) {
        const prevMeters = Number(existingRoll.current_meters || 0);
        const deltaMeters = Math.round((updates.current_meters - prevMeters) * 1000) / 1000;
        if (deltaMeters !== 0) {
          await adjustRawMaterialStock(supabase, {
            rawMaterialId: existingRoll.raw_material_id,
            delta: deltaMeters,
            reason: 'fabric_roll_adjust',
            refId: id,
          });
        }
      }

      return NextResponse.json({ success: true, roll: normalizeRoll(data) });
    }

    // 2. Batch Update Shrinkage for an entire Lot
    if (body.action === 'update_lot_shrinkage') {
      const { lot_no, shrinkage_length_percent, shrinkage_width_percent } = body;
      if (!lot_no) return NextResponse.json({ error: 'Lot No is required' }, { status: 400 });

      const { data, error } = await supabase
        .from('erp_fabric_rolls')
        .update({
          shrinkage_length_percent: Number(shrinkage_length_percent) || 0,
          shrinkage_width_percent: Number(shrinkage_width_percent) || 0,
        })
        .eq('lot_no', lot_no)
        .select();

      if (error) throw error;
      return NextResponse.json({ success: true, updatedCount: data?.length || 0 });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Fabric Rolls PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_fabric_rolls', 'erp_raw_materials']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createAdminClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Roll ID required' }, { status: 400 });

    const { error } = await supabase.from('erp_fabric_rolls').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Fabric roll deleted' });
  } catch (err: any) {
    console.error('[Admin ERP Fabric Rolls DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
