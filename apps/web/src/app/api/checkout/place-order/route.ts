import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/admin';
import { createD2cOrder, OrderValidationError } from '@/lib/d2c-orders';

const placeOrderSchema = z.object({
  customerName: z.string().min(2, 'Name is required'),
  phone: z.string().min(10, 'Valid 10-digit WhatsApp number required'),
  email: z.string().email().optional().or(z.literal('')),
  addressLine1: z.string().min(5, 'Street address is required'),
  addressLine2: z.string().optional(),
  city: z.string().min(2, 'City is required'),
  state: z.string().min(2, 'State is required'),
  pincode: z.string().regex(/^[1-9][0-9]{5}$/, 'Valid 6-digit Indian PIN code required'),
  paymentMethod: z.enum(['cod', 'razorpay', 'upi']),
  upiTransactionId: z.string().optional(),
  userId: z.string().uuid().optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        productId: z.string().uuid(),
        name: z.string(),
        size: z.string(),
        price: z.number().positive(),
        qty: z.number().int().positive(),
      })
    )
    .min(1, 'Cart cannot be empty'),
  couponCode: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const json = await request.json();
    const parsed = placeOrderSchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid order input data', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();
    const result = await createD2cOrder(supabase, {
      ...parsed.data,
      sourceChannel: 'storefront',
      paymentStatus: 'pending',
    });

    return NextResponse.json({
      success: true,
      order_no: result.orderNo,
      order_id: result.orderId,
      total: result.total,
      paymentMethod: parsed.data.paymentMethod,
    });
  } catch (err: any) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('[Checkout API Unhandled Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
