import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin, SOLE_SUPER_ADMIN_LAST10 } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

function extractLast10(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const messageText = String(body.message || '').trim();
    const senderLast10 = extractLast10(body.sender_phone);

    // Auth Check: Either trusted WhatsApp Bridge (with secret + Sole Super Admin phone) OR logged-in Sole Super Admin
    const bridgeSecret = request.headers.get('x-bridge-secret') || '';
    const expectedSecret = process.env.WHATSAPP_BRIDGE_SECRET || 'toland_bridge_secret_dev';
    const isBridgeVerified =
      Boolean(bridgeSecret) &&
      bridgeSecret === expectedSecret &&
      senderLast10 === SOLE_SUPER_ADMIN_LAST10;

    if (!isBridgeVerified) {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || !isPrimarySuperAdmin(user)) {
        return NextResponse.json(
          { error: 'Forbidden: Strictly restricted to Primary Super Admin' },
          { status: user ? 403 : 401 }
        );
      }
    }

    if (!messageText) {
      return NextResponse.json({ error: 'Message text is required' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;
    const todayIso = new Date().toISOString().split('T')[0];
    const monthPrefix = todayIso.slice(0, 7);

    // Detect if user asked about a specific lot/color/SKU/order/employee
    const lotMatch = messageText.match(/\b(?:lot|design)[\s\-_#]*([0-9]+[a-z]*)/i);
    const skuMatch = messageText.match(/\b(TPL-[A-Z0-9-]+)\b/i);
    const searchTerm = (skuMatch?.[1] || lotMatch?.[1] || '').trim();

    // Fetch live realtime snapshot across core TOLAND modules in parallel
    const [
      { data: d2cOrders },
      { data: b2bOrders },
      { data: mktOrders },
      { data: mktSettlements },
      { data: products },
      { data: variants },
      { data: rawMaterials },
      { data: prodBatches },
      { data: employees },
      { data: todayAtt },
      { data: todayVisits },
      { data: collections },
      { data: accounts },
      { data: expenses },
      { data: leads },
    ] = await Promise.all([
      adminDb
        .from('orders')
        .select('id, order_no, total, status, payment_method, payment_status, created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      adminDb
        .from('erp_wholesale_orders')
        .select('id, order_no, buyer_name, total_amount, payment_status, status, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
      adminDb
        .from('erp_marketplace_orders')
        .select('id, channel, total_order_value, order_status, order_date')
        .limit(200),
      adminDb
        .from('erp_marketplace_settlements')
        .select('id, channel, gross_sales, net_bank_payout')
        .limit(100),
      adminDb.from('products').select('id, name, slug, is_active').limit(300),
      adminDb
        .from('product_variants')
        .select('id, product_id, sku, size, color, stock_qty, price')
        .limit(1000),
      adminDb
        .from('raw_materials')
        .select('id, name, unit, stock_qty, reorder_level')
        .limit(200),
      adminDb
        .from('production_orders')
        .select('id, batch_no, status, planned_qty, completed_qty')
        .order('created_at', { ascending: false })
        .limit(100),
      adminDb
        .from('erp_employees')
        .select('id, full_name, role_title, is_active')
        .eq('is_active', true),
      adminDb
        .from('erp_employee_attendance')
        .select('id, employee_id, status, geofence_status, att_date')
        .eq('att_date', todayIso),
      adminDb
        .from('field_visits')
        .select('id, shop_name, city, rep_name, outcome, visited_at')
        .gte('visited_at', `${todayIso}T00:00:00`),
      adminDb
        .from('field_collections')
        .select('id, party_name, amount, status, collected_at')
        .limit(200),
      adminDb
        .from('erp_financial_accounts')
        .select('id, account_name, account_type, current_balance, is_active')
        .eq('is_active', true),
      adminDb
        .from('erp_expenses')
        .select('id, title, amount, expense_date')
        .order('expense_date', { ascending: false })
        .limit(200),
      adminDb.from('leads').select('id, name, phone, stage, source').limit(200),
    ]);

    // Compute live business metrics
    const nonCancelledD2c = (d2cOrders || []).filter((o: any) => o.status !== 'cancelled');
    const todayD2c = nonCancelledD2c.filter((o: any) => String(o.created_at || '').startsWith(todayIso));
    const monthD2c = nonCancelledD2c.filter((o: any) => String(o.created_at || '').startsWith(monthPrefix));
    const pendingCod = nonCancelledD2c.filter(
      (o: any) => o.payment_method === 'cod' && o.status === 'pending'
    ).length;
    const pendingUpi = nonCancelledD2c.filter(
      (o: any) => o.payment_method === 'upi' && o.payment_status === 'pending'
    ).length;

    const totalFinishedPcs = (variants || []).reduce(
      (s: number, v: any) => s + Number(v.stock_qty || 0),
      0
    );
    const lowStockVariants = (variants || []).filter((v: any) => Number(v.stock_qty || 0) <= 5);
    const lowRawMaterials = (rawMaterials || []).filter(
      (rm: any) => Number(rm.stock_qty || 0) <= Number(rm.reorder_level || 10)
    );

    // Specific SKU / Lot lookup if requested
    let matchedVariantDetails: any[] = [];
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      matchedVariantDetails = (variants || [])
        .filter(
          (v: any) =>
            String(v.sku || '').toLowerCase().includes(q) ||
            String(v.color || '').toLowerCase().includes(q)
        )
        .slice(0, 20);
    }

    const activeBatches = (prodBatches || []).filter(
      (b: any) => b.status !== 'completed' && b.status !== 'cancelled'
    );
    const activeEmpCount = (employees || []).length;
    const presentTodayCount = (todayAtt || []).filter(
      (a: any) => a.status === 'present' || a.status === 'half_day' || a.status === 'overtime'
    ).length;
    const outsideGeofenceCount = (todayAtt || []).filter(
      (a: any) => a.geofence_status === 'outside_factory'
    ).length;

    const pendingVasooli = (collections || []).filter(
      (c: any) => c.status === 'pending_verification'
    );
    const pendingVasooliAmt = pendingVasooli.reduce(
      (s: number, c: any) => s + Number(c.amount || 0),
      0
    );

    const totalBankCash = (accounts || []).reduce(
      (s: number, a: any) => s + Number(a.current_balance || 0),
      0
    );
    const todayExpensesAmt = (expenses || [])
      .filter((e: any) => String(e.expense_date || '') === todayIso)
      .reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
    const monthExpensesAmt = (expenses || [])
      .filter((e: any) => String(e.expense_date || '').startsWith(monthPrefix))
      .reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

    const liveSnapshot = {
      date: todayIso,
      orders_d2c: {
        today_count: todayD2c.length,
        today_revenue: todayD2c.reduce((s: number, o: any) => s + Number(o.total || 0), 0),
        month_count: monthD2c.length,
        month_revenue: monthD2c.reduce((s: number, o: any) => s + Number(o.total || 0), 0),
        pending_cod_confirmations: pendingCod,
        pending_upi_verifications: pendingUpi,
      },
      b2b_wholesale: {
        total_orders: (b2bOrders || []).length,
        total_value: (b2bOrders || []).reduce((s: number, o: any) => s + Number(o.total_amount || 0), 0),
      },
      marketplace: {
        orders_count: (mktOrders || []).length,
        settlements_gross: (mktSettlements || []).reduce((s: number, x: any) => s + Number(x.gross_sales || 0), 0),
        settlements_payout: (mktSettlements || []).reduce((s: number, x: any) => s + Number(x.net_bank_payout || 0), 0),
      },
      inventory: {
        total_styles: (products || []).length,
        live_styles: (products || []).filter((p: any) => p.is_active).length,
        total_skus: (variants || []).length,
        total_finished_pcs: totalFinishedPcs,
        low_stock_skus_count: lowStockVariants.length,
        low_stock_raw_materials_count: lowRawMaterials.length,
        matched_query_variants: matchedVariantDetails.map((v: any) => ({
          sku: v.sku,
          color: v.color,
          size: v.size,
          stock_qty: v.stock_qty,
        })),
      },
      production: {
        active_batches_count: activeBatches.length,
        active_batches: activeBatches.slice(0, 5).map((b: any) => ({
          batch_no: b.batch_no,
          status: b.status,
          planned_qty: b.planned_qty,
          completed_qty: b.completed_qty,
        })),
      },
      hr_and_field: {
        active_employees: activeEmpCount,
        present_today: presentTodayCount,
        outside_geofence_today: outsideGeofenceCount,
        field_visits_today: (todayVisits || []).length,
        pending_vasooli_count: pendingVasooli.length,
        pending_vasooli_amount: pendingVasooliAmt,
      },
      finance_and_crm: {
        total_cash_bank_balance: totalBankCash,
        accounts: (accounts || []).map((a: any) => ({
          name: a.account_name,
          balance: a.current_balance,
        })),
        today_expenses: todayExpensesAmt,
        month_expenses: monthExpensesAmt,
        total_leads: (leads || []).length,
        new_leads: (leads || []).filter((l: any) => l.stage === 'new').length,
      },
    };

    // Synthesize concise WhatsApp reply via Gemini using ONLY liveSnapshot
    const geminiKey = (
      process.env.GEMINI_API_KEY ||
      process.env.OCR_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      ''
    ).trim();

    let replyText = '';
    if (geminiKey) {
      const prompt = `
You are "TOLAND Admin Copilot", the private realtime business AI assistant for TOLAND Denim's Sole Super Admin.
Answer the owner's WhatsApp message using ONLY the verified LIVE DATABASE SNAPSHOT below.
NEVER invent or guess numbers not present in the snapshot. If a detail is 0, clearly say 0.
Format cleanly for WhatsApp (short *bold* headings, bullet points, ₹ Indian currency format, Hinglish/English matching the owner's tone).
Always start the message with: 🤖 *TOLAND Admin Copilot*

OWNER MESSAGE:
"${messageText}"

LIVE DATABASE SNAPSHOT (${todayIso}):
${JSON.stringify(liveSnapshot, null, 2)}
`;

      for (const model of ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash']) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.15, maxOutputTokens: 700 },
              }),
            }
          );
          if (res.ok) {
            const json = await res.json();
            const candidate = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (candidate) {
              replyText = candidate.startsWith('🤖') ? candidate : `🤖 *TOLAND Admin Copilot*\n\n${candidate}`;
              break;
            }
          }
        } catch {
          // Try next Gemini model
        }
      }
    }

    // Deterministic fallback using liveSnapshot if Gemini is unavailable
    if (!replyText) {
      const lotInfo =
        matchedVariantDetails.length > 0
          ? `\n🔍 *Matched SKUs (${searchTerm}):*\n` +
            matchedVariantDetails
              .slice(0, 8)
              .map((v: any) => `• ${v.sku}: *${v.stock_qty} pcs*`)
              .join('\n') +
            '\n'
          : '';

      replyText =
        `🤖 *TOLAND Admin Copilot* (${todayIso})\n\n` +
        `🛒 *D2C Orders:* Today ${liveSnapshot.orders_d2c.today_count} (${formatInr(liveSnapshot.orders_d2c.today_revenue)}) | Month: ${liveSnapshot.orders_d2c.month_count} (${formatInr(liveSnapshot.orders_d2c.month_revenue)})\n` +
        `⏳ *Pending Actions:* COD Confirm: ${pendingCod} | UPI Verify: ${pendingUpi}\n` +
        `📦 *Finished Stock:* ${totalFinishedPcs.toLocaleString('en-IN')} pcs across ${liveSnapshot.inventory.total_skus} SKUs (${liveSnapshot.inventory.live_styles}/${liveSnapshot.inventory.total_styles} styles live)\n` +
        `🏭 *Production:* ${activeBatches.length} active batches | Low Raw Mat: ${lowRawMaterials.length}\n` +
        `👷 *HR & Field:* Present Today ${presentTodayCount}/${activeEmpCount} | Field Visits: ${liveSnapshot.hr_and_field.field_visits_today} | Pending Vasooli: ${formatInr(pendingVasooliAmt)}\n` +
        `💰 *Cash & Bank:* ${formatInr(totalBankCash)} | Month Expenses: ${formatInr(monthExpensesAmt)}` +
        lotInfo;
    }

    return NextResponse.json({
      success: true,
      reply: replyText,
      snapshot: liveSnapshot,
    });
  } catch (err: any) {
    console.error('[Super Admin Copilot Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to run Super Admin Copilot' },
      { status: 500 }
    );
  }
}
