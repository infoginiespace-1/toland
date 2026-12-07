'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Search,
  CheckCircle2,
  Clock,
  Truck,
  Package,
  AlertCircle,
  ChevronRight,
  Phone,
  MapPin,
  Plus,
  ShieldCheck,
  Loader2,
  Trash2,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import {
  sortByPriorityAndLatest,
  ORDER_STATUS_PRIORITY,
  getOrderPriorityRank,
} from '@/lib/admin-sort';

interface OrdersTableClientProps {
  orders: any[];
}

export function OrdersTableClient({ orders }: OrdersTableClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Manual Phone / WhatsApp Order Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogVariants, setCatalogVariants] = useState<any[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Bihar');
  const [pincode, setPincode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cod' | 'upi' | 'cash' | 'bank_transfer'>('cod');
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'paid'>('pending');
  const [upiUtr, setUpiUtr] = useState('');
  const [notifyWhatsapp, setNotifyWhatsapp] = useState(true);
  const [orderItems, setOrderItems] = useState<Array<{ variantId: string; qty: number }>>([]);

  const getUpiUtr = (order: any): string => {
    if (order.address_snapshot?.upi_utr) return String(order.address_snapshot.upi_utr);
    const hist = Array.isArray(order.history) ? order.history : [];
    for (const h of hist) {
      const m = String(h.note || '').match(/UTR:\s*([A-Za-z0-9\-]+)/i);
      if (m && m[1] && m[1].toLowerCase() !== 'awaiting') return m[1];
    }
    return '';
  };

  const pendingUpiCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.payment_method === 'upi' &&
          o.payment_status === 'pending' &&
          o.status !== 'cancelled' &&
          o.status !== 'returned'
      ).length,
    [orders]
  );

  const filtered = useMemo(() => {
    const matching = orders.filter((o) => {
      const address = o.address_snapshot || {};
      const utr = getUpiUtr(o);
      const matchesSearch =
        !search ||
        o.order_no.toLowerCase().includes(search.toLowerCase()) ||
        (address.name && address.name.toLowerCase().includes(search.toLowerCase())) ||
        (address.phone && address.phone.includes(search)) ||
        (address.city && address.city.toLowerCase().includes(search.toLowerCase())) ||
        (utr && utr.toLowerCase().includes(search.toLowerCase()));

      const matchesStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'upi_pending'
          ? o.payment_method === 'upi' &&
            o.payment_status === 'pending' &&
            o.status !== 'cancelled' &&
            o.status !== 'returned'
          : o.status === statusFilter;

      return matchesSearch && matchesStatus;
    });

    return sortByPriorityAndLatest(matching, {
      getStatus: (o) => o.status,
      priorityMap: ORDER_STATUS_PRIORITY,
      getExtraRank: getOrderPriorityRank,
    });
  }, [orders, search, statusFilter]);

  const handleQuickVerifyUpi = async (order: any) => {
    const utr = getUpiUtr(order);
    const confirmed = await askAppConfirm({
      title: 'Confirm UPI Payment Received',
      message: `Mark order ${order.order_no} (₹${order.total}${utr ? `, UTR: ${utr}` : ''}) as PAID and auto-post Day Book receipt?`,
      confirmLabel: 'Verify Paid',
    });
    if (!confirmed) return;

    setVerifyingId(order.id);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: order.status || 'confirmed',
          payment_status: 'paid',
          note: `UPI Payment Verified from Desk${utr ? ` (UTR: ${utr})` : ''}`,
          notify_whatsapp: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to verify payment');
      showAppToast(`Order ${order.order_no} verified PAID & synced to Accounting!`, 'success');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error verifying UPI payment', 'error');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDeleteOrder = async (order: any) => {
    const confirmed = await askAppConfirm({
      title: 'Delete Order Permanently',
      message: `Delete order ${order.order_no} (₹${order.total}) and all its items, shipments & status history? This cannot be undone.`,
      confirmLabel: 'Delete Order',
      danger: true,
    });
    if (!confirmed) return;

    setDeletingId(order.id);
    try {
      const res = await fetch(`/api/admin/orders?id=${encodeURIComponent(order.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete order');
      showAppToast(`Order ${order.order_no} deleted!`, 'success');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Could not delete order', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const openCreateModal = async () => {
    setCreateOpen(true);
    if (catalogVariants.length === 0) {
      setLoadingCatalog(true);
      try {
        const res = await fetch('/api/admin/products?status=active');
        const data = await res.json();
        const flattened: any[] = [];
        for (const p of data.products || []) {
          for (const v of p.variants || []) {
            if (Number(v.stock_qty || 0) > 0) {
              flattened.push({
                id: v.id,
                label: `${p.name} · Size ${v.size} (${v.fit}/${v.wash}) — ₹${v.price || p.base_price} [${v.stock_qty} avail]`,
                price: Number(v.price || p.base_price || 0),
                stock_qty: Number(v.stock_qty || 0),
              });
            }
          }
        }
        setCatalogVariants(flattened);
        if (flattened.length > 0 && orderItems.length === 0) {
          setOrderItems([{ variantId: flattened[0].id, qty: 1 }]);
        }
      } catch {
        showAppToast('Could not load product variants', 'error');
      } finally {
        setLoadingCatalog(false);
      }
    }
  };

  const estimatedTotal = useMemo(() => {
    const map = new Map(catalogVariants.map((v) => [v.id, v]));
    return orderItems.reduce((sum, item) => {
      const v = map.get(item.variantId);
      return sum + (v ? v.price * item.qty : 0);
    }, 0);
  }, [orderItems, catalogVariants]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (orderItems.length === 0) {
      showAppToast('Add at least one denim item to the order.', 'warning');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName,
          phone,
          addressLine1,
          city,
          state: stateName,
          pincode,
          paymentMethod,
          paymentStatus,
          upiTransactionId: paymentMethod === 'upi' ? upiUtr : undefined,
          notifyWhatsapp,
          items: orderItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create order');

      showAppToast(`Order ${data.order_no} created & stock deducted!`, 'success');
      setCreateOpen(false);
      setCustomerName('');
      setPhone('');
      setAddressLine1('');
      setCity('');
      setPincode('');
      setUpiUtr('');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Could not create order', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'placed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-3xs font-bold bg-[#E3EFE7] text-primary border border-[#CFE0D5]">
            <Clock className="w-3 h-3" />
            Placed
          </span>
        );
      case 'confirmed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-3xs font-bold bg-accent/15 text-accent border border-accent/25">
            <CheckCircle2 className="w-3 h-3" />
            Confirmed
          </span>
        );
      case 'packed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-3xs font-bold bg-warning/15 text-warning border border-warning/25">
            <Package className="w-3 h-3" />
            Factory Packed
          </span>
        );
      case 'shipped':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-3xs font-bold bg-primary/15 text-primary border border-primary/25">
            <Truck className="w-3 h-3" />
            Dispatched
          </span>
        );
      case 'delivered':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-3xs font-bold bg-success/15 text-success border border-success/25">
            <CheckCircle2 className="w-3 h-3" />
            Delivered
          </span>
        );
      case 'returned':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-3xs font-bold bg-amber-100 text-amber-800 border border-amber-200">
            <AlertCircle className="w-3 h-3" />
            Returned
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-3xs font-bold bg-danger/15 text-danger border border-danger/25">
            <AlertCircle className="w-3 h-3" />
            Cancelled
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-3xs font-bold bg-muted/15 text-muted border border-border">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-sm overflow-hidden space-y-4 p-5">
      {/* Top Filter, Search & Actions Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#CFE0D5]">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Order No, customer name, phone, city or UTR..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/50 text-xs text-text focus:outline-none focus:border-primary font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-bold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Manual Order</span>
          </button>

          <ModuleExportBar
            compact
            moduleTitle="D2C Orders & Shipments"
            filePrefix="TOLAND-Orders"
            columns={[
              { header: 'Order No', key: 'order_no' },
              { header: 'Date', accessor: (o) => new Date(o.created_at).toLocaleDateString('en-IN') },
              { header: 'Customer', accessor: (o) => o.address_snapshot?.name || 'Guest' },
              { header: 'Phone', accessor: (o) => o.address_snapshot?.phone || '' },
              { header: 'City', accessor: (o) => o.address_snapshot?.city || '' },
              { header: 'Mode', key: 'payment_method' },
              { header: 'Pay Status', key: 'payment_status' },
              { header: 'Status', key: 'status' },
              { header: 'Total (INR)', key: 'total' },
            ]}
            rows={filtered}
            summaryPairs={[
              { label: 'Orders', value: filtered.length },
              {
                label: 'Total Value',
                value: `₹${filtered.reduce((s, o) => s + Number(o.total || 0), 0).toLocaleString('en-IN')}`,
              },
            ]}
          />
        </div>
      </div>

      {/* Status Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
        {[
          { key: 'all', label: 'All Orders' },
          { key: 'upi_pending', label: `UPI Verify${pendingUpiCount > 0 ? ` (${pendingUpiCount})` : ''}` },
          { key: 'placed', label: 'Placed' },
          { key: 'confirmed', label: 'Confirmed' },
          { key: 'packed', label: 'Packed' },
          { key: 'shipped', label: 'Dispatched' },
          { key: 'delivered', label: 'Delivered' },
          { key: 'returned', label: 'Returned' },
          { key: 'cancelled', label: 'Cancelled' },
        ].map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-[#14532D] text-white shadow-subtle'
                  : tab.key === 'upi_pending' && pendingUpiCount > 0
                  ? 'bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100'
                  : 'bg-[#F0F7F2] text-muted hover:text-text'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Mobile Orders Card List (md:hidden) */}
      <div className="md:hidden divide-y divide-[#CFE0D5]">
        {filtered.length > 0 ? (
          filtered.map((order) => {
            const address = order.address_snapshot || {};
            const utr = getUpiUtr(order);
            const isUpiPending =
              order.payment_method === 'upi' &&
              order.payment_status === 'pending' &&
              order.status !== 'cancelled';
            const itemsCount = (order.order_items || []).reduce(
              (acc: number, i: any) => acc + (i.qty || 1),
              0
            );

            return (
              <div key={order.id} className="p-3.5 space-y-2.5 hover:bg-[#F0F7F2]/30 transition-colors">
                <div className="flex items-center justify-between">
                  <div>
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className="font-mono font-black text-primary hover:underline text-sm"
                    >
                      {order.order_no}
                    </Link>
                    <span className="text-3xs text-muted block">
                      {new Date(order.created_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}{' '}
                      · {itemsCount} items
                    </span>
                  </div>
                  <div>{getStatusBadge(order.status)}</div>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <div>
                    <span className="font-bold text-slate-800">{address.name || 'Customer'}</span>
                    <div className="text-3xs text-muted font-mono flex items-center gap-1">
                      <Phone className="w-2.5 h-2.5" />
                      <span>{address.phone || 'No phone'}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-black text-sm text-text font-mono">₹{order.total}</div>
                    <span className="text-3xs font-bold uppercase text-muted">
                      {order.payment_method?.toUpperCase()} ({order.payment_status})
                    </span>
                    {utr && <div className="text-[11px] font-mono text-primary">UTR: {utr}</div>}
                  </div>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-3xs border-t border-slate-100">
                  <div className="text-muted flex items-center gap-1 truncate max-w-[160px]">
                    <MapPin className="w-3 h-3 text-muted shrink-0" />
                    <span className="truncate">
                      {address.city}, {address.state}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isUpiPending && (
                      <button
                        type="button"
                        disabled={verifyingId === order.id}
                        onClick={() => handleQuickVerifyUpi(order)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0F7F2] border border-[#CFE0D5] text-[#14532D] font-bold text-3xs cursor-pointer"
                      >
                        <ShieldCheck className="w-3 h-3" />
                        <span>{verifyingId === order.id ? 'Verifying...' : 'Verify UPI'}</span>
                      </button>
                    )}
                    <Link
                      href={`/admin/orders/${order.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-primary text-white font-bold text-3xs shadow-subtle hover:bg-primary-hover transition-colors"
                    >
                      <span>Manage</span>
                      <ChevronRight className="w-3 h-3" />
                    </Link>
                    <button
                      type="button"
                      disabled={deletingId === order.id}
                      onClick={() => handleDeleteOrder(order)}
                      className="inline-flex items-center justify-center p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                      title="Delete Order"
                    >
                      {deletingId === order.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="py-8 text-center text-xs text-muted">No orders found matching your search.</div>
        )}
      </div>

      {/* Desktop Orders Table (hidden md:block) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#CFE0D5] bg-[#F0F7F2] text-primary font-bold text-3xs uppercase tracking-wider">
              <th className="py-3 px-4">Order No</th>
              <th className="py-3 px-3">Date</th>
              <th className="py-3 px-3">Customer</th>
              <th className="py-3 px-3">Delivery Destination</th>
              <th className="py-3 px-3">Amount &amp; Payment</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CFE0D5]">
            {filtered.length > 0 ? (
              filtered.map((order) => {
                const address = order.address_snapshot || {};
                const utr = getUpiUtr(order);
                const isUpiPending =
                  order.payment_method === 'upi' &&
                  order.payment_status === 'pending' &&
                  order.status !== 'cancelled';
                const itemsCount = (order.order_items || []).reduce(
                  (acc: number, i: any) => acc + (i.qty || 1),
                  0
                );

                return (
                  <tr key={order.id} className="hover:bg-[#F0F7F2]/40 transition-colors">
                    <td className="py-3.5 px-4">
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="font-mono font-black text-primary hover:underline block"
                      >
                        {order.order_no}
                      </Link>
                      <span className="text-3xs text-muted block mt-0.5">
                        {itemsCount} {itemsCount === 1 ? 'item' : 'items'}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 text-muted">
                      {new Date(order.created_at).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                      <span className="text-3xs block font-mono">
                        {new Date(order.created_at).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="font-bold text-text">{address.name || 'Anonymous Customer'}</div>
                      <div className="flex items-center gap-1 text-3xs text-muted font-mono mt-0.5">
                        <Phone className="w-2.5 h-2.5" />
                        <span>{address.phone || 'No phone'}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 text-muted">
                      <div className="font-medium text-text">
                        {address.city}, {address.state}
                      </div>
                      <span className="text-3xs font-mono text-muted">{address.pincode}</span>
                    </td>

                    <td className="py-3.5 px-3">
                      <div className="font-black text-text font-mono">₹{order.total}</div>
                      <div className="flex items-center gap-1 text-3xs mt-0.5 font-bold flex-wrap">
                        <span
                          className={`px-1.5 py-0.2 rounded text-3xs uppercase ${
                            order.payment_method === 'cod'
                              ? 'bg-warning/15 text-warning'
                              : 'bg-success/15 text-success'
                          }`}
                        >
                          {order.payment_method?.toUpperCase()}
                        </span>
                        <span className={order.payment_status === 'paid' ? 'text-emerald-700' : 'text-muted'}>
                          ({order.payment_status})
                        </span>
                      </div>
                      {utr && (
                        <div className="text-[11px] font-mono text-primary mt-0.5 truncate max-w-[160px]" title={utr}>
                          UTR: {utr}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3">{getStatusBadge(order.status)}</td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {isUpiPending && (
                          <button
                            type="button"
                            disabled={verifyingId === order.id}
                            onClick={() => handleQuickVerifyUpi(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-[#14532D] hover:bg-[#E3EFE7] text-3xs font-bold transition-colors cursor-pointer"
                            title="Confirm UPI payment received"
                          >
                            {verifyingId === order.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <ShieldCheck className="w-3 h-3" />
                            )}
                            <span>Verify UPI</span>
                          </button>
                        )}
                        <Link
                          href={`/admin/orders/${order.id}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-primary text-white text-3xs font-bold hover:bg-primary-hover shadow-subtle transition-colors"
                        >
                          <span>Manage</span>
                          <ChevronRight className="w-3 h-3" />
                        </Link>
                        <button
                          type="button"
                          disabled={deletingId === order.id}
                          onClick={() => handleDeleteOrder(order)}
                          className="inline-flex items-center justify-center p-1.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                          title="Delete Order"
                        >
                          {deletingId === order.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={7} className="py-12 text-center text-muted text-xs">
                  No orders found matching your search.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create Manual Phone / WhatsApp Order Modal */}
      <ModalDialog
        open={createOpen}
        onClose={() => !submitting && setCreateOpen(false)}
        title="Create Manual Retail Order"
        subtitle="Record phone / WhatsApp D2C bookings with automatic stock deduction & Day Book sync"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateOrder} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">Customer Name *</label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Rahul Kumar"
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] focus:outline-none focus:border-[#14532D]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">WhatsApp Mobile *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono focus:outline-none focus:border-[#14532D]"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 uppercase mb-1">Delivery Address *</label>
            <input
              type="text"
              required
              value={addressLine1}
              onChange={(e) => setAddressLine1(e.target.value)}
              placeholder="House/Shop No, Street, Landmark"
              className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] focus:outline-none focus:border-[#14532D]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">City *</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Bihar Sharif"
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] focus:outline-none focus:border-[#14532D]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">State *</label>
              <input
                type="text"
                required
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] focus:outline-none focus:border-[#14532D]"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">PIN Code *</label>
              <input
                type="text"
                required
                maxLength={6}
                value={pincode}
                onChange={(e) => setPincode(e.target.value)}
                placeholder="803101"
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono focus:outline-none focus:border-[#14532D]"
              />
            </div>
          </div>

          {/* Order Items Picker */}
          <div className="p-3 rounded-xl bg-[#F0F7F2]/60 border border-[#CFE0D5] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold uppercase text-[#14532D]">Denim Line Items</span>
              <button
                type="button"
                onClick={() => {
                  if (catalogVariants.length > 0) {
                    setOrderItems((prev) => [...prev, { variantId: catalogVariants[0].id, qty: 1 }]);
                  }
                }}
                className="text-[11px] font-bold text-[#14532D] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> Add Item
              </button>
            </div>

            {loadingCatalog ? (
              <div className="py-3 text-center text-muted flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading in-stock sizes...
              </div>
            ) : catalogVariants.length === 0 ? (
              <div className="py-2 text-rose-600 font-semibold">No in-stock denim variants found.</div>
            ) : (
              <div className="space-y-2">
                {orderItems.map((line, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={line.variantId}
                      onChange={(e) =>
                        setOrderItems((prev) =>
                          prev.map((it, i) => (i === idx ? { ...it, variantId: e.target.value } : it))
                        )
                      }
                      className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-[#CFE0D5] bg-white text-xs font-medium"
                    >
                      {catalogVariants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      value={line.qty}
                      onChange={(e) =>
                        setOrderItems((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, qty: Math.max(1, Number(e.target.value) || 1) } : it
                          )
                        )
                      }
                      className="w-16 px-2 py-2 rounded-lg border border-[#CFE0D5] bg-white text-center font-mono font-bold"
                    />
                    {orderItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setOrderItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-[#CFE0D5] font-bold text-[#14532D]">
              <span>Estimated Total (Incl. GST):</span>
              <span className="font-mono text-sm">₹{estimatedTotal.toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">Payment Mode</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] bg-white"
              >
                <option value="cod">Cash on Delivery (COD)</option>
                <option value="upi">UPI / QR Transfer</option>
                <option value="cash">Counter Cash</option>
                <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">Payment Status</label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] bg-white"
              >
                <option value="pending">Pending Collection</option>
                <option value="paid">Paid (Auto-Post Day Book)</option>
              </select>
            </div>
          </div>

          {paymentMethod === 'upi' && (
            <div>
              <label className="block font-bold text-slate-700 uppercase mb-1">UPI UTR Reference</label>
              <input
                type="text"
                value={upiUtr}
                onChange={(e) => setUpiUtr(e.target.value)}
                placeholder="Optional 12-digit UTR"
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono focus:outline-none focus:border-[#14532D]"
              />
            </div>
          )}

          <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={notifyWhatsapp}
              onChange={(e) => setNotifyWhatsapp(e.target.checked)}
              className="rounded border-slate-300 text-[#14532D]"
            />
            <span>Send instant WhatsApp Order Confirmation to customer</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || orderItems.length === 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white font-bold disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Confirm &amp; Create Order</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
