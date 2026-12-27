import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin, isCopilotAuthorizedPhone, isDirectorUser } from '@/lib/rbac';
import { getMediaUrl } from '@/lib/media';
import { generateRequestedDocuments } from '@/lib/copilot-report-generator';
import { listDirectorApprovals } from '@/lib/director-approvals';
import { decodeStageMeta } from '@/lib/production-stages-helper';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function extractLast10(phone: string | null | undefined): string {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;
}

async function safeQuery<T = any>(
  label: string,
  promise: Promise<{ data: T[] | null; error: any }>
): Promise<T[]> {
  try {
    const { data, error } = await promise;
    if (error) {
      console.warn(`[Super Admin Copilot DB Warning] ${label}: ${error.message || JSON.stringify(error)}`);
      return [];
    }
    return Array.isArray(data) ? data : [];
  } catch (err: any) {
    console.warn(`[Super Admin Copilot DB Exception] ${label}: ${err?.message || err}`);
    return [];
  }
}

const STOP_WORDS = new Set([
  'ka', 'ki', 'ke', 'ko', 'me', 'se', 'par', 'pe', 'hai', 'hain', 'ho', 'tha', 'the',
  'kon', 'kaun', 'kya', 'kitne', 'kitna', 'kitni', 'batao', 'dikhao', 'bhejo', 'check',
  'karo', 'karke', 'do', 'dena', 'aaj', 'kal', 'abhi', 'latest', 'letest', 'show', 'list',
  'all', 'total', 'details', 'detail', 'status', 'data', 'info', 'about', 'for', 'and',
  'or', 'is', 'are', 'who', 'what', 'how', 'many', 'much', 'image', 'photo', 'pic',
  'pics', 'size', 'lot', 'design', 'employee', 'karigar', 'product', 'stock', 'order',
  'orders', 'invoice', 'invoices', 'bill', 'bills', 'coupon', 'coupons', 'fir', 'phir',
  'naam', 'name', 'directory', 'customer', 'customers', 'attendance', 'fse',
]);

