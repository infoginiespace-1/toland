import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_warehouse_bins', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;

    const [
      { data: bins, error: bErr },
      { data: products, error: pErr },
      { data: variants, error: vErr },
    ] = await Promise.all([
      supabase
        .from('erp_warehouse_bins')
        .select(`
          *,
          product:products(id, name),
          variant:product_variants(id, size, color, sku)
        `)
        .order('created_at', { ascending: false }),
      supabase.from('products').select('id, name').order('name', { ascending: true }).limit(200),
      supabase
        .from('product_variants')
        .select('id, product_id, size, color, sku, stock_qty')
        .order('sku', { ascending: true })
        .limit(500),
    ]);

    if (bErr) throw bErr;
    if (pErr) throw pErr;
    if (vErr) throw vErr;

    return NextResponse.json({
      success: true,
      bins: bins || [],
      products: products || [],
      variants: variants || [],
    });
  } catch (err: any) {
    console.error('[Admin ERP Warehouse Bins GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_warehouse_bins', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Create a single Bin
    if (body.action === 'create_bin') {
      const {
        zone,
        rack,
        shelf,
        bin_code,
        item_type = 'finished_goods',
        sku,
        product_id,
        variant_id,
        capacity_qty = 100,
        current_qty = 0,
        notes,
      } = body;

      if (!zone || !rack || !shelf) {
        return NextResponse.json({ error: 'Zone, Rack, and Shelf are required' }, { status: 400 });
      }

      const generatedCode =
        bin_code ||
        `${zone.slice(0, 3).toUpperCase()}-${rack.toUpperCase()}-${shelf.toUpperCase()}-${Math.floor(
          10 + Math.random() * 90
        )}`;

      const { data, error } = await supabase
        .from('erp_warehouse_bins')
        .insert({
          zone,
          rack,
          shelf,
          bin_code: generatedCode,
          item_type,
          sku: sku || null,
          product_id: product_id || null,
          variant_id: variant_id || null,
          capacity_qty: Number(capacity_qty) || 100,
          current_qty: Number(current_qty) || 0,
          notes: notes || null,
        })
        .select(`*, product:products(id, name), variant:product_variants(id, size, color, sku)`)
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, bin: data });
    }

    // 2. Bulk Generate Rack Grid
    if (body.action === 'bulk_generate_rack') {
      const { zone, rack, shelves_count = 3, bins_per_shelf = 4, capacity_per_bin = 100, item_type = 'finished_goods' } = body;
      if (!zone || !rack) {
        return NextResponse.json({ error: 'Zone and Rack are required' }, { status: 400 });
      }

      const newBins = [];
      const sCount = Math.min(10, Math.max(1, Number(shelves_count) || 1));
      const bCount = Math.min(10, Math.max(1, Number(bins_per_shelf) || 1));
      const zPrefix = zone.split(' ')[0].toUpperCase();

      for (let s = 1; s <= sCount; s++) {
        for (let b = 1; b <= bCount; b++) {
          const sLabel = `S${s}`;
          const bLabel = `B${b < 10 ? '0' + b : b}`;
          const code = `${zPrefix}-${rack.toUpperCase()}-${sLabel}-${bLabel}`;
          newBins.push({
            zone,
            rack: rack.toUpperCase(),
            shelf: sLabel,
            bin_code: code,
            item_type,
            capacity_qty: Number(capacity_per_bin) || 100,
            current_qty: 0,
          });
        }
      }

      const { data, error } = await supabase
        .from('erp_warehouse_bins')
        .upsert(newBins, { onConflict: 'bin_code' })
        .select(`*, product:products(id, name), variant:product_variants(id, size, color, sku)`);

      if (error) throw error;
      return NextResponse.json({ success: true, bins: data });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Warehouse Bins POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_warehouse_bins', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // 1. Direct Bin Stock Update
    if (body.action === 'update_bin') {
      const { id, current_qty, capacity_qty, sku, product_id, variant_id, notes } = body;
      if (!id) return NextResponse.json({ error: 'Bin ID is required' }, { status: 400 });

      const updates: any = {};
      if (current_qty !== undefined) updates.current_qty = Math.max(0, Number(current_qty));
      if (capacity_qty !== undefined) updates.capacity_qty = Math.max(1, Number(capacity_qty));
      if (sku !== undefined) updates.sku = sku || null;
      if (product_id !== undefined) updates.product_id = product_id || null;
      if (variant_id !== undefined) updates.variant_id = variant_id || null;
      if (notes !== undefined) updates.notes = notes || null;

      const { data, error } = await supabase
        .from('erp_warehouse_bins')
        .update(updates)
        .eq('id', id)
        .select(`*, product:products(id, name), variant:product_variants(id, size, color, sku)`)
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, bin: data });
    }

    // 2. Transfer Stock from Source Bin to Target Bin
    if (body.action === 'transfer_stock') {
      const { source_bin_id, target_bin_id, transfer_qty } = body;
      if (!source_bin_id || !target_bin_id || !transfer_qty) {
        return NextResponse.json(
          { error: 'Source bin, target bin, and transfer quantity are required' },
          { status: 400 }
        );
      }

      const qty = Number(transfer_qty);
      if (qty <= 0) {
        return NextResponse.json({ error: 'Quantity must be positive' }, { status: 400 });
      }

      const [{ data: src }, { data: tgt }] = await Promise.all([
        supabase.from('erp_warehouse_bins').select('*').eq('id', source_bin_id).single(),
        supabase.from('erp_warehouse_bins').select('*').eq('id', target_bin_id).single(),
      ]);

      if (!src || !tgt) {
        return NextResponse.json({ error: 'Bins not found' }, { status: 404 });
      }

      if (Number(src.current_qty) < qty) {
        return NextResponse.json(
          { error: `Insufficient stock in source bin (has ${src.current_qty}, requested ${qty})` },
          { status: 400 }
        );
      }

      const newSrcQty = Number(src.current_qty) - qty;
      const newTgtQty = Number(tgt.current_qty) + qty;

      await Promise.all([
        supabase.from('erp_warehouse_bins').update({ current_qty: newSrcQty }).eq('id', source_bin_id),
        supabase
          .from('erp_warehouse_bins')
          .update({
            current_qty: newTgtQty,
            sku: tgt.sku || src.sku,
            product_id: tgt.product_id || src.product_id,
            variant_id: tgt.variant_id || src.variant_id,
          })
          .eq('id', target_bin_id),
      ]);

      return NextResponse.json({ success: true, transferred: qty });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Admin ERP Warehouse Bins PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_warehouse_bins', 'erp_production']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Bin ID required' }, { status: 400 });

    const { error } = await supabase.from('erp_warehouse_bins').delete().eq('id', id);
    if (error) throw error;
    return NextResponse.json({ success: true, message: 'Warehouse bin deleted' });
  } catch (err: any) {
    console.error('[Admin ERP Warehouse Bins DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
