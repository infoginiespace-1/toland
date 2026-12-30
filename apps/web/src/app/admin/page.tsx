import React from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import {
  isPrimarySuperAdmin,
  resolveUserPermissions,
  resolveUserRole,
  ROLE_META,
  type AdminModule,
} from '@/lib/rbac';
import {
  Package,
  ShoppingBag,
  TrendingUp,
  MessageSquare,
  Plus,
  ArrowRight,
  AlertTriangle,
  Star,
  UserCheck,
  Tag,
  RotateCcw,
  Clock,
  CheckCircle2,
  Truck,
  XCircle,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

function formatInr(val: number): string {
  return `₹${Math.round(val || 0).toLocaleString('en-IN')}`;
}

export default async function AdminDashboardPage() {
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profileRow } = user
    ? await supabase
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

  const now = new Date();
  const todayPrefix = now.toISOString().slice(0, 10);
  const monthPrefix = now.toISOString().slice(0, 7);

  const [
    productsRes,
    variantsRes,
    ordersRes,
    orderItemsRes,
    reviewsRes,
    returnsRes,
    waCountRes,
    waSessionRes,
  ] = await Promise.all([
    can('products')
      ? supabase.from('products').select('id, name, slug, is_active, base_price')
      : Promise.resolve({ data: [] }),
    can('products')
      ? supabase
          .from('product_variants')
          .select('id, product_id, sku, size, color, stock_qty, price, product:products(id, name, slug, is_active)')
          .order('stock_qty', { ascending: true })
      : Promise.resolve({ data: [] }),
    can('orders')
      ? supabase
          .from('orders')
          .select('id, order_no, total, status, payment_method, payment_status, address_snapshot, created_at')
          .order('created_at', { ascending: false })
          .limit(500)
      : Promise.resolve({ data: [] }),
    can('orders')
      ? supabase
          .from('order_items')
          .select('product_id, name, qty, price, total')
          .limit(1000)
      : Promise.resolve({ data: [] }),
    can('reviews')
      ? supabase.from('reviews').select('id, rating, status')
      : Promise.resolve({ data: [] }),
    can('returns')
      ? supabase.from('order_returns').select('id, order_id, status')
      : Promise.resolve({ data: [] }),
    can('wa_inbox')
      ? supabase.from('whatsapp_messages').select('id', { count: 'exact', head: true })
      : Promise.resolve({ count: 0 }),
    can('wa_inbox')
      ? supabase.from('whatsapp_sessions').select('status, connected_phone').limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const products = (productsRes.data || []) as any[];
  const variants = (variantsRes.data || []) as any[];
  const orders = (ordersRes.data || []) as any[];
  const orderItems = (orderItemsRes.data || []) as any[];
  const reviews = (reviewsRes.data || []) as any[];
  const returns = (returnsRes.data || []) as any[];
  const waMessagesCount = waCountRes?.count || 0;
  const isWaConnected = waSessionRes?.data?.status === 'connected';

  // Storefront KPIs
  const activeOrders = orders.filter((o) => o.status !== 'cancelled');
  const todayOrders = activeOrders.filter((o) => String(o.created_at || '').startsWith(todayPrefix));
  const monthOrders = activeOrders.filter((o) => String(o.created_at || '').startsWith(monthPrefix));

  const todayRevenue = todayOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const monthRevenue = monthOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const totalRevenue = activeOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const avgOrderValue = activeOrders.length > 0 ? totalRevenue / activeOrders.length : 0;

  // Order Pipeline counts
  const pendingCount = orders.filter((o) => o.status === 'pending').length;
  const packedCount = orders.filter((o) => o.status === 'confirmed' || o.status === 'packed').length;
  const shippedCount = orders.filter((o) => o.status === 'shipped').length;
  const deliveredCount = orders.filter((o) => o.status === 'delivered').length;
  const cancelledCount = orders.filter((o) => o.status === 'cancelled').length;

  // Action queue counts
  const pendingUpiCount = orders.filter(
    (o) =>
      o.payment_method === 'upi' &&
      o.payment_status === 'pending' &&
      o.status !== 'cancelled' &&
      o.status !== 'returned'
  ).length;
  const pendingReviewsCount = reviews.filter((r) => r.status === 'pending').length;
  const pendingReturnsCount = returns.filter((r) => String(r.status || '').endsWith('_requested')).length;

  // Low stock SKUs (stock <= 5) for active products
  const lowStockVariants = variants
    .filter((v) => v.product?.is_active !== false && Number(v.stock_qty ?? 0) <= 5)
    .slice(0, 8);
  const outOfStockCount = variants.filter(
    (v) => v.product?.is_active !== false && Number(v.stock_qty ?? 0) <= 0
  ).length;

  // Top Selling Products
  const productSalesMap = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const item of orderItems) {
    const key = String(item.product_id || item.name || 'unknown');
    const prev = productSalesMap.get(key) || {
      name: String(item.name || 'Product'),
      qty: 0,
      revenue: 0,
    };
    prev.qty += Number(item.qty || 1);
    prev.revenue += Number(item.total ?? Number(item.price || 0) * Number(item.qty || 1));
    productSalesMap.set(key, prev);
  }
  const topProducts = Array.from(productSalesMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((s, r) => s + Number(r.rating || 5), 0) / reviews.length).toFixed(1)
      : '5.0';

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
    can('orders') && pendingCount > 0
      ? {
          key: 'pending_orders',
          label: 'Orders Pending Pack',
          count: pendingCount,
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
    can('products') && outOfStockCount > 0
      ? {
          key: 'oos',
          label: 'Out-of-Stock Variants',
          count: outOfStockCount,
          href: '/admin/products',
          tone: 'border-rose-200 bg-rose-50/70 text-rose-800',
          badge: 'bg-rose-600 text-white',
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

  const recentOrders = orders.slice(0, 6);
  const roleLabel = isSuperAdmin
    ? 'Super Admin'
    : ROLE_META[role]?.label || role;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
              Storefront Dashboard
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5]">
              {roleLabel}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Live D2C orders, revenue, stock alerts &amp; customer activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can('products') && (
            <Link
              href="/admin/products/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#0F3F22] transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </Link>
          )}
          {can('coupons') && (
            <Link
              href="/admin/coupons"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
            >
              <Tag className="w-3.5 h-3.5 text-[#14532D]" />
              <span>Coupons</span>
            </Link>
          )}
          {can('customers') && (
            <Link
              href="/admin/customers"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#14532D]" />
              <span>Customers</span>
            </Link>
          )}
        </div>
      </div>

      {/* Priority Action Queue */}
      {actionQueueItems.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {actionQueueItems.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition hover:shadow-sm ${item.tone}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold truncate">{item.label}</span>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-xs font-extrabold shrink-0 ${item.badge}`}>
                {item.count}
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Today&apos;s Revenue</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2">
            {formatInr(todayRevenue)}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {todayOrders.length} orders today · Month {formatInr(monthRevenue)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Orders &amp; AOV</span>
            <ShoppingBag className="w-4 h-4 text-[#14532D]" />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2">
            {activeOrders.length}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Avg Order Value: <strong>{formatInr(avgOrderValue)}</strong>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Active Catalog</span>
            <Package className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2">
            {products.filter((p) => p.is_active !== false).length}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {variants.length} SKUs · {outOfStockCount} out of stock
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Store Rating &amp; WhatsApp</span>
            <Star className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-2">
            {avgRating} ★
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            WhatsApp:{' '}
            <span className={isWaConnected ? 'text-emerald-600 font-bold' : 'text-amber-600 font-bold'}>
              {isWaConnected ? 'Connected' : 'Check Setup'}
            </span>{' '}
            ({waMessagesCount} msgs)
          </p>
        </div>
      </div>

      {/* Order Pipeline Funnel */}
      {can('orders') && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900">Order Fulfillment Pipeline</h2>
            <Link
              href="/admin/orders"
              className="text-xs font-semibold text-[#14532D] hover:underline flex items-center gap-1"
            >
              <span>Manage Orders</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/70">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                <Clock className="w-3.5 h-3.5" />
                <span>Pending</span>
              </div>
              <div className="text-lg font-extrabold text-amber-900 mt-1">{pendingCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200/70">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-800">
                <Package className="w-3.5 h-3.5" />
                <span>Packed</span>
              </div>
              <div className="text-lg font-extrabold text-blue-900 mt-1">{packedCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200/70">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
                <Truck className="w-3.5 h-3.5" />
                <span>Shipped</span>
              </div>
              <div className="text-lg font-extrabold text-indigo-900 mt-1">{shippedCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200/70">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Delivered</span>
              </div>
              <div className="text-lg font-extrabold text-emerald-900 mt-1">{deliveredCount}</div>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200/70 col-span-2 sm:col-span-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-800">
                <XCircle className="w-3.5 h-3.5" />
                <span>Cancelled</span>
              </div>
              <div className="text-lg font-extrabold text-rose-900 mt-1">{cancelledCount}</div>
            </div>
          </div>
        </div>
      )}

      {/* Recent Orders + Low Stock Alerts + Top Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Orders */}
        {can('orders') && (
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-900">Recent Online Orders</h2>
              <Link
                href="/admin/orders"
                className="text-xs font-semibold text-[#14532D] hover:underline flex items-center gap-1"
              >
                <span>View All</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            {recentOrders.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">No online orders yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                    <tr>
                      <th className="pb-2 pr-3">Order</th>
                      <th className="pb-2 pr-3">Customer</th>
                      <th className="pb-2 pr-3">Amount</th>
                      <th className="pb-2 pr-3">Payment</th>
                      <th className="pb-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {recentOrders.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pr-3 font-mono font-bold text-slate-900">
                          <Link href={`/admin/orders/${o.id}`} className="hover:text-[#14532D]">
                            {o.order_no}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700 truncate max-w-[140px]">
                          {o.address_snapshot?.name || o.address_snapshot?.phone || 'Customer'}
                        </td>
                        <td className="py-2.5 pr-3 font-bold text-slate-900">
                          {formatInr(o.total)}
                        </td>
                        <td className="py-2.5 pr-3 uppercase text-[10px] font-semibold text-slate-600">
                          {o.payment_method} · {o.payment_status}
                        </td>
                        <td className="py-2.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                            {o.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Low Stock Alerts + Top Products */}
        <div className="space-y-6">
          {can('products') && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900">Low Stock SKUs (≤ 5 pcs)</h2>
                <Link href="/admin/products" className="text-xs font-semibold text-[#14532D] hover:underline">
                  Restock
                </Link>
              </div>
              {lowStockVariants.length === 0 ? (
                <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  All active SKUs have healthy stock (&gt; 5 pcs).
                </p>
              ) : (
                <div className="space-y-2">
                  {lowStockVariants.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {v.product?.name || v.sku}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {v.color || 'Standard'} · Size {v.size}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          Number(v.stock_qty || 0) <= 0
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {Number(v.stock_qty || 0)} left
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {can('orders') && topProducts.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900 mb-3">Top Selling Products</h2>
              <div className="space-y-2">
                {topProducts.map((tp, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 last:border-0"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 truncate">{tp.name}</p>
                      <p className="text-[11px] text-slate-500">{tp.qty} pcs sold</p>
                    </div>
                    <span className="font-bold text-slate-900 shrink-0">
                      {formatInr(tp.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quick Admin Shortcuts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {can('returns') && (
          <Link
            href="/admin/returns"
            className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-[#14532D]/40 flex items-center gap-2.5 text-xs font-semibold text-slate-800 shadow-sm"
          >
            <RotateCcw className="w-4 h-4 text-amber-600" />
            <span>Returns ({pendingReturnsCount} open)</span>
          </Link>
        )}
        {can('wa_inbox') && (
          <Link
            href="/admin/whatsapp"
            className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-[#14532D]/40 flex items-center gap-2.5 text-xs font-semibold text-slate-800 shadow-sm"
          >
            <MessageSquare className="w-4 h-4 text-emerald-600" />
            <span>WhatsApp Inbox</span>
          </Link>
        )}
      </div>
    </div>
  );
}