function extractSearchTokens(message: string): { terms: string[]; sizeFilter: string | null } {
  const sizeMatch = message.match(/\bsize[\s\-_:]*([0-9]{2}|[smlx]{1,3})\b/i);
  const sizeFilter = sizeMatch?.[1] ? sizeMatch[1].toUpperCase() : null;
  const cleaned = message
    .replace(/\bsize[\s\-_:]*([0-9]{2}|[smlx]{1,3})\b/gi, ' ')
    .replace(/[^\w\s-]/g, ' ');
  const tokens = cleaned
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t.toLowerCase()));
  return { terms: Array.from(new Set(tokens)).slice(0, 4), sizeFilter };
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
      isCopilotAuthorizedPhone(senderLast10);

    if (!isBridgeVerified) {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || (!isPrimarySuperAdmin(user) && !isDirectorUser(user))) {
        return NextResponse.json(
          { error: 'Forbidden: Strictly restricted to Primary Super Admin and Company Directors' },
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
    const qLower = messageText.toLowerCase();

    const lotMatch = messageText.match(/\b(?:lot|design)[\s\-_#]*([0-9]+[a-z]*)/i);
    const skuMatch = messageText.match(/\b(TPL-[A-Z0-9-]+)\b/i);
    const explicitSearch = (skuMatch?.[1] || lotMatch?.[1] || '').trim();
    const { terms: searchTerms, sizeFilter } = extractSearchTokens(messageText);
    const primaryTerm = explicitSearch || searchTerms[0] || '';

    // 1. Core realtime snapshot with verified column names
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
      recentAtt,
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
      profiles,
      adminUsers,
    ] = await Promise.all([
      safeQuery(
        'orders',
        adminDb
          .from('orders')
          .select('id, order_no, total, status, payment_method, payment_status, address_snapshot, created_at')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        'erp_wholesale_orders',
        adminDb
          .from('erp_wholesale_orders')
          .select('id, order_no, buyer_name, total_amount, payment_status, status, created_at')
          .order('created_at', { ascending: false })
          .limit(100)
      ),
      safeQuery(
        'erp_b2b_invoices',
        adminDb
          .from('erp_b2b_invoices')
          .select('id, invoice_no, party_name, invoice_date, grand_total, paid_amount, total_qty, status')
          .order('invoice_date', { ascending: false })
          .limit(50)
      ),
      safeQuery(
        'erp_party_ledger',
        adminDb
          .from('erp_party_ledger')
          .select('id, party_name, entry_date, doc_type, doc_no, debit_amount, credit_amount, balance')
          .order('entry_date', { ascending: false })
          .limit(30)
      ),
      safeQuery(
        'erp_marketplace_orders',
        adminDb
          .from('erp_marketplace_orders')
          .select('id, channel, total_order_value, order_status, order_date')
          .limit(200)
      ),
      safeQuery(
        'erp_marketplace_settlements',
        adminDb
          .from('erp_marketplace_settlements')
          .select('id, channel, gross_sales, net_bank_payout')
          .limit(100)
      ),
      safeQuery('products', adminDb.from('products').select('id, name, slug, is_active').limit(300)),
      safeQuery(
        'product_variants',
        adminDb
          .from('product_variants')
          .select('id, product_id, sku, size, color, fit, wash, stock_qty, price')
          .limit(5000)
      ),
      safeQuery(
        'raw_materials',
        adminDb
          .from('raw_materials')
          .select('id, name, type, unit, stock_qty, reorder_level, unit_price')
          .limit(200)
      ),
      safeQuery(
        'erp_fabric_rolls',
        adminDb.from('erp_fabric_rolls').select('*').limit(100)
      ),
      safeQuery(
        'production_orders',
        adminDb
          .from('production_orders')
          .select('id, order_no, status, planned_qty, completed_qty, notes, size_allocations')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        'erp_qc_inspections',
        adminDb
          .from('erp_qc_inspections')
          .select('id, qc_no, inspection_type, status, created_at')
          .order('created_at', { ascending: false })
          .limit(30)
      ),
      safeQuery(
        'erp_karigars',
        adminDb
          .from('erp_karigars')
          .select('id, name, phone, department, rate_per_piece, is_active')
          .order('name', { ascending: true })
          .limit(150)
      ),
      safeQuery(
        'erp_employees',
        adminDb
          .from('erp_employees')
          .select('id, emp_code, name, phone, designation, department, employment_type, is_active')
          .order('name', { ascending: true })
          .limit(150)
      ),
      safeQuery(
        'erp_employee_attendance',
        adminDb
          .from('erp_employee_attendance')
          .select('id, employee_id, date, status, overtime_hours, check_in_at, check_out_at, source')
          .order('date', { ascending: false })
          .limit(100)
      ),
      safeQuery(
        'erp_salary_slips',
        adminDb
          .from('erp_salary_slips')
          .select('id, slip_no, salary_month, net_payable, status')
          .order('created_at', { ascending: false })
          .limit(30)
      ),
      safeQuery(
        'field_visits',
        adminDb
          .from('field_visits')
          .select('id, visit_no, rep_name, rep_phone, beat_city, shop_name, owner_name, outcome, created_at')
          .order('created_at', { ascending: false })
          .limit(50)
      ),
      safeQuery(
        'field_collections',
        adminDb
          .from('field_collections')
          .select('id, receipt_no, rep_name, shop_name, amount, payment_mode, status, created_at')
          .order('created_at', { ascending: false })
          .limit(100)
      ),
      safeQuery(
        'erp_financial_accounts',
        adminDb
          .from('erp_financial_accounts')
          .select('id, account_name, account_type, current_balance, is_active')
          .eq('is_active', true)
      ),
      safeQuery(
        'erp_expenses',
        adminDb
          .from('erp_expenses')
          .select('id, title, amount, expense_date')
          .order('expense_date', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        'purchase_orders',
        adminDb
          .from('purchase_orders')
          .select('id, po_no, status, total_amount, paid_amount, created_at')
          .order('created_at', { ascending: false })
          .limit(50)
      ),
      safeQuery('suppliers', adminDb.from('suppliers').select('id, name, phone').limit(100)),
      safeQuery(
        'coupons',
        adminDb
          .from('coupons')
          .select('id, code, type, value, min_amount, usage_limit, used_count, valid_to, is_active')
          .order('created_at', { ascending: false })
          .limit(50)
      ),
      safeQuery(
        'shipments',
        adminDb
          .from('shipments')
          .select('id, order_id, courier, awb, status, created_at')
          .order('created_at', { ascending: false })
          .limit(30)
      ),
      safeQuery(
        'customers_crm',
        adminDb
          .from('customers_crm')
          .select('id, name, phone, stage, source')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        'leads',
        adminDb
          .from('leads')
          .select('id, name, phone, stage, source')
          .order('created_at', { ascending: false })
          .limit(200)
      ),
      safeQuery(
        'profiles',
        adminDb
          .from('profiles')
          .select('id, full_name, phone, role')
          .limit(200)
      ),
      safeQuery(
        'admin_allowlist',
        adminDb
          .from('admin_allowlist')
          .select('email, role, is_active')
          .limit(50)
      ),
    ]);

    // 2. Intent-Based Dynamic Module Queries
    const dynamicModules: Record<string, any> = {};
    const dynamicPromises: Promise<void>[] = [];

    const wantsKarigarOps = /karigar|majdoor|wage|hisab|piece|rate|stitch|cutting|washing|finishing|packing|embroidery|tailor|attendance/.test(qLower);
    const wantsAccountingOps = /voucher|accounting|ledger|payable|supplier|credit|debit|note|gst|tax|khata|expense|day\s*book/.test(qLower);
    const wantsManufacturingOps = /machine|downtime|bundle|scan|job|challan|bom|costing|tech|wash|recipe|stage|operation|karigar/.test(qLower);
    const wantsLogisticsOps = /bilty|transporter|bin|warehouse|rack|stock\s*ledger|po item|delivery|dispatch|shipment/.test(qLower);
    const wantsOrderItemOps = /item|review|rating|history|tier|return|cancel|refund/.test(qLower);
    const wantsHrOps = /leave|chutti|advance|salary|payroll|hr|employee|staff|fse|field|attendance|hajri|present|absent|slip/.test(qLower);
    const wantsCrmFieldOps = /followup|follow|activity|activities|audit|kisne|entry|field|fse|sample|kit|ta|da|crm|lead|customer|directory/.test(qLower);
    const wantsMktWaOps = /discrepancy|claim|marketplace|amazon|flipkart|meesho|whatsapp|campaign|template|autoreply/.test(qLower);
    const wantsImages =
      /\b(image|images|photo|photos|pic|pics|tasveer)\b/.test(qLower) ||
      (/\bdikhao\b/.test(qLower) &&
        !/\b(catalog|list|directory|invoice|invoices|bill|bills|order|orders|coupon|coupons|karigar|employee)\b/.test(
          qLower
        ));

    if (wantsKarigarOps) {
      dynamicPromises.push(
        Promise.all([
          safeQuery('erp_karigar_wages', adminDb.from('erp_karigar_wages').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('erp_karigar_advances', adminDb.from('erp_karigar_advances').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('erp_karigar_attendance', adminDb.from('erp_karigar_attendance').select('*').order('created_at', { ascending: false }).limit(30)),
          safeQuery('erp_karigar_rates', adminDb.from('erp_karigar_rates').select('*').limit(20)),
        ]).then(([wages, advances, attendance, rates]) => {
          dynamicModules.karigar_ops = { wages, advances, attendance, rates };
        })
      );
    }

    if (wantsAccountingOps) {
      dynamicPromises.push(
        Promise.all([
          safeQuery('erp_accounting_vouchers', adminDb.from('erp_accounting_vouchers').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('erp_credit_debit_notes', adminDb.from('erp_credit_debit_notes').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('erp_supplier_ledger', adminDb.from('erp_supplier_ledger').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('erp_expense_categories', adminDb.from('erp_expense_categories').select('*').limit(30)),
        ]).then(([vouchers, credit_debit_notes, supplier_ledger, expense_categories]) => {
          dynamicModules.accounting_ops = { vouchers, credit_debit_notes, supplier_ledger, expense_categories };
        })
      );
    }

    if (wantsManufacturingOps) {
      dynamicPromises.push(
        Promise.all([
          safeQuery('erp_machines', adminDb.from('erp_machines').select('*').limit(30)),
          safeQuery('erp_machine_downtime', adminDb.from('erp_machine_downtime').select('*').order('created_at', { ascending: false }).limit(15)),
          safeQuery('erp_production_bundles', adminDb.from('erp_production_bundles').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('erp_job_work_challans', adminDb.from('erp_job_work_challans').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('boms', adminDb.from('boms').select('*').limit(20)),
          safeQuery('erp_costings', adminDb.from('erp_costings').select('*').order('created_at', { ascending: false }).limit(15)),
          safeQuery('erp_washing_recipes', adminDb.from('erp_washing_recipes').select('*').limit(15)),
          safeQuery('erp_tech_packs', adminDb.from('erp_tech_packs').select('*').limit(15)),
        ]).then(([machines, downtime, bundles, job_work_challans, boms, costings, washing_recipes, tech_packs]) => {
          dynamicModules.manufacturing_ops = {
            machines,
            downtime,
            bundles,
            job_work_challans,
            boms,
            costings,
            washing_recipes,
            tech_packs,
          };
        })
      );
    }

    if (wantsLogisticsOps) {
      dynamicPromises.push(
        Promise.all([
          safeQuery('erp_shipment_bilty', adminDb.from('erp_shipment_bilty').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('erp_transporters', adminDb.from('erp_transporters').select('*').limit(30)),
          safeQuery('erp_warehouse_bins', adminDb.from('erp_warehouse_bins').select('*').limit(40)),
          safeQuery('stock_ledger', adminDb.from('stock_ledger').select('*').order('created_at', { ascending: false }).limit(20)),
        ]).then(([bilty, transporters, warehouse_bins, stock_ledger]) => {
          dynamicModules.logistics_ops = { bilty, transporters, warehouse_bins, stock_ledger };
        })
      );
    }

    if (wantsOrderItemOps) {
      dynamicPromises.push(
        Promise.all([
          safeQuery('order_items', adminDb.from('order_items').select('*').order('created_at', { ascending: false }).limit(25)),
          safeQuery('reviews', adminDb.from('reviews').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('b2b_price_tiers', adminDb.from('b2b_price_tiers').select('*').limit(20)),
          safeQuery('returns', adminDb.from('returns').select('*').order('created_at', { ascending: false }).limit(50)),
        ]).then(([order_items, reviews, b2b_price_tiers, returns]) => {
          dynamicModules.order_and_catalog_ops = { order_items, reviews, b2b_price_tiers, returns };
        })
      );
    }

    if (wantsHrOps) {
      dynamicPromises.push(
        Promise.all([
          safeQuery('erp_employee_advances', adminDb.from('erp_employee_advances').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('erp_leave_requests', adminDb.from('erp_leave_requests').select('*').order('created_at', { ascending: false }).limit(20)),
        ]).then(([employee_advances, leave_requests]) => {
          dynamicModules.hr_ops = { employee_advances, leave_requests };
        })
      );
    }

    if (wantsCrmFieldOps) {
      dynamicPromises.push(
        Promise.all([
          safeQuery('followups', adminDb.from('followups').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('activities', adminDb.from('activities').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('field_expenses', adminDb.from('field_expenses').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('field_sample_kits', adminDb.from('field_sample_kits').select('*').order('created_at', { ascending: false }).limit(20)),
        ]).then(([followups, activities, field_expenses, field_sample_kits]) => {
          dynamicModules.crm_and_field_ops = { followups, activities, field_expenses, field_sample_kits };
        })
      );
    }

    if (wantsMktWaOps) {
      dynamicPromises.push(
        Promise.all([
          safeQuery('erp_marketplace_discrepancies', adminDb.from('erp_marketplace_discrepancies').select('*').order('created_at', { ascending: false }).limit(20)),
          safeQuery('wa_campaigns', adminDb.from('wa_campaigns').select('id, name, status, sent_count, created_at').order('created_at', { ascending: false }).limit(15)),
          safeQuery('wa_autoreply_rules', adminDb.from('wa_autoreply_rules').select('id, keyword, is_active').limit(20)),
        ]).then(([marketplace_discrepancies, wa_campaigns, wa_autoreply_rules]) => {
          dynamicModules.marketplace_and_whatsapp_ops = {
            marketplace_discrepancies,
            wa_campaigns,
            wa_autoreply_rules,
          };
        })
      );
    }

    if (dynamicPromises.length > 0) {
      await Promise.all(dynamicPromises);
    }

    // 3. Entity & Product Search across loaded tables
    const productById = new Map<string, any>();
    for (const p of products) productById.set(p.id, p);

    const empById = new Map<string, any>();
    for (const e of employees) empById.set(e.id, e);

    const matchedVariants = variants.filter((v: any) => {
      const pName = String(productById.get(v.product_id)?.name || '').toLowerCase();
      const haystack = `${v.sku || ''} ${v.color || ''} ${pName}`.toLowerCase();
      const termMatch = primaryTerm ? haystack.includes(primaryTerm.toLowerCase()) : false;
      const sizeOk = sizeFilter ? String(v.size || '').toUpperCase() === sizeFilter : true;
      return termMatch && sizeOk;
    });

    const entitySearchMatches: Record<string, any[]> = {};
    if (searchTerms.length > 0) {
      const matchesAny = (val: string) =>
        searchTerms.some((t) => val.toLowerCase().includes(t.toLowerCase()));

      const empHits = employees.filter((e: any) =>
        matchesAny(`${e.name || ''} ${e.designation || ''} ${e.department || ''} ${e.phone || ''}`)
      );
      const karigarHits = karigars.filter((k: any) =>
        matchesAny(`${k.name || ''} ${k.department || ''} ${k.phone || ''}`)
      );
      const crmHits = customersCrm.filter((c: any) => matchesAny(`${c.name || ''} ${c.phone || ''}`));
      const leadHits = leads.filter((l: any) => matchesAny(`${l.name || ''} ${l.phone || ''}`));
      const profileHits = profiles.filter((p: any) => matchesAny(`${p.full_name || ''} ${p.phone || ''} ${p.role || ''}`));
      const adminHits = adminUsers.filter((a: any) => matchesAny(`${a.email || ''} ${a.role || ''}`));
      const supplierHits = suppliers.filter((s: any) => matchesAny(`${s.name || ''} ${s.phone || ''}`));
      const productHits = products.filter((p: any) => matchesAny(`${p.name || ''} ${p.slug || ''}`));
      const invoiceHits = b2bInvoices.filter((i: any) => matchesAny(`${i.party_name || ''} ${i.invoice_no || ''}`));

      if (empHits.length) entitySearchMatches.employees = empHits.slice(0, 10);
      if (karigarHits.length) entitySearchMatches.karigars = karigarHits.slice(0, 10);
      if (crmHits.length) entitySearchMatches.customers_crm = crmHits.slice(0, 10);
      if (leadHits.length) entitySearchMatches.leads = leadHits.slice(0, 10);
      if (profileHits.length) entitySearchMatches.profiles = profileHits.slice(0, 10);
      if (adminHits.length) entitySearchMatches.admin_allowlist = adminHits.slice(0, 10);
      if (supplierHits.length) entitySearchMatches.suppliers = supplierHits.slice(0, 10);
      if (productHits.length) entitySearchMatches.products = productHits.slice(0, 10);
      if (invoiceHits.length) entitySearchMatches.b2b_invoices = invoiceHits.slice(0, 10);
    }

    // Resolve media images strictly for the requested product(s) — never send random fallback images
    const mediaImages: Array<{ url: string; caption: string }> = [];
    if (wantsImages) {
      const targetProductMap = new Map<string, any>();
      for (const p of entitySearchMatches.products || []) {
        if (p?.id) targetProductMap.set(p.id, p);
      }
      for (const v of matchedVariants) {
        const prod = productById.get(v.product_id);
        if (prod?.id) targetProductMap.set(prod.id, prod);
      }
      if (targetProductMap.size === 0 && primaryTerm) {
        for (const p of products) {
          if (String(p.name || '').toLowerCase().includes(primaryTerm.toLowerCase())) {
            targetProductMap.set(p.id, p);
          }
        }
      }

      // Only if the user didn't name any specific product/lot/SKU, show up to 3 active products
      const hasSpecificProductQuery = Boolean(explicitSearch || searchTerms.length > 0);
      const targetProducts =
        targetProductMap.size > 0
          ? Array.from(targetProductMap.values()).slice(0, 3)
          : hasSpecificProductQuery
          ? []
          : products.filter((p: any) => p.is_active).slice(0, 3);

      if (targetProducts.length > 0) {
        const targetIds = targetProducts.map((p: any) => p.id);
        const matchedVariantIds = new Set(matchedVariants.map((v: any) => v.id));
        const productImages = await safeQuery(
          'product_images',
          adminDb
            .from('product_images')
            .select('id, product_id, variant_id, path, sort')
            .in('product_id', targetIds)
            .order('sort', { ascending: true })
        );

        for (const p of targetProducts) {
          if (mediaImages.length >= 3) break;
          const pImgs = productImages.filter((pi: any) => pi.product_id === p.id && pi.path);
          const preferredImg =
            pImgs.find((pi: any) => pi.variant_id && matchedVariantIds.has(pi.variant_id)) || pImgs[0];
          if (preferredImg) {
            const url = getMediaUrl(preferredImg.path, 'product-images');
            if (url) {
              mediaImages.push({ url, caption: `📸 ${p.name}` });
            }
          }
        }
      }
    }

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

    const totalFinishedPcs = variants.reduce((s: number, v: any) => s + Number(v.stock_qty || 0), 0);
    const lowStockVariants = variants.filter((v: any) => Number(v.stock_qty || 0) <= 5);
    const lowRawMaterials = rawMaterials.filter(
      (rm: any) => Number(rm.stock_qty || 0) <= Number(rm.reorder_level || 10)
    );
    const activeBatches = prodBatches.filter(
      (b: any) => b.status !== 'completed' && b.status !== 'cancelled'
    );
    const activeKarigars = karigars.filter((k: any) => k.is_active !== false);
    const activeEmployees = employees.filter((e: any) => e.is_active !== false);
    const fseEmployees = activeEmployees.filter(
      (e: any) =>
        e.department === 'sales_field' ||
        String(e.designation || '').toLowerCase().includes('fse') ||
        String(e.designation || '').toLowerCase().includes('field')
    );

    const todayAtt = recentAtt.filter((a: any) => String(a.date || '') === todayIso);
    const presentTodayCount = todayAtt.filter(
      (a: any) => a.status === 'present' || a.status === 'half_day'
    ).length;

    const todayVisits = fieldVisits.filter((v: any) => String(v.created_at || '').startsWith(todayIso));
    const pendingVasooli = collections.filter((c: any) => c.status === 'pending_verification');
    const pendingVasooliAmt = pendingVasooli.reduce((s: number, c: any) => s + Number(c.amount || 0), 0);
    const totalBankCash = accounts.reduce((s: number, a: any) => s + Number(a.current_balance || 0), 0);
    const todayExpensesAmt = expenses
      .filter((e: any) => String(e.expense_date || '') === todayIso)
      .reduce((s: number, e: any) => s + Number(e.amount || 0), 0);
    const monthExpensesAmt = expenses
      .filter((e: any) => String(e.expense_date || '').startsWith(monthPrefix))
      .reduce((s: number, e: any) => s + Number(e.amount || 0), 0);

    const activeB2bInvoices = b2bInvoices.filter((inv: any) => inv.status !== 'cancelled');
    const unpaidB2bInvoices = activeB2bInvoices.filter(
      (inv: any) => inv.status === 'unpaid' || inv.status === 'partial'
    );
    const activeCoupons = coupons.filter((c: any) => c.is_active);

    const liveSnapshot = {
      date: todayIso,
      entity_search_matches: entitySearchMatches,
      matched_variants: matchedVariants.slice(0, 20).map((v: any) => ({
        product: productById.get(v.product_id)?.name || null,
        sku: v.sku,
        color: v.color,
        size: v.size,
        stock_qty: v.stock_qty,
        price: v.price,
      })),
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
        recent_party_ledger: partyLedger.slice(0, 10),
      },
      coupons: {
        total_coupons: coupons.length,
        active_coupons_count: activeCoupons.length,
        coupons_list: coupons.slice(0, 20),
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
        low_stock_skus_sample: lowStockVariants.slice(0, 10),
        low_stock_raw_materials_count: lowRawMaterials.length,
        low_stock_raw_materials: lowRawMaterials.slice(0, 10),
        fabric_rolls_count: fabricRolls.length,
      },
      production_and_qc: {
        active_batches_count: activeBatches.length,
        active_batches: activeBatches.slice(0, 8),
        recent_qc_inspections_count: qcInspections.length,
        recent_qc_inspections: qcInspections.slice(0, 5),
      },
      karigars_and_hr: {
        total_karigars: karigars.length,
        active_karigars_count: activeKarigars.length,
        karigars_list: karigars.map((k: any) => ({
          name: k.name,
          department: k.department,
          rate_per_piece: k.rate_per_piece,
          phone: k.phone,
          is_active: k.is_active,
        })),
        active_employees_count: activeEmployees.length,
        employees_list: activeEmployees.slice(0, 40).map((e: any) => ({
          emp_code: e.emp_code,
          name: e.name,
          designation: e.designation,
          department: e.department,
          phone: e.phone,
        })),
        fse_field_sales_count: fseEmployees.length,
        fse_field_sales_team: fseEmployees.map((e: any) => ({
          emp_code: e.emp_code,
          name: e.name,
          designation: e.designation,
          phone: e.phone,
        })),
        present_today_count: presentTodayCount,
        today_attendance_records: todayAtt.slice(0, 30).map((a: any) => ({
          employee_name: empById.get(a.employee_id)?.name || a.employee_id,
          department: empById.get(a.employee_id)?.department || null,
          status: a.status,
          overtime_hours: a.overtime_hours,
          source: a.source,
        })),
        latest_attendance_records: recentAtt.slice(0, 20).map((a: any) => ({
          date: a.date,
          employee_name: empById.get(a.employee_id)?.name || a.employee_id,
          status: a.status,
        })),
        recent_salary_slips_count: salarySlips.length,
        field_visits_today_count: todayVisits.length,
        recent_field_visits: fieldVisits.slice(0, 15),
        pending_vasooli_count: pendingVasooli.length,
        pending_vasooli_amount: pendingVasooliAmt,
        recent_collections: collections.slice(0, 10),
      },
      procurement_and_logistics: {
        suppliers_count: suppliers.length,
        purchase_orders_count: purchaseOrders.length,
        recent_purchase_orders: purchaseOrders.slice(0, 10),
        recent_shipments_count: shipments.length,
        recent_shipments: shipments.slice(0, 8),
      },
      finance_and_crm: {
        total_cash_bank_balance: totalBankCash,
        accounts: accounts.map((a: any) => ({ name: a.account_name, balance: a.current_balance })),
        today_expenses: todayExpensesAmt,
        month_expenses: monthExpensesAmt,
        recent_expenses: expenses.slice(0, 8),
        crm_customers_count: customersCrm.length,
        crm_customers_directory: customersCrm.slice(0, 35).map((c: any) => ({
          name: c.name,
          phone: c.phone,
          stage: c.stage,
          source: c.source,
        })),
        total_leads: leads.length,
        new_leads: leads.filter((l: any) => l.stage === 'new').length,
        recent_leads: leads.slice(0, 15),
      },
      dynamic_modules: dynamicModules,
      director_approvals: await listDirectorApprovals()
        .then((reqs) => ({
          pending_count: reqs.filter((r) => r.status === 'pending').length,
          pending_requests: reqs
            .filter((r) => r.status === 'pending')
            .slice(0, 10)
            .map((r) => ({
              title: r.title,
              module: r.module,
              amount: r.amount,
              required_count: r.required_count,
              approved_by: r.votes.filter((v) => v.decision === 'approved').map((v) => v.director_name),
            })),
        }))
        .catch(() => ({ pending_count: 0, pending_requests: [] })),
      cutting_stage_details: (prodBatches || []).slice(0, 20).map((b: any) => {
        const cutSt = Array.isArray(b.stages)
          ? b.stages.find((s: any) => s.stage === 'cutting')
          : null;
        const { masterName, meta } = cutSt ? decodeStageMeta(cutSt) : { masterName: '', meta: {} };
        return {
          order_no: b.order_no,
          master: masterName || null,
          fabric: meta.fabric_name || null,
          roll_no: meta.roll_no || null,
          net_used_meters: meta.net_used_meters ?? null,
          meters_per_piece: meta.meters_per_piece ?? null,
        };
      }),
      media_images_found: mediaImages.length,
    };

    const mediaDocuments = generateRequestedDocuments(
      messageText,
      {
        orders: d2cOrders,
        b2bInvoices,
        wholesaleOrders: b2bOrders,
        products,
        variants,
        rawMaterials,
        fabricRolls,
        productionOrders: prodBatches,
        qcInspections,
        karigars,
        karigarChallans: (dynamicModules as any)?.manufacturing_ops?.job_work_challans || [],
        employees,
        todayAtt,
        salarySlips,
        fieldVisits,
        collections,
        expenses,
        accounts,
        purchaseOrders,
        suppliers,
        coupons,
        shipments,
        customersCrm,
        leads,
        partyLedger,
        mktOrders,
        mktSettlements,
        dynamicModules,
      },
      todayIso,
      [...(explicitSearch ? [explicitSearch] : []), ...searchTerms]
    );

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
Check "entity_search_matches", "matched_variants", "karigars_and_hr", "finance_and_crm.crm_customers_directory", and "dynamic_modules" carefully for names, roles, departments (like stitching, sales_field/FSE), attendance, and customer directories.
If media_images_found > 0, mention that the product image(s) are attached below.
${mediaDocuments.length > 0 ? `IMPORTANT: ${mediaDocuments.length} downloadable report file(s) (${mediaDocuments.map((d) => d.fileName).join(', ')}) have ALREADY been generated and attached below. Briefly summarize key highlights and confirm the file is attached.` : ''}
Format cleanly for WhatsApp (short *bold* headings, bullet points, ₹ Indian currency format, Hinglish/English matching the owner's tone).
Always start the message with: 🤖 *TOLAND Admin Copilot*

OWNER MESSAGE:
"${messageText}"

LIVE DATABASE SNAPSHOT (${todayIso}):
${JSON.stringify(liveSnapshot, null, 2)}
`;

      for (const model of ['gemini-flash-lite-latest', 'gemini-flash-latest']) {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: { temperature: 0.15, maxOutputTokens: 2500 },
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
              replyText = `${base}\n\n_⚡ Toland AI_`;
              break;
            } else {
              geminiErrorReason = `${model}:empty_candidate`;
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
    }

    if (!replyText) {
      replyText =
        `🤖 *TOLAND Admin Copilot* (${todayIso})\n\n` +
        `🛒 *D2C Orders:* Today ${liveSnapshot.orders_d2c.today_count} (${formatInr(liveSnapshot.orders_d2c.today_revenue)}) | Month: ${liveSnapshot.orders_d2c.month_count} (${formatInr(liveSnapshot.orders_d2c.month_revenue)})\n` +
        `🧾 *B2B Invoices:* ${activeB2bInvoices.length} | Unpaid: ${unpaidB2bInvoices.length}\n` +
        `📦 *Finished Stock:* ${totalFinishedPcs.toLocaleString('en-IN')} pcs across ${liveSnapshot.inventory.total_skus} SKUs\n` +
        `👷 *Karigars & HR:* Karigars ${karigars.length} | Employees ${activeEmployees.length} | FSE ${fseEmployees.length} | Present ${presentTodayCount}\n` +
        `👥 *CRM Customers:* ${customersCrm.length} | Leads: ${leads.length}\n` +
        `💰 *Cash & Bank:* ${formatInr(totalBankCash)} | Month Expenses: ${formatInr(monthExpensesAmt)}\n\n` +
        `_⚠️ Toland AI Fallback (${geminiErrorReason || 'unavailable'})_`;
    }

    return NextResponse.json({
      success: true,
      engine,
      gemini_model: usedModel,
      gemini_error: engine === 'fallback' ? geminiErrorReason : null,
      reply: replyText,
      media_images: mediaImages,
      media_documents: mediaDocuments,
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
