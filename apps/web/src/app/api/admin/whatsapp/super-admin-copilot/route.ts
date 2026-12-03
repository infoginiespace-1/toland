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

async function safeQuery<T = any>(promise: Promise<{ data: T[] | null; error: any }>): Promise<T[]> {
  try {
    const { data, error } = await promise;
    if (error) return [];
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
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

    // Detect if user asked about a specific lot/color/SKU
    const lotMatch = messageText.match(/\b(?:lot|design)[\s\-_#]*([0-9]+[a-z]*)/i);
    const skuMatch = messageText.match(/\b(TPL-[A-Z0-9-]+)\b/i);
    const searchTerm = (skuMatch?.[1] || lotMatch?.[1] || '').trim();

    // Fetch live realtime snapshot across ALL core TOLAND modules in parallel
    const [
      d2cOrders,
      b2bOrders,
      b2bInvoices,
      partyLedger,
      mktOrders,
      mktSettlements,
      products,
      variants,
      rawMaterials,
      fabricRolls,
      prodBatches,
      qcInspections,
      karigars,
      employees,
      todayAtt,
      salarySlips,
      fieldVisits,
      collections,
      accounts,
      expenses,
      purchaseOrders,
      suppliers,
      coupons,
      shipments,
      customersCrm,
      leads,
    ] = await Promise.all([
      safeQuery(
        adminDb
          .from('orders')
          .select('id, order_no, total, status, payment_method, payment_status, created_at')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        adminDb
          .from('erp_wholesale_orders')
          .select('id, order_no, buyer_name, total_amount, payment_status, status, created_at')
          .order('created_at', { ascending: false })
          .limit(100)
      ),
      safeQuery(
        adminDb
          .from('erp_b2b_invoices')
          .select('id, invoice_no, party_name, invoice_date, grand_total, paid_amount, total_qty, status')
          .order('invoice_date', { ascending: false })
          .limit(50)
      ),
      safeQuery(
        adminDb
          .from('erp_party_ledger')
          .select('id, party_name, entry_date, doc_type, doc_no, debit_amount, credit_amount, balance')
          .order('entry_date', { ascending: false })
          .limit(30)
      ),
      safeQuery(
        adminDb
          .from('erp_marketplace_orders')
          .select('id, channel, total_order_value, order_status, order_date')
          .limit(200)
      ),
      safeQuery(
        adminDb
          .from('erp_marketplace_settlements')
          .select('id, channel, gross_sales, net_bank_payout')
          .limit(100)
      ),
      safeQuery(adminDb.from('products').select('id, name, slug, is_active').limit(300)),
      safeQuery(
        adminDb
          .from('product_variants')
          .select('id, product_id, sku, size, color, stock_qty, price')
          .limit(1000)
      ),
      safeQuery(
        adminDb
          .from('raw_materials')
          .select('id, name, unit, stock_qty, reorder_level')
          .limit(200)
      ),
      safeQuery(adminDb.from('erp_fabric_rolls').select('id, roll_no, fabric_name, remaining_meters, status').limit(100)),
      safeQuery(
        adminDb
          .from('production_orders')
          .select('id, batch_no, status, planned_qty, completed_qty')
          .order('created_at', { ascending: false })
          .limit(100)
      ),
      safeQuery(
        adminDb
          .from('erp_qc_inspections')
          .select('id, qc_no, inspection_type, status, created_at')
          .order('created_at', { ascending: false })
          .limit(30)
      ),
      safeQuery(
        adminDb
          .from('erp_karigars')
          .select('id, name, phone, skill_level, active')
          .order('name', { ascending: true })
          .limit(100)
      ),
      safeQuery(
        adminDb
          .from('erp_employees')
          .select('id, full_name, role_title, is_active')
          .eq('is_active', true)
          .order('full_name', { ascending: true })
      ),
      safeQuery(
        adminDb
          .from('erp_employee_attendance')
          .select('id, employee_id, status, geofence_status, att_date')
          .eq('att_date', todayIso)
      ),
      safeQuery(
        adminDb
          .from('erp_salary_slips')
          .select('id, slip_no, salary_month, net_payable, status')
          .order('created_at', { ascending: false })
          .limit(30)
      ),
      safeQuery(
        adminDb
          .from('field_visits')
          .select('id, shop_name, city, rep_name, outcome, visited_at')
          .gte('visited_at', `${todayIso}T00:00:00`)
      ),
      safeQuery(
        adminDb
          .from('field_collections')
          .select('id, party_name, amount, status, collected_at')
          .order('collected_at', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        adminDb
          .from('erp_financial_accounts')
          .select('id, account_name, account_type, current_balance, is_active')
          .eq('is_active', true)
      ),
      safeQuery(
        adminDb
          .from('erp_expenses')
          .select('id, title, amount, expense_date')
          .order('expense_date', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        adminDb
          .from('purchase_orders')
          .select('id, po_no, status, total_amount, paid_amount, created_at')
          .order('created_at', { ascending: false })
          .limit(50)
      ),
      safeQuery(adminDb.from('suppliers').select('id, name, phone').limit(100)),
      safeQuery(
        adminDb
          .from('coupons')
          .select('id, code, type, value, min_amount, usage_limit, used_count, valid_to, is_active')
          .order('created_at', { ascending: false })
          .limit(50)
      ),
      safeQuery(
        adminDb
          .from('shipments')
          .select('id, order_id, courier, awb, status, created_at')
          .order('created_at', { ascending: false })
          .limit(30)
      ),
      safeQuery(
        adminDb
          .from('customers_crm')
          .select('id, name, phone, stage')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        adminDb
          .from('leads')
          .select('id, name, phone, stage, source')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
    ]);

    // Compute live business metrics
    const nonCancelledD2c = d2cOrders.filter((o: any) => o.status !== 'cancelled');
    const todayD2c = nonCancelledD2c.filter((o: any) => String(o.created_at || '').startsWith(todayIso));
    const monthD2c = nonCancelledD2c.filter((o: any) => String(o.created_at || '').startsWith(monthPrefix));
    const pendingCod = nonCancelledD2c.filter(
      (o: any) => o.payment_method === 'cod' && o.status === 'pending'
    ).length;
    const pendingUpi = nonCancelledD2c.filter(
      (o: any) => o.payment_method === 'upi' && o.payment_status === 'pending'
    ).length;

    const totalFinishedPcs = variants.reduce(
      (s: number, v: any) => s + Number(v.stock_qty || 0),
      0
    );
    const lowStockVariants = variants.filter((v: any) => Number(v.stock_qty || 0) <= 5);
    const lowRawMaterials = rawMaterials.filter(
      (rm: any) => Number(rm.stock_qty || 0) <= Number(rm.reorder_level || 10)
    );

    let matchedVariantDetails: any[] = [];
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      matchedVariantDetails = variants
        .filter(
          (v: any) =>
            String(v.sku || '').toLowerCase().includes(q) ||
            String(v.color || '').toLowerCase().includes(q)
        )
        .slice(0, 20);
    }

    const activeBatches = prodBatches.filter(
      (b: any) => b.status !== 'completed' && b.status !== 'cancelled'
    );
    const activeKarigars = karigars.filter((k: any) => k.active !== false);
    const activeEmpCount = employees.length;
    const presentTodayCount = todayAtt.filter(
      (a: any) => a.status === 'present' || a.status === 'half_day' || a.status === 'overtime'
    ).length;
    const outsideGeofenceCount = todayAtt.filter(
      (a: any) => a.geofence_status === 'outside_factory'
    ).length;

    const pendingVasooli = collections.filter(
      (c: any) => c.status === 'pending_verification'
    );
    const pendingVasooliAmt = pendingVasooli.reduce(
      (s: number, c: any) => s + Number(c.amount || 0),
      0
    );

    const totalBankCash = accounts.reduce(
      (s: number, a: any) => s + Number(a.current_balance || 0),
      0
    );
    const todayExpensesAmt = expenses
      .filter((e: any) => String(e.expense_date || '') === todayIso)
      .reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
    const monthExpensesAmt = expenses
      .filter((e: any) => String(e.expense_date || '').startsWith(monthPrefix))
      .reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

    const activeB2bInvoices = b2bInvoices.filter((inv: any) => inv.status !== 'cancelled');
    const unpaidB2bInvoices = activeB2bInvoices.filter((inv: any) => inv.status === 'unpaid' || inv.status === 'partial');
    const activeCoupons = coupons.filter((c: any) => c.is_active);

    const liveSnapshot = {
      date: todayIso,
      orders_d2c: {
        total_recent_fetched: d2cOrders.length,
        today_count: todayD2c.length,
        today_revenue: todayD2c.reduce((s: number, o: any) => s + Number(o.total || 0), 0),
        month_count: monthD2c.length,
        month_revenue: monthD2c.reduce((s: number, o: any) => s + Number(o.total || 0), 0),
        pending_cod_confirmations: pendingCod,
        pending_upi_verifications: pendingUpi,
        latest_orders: d2cOrders.slice(0, 10).map((o: any) => ({
          order_no: o.order_no,
          total: o.total,
          status: o.status,
          payment_method: o.payment_method,
          payment_status: o.payment_status,
          date: String(o.created_at || '').slice(0, 10),
        })),
      },
      b2b_wholesale_and_invoices: {
        wholesale_orders_count: b2bOrders.length,
        wholesale_orders_value: b2bOrders.reduce((s: number, o: any) => s + Number(o.total_amount || 0), 0),
        recent_wholesale_orders: b2bOrders.slice(0, 10).map((o: any) => ({
          order_no: o.order_no,
          buyer: o.buyer_name,
          amount: o.total_amount,
          status: o.status,
          payment_status: o.payment_status,
        })),
        b2b_invoices_count: activeB2bInvoices.length,
        b2b_invoices_total_value: activeB2bInvoices.reduce((s: number, i: any) => s + Number(i.grand_total || 0), 0),
        b2b_invoices_unpaid_count: unpaidB2bInvoices.length,
        b2b_invoices_due_amount: unpaidB2bInvoices.reduce(
          (s: number, i: any) => s + Math.max(0, Number(i.grand_total || 0) - Number(i.paid_amount || 0)),
          0
        ),
        latest_b2b_invoices: activeB2bInvoices.slice(0, 15).map((i: any) => ({
          invoice_no: i.invoice_no,
          party: i.party_name,
          date: i.invoice_date,
          grand_total: i.grand_total,
          paid: i.paid_amount,
          qty: i.total_qty,
          status: i.status,
        })),
        recent_party_ledger: partyLedger.slice(0, 10).map((p: any) => ({
          party: p.party_name,
          doc_type: p.doc_type,
          doc_no: p.doc_no,
          debit: p.debit_amount,
          credit: p.credit_amount,
          balance: p.balance,
          date: p.entry_date,
        })),
      },
      coupons: {
        total_coupons: coupons.length,
        active_coupons_count: activeCoupons.length,
        coupons_list: coupons.slice(0, 20).map((c: any) => ({
          code: c.code,
          type: c.type,
          value: c.value,
          min_amount: c.min_amount,
          used_count: c.used_count,
          usage_limit: c.usage_limit,
          is_active: c.is_active,
          valid_to: c.valid_to,
        })),
      },
      marketplace: {
        orders_count: mktOrders.length,
        settlements_gross: mktSettlements.reduce((s: number, x: any) => s + Number(x.gross_sales || 0), 0),
        settlements_payout: mktSettlements.reduce((s: number, x: any) => s + Number(x.net_bank_payout || 0), 0),
      },
      inventory: {
        total_styles: products.length,
        live_styles: products.filter((p: any) => p.is_active).length,
        product_names_sample: products.slice(0, 15).map((p: any) => p.name),
        total_skus: variants.length,
        total_finished_pcs: totalFinishedPcs,
        low_stock_skus_count: lowStockVariants.length,
        low_stock_skus_sample: lowStockVariants.slice(0, 10).map((v: any) => ({
          sku: v.sku,
          color: v.color,
          size: v.size,
          stock_qty: v.stock_qty,
        })),
        low_stock_raw_materials_count: lowRawMaterials.length,
        low_stock_raw_materials: lowRawMaterials.slice(0, 10).map((rm: any) => ({
          name: rm.name,
          stock_qty: rm.stock_qty,
          unit: rm.unit,
        })),
        fabric_rolls_count: fabricRolls.length,
        matched_query_variants: matchedVariantDetails.map((v: any) => ({
          sku: v.sku,
          color: v.color,
          size: v.size,
          stock_qty: v.stock_qty,
        })),
      },
      production_and_qc: {
        active_batches_count: activeBatches.length,
        active_batches: activeBatches.slice(0, 8).map((b: any) => ({
          batch_no: b.batch_no,
          status: b.status,
          planned_qty: b.planned_qty,
          completed_qty: b.completed_qty,
        })),
        recent_qc_inspections_count: qcInspections.length,
        recent_qc_inspections: qcInspections.slice(0, 5),
      },
      karigars_and_hr: {
        total_karigars: karigars.length,
        active_karigars_count: activeKarigars.length,
        karigars_list: karigars.map((k: any) => ({
          name: k.name,
          phone: k.phone,
          skill: k.skill_level,
          active: k.active,
        })),
        active_employees_count: activeEmpCount,
        employees_list: employees.slice(0, 30).map((e: any) => ({
          name: e.full_name,
          role: e.role_title,
        })),
        present_today: presentTodayCount,
        outside_geofence_today: outsideGeofenceCount,
        recent_salary_slips_count: salarySlips.length,
        field_visits_today: fieldVisits.length,
        pending_vasooli_count: pendingVasooli.length,
        pending_vasooli_amount: pendingVasooliAmt,
      },
      procurement_and_logistics: {
        suppliers_count: suppliers.length,
        purchase_orders_count: purchaseOrders.length,
        recent_purchase_orders: purchaseOrders.slice(0, 10).map((po: any) => ({
          po_no: po.po_no,
          status: po.status,
          total_amount: po.total_amount,
          paid_amount: po.paid_amount,
        })),
        recent_shipments_count: shipments.length,
        recent_shipments: shipments.slice(0, 8).map((s: any) => ({
          courier: s.courier,
          awb: s.awb,
          status: s.status,
        })),
      },
      finance_and_crm: {
        total_cash_bank_balance: totalBankCash,
        accounts: accounts.map((a: any) => ({
          name: a.account_name,
          balance: a.current_balance,
        })),
        today_expenses: todayExpensesAmt,
        month_expenses: monthExpensesAmt,
        recent_expenses: expenses.slice(0, 8).map((e: any) => ({
          title: e.title,
          amount: e.amount,
          date: e.expense_date,
        })),
        crm_customers_count: customersCrm.length,
        total_leads: leads.length,
        new_leads: leads.filter((l: any) => l.stage === 'new').length,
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
    let engine: 'gemini' | 'fallback' = 'fallback';
    let usedModel: string | null = null;
    let geminiErrorReason = geminiKey ? '' : 'missing_gemini_api_key';

    if (geminiKey) {
      const prompt = `
You are "TOLAND Admin Copilot", the private realtime business AI assistant for TOLAND Denim's Sole Super Admin.
Answer the owner's WhatsApp message accurately using ONLY the verified LIVE DATABASE SNAPSHOT below.
NEVER invent or guess numbers, names, or invoice IDs not present in the snapshot. If a count or list is empty/0, clearly say 0 / none found.
If the owner asks for names/lists (e.g., karigar names, B2B invoices, coupons, orders, employees, party ledger, POs), list the exact names/codes/numbers from the snapshot!
Format cleanly for WhatsApp (short *bold* headings, bullet points, ₹ Indian currency format, Hinglish/English matching the owner's tone).
Always start the message with: 🤖 *TOLAND Admin Copilot*

OWNER MESSAGE:
"${messageText}"

LIVE DATABASE SNAPSHOT (${todayIso}):
${JSON.stringify(liveSnapshot, null, 2)}
`;

      for (const model of ['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-lite-latest']) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.15, maxOutputTokens: 900 },
              }),
            }
          );
          if (res.ok) {
            const json = await res.json();
            const candidate = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (candidate) {
              usedModel = model;
              engine = 'gemini';
              const base = candidate.startsWith('🤖') ? candidate : `🤖 *TOLAND Admin Copilot*\n\n${candidate}`;
              replyText = `${base}\n\n_⚡ Gemini AI (${model})_`;
              break;
            } else {
              geminiErrorReason = `${model}:empty_candidate`;
              console.warn(`[Super Admin Copilot] Empty Gemini candidate on ${model}`);
            }
          } else {
            const errSnippet = (await res.text().catch(() => '')).slice(0, 160);
            geminiErrorReason = `${model}:http_${res.status}`;
            console.warn(`[Super Admin Copilot] Gemini HTTP ${res.status} on ${model}:`, errSnippet);
          }
        } catch (err: any) {
          geminiErrorReason = `${model}:${err?.message || 'fetch_error'}`;
          console.warn(`[Super Admin Copilot] Gemini error on ${model}:`, err?.message || err);
        }
      }
    } else {
      console.warn('[Super Admin Copilot] No GEMINI_API_KEY / OCR_API_KEY / GOOGLE_API_KEY configured.');
    }

    // Deterministic intent-aware fallback using liveSnapshot if Gemini is unavailable
    if (!replyText) {
      const qLower = messageText.toLowerCase();
      const extraBlocks: string[] = [];

      if (qLower.includes('karigar') || qLower.includes('staff') || qLower.includes('employee') || qLower.includes('naam')) {
        const kNames = karigars.length > 0
          ? karigars.slice(0, 15).map((k: any) => `• ${k.name}${k.skill_level ? ` (${k.skill_level})` : ''}${k.active === false ? ' [Inactive]' : ''}`).join('\n')
          : '• Koi karigar record nahi mila';
        const eNames = employees.length > 0
          ? employees.slice(0, 10).map((e: any) => `• ${e.full_name}${e.role_title ? ` — ${e.role_title}` : ''}`).join('\n')
          : '';
        extraBlocks.push(`👷 *Karigars (${karigars.length}):*\n${kNames}` + (eNames ? `\n\n👔 *Employees (${employees.length}):*\n${eNames}` : ''));
      }

      if (qLower.includes('invoice') || qLower.includes('bill') || qLower.includes('b2b') || qLower.includes('party')) {
        const invLines = activeB2bInvoices.length > 0
          ? activeB2bInvoices.slice(0, 10).map((i: any) => `• ${i.invoice_no} | ${i.party_name} | ${formatInr(Number(i.grand_total || 0))} (${i.status})`).join('\n')
          : '• Koi B2B invoice nahi mila';
        extraBlocks.push(`🧾 *B2B Invoices (${activeB2bInvoices.length} total, Due ${formatInr(liveSnapshot.b2b_wholesale_and_invoices.b2b_invoices_due_amount)}):*\n${invLines}`);
      }

      if (qLower.includes('coupon') || qLower.includes('discount') || qLower.includes('promo')) {
        const cLines = coupons.length > 0
          ? coupons.slice(0, 15).map((c: any) => `• *${c.code}* — ${c.type === 'percentage' ? `${c.value}%` : formatInr(Number(c.value || 0))} off | Used: ${c.used_count || 0}${c.usage_limit ? `/${c.usage_limit}` : ''} | ${c.is_active ? 'Active' : 'Inactive'}`).join('\n')
          : '• Koi coupon nahi mila';
        extraBlocks.push(`🎟️ *Coupons (${activeCoupons.length} active / ${coupons.length} total):*\n${cLines}`);
      }

      if (matchedVariantDetails.length > 0) {
        extraBlocks.push(
          `🔍 *Matched SKUs (${searchTerm}):*\n` +
            matchedVariantDetails
              .slice(0, 8)
              .map((v: any) => `• ${v.sku}: *${v.stock_qty} pcs*`)
              .join('\n')
        );
      }

      const detailsSection = extraBlocks.length > 0 ? `\n\n${extraBlocks.join('\n\n')}` : '';

      replyText =
        `🤖 *TOLAND Admin Copilot* (${todayIso})\n\n` +
        `🛒 *D2C Orders:* Today ${liveSnapshot.orders_d2c.today_count} (${formatInr(liveSnapshot.orders_d2c.today_revenue)}) | Month: ${liveSnapshot.orders_d2c.month_count} (${formatInr(liveSnapshot.orders_d2c.month_revenue)})\n` +
        `⏳ *Pending Actions:* COD Confirm: ${pendingCod} | UPI Verify: ${pendingUpi}\n` +
        `🧾 *B2B Invoices:* ${activeB2bInvoices.length} | Unpaid: ${unpaidB2bInvoices.length} (${formatInr(liveSnapshot.b2b_wholesale_and_invoices.b2b_invoices_due_amount)} due)\n` +
        `📦 *Finished Stock:* ${totalFinishedPcs.toLocaleString('en-IN')} pcs across ${liveSnapshot.inventory.total_skus} SKUs (${liveSnapshot.inventory.live_styles}/${liveSnapshot.inventory.total_styles} styles live)\n` +
        `🏭 *Production:* ${activeBatches.length} active batches | Low Raw Mat: ${lowRawMaterials.length}\n` +
        `👷 *Karigars & HR:* Karigars ${karigars.length} | Present ${presentTodayCount}/${activeEmpCount} | Pending Vasooli: ${formatInr(pendingVasooliAmt)}\n` +
        `🎟️ *Coupons:* ${activeCoupons.length} active / ${coupons.length} total\n` +
        `💰 *Cash & Bank:* ${formatInr(totalBankCash)} | Month Expenses: ${formatInr(monthExpensesAmt)}` +
        detailsSection +
        `\n\n_⚠️ Fallback Mode (${geminiErrorReason || 'gemini_unavailable'})_`;
    }

    return NextResponse.json({
      success: true,
      engine,
      gemini_model: usedModel,
      gemini_error: engine === 'fallback' ? geminiErrorReason : null,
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
