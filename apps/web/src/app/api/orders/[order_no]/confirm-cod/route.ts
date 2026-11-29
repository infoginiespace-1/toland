import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: {
    order_no: string;
  };
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { order_no } = params;
    if (!order_no) {
      return NextResponse.json({ error: 'Order number is required' }, { status: 400 });
    }

    const supabase = createAdminClient();

    // Fetch order
    const { data: order, error: orderErr } = await (supabase.from('orders') as any)
      .select('id, order_no, customer_name, phone, total, payment_method, status, notes')
      .eq('order_no', order_no)
      .single();

    if (orderErr || !order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const currentNotes = order.notes || '';
    const nowIso = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

    if (currentNotes.includes('[COD Verified]')) {
      return NextResponse.json({
        success: true,
        already_verified: true,
        message: 'Order is already verified for dispatch',
        order,
      });
    }

    const updatedNotes = `${currentNotes} [COD Verified by Customer at ${nowIso}]`.trim();

    // Update order
    const { data: updatedOrder, error: updateErr } = await (supabase.from('orders') as any)
      .update({
        notes: updatedNotes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id)
      .select('*')
      .single();

    if (updateErr) throw updateErr;

    // Log in order status history
    await (supabase.from('order_status_history') as any).insert({
      order_id: order.id,
      status: 'confirmed',
      note: `COD Order verified for factory dispatch at ${nowIso}`,
    });

    // Queue confirmation acknowledgement message on WhatsApp
    if (order.phone) {
      const formattedPhone = String(order.phone).replace(/\D/g, '');
      const waPhone = formattedPhone.length === 10 ? `91${formattedPhone}` : formattedPhone;

      await (supabase.from('wa_messages') as any).insert({
        direction: 'outbound',
        phone: waPhone,
        body: `✅ Thank you ${order.customer_name}!\n\nAapka Toland Denim order *${order.order_no}* successfully verify ho gaya hai.\n\nHamari Sheikhpura unit se packaging start ho chuki hai. Dispatch hote hi live tracking link WhatsApp par mil jayegi!`,
        priority: 1,
        status: 'queued',
        template_key: null,
        metadata: { order_no: order.order_no, order_id: order.id, type: 'cod_verified' },
      });
    }

    return NextResponse.json({
      success: true,
      message: 'COD Order verified successfully for factory dispatch',
      order: updatedOrder,
    });
  } catch (err: any) {
    console.error('[COD Confirm API Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
