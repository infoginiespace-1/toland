import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

interface FabricImportRow {
  code: string;
  name: string;
  composition?: string;
  fabric_type?: string;
  gsm?: number;
  width_inches?: number;
  in_stock_meters?: number;
  status?: string;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission([
      'erp_raw_materials',
      'erp_fabric_rolls',
      'erp_overview',
    ]);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawFabrics: FabricImportRow[] = Array.isArray(body.fabrics) ? body.fabrics : [];
    const syncRolls = body.sync_rolls !== false;
    const includeInactive = body.include_inactive !== false;

    if (rawFabrics.length === 0) {
      return NextResponse.json({ error: 'No fabric rows provided to import' }, { status: 400 });
    }

    const eligible = rawFabrics.filter((f) => {
      const name = String(f.name || '').trim();
      if (!name) return false;
      const isInactive = String(f.status || '').trim().toLowerCase() === 'inactive';
      if (!includeInactive && isInactive) return false;
      return true;
    });

    if (eligible.length === 0) {
      return NextResponse.json({ error: 'No valid fabric rows after filters' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;

    const { data: existingMaterials } = await adminDb
      .from('raw_materials')
      .select('id, name, batch_lot_no');

    const matByCode = new Map<string, string>();
    const matByName = new Map<string, string>();
    for (const m of existingMaterials || []) {
      const mName = String(m.name || '').trim();
      if (m.batch_lot_no) matByCode.set(String(m.batch_lot_no).trim().toUpperCase(), m.id);
      matByName.set(mName.toLowerCase(), m.id);
      const codeMatch = mName.match(/^(FAB-\d+)/i);
      if (codeMatch?.[1]) matByCode.set(codeMatch[1].toUpperCase(), m.id);
    }

    let materialsInserted = 0;
    let materialsUpdated = 0;
    const materialIdByCode = new Map<string, string>();

    for (let i = 0; i < eligible.length; i++) {
      const f = eligible[i];
      const code = String(f.code || `FAB-${String(i + 1).padStart(3, '0')}`).trim().toUpperCase();
      const rawName = String(f.name).trim();
      const displayName = rawName.toUpperCase().startsWith(code) ? rawName : `${code} — ${rawName}`;
      const stockMeters = Math.max(0, Number(f.in_stock_meters || 0));
      const gsmVal = Number(f.gsm || 0) > 0 ? Number(f.gsm) : null;
      const shadeSummary = [f.composition, f.fabric_type]
        .map((x) => String(x || '').trim())
        .filter((x) => x && x !== '—' && x !== '-')
        .join(' / ') || null;

      const existingId =
        matByCode.get(code) ||
        matByName.get(displayName.toLowerCase()) ||
        matByName.get(rawName.toLowerCase());

      if (existingId) {
        const { error: updErr } = await adminDb
          .from('raw_materials')
          .update({
            name: displayName,
            type: 'fabric',
            unit: 'meters',
            stock_qty: stockMeters,
            batch_lot_no: code,
            ...(gsmVal ? { gsm: gsmVal } : {}),
            ...(shadeSummary ? { shade: shadeSummary } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingId);
        if (updErr) {
          throw new Error(`Raw material update failed (${code}): ${updErr.message}`);
        }
        materialsUpdated += 1;
        materialIdByCode.set(code, existingId);
      } else {
        const { data: inserted, error: insErr } = await adminDb
          .from('raw_materials')
          .insert({
            name: displayName,
            type: 'fabric',
            unit: 'meters',
            stock_qty: stockMeters,
            reorder_level: 50,
            unit_price: 0,
            batch_lot_no: code,
            ...(gsmVal ? { gsm: gsmVal } : {}),
            ...(shadeSummary ? { shade: shadeSummary } : {}),
          })
          .select('id')
          .single();
        if (insErr) {
          throw new Error(`Raw material insert failed (${code}): ${insErr.message}`);
        }
        materialsInserted += 1;
        if (inserted?.id) materialIdByCode.set(code, inserted.id);
      }
    }

    // Optional Sync to Fabric Rolls for rows with in_stock_meters > 0
    let rollsInserted = 0;
    if (syncRolls) {
      const stockRows = eligible.filter((f) => Number(f.in_stock_meters || 0) > 0);
      if (stockRows.length > 0) {
        const rollNos = stockRows.map((f, idx) =>
          String(f.code || `FAB-${idx + 1}`).trim().toUpperCase()
        );
        const { data: existingRolls } = await adminDb
          .from('erp_fabric_rolls')
          .select('roll_no')
          .in('roll_no', rollNos);
        const existingRollSet = new Set((existingRolls || []).map((r: any) => String(r.roll_no).toUpperCase()));

        const rollsToInsert: any[] = [];
        for (let i = 0; i < stockRows.length; i++) {
          const f = stockRows[i];
          const code = String(f.code || `FAB-${i + 1}`).trim().toUpperCase();
          if (existingRollSet.has(code)) continue;

          const meters = Number(f.in_stock_meters || 0);
          rollsToInsert.push({
            roll_no: code,
            raw_material_id: materialIdByCode.get(code) || null,
            mill_name: String(f.name).trim(),
            lot_no: code,
            shade: String(f.fabric_type || f.composition || 'Standard').trim() || 'Standard',
            initial_meters: meters,
            current_meters: meters,
            gsm: Number(f.gsm || 0) > 0 ? Number(f.gsm) : 380,
            width_inches: Number(f.width_inches || 0) > 0 ? Number(f.width_inches) : 58,
          });
        }

        if (rollsToInsert.length > 0) {
          // Try DB default status first, then safe fallback statuses if check constraint rejects
          const statusCandidates: Array<string | undefined> = [
            undefined,
            'available',
            'active',
            'in_stock',
          ];
          let rollErrMsg = '';
          for (const st of statusCandidates) {
            const payload = st
              ? rollsToInsert.map((r) => ({ ...r, status: st }))
              : rollsToInsert;
            const { error: rollErr } = await adminDb
              .from('erp_fabric_rolls')
              .insert(payload);
            if (!rollErr) {
              rollsInserted = rollsToInsert.length;
              rollErrMsg = '';
              break;
            }
            rollErrMsg = rollErr.message;
          }
          if (rollErrMsg) {
            console.warn('[Fabrics Import] Fabric rolls sync skipped:', rollErrMsg);
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      materials_inserted: materialsInserted,
      materials_updated: materialsUpdated,
      rolls_inserted: rollsInserted,
    });
  } catch (err: any) {
    console.error('[Fabrics Import Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to import fabrics' },
      { status: 500 }
    );
  }
}
