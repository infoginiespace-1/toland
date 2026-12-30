import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

/**
 * Quick inline stock & price update for a product variant from Admin Products.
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
    const variantId = String(body.variant_id || '').trim();
    if (!variantId) {
      return NextResponse.json({ error: 'variant_id is required' }, { status: 400 });
    }

    const patch: Record<string, any> = {};
    if (body.stock_qty !== undefined) {
      patch.stock_qty = Math.max(0, Math.round(Number(body.stock_qty || 0)));
    }
    if (body.price !== undefined) {
      patch.price = Math.max(0, Number(body.price || 0));
    }

    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;
    const { data, error } = await adminDb
      .from('product_variants')
      .update(patch)
      .eq('id', variantId)
      .select('id, sku, size, color, price, stock_qty')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    revalidatePath('/admin/products');
    revalidatePath('/products');
    revalidatePath('/');

    return NextResponse.json({ ok: true, variant: data });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to update variant stock' },
      { status: 500 }
    );
  }
}
