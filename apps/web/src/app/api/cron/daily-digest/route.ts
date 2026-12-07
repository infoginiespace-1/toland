import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { COPILOT_AUTHORIZED_LAST10 } from '@/lib/rbac';
import { triggerBridgeEndpoint } from '@/lib/admin-auth';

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

    const [
      { data: pendingFollowups },
      { data: unpaidWholesale },
      { data: unpaidInvoices },
      { data: lowVariants },
      { data: lowRaw },
    ] = await Promise.all([
      adminDb
        .from('followups')
        .select('id, status, due_date')
        .neq('status', 'completed')
        .lte('due_date', todayIso),
      adminDb
        .from('erp_wholesale_orders')
        .select('id, total_amount, paid_amount, payment_status')
        .neq('status', 'cancelled')
        .neq('payment_status', 'paid'),
      adminDb
        .from('erp_b2b_invoices')
        .select('id, grand_total, paid_amount, status')
        .neq('status', 'paid'),
      adminDb
        .from('product_variants')
        .select('id, sku, stock_qty')
        .lte('stock_qty', 5)
        .limit(50),
      adminDb
        .from('raw_materials')
        .select('id, name, stock_qty, reorder_level'),
    ]);

    const wsPendingAmt = (unpaidWholesale || []).reduce(
      (s: number, w: any) => s + Math.max(0, Number(w.total_amount || 0) - Number(w.paid_amount || 0)),
      0
    );
    const invPendingAmt = (unpaidInvoices || []).reduce(
      (s: number, i: any) => s + Math.max(0, Number(i.grand_total || 0) - Number(i.paid_amount || 0)),
      0
    );
    const lowRawCount = (lowRaw || []).filter(
      (r: any) => Number(r.stock_qty || 0) <= Number(r.reorder_level || 10)
    ).length;

    const digestText =
      `🌅 *TOLAND MORNING BRIEFING* (${todayIso})\n\n` +
      `📞 *Pending CRM Follow-ups:* ${(pendingFollowups || []).length}\n` +
      `💰 *Pending Wholesale Vasooli:* ₹${Math.round(wsPendingAmt).toLocaleString('en-IN')} (${(unpaidWholesale || []).length} orders)\n` +
      `🧾 *Unpaid B2B Invoices:* ₹${Math.round(invPendingAmt).toLocaleString('en-IN')} (${(unpaidInvoices || []).length} bills)\n` +
      `📦 *Low Stock SKUs (<=5):* ${(lowVariants || []).length}\n` +
      `🧵 *Low Raw Materials:* ${lowRawCount}\n\n` +
      `_Reply with "orders pdf" or "stock excel" anytime for full reports!_`;

    const waRows = COPILOT_AUTHORIZED_LAST10.map((last10) => ({
      direction: 'outbound',
      phone: `91${last10}`,
      body: digestText,
      priority: 2,
      template_key: 'daily_morning_digest',
      status: 'queued',
      metadata: { date: todayIso },
    }));

    if (waRows.length > 0) {
      await adminDb.from('wa_messages').insert(waRows);
      await triggerBridgeEndpoint('/trigger-queue');
    }

    return NextResponse.json({
      success: true,
      date: todayIso,
      metrics: {
        pending_followups: (pendingFollowups || []).length,
        wholesale_pending_inr: Math.round(wsPendingAmt),
        invoices_pending_inr: Math.round(invPendingAmt),
        low_stock_variants: (lowVariants || []).length,
        low_raw_materials: lowRawCount,
      },
    });
  } catch (err: any) {
    console.error('[Daily Digest Cron Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
