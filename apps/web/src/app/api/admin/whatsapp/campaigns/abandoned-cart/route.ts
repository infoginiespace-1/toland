import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission, triggerBridgeEndpoint } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['wa_campaigns', 'wa_inbox']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const adminDb = createAdminClient();

    // 1. Fetch recent abandoned cart candidates from CRM / Carts
    // Find customers who have registered/inquired in last 48 hours but haven't ordered in last 24 hours
    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const { data: candidates, error: candErr } = await (adminDb
      .from('customers_crm')
      .select('id, name, phone, email, created_at')
      .eq('opt_in_whatsapp', true)
      .gte('created_at', twoDaysAgo)
      .lte('created_at', oneHourAgo)
      .limit(50)) as any;

    if (candErr) throw candErr;

    // Check optouts
    const { data: optouts } = await adminDb.from('wa_optouts').select('phone');
    const optoutSet = new Set(
      (optouts || []).map((o: any) => String(o.phone || '').replace(/\D/g, '').slice(-10))
    );

    // Exclude customers who already placed a non-cancelled order in the last 48 hours
    const { data: recentOrders } = await (adminDb
      .from('orders')
      .select('address_snapshot, status')
      .gte('created_at', twoDaysAgo)
      .neq('status', 'cancelled')) as any;

    const orderedPhoneSet = new Set(
      (recentOrders || [])
        .map((o: any) => String(o.address_snapshot?.phone || '').replace(/\D/g, '').slice(-10))
        .filter((p: string) => p.length === 10)
    );

    // Also check if we already sent an abandoned cart reminder in the last 24 hours
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: alreadySent } = await adminDb
      .from('wa_messages')
      .select('phone, metadata')
      .gte('created_at', yesterday);

    const sentSet = new Set(
      (alreadySent || [])
        .filter((m: any) => m.metadata?.campaign_type === 'abandoned_cart_recovery')
        .map((m: any) => String(m.phone || '').replace(/\D/g, '').slice(-10))
    );

    const queuedRecipients: string[] = [];

    for (const c of candidates || []) {
      const cleanPhone = String(c.phone || '').replace(/\D/g, '').slice(-10);
      if (
        !cleanPhone ||
        cleanPhone.length < 10 ||
        optoutSet.has(cleanPhone) ||
        orderedPhoneSet.has(cleanPhone) ||
        sentSet.has(cleanPhone)
      ) {
        continue;
      }

      const formattedPhone = `91${cleanPhone}`;
      const customerName = c.name ? c.name.split(' ')[0] : 'Denim Lover';

      const recoveryMessage =
        `Namaste ${customerName}! 🙏\n\n` +
        `Aapki shopping bag me *TOLAND Authentic Nalanda Factory Denim* wait kar rahi hai! 👖✨\n\n` +
        `Direct factory rate par dispatch ke liye humne aapki bag par ek exclusive 5% voucher activate kiya hai:\n` +
        `🎟️ Coupon: *TOLAND5* (Flat 5% Extra OFF)\n\n` +
        `👉 *Complete Your Order Now:*\nhttps://toland-web.vercel.app/cart?coupon=TOLAND5\n\n` +
        `Free Shipping over ₹999 + 7-Day Easy Doorstep Return/Exchange available across India.\n` +
        `Agar size ya fit select karne me help chahiye to bas yahan reply karein!`;

      await (adminDb.from('wa_messages') as any).insert({
        direction: 'outbound',
        phone: formattedPhone,
        body: recoveryMessage,
        priority: 2,
        status: 'queued',
        template_key: null,
        metadata: {
          campaign_type: 'abandoned_cart_recovery',
          customer_id: c.id,
          coupon: 'TOLAND5',
        },
      });

      queuedRecipients.push(formattedPhone);
      sentSet.add(cleanPhone);
    }

    if (queuedRecipients.length > 0) {
      // Trigger bridge background worker
      await triggerBridgeEndpoint('/trigger-queue');
    }

    return NextResponse.json({
      success: true,
      message: `Queued ${queuedRecipients.length} abandoned cart recovery messages on WhatsApp`,
      queued_count: queuedRecipients.length,
      recipients: queuedRecipients,
    });
  } catch (err: any) {
    console.error('[Abandoned Cart WhatsApp API Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
