import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

/**
 * Quick inline stock & price update (single variant or bulk array) for Admin Products.
 */
export async function PATCH(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['products']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: auth.status }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawUpdates: Array<{ variant_id: string; stock_qty?: number; price?: number }> =
      Array.isArray(body.updates)
        ? body.updates
        : body.variant_id
        ? [{ variant_id: body.variant_id, stock_qty: body.stock_qty, price: body.price }]
        : [];

    if (rawUpdates.length === 0) {
      return NextResponse.json({ error: 'variant_id or updates[] is required' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;
    const updated: any[] = [];

    for (const item of rawUpdates) {
      const variantId = String(item.variant_id || '').trim();
      if (!variantId) continue;

      const patch: Record<string, any> = {};
      if (item.stock_qty !== undefined) {
        patch.stock_qty = Math.max(0, Math.round(Number(item.stock_qty || 0)));
      }
      if (item.price !== undefined) {
        patch.price = Math.max(0, Number(item.price || 0));
      }
      if (Object.keys(patch).length === 0) continue;

      const { data, error } = await adminDb
        .from('product_variants')
        .update(patch)
        .eq('id', variantId)
        .select('id, sku, size, color, price, stock_qty')
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      if (data) updated.push(data);
    }

    revalidatePath('/admin/products');
    revalidatePath('/products');
    revalidatePath('/');

    return NextResponse.json({
      ok: true,
      count: updated.length,
      variant: updated[0] || null,
      variants: updated,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update variant stock' },
      { status: 500 }
    );
  }
}
