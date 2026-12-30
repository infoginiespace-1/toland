import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { COPILOT_AUTHORIZED_LAST10 } from '@/lib/rbac';
import { sendWhatsAppText } from '@/lib/whatsapp-provider';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const bridgeSecret = request.headers.get('x-bridge-secret') || '';
    const bearer = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    const expectedBridge = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';
    const expectedCron = process.env.CRON_SECRET || '';

    const authorized =
      (bridgeSecret && bridgeSecret === expectedBridge) ||
      (bearer && (bearer === expectedBridge || (expectedCron && bearer === expectedCron)));

    if (!authorized) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const adminDb = createAdminClient() as any;
    const todayIso = new Date().toISOString().split('T')[0];

    const [{ data: orders }, { data: pendingReturns }, { data: lowVariants }] = await Promise.all([
      adminDb
        .from('orders')
        .select('id, total, status, payment_method, payment_status, created_at')
        .order('created_at', { ascending: false })
        .limit(500),
      adminDb
        .from('order_returns')
        .select('id, status')
        .ilike('status', '%_requested'),
      adminDb
        .from('product_variants')
        .select('id, sku, stock_qty')
        .lte('stock_qty', 5)
        .limit(100),
    ]);

    const activeOrders = (orders || []).filter((o: any) => o.status !== 'cancelled');
    const pendingOrdersCount = activeOrders.filter((o: any) => o.status === 'pending').length;
    const pendingUpiCount = activeOrders.filter(
      (o: any) => o.payment_method === 'upi' && o.payment_status === 'pending'
    ).length;
    const todayOrders = activeOrders.filter((o: any) => String(o.created_at || '').startsWith(todayIso));
    const todayRev = todayOrders.reduce((s: number, o: any) => s + Number(o.total || 0), 0);

    const digestText =
      `🌅 *TOLAND STOREFRONT BRIEFING* (${todayIso})\n\n` +
      `🛒 *Today's D2C Orders:* ${todayOrders.length} (₹${Math.round(todayRev).toLocaleString('en-IN')})\n` +
      `⏳ *Pending Orders to Pack:* ${pendingOrdersCount}\n` +
      `💳 *Pending UPI Verification:* ${pendingUpiCount}\n` +
      `🔄 *Open Return Tickets:* ${(pendingReturns || []).length}\n` +
      `📦 *Low Stock SKUs (≤5 pcs):* ${(lowVariants || []).length}\n\n` +
      `_Reply with "orders pdf" or "stock excel" anytime for full reports!_`;

    let sent = 0;
    for (const last10 of COPILOT_AUTHORIZED_LAST10) {
      const ok = await sendWhatsAppText(`91${last10}`, digestText);
      if (ok) sent++;
    }

    return NextResponse.json({ success: true, sent, recipients: COPILOT_AUTHORIZED_LAST10.length });
  } catch (err: any) {
    console.error('[Daily Digest Cron Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to send daily digest' }, { status: 500 });
  }
}
