import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createD2cOrder, OrderValidationError } from '@/lib/d2c-orders';
import { deleteRowsWithCascade } from '@/lib/cascade-delete';

export const dynamic = 'force-dynamic';

const manualOrderSchema = z.object({
  customerName: z.string().min(2, 'Customer name is required'),
  phone: z.string().min(10, 'Valid 10-digit WhatsApp number is required'),
  email: z.string().email().optional().or(z.literal('')),
  addressLine1: z.string().min(3, 'Address is required'),
  addressLine2: z.string().optional(),
  city: z.string().min(2, 'City is required'),
  state: z.string().min(2, 'State is required'),
  pincode: z.string().regex(/^[1-9][0-9]{5}$/, 'Valid 6-digit PIN code is required'),
  paymentMethod: z.enum(['cod', 'upi', 'cash', 'bank_transfer']).default('cod'),
  paymentStatus: z.enum(['pending', 'paid']).default('pending'),
  upiTransactionId: z.string().optional(),
  couponCode: z.string().optional(),
  notifyWhatsapp: z.boolean().default(true),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        qty: z.number().int().positive(),
      })
    )
    .min(1, 'Select at least one denim variant'),
});

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('orders');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createAdminClient();

    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const status = searchParams.get('status') || '';

    let query = supabase
      .from('orders')
      .select(`
        *,
        order_items (
          *,
          variant:product_variants (
            size,
            fit,
            wash,
            product:products (name, slug)
          )
        ),
        shipments (*),
        history:order_status_history (*)
      `)
      .order('created_at', { ascending: false });

    if (search) {
      query = query.or(`order_no.ilike.%${search}%`);
    }

    if (status && status !== 'all') {
      query = query.eq('status', status);
    }

    const { data: orders, error } = await query;

    if (error) throw error;

    return NextResponse.json({ success: true, orders: orders || [] });
  } catch (err: any) {
    console.error('[Admin Orders GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('orders');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const json = await request.json();
    const parsed = manualOrderSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid order details' },
        { status: 400 }
      );
    }

    const adminDb = createAdminClient();
    const result = await createD2cOrder(adminDb, {
      ...parsed.data,
      sourceChannel: 'admin_manual',
    });

    return NextResponse.json({
      success: true,
      order: result.order,
      order_no: result.orderNo,
    });
  } catch (err: any) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[Admin Orders POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('orders');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createAdminClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Order ID required' }, { status: 400 });

    await deleteRowsWithCascade(supabase, 'orders', [id]);
    return NextResponse.json({ success: true, message: 'Order deleted' });
  } catch (err: any) {
    console.error('[Admin Orders DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
