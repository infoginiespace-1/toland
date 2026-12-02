import React from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import {
  isPrimarySuperAdmin,
  resolveUserPermissions,
  resolveUserRole,
  PERMISSION_GROUPS,
  ROLE_META,
  type AdminModule,
} from '@/lib/rbac';
import { EmployeeSelfDesk } from '@/components/admin/employee-self-desk';
import {
  Package,
  ShoppingBag,
  TrendingUp,
  MessageSquare,
  Users,
  Plus,
  ArrowRight,
  AlertTriangle,
  QrCode,
  Tag,
  Layers,
  Sparkles,
  Star,
  Factory,
  Boxes,
  ClipboardList,
  Store,
  Contact,
  CalendarClock,
  ShieldCheck,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profileRow } = user
    ? await (supabase as any)
        .from('profiles')
        .select('role, permissions, name')
        .eq('id', user.id)
        .maybeSingle()
    : { data: null };

  const effectiveAuth = user
    ? {
        email: user.email,
        phone: user.phone,
        app_metadata: {
          ...(user.app_metadata || {}),
          ...(profileRow?.role ? { role: profileRow.role } : {}),
          ...(profileRow && profileRow.permissions !== undefined
            ? { permissions: profileRow.permissions }
            : {}),
        },
        user_metadata: user.user_metadata,
      }
    : null;

  const isSuperAdmin = isPrimarySuperAdmin(user);
  const role = resolveUserRole(effectiveAuth);
  const permissions = resolveUserPermissions(effectiveAuth);
  const permSet = new Set<AdminModule>(permissions);

  const can = (m: AdminModule) => isSuperAdmin || permSet.has(m);
  const canAny = (mods: AdminModule[]) => isSuperAdmin || mods.some((m) => permSet.has(m));

  const showStorefront = canAny(['orders', 'products', 'reviews', 'returns', 'coupons', 'categories', 'banners']);
  const showErp = canAny([
    'erp_overview',
    'erp_raw_materials',
    'erp_suppliers',
    'erp_purchase_orders',
    'erp_production',
    'erp_qc',
    'erp_job_work',
    'erp_payroll',
    'erp_expenses',
    'erp_wholesale',
    'erp_invoices',
    'erp_fabric_rolls',
    'erp_warehouse_bins',
    'erp_transporters',
    'erp_costing',
    'erp_sales_analytics',
    'erp_accounting',
    'erp_cash_bank',
    'erp_payables',
    'erp_gst_reports',
  ]);
  const showMarketplaces = can('erp_marketplaces');
  const showCrm = canAny(['crm_leads', 'crm_customers', 'crm_followups', 'crm_activities']);
  const showWhatsapp = canAny(['wa_inbox', 'wa_campaigns', 'wa_templates', 'wa_autoreplies', 'wa_settings']);

  // Fetch ONLY data for modules the logged-in user has access to
  const [
    productsRes,
    ordersCountRes,
    reviewsRes,
    recentOrdersRes,
    allOrdersRes,
    waCountRes,
    recentWaRes,
    waSessionRes,
    rawMatRes,
    prodOrdersRes,
    poRes,
    expensesRes,
    mktOrdersRes,
    mktSettleRes,
    leadsRes,
    customersRes,
    followupsRes,
    returnsHistoryRes,
    machinesRes,
    fieldCollectionsRes,
    fieldExpensesRes,
    leaveRequestsRes,
    salarySlipsRes,
  ] = await Promise.all([
    can('products')
      ? supabase.from('products').select('*', { count: 'exact', head: true })
      : Promise.resolve({ count: 0 }),
    can('orders')
      ? supabase.from('orders').select('*', { count: 'exact', head: true })
      : Promise.resolve({ count: 0 }),
    can('reviews')
      ? supabase.from('reviews').select('rating, status', { count: 'exact' })
      : Promise.resolve({ data: [], count: 0 }),
    can('orders')
      ? supabase
          .from('orders')
          .select('id, order_no, total, status, payment_method, address_snapshot, created_at')
          .order('created_at', { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] }),
    can('orders')
      ? supabase.from('orders').select('total, status, payment_method, payment_status')
      : Promise.resolve({ data: [] }),
    showWhatsapp
      ? supabase.from('wa_messages').select('*', { count: 'exact', head: true })
      : Promise.resolve({ count: 0 }),
    showWhatsapp
      ? supabase
          .from('wa_messages')
          .select('id, phone, body, status, created_at, template_key')
          .order('created_at', { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [] }),
    showWhatsapp
      ? supabase
          .from('wa_sessions')
          .select('*')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    showErp
      ? supabase.from('raw_materials').select('id, stock_qty, unit_price, reorder_level')
      : Promise.resolve({ data: [] }),
    showErp
      ? supabase.from('production_orders').select('id, status, planned_qty')
      : Promise.resolve({ data: [] }),
    showErp
      ? supabase.from('purchase_orders').select('id, status, total_amount, paid_amount')
      : Promise.resolve({ data: [] }),
    can('erp_expenses')
      ? (supabase as any).from('erp_expenses').select('id, amount, expense_date')
      : Promise.resolve({ data: [] }),
    showMarketplaces
      ? (supabase as any).from('erp_marketplace_orders').select('id, channel, total_order_value')
      : Promise.resolve({ data: [] }),
    showMarketplaces
      ? (supabase as any).from('erp_marketplace_settlements').select('id, channel, gross_sales, net_bank_payout')
      : Promise.resolve({ data: [] }),
    showCrm
      ? supabase.from('leads').select('id, stage, value')
      : Promise.resolve({ data: [] }),
    showCrm
      ? supabase.from('customers_crm').select('id', { count: 'exact', head: true })
      : Promise.resolve({ count: 0 }),
    showCrm
      ? supabase.from('followups').select('id, done, due_at')
      : Promise.resolve({ data: [] }),
    can('returns')
      ? supabase
          .from('order_status_history')
          .select('order_id, status, created_at')
          .in('status', [
            'return_requested',
            'exchange_requested',
            'exchange_approved',
            'exchange_dispatched',
            'return_refunded',
            'return_rejected',
          ])
          .order('created_at', { ascending: true })
      : Promise.resolve({ data: [] }),
    can('erp_machines')
      ? (supabase as any).from('erp_machines').select('id, status')
      : Promise.resolve({ data: [] }),
    can('crm_field_sales')
      ? (supabase as any).from('field_collections').select('id, status')
      : Promise.resolve({ data: [] }),
    can('crm_field_sales')
      ? (supabase as any).from('field_expenses').select('id, status')
      : Promise.resolve({ data: [] }),
    can('erp_payroll')
      ? (supabase as any).from('erp_leave_requests').select('id, status')
      : Promise.resolve({ data: [] }),
    can('erp_payroll')
      ? (supabase as any).from('erp_salary_slips').select('id, payment_status')
      : Promise.resolve({ data: [] }),
  ]);

  const productsCount = (productsRes as any)?.count || 0;
  const ordersCount = (ordersCountRes as any)?.count || 0;
  const allReviews = ((reviewsRes as any)?.data || []) as any[];
  const reviewsCount = (reviewsRes as any)?.count || allReviews.length || 0;
  const recentOrders = ((recentOrdersRes as any)?.data || []) as any[];
  const allOrders = ((allOrdersRes as any)?.data || []) as any[];

  const totalGrossRevenue = allOrders
    .filter((o) => o.status !== 'cancelled')
    .reduce((acc, o) => acc + Number(o.total || 0), 0);

  const avgStoreRating =
    allReviews.length > 0
      ? (allReviews.reduce((sum, r) => sum + (r.rating || 5), 0) / allReviews.length).toFixed(1)
      : '5.0';

  const waMessagesCount = (waCountRes as any)?.count || 0;
  const recentMessages = ((recentWaRes as any)?.data || []) as any[];
  const waSession = (waSessionRes as any)?.data as any;
  const isWaConnected = waSession?.status === 'connected';

  // ERP Metrics
  const rawMaterials = ((rawMatRes as any)?.data || []) as any[];
  const totalRawStockValue = rawMaterials.reduce(
    (s, m) => s + Number(m.stock_qty || 0) * Number(m.unit_price || 0),
    0
  );
  const lowRawCount = rawMaterials.filter(
    (m) => Number(m.stock_qty || 0) <= Number(m.reorder_level || 0)
  ).length;
  const productionOrders = ((prodOrdersRes as any)?.data || []) as any[];
  const activeBatches = productionOrders.filter((p) => p.status === 'in_progress');
  const activeBatchPcs = activeBatches.reduce((s, p) => s + Number(p.planned_qty || 0), 0);
  const openPos = (((poRes as any)?.data || []) as any[]).filter(
    (po) => po.status === 'ordered' || po.status === 'partial'
  );
  const totalExpenses = (((expensesRes as any)?.data || []) as any[]).reduce(
    (s, e) => s + Number(e.amount || 0),
    0
  );

  // Marketplaces Metrics
  const mktOrders = ((mktOrdersRes as any)?.data || []) as any[];
  const mktSettlements = ((mktSettleRes as any)?.data || []) as any[];
  const mktGross = mktSettlements.reduce((s, r) => s + Number(r.gross_sales || 0), 0);
  const mktNet = mktSettlements.reduce((s, r) => s + Number(r.net_bank_payout || 0), 0);

  // CRM Metrics
  const leads = ((leadsRes as any)?.data || []) as any[];
  const activeLeads = leads.filter((l) => l.stage !== 'lost' && l.stage !== 'converted');
  const crmPipelineVal = activeLeads.reduce((s, l) => s + Number(l.value || 0), 0);
  const customersCount = (customersRes as any)?.count || 0;
  const pendingFollowupsList = (((followupsRes as any)?.data || []) as any[]).filter(
    (f) => !f.done
  );
  const pendingFollowupsCount = pendingFollowupsList.length;
  const overdueFollowupsCount = pendingFollowupsList.filter(
    (f) => f.due_at && new Date(f.due_at).getTime() < Date.now()
  ).length;

  // Priority Action Queue metrics
  const pendingUpiCount = allOrders.filter(
    (o) =>
      o.payment_method === 'upi' &&
      o.payment_status === 'pending' &&
      o.status !== 'cancelled' &&
      o.status !== 'returned'
  ).length;
  const pendingOrdersCount = allOrders.filter((o) => o.status === 'pending').length;
  const pendingReviewsCount = allReviews.filter((r) => r.status === 'pending').length;

  const returnStatusByOrder = new Map<string, string>();
  for (const r of ((returnsHistoryRes as any)?.data || []) as any[]) {
    returnStatusByOrder.set(r.order_id, r.status);
  }
  const pendingReturnsCount = Array.from(returnStatusByOrder.values()).filter((st) =>
    st.endsWith('_requested')
  ).length;
  const breakdownMachinesCount = (((machinesRes as any)?.data || []) as any[]).filter(
    (m) => m.status === 'breakdown'
  ).length;
  const pendingFieldVasooliCount = (((fieldCollectionsRes as any)?.data || []) as any[]).filter(
    (c) => c.status === 'pending_verification'
  ).length;
  const pendingFieldExpensesCount = (((fieldExpensesRes as any)?.data || []) as any[]).filter(
    (e) => e.status === 'pending'
  ).length;
  const pendingLeavesCount = (((leaveRequestsRes as any)?.data || []) as any[]).filter(
    (l) => l.status === 'pending'
  ).length;
  const pendingSalariesCount = (((salarySlipsRes as any)?.data || []) as any[]).filter(
    (s) => s.payment_status === 'pending'
  ).length;

  const actionQueueItems = [
    can('orders') && pendingUpiCount > 0
      ? {
          key: 'upi',
          label: 'UPI Verification Needed',
          count: pendingUpiCount,
          href: '/admin/orders',
          tone: 'border-rose-200 bg-rose-50/70 text-rose-800',
          badge: 'bg-rose-600 text-white',
        }
      : null,
    can('orders') && pendingOrdersCount > 0
      ? {
          key: 'pending_orders',
          label: 'Orders Pending Pack',
          count: pendingOrdersCount,
          href: '/admin/orders',
          tone: 'border-[#CFE0D5] bg-[#F0F7F2] text-[#14532D]',
          badge: 'bg-[#14532D] text-white',
        }
      : null,
    can('returns') && pendingReturnsCount > 0
      ? {
          key: 'returns',
          label: 'Open Return / Exchange Tickets',
          count: pendingReturnsCount,
          href: '/admin/returns',
          tone: 'border-amber-200 bg-amber-50/70 text-amber-800',
          badge: 'bg-amber-600 text-white',
        }
      : null,
    can('reviews') && pendingReviewsCount > 0
      ? {
          key: 'reviews',
          label: 'Reviews Pending Approval',
          count: pendingReviewsCount,
          href: '/admin/reviews',
          tone: 'border-[#CFE0D5] bg-[#F0F7F2] text-[#14532D]',
          badge: 'bg-[#14532D] text-white',
        }
      : null,
    can('crm_followups') && overdueFollowupsCount > 0
      ? {
          key: 'followups',
          label: 'Overdue CRM Follow-ups',
          count: overdueFollowupsCount,
          href: '/admin/crm/followups',
          tone: 'border-rose-200 bg-rose-50/70 text-rose-800',
          badge: 'bg-rose-600 text-white',
        }
      : null,
    can('crm_field_sales') && pendingFieldVasooliCount > 0
      ? {
          key: 'field_vasooli',
          label: 'Field Vasooli Verification',
          count: pendingFieldVasooliCount,
          href: '/admin/crm/field-sales',
          tone: 'border-amber-200 bg-amber-50/70 text-amber-800',
          badge: 'bg-amber-600 text-white',
        }
      : null,
    can('crm_field_sales') && pendingFieldExpensesCount > 0
      ? {
          key: 'field_tada',
          label: 'Field TA/DA Claims Pending',
          count: pendingFieldExpensesCount,
          href: '/admin/crm/field-sales',
          tone: 'border-[#CFE0D5] bg-[#F0F7F2] text-[#14532D]',
          badge: 'bg-[#14532D] text-white',
        }
      : null,
    can('erp_raw_materials') && lowRawCount > 0
      ? {
          key: 'raw_low',
          label: 'Low Stock Raw Materials',
          count: lowRawCount,
          href: '/admin/erp/raw-materials',
          tone: 'border-amber-200 bg-amber-50/70 text-amber-800',
          badge: 'bg-amber-600 text-white',
        }
      : null,
    can('erp_machines') && breakdownMachinesCount > 0
      ? {
          key: 'machines',
          label: 'Machines Under Breakdown',
          count: breakdownMachinesCount,
          href: '/admin/erp/machines',
          tone: 'border-rose-200 bg-rose-50/70 text-rose-800',
          badge: 'bg-rose-600 text-white',
        }
      : null,
    can('erp_payroll') && pendingLeavesCount > 0
      ? {
          key: 'leave_requests',
          label: 'Employee Leave Requests',
          count: pendingLeavesCount,
          href: '/admin/erp/payroll',
          tone: 'border-amber-200 bg-amber-50/70 text-amber-800',
          badge: 'bg-amber-600 text-white',
        }
      : null,
    can('erp_payroll') && pendingSalariesCount > 0
      ? {
          key: 'salary_dues',
          label: 'Salary Slips Pending Payout',
          count: pendingSalariesCount,
          href: '/admin/erp/payroll',
          tone: 'border-[#CFE0D5] bg-[#F0F7F2] text-[#14532D]',
          badge: 'bg-[#14532D] text-white',
        }
      : null,
  ].filter(Boolean) as Array<{
    key: string;
    label: string;
    count: number;
    href: string;
    tone: string;
    badge: string;
  }>;

  const displayName =
    profileRow?.name || user?.user_metadata?.name || user?.email || user?.phone || 'Team Member';
  const roleLabel = isSuperAdmin ? 'Super Admin' : ROLE_META[role]?.label || role;

  const permittedGroups = PERMISSION_GROUPS.map((g) => ({
    ...g,
    visibleItems: g.items.filter((i) => isSuperAdmin || permSet.has(i.key)),
  })).filter((g) => g.visibleItems.length > 0);

  return (
    <div className="space-y-6 pb-12">
      {/* Dynamic Role Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              <span>TOLAND Operations Hub</span>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-900 text-white">
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              <span>{roleLabel}</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full border border-slate-200">
              {isSuperAdmin ? 'All Modules Active' : `${permissions.length} Assigned Modules`}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Welcome, {displayName}
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Role-personalized overview showing live metrics &amp; shortcuts for your authorized modules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showErp && (
            <Link
              href="/admin/erp"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#14532D]/90 shadow-sm transition-all"
            >
              <Factory className="w-3.5 h-3.5" />
              <span>ERP Overview</span>
            </Link>
          )}
          {showCrm && (
            <Link
              href="/admin/crm"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-sm transition-all"
            >
              <Contact className="w-3.5 h-3.5" />
              <span>CRM Overview</span>
            </Link>
          )}
          {can('products') && (
            <Link
              href="/admin/products/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shadow-sm transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Product</span>
            </Link>
          )}
        </div>
      </div>

      {/* Self-Service Employee Desk (Punch In/Out, Leave & Payslips if linked) */}
      <EmployeeSelfDesk />

      {/* Priority Action Queue (Urgent Pending Tasks Across Modules) */}
      {actionQueueItems.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] p-4 shadow-card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#14532D] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>Action Required Right Now ({actionQueueItems.reduce((s, x) => s + x.count, 0)})</span>
            </h2>
            <span className="text-[11px] text-slate-500">
              Click any priority alert to resolve immediately
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {actionQueueItems.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                className={`p-3 rounded-xl border transition hover:shadow-sm flex items-center justify-between gap-2 ${item.tone}`}
              >
                <span className="text-xs font-bold leading-snug">{item.label}</span>
                <span className={`px-2 py-0.5 rounded-full font-mono text-xs font-black shrink-0 ${item.badge}`}>
                  {item.count}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 1: Storefront & Orders Overview (Only if permitted) */}
      {showStorefront && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <ShoppingBag className="w-3.5 h-3.5 text-primary" />
              <span>D2C Storefront &amp; Orders Overview</span>
            </h2>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {can('orders') && (
              <>
                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-card space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                      Gross Bookings
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-bold text-slate-900 font-mono">
                    ₹{totalGrossRevenue.toLocaleString('en-IN')}
                  </div>
                  <span className="text-xs text-slate-400 block">Storefront orders total</span>
                </div>

                <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-card space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                      Total Orders
                    </span>
                    <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                      <ShoppingBag className="w-4 h-4" />
                    </div>
                  </div>
                  <div className="text-2xl font-bold text-slate-900">{ordersCount}</div>
                  <Link href="/admin/orders" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
                    <span>Manage Shipments</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                </div>
              </>
            )}

            {can('products') && (
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-card space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    Catalog Models
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center">
                    <Package className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-slate-900">{productsCount}</div>
                <Link href="/admin/products" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
                  <span>View All Styles</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            )}

            {can('reviews') && (
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-card space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    Customer Rating
                  </span>
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-amber-600 flex items-center gap-1">
                  <span>{avgStoreRating}</span>
                  <span className="text-xs text-muted font-normal">({reviewsCount} revs)</span>
                </div>
                <Link href="/admin/reviews" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
                  <span>Moderate Reviews</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 2: ERP & Factory Floor Overview (Only if permitted) */}
      {showErp && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Factory className="w-3.5 h-3.5 text-[#14532D]" />
              <span>ERP &amp; Manufacturing Pulse</span>
            </h2>
            <Link href="/admin/erp" className="text-xs font-semibold text-[#14532D] hover:underline flex items-center gap-1">
              <span>Full ERP Overview</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-card space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 uppercase">Raw Stock Value</span>
                <div className="w-8 h-8 rounded-lg bg-[#F0F7F2] text-[#14532D] flex items-center justify-center">
                  <Boxes className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-[#14532D] font-mono">
                ₹{totalRawStockValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
              </div>
              <span className="text-xs text-slate-500 block">
                {rawMaterials.length} lines · {lowRawCount} reorder alerts
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-card space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 uppercase">Active Batches</span>
                <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900">{activeBatches.length}</div>
              <span className="text-xs text-blue-700 font-semibold block">
                {activeBatchPcs.toLocaleString('en-IN')} pcs on factory floor
              </span>
            </div>

            <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-card space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 uppercase">Open POs</span>
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                  <ClipboardList className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900">{openPos.length}</div>
              <Link href="/admin/erp/purchase-orders" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
                <span>View GRN &amp; Bills</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>

            {can('erp_expenses') ? (
              <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-card space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 uppercase">Factory OpEx</span>
                  <div className="w-8 h-8 rounded-lg bg-[#F0F7F2] text-[#14532D] flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-slate-900 font-mono">
                  ₹{totalExpenses.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </div>
                <Link href="/admin/erp/expenses" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
                  <span>Expense Ledger</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            ) : (
              <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-card space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500 uppercase">Stock Alerts</span>
                  <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-2xl font-bold text-rose-600">{lowRawCount}</div>
                <Link href="/admin/erp/raw-materials" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
                  <span>Check Raw Stock</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: Amazon & Flipkart + CRM Overview Strip */}
      {(showMarketplaces || showCrm) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {showMarketplaces && (
            <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#F0F7F2] text-[#14532D] flex items-center justify-center">
                    <Store className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Amazon &amp; Flipkart Radar</h3>
                    <p className="text-[11px] text-slate-500">Marketplace bookings &amp; bank payouts</p>
                  </div>
                </div>
                <Link href="/admin/erp/marketplaces" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
                  <span>Open Radar</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="p-2.5 rounded-lg bg-[#F0F7F2] border border-[#CFE0D5]">
                  <span className="text-[11px] font-bold uppercase text-[#14532D] block">Mkt Orders</span>
                  <span className="text-lg font-black text-slate-900">{mktOrders.length}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[11px] font-bold uppercase text-slate-500 block">Gross Sales</span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    ₹{mktGross.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
                  <span className="text-[11px] font-bold uppercase text-emerald-700 block">Net Payout</span>
                  <span className="text-lg font-black text-emerald-700 font-mono">
                    ₹{mktNet.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
              </div>
            </div>
          )}

          {showCrm && (
            <div className="bg-white p-5 rounded-xl border border-[#CFE0D5] shadow-card space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#F0F7F2] text-[#14532D] flex items-center justify-center">
                    <Contact className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">CRM &amp; B2B Leads Pulse</h3>
                    <p className="text-[11px] text-slate-500">Wholesale pipeline &amp; pending follow-ups</p>
                  </div>
                </div>
                <Link href="/admin/crm" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
                  <span>CRM Overview</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-3 pt-1">
                <div className="p-2.5 rounded-lg bg-[#F0F7F2] border border-[#CFE0D5]">
                  <span className="text-[11px] font-bold uppercase text-[#14532D] block">Open Leads</span>
                  <span className="text-lg font-black text-slate-900">{activeLeads.length}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-[11px] font-bold uppercase text-slate-500 block">Pipeline ₹</span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    ₹{crmPipelineVal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200">
                  <span className="text-[11px] font-bold uppercase text-amber-800 block">Follow-ups</span>
                  <span className="text-lg font-black text-amber-700 flex items-center gap-1">
                    <CalendarClock className="w-4 h-4" />
                    {pendingFollowupsCount}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION 4: Permitted Module Directory (Quick Overviews & Shortcuts by Group) */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Your Assigned Module Workspaces
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {permittedGroups.map((g) => (
            <div
              key={g.id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                    {g.label}
                  </h3>
                  <p className="text-[11px] text-slate-400 line-clamp-1">{g.description}</p>
                </div>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {g.visibleItems.length}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {g.visibleItems.map((item) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-primary hover:text-white border border-slate-200/80 text-[11px] font-semibold text-slate-700 transition-colors"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 5: Live Feeds (Orders & WhatsApp — strictly gated by permission) */}
      {(can('orders') || showWhatsapp) && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {can('orders') && (
            <div className={`${showWhatsapp ? 'lg:col-span-2' : 'lg:col-span-3'} bg-white rounded-xl border border-slate-200 p-5 shadow-card space-y-4`}>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Recent Storefront Bookings</h2>
                  <p className="text-xs text-slate-400">Latest consumer orders from across India</p>
                </div>
                <Link
                  href="/admin/orders"
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  <span>View All ({ordersCount})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold text-[11px] uppercase tracking-wider">
                      <th className="py-2.5 px-3">Order No</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Amount</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentOrders.length > 0 ? (
                      recentOrders.map((o) => {
                        const address = o.address_snapshot || {};
                        return (
                          <tr key={o.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3 px-3 font-mono font-semibold text-slate-900">
                              {o.order_no}
                            </td>
                            <td className="py-3 px-3 font-medium text-slate-800">
                              {address.name || 'Anonymous Customer'}
                              <span className="text-[11px] text-slate-400 block font-normal">
                                {address.city}, {address.state}
                              </span>
                            </td>
                            <td className="py-3 px-3 font-mono font-semibold text-slate-900">
                              ₹{o.total}
                            </td>
                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase bg-slate-100 text-slate-700 border border-slate-200">
                                {o.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right">
                              <Link
                                href={`/admin/orders/${o.id}`}
                                className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 transition-colors shadow-subtle"
                              >
                                Manage
                              </Link>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                          No customer orders yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {showWhatsapp && (
            <div className={`${can('orders') ? '' : 'lg:col-span-3'} bg-white rounded-xl border border-slate-200 p-5 shadow-card space-y-4`}>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <span>WhatsApp Dispatch Feed</span>
                    {isWaConnected ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                        Live
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                        QR Needed
                      </span>
                    )}
                  </h2>
                  <p className="text-xs text-slate-400">{waMessagesCount} total logged messages</p>
                </div>
                <Link
                  href="/admin/whatsapp"
                  className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                >
                  <span>Bridge Logs</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="space-y-2.5 text-xs">
                {recentMessages.length > 0 ? (
                  recentMessages.map((msg: any) => (
                    <div
                      key={msg.id}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-slate-900 text-xs">
                          {msg.phone}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-1.5 py-0.5 rounded uppercase ${
                            msg.status === 'sent'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : msg.status === 'queued'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {msg.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                        {msg.body}
                      </p>
                      <span className="text-[11px] text-slate-400 font-mono block">
                        {new Date(msg.created_at).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    No recent WhatsApp messages queued.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
