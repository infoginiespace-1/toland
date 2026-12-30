import React from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { UserCheck, PhoneCall, ShoppingBag, Repeat } from 'lucide-react';

export const dynamic = 'force-dynamic';

function formatInr(val: number): string {
  return `₹${Math.round(val || 0).toLocaleString('en-IN')}`;
}

export default async function AdminCustomersPage() {
  const supabase = createClient() as any;

  const { data: orders } = await supabase
    .from('orders')
    .select('id, order_no, total, status, payment_method, address_snapshot, created_at')
    .order('created_at', { ascending: false })
    .limit(1000);

  const customerMap = new Map<
    string,
    {
      key: string;
      name: string;
      phone: string;
      city: string;
      state: string;
      ordersCount: number;
      totalSpend: number;
      lastOrderNo: string;
      lastOrderDate: string;
    }
  >();

  for (const o of (orders || []) as any[]) {
    if (o.status === 'cancelled') continue;
    const rawPhone = String(o.address_snapshot?.phone || '').replace(/\D/g, '');
    const phone10 = rawPhone.length >= 10 ? rawPhone.slice(-10) : '';
    const key = phone10 || String(o.address_snapshot?.name || o.order_no);

    const existing = customerMap.get(key);
    if (existing) {
      existing.ordersCount += 1;
      existing.totalSpend += Number(o.total || 0);
    } else {
      customerMap.set(key, {
        key,
        name: String(o.address_snapshot?.name || 'Customer'),
        phone: phone10 ? `+91 ${phone10}` : '-',
        city: String(o.address_snapshot?.city || ''),
        state: String(o.address_snapshot?.state || ''),
        ordersCount: 1,
        totalSpend: Number(o.total || 0),
        lastOrderNo: String(o.order_no || ''),
        lastOrderDate: o.created_at ? String(o.created_at).slice(0, 10) : '-',
      });
    }
  }

  const customers = Array.from(customerMap.values()).sort(
    (a, b) => b.totalSpend - a.totalSpend
  );
  const repeatBuyers = customers.filter((c) => c.ordersCount >= 2).length;
  const totalCustomerRevenue = customers.reduce((s, c) => s + c.totalSpend, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Storefront Customers
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Automatic customer insights aggregated from D2C online orders.
          </p>
        </div>

        <Link
          href="/admin/orders"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 w-fit"
        >
          <ShoppingBag className="w-3.5 h-3.5 text-[#14532D]" />
          <span>View All Orders</span>
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Unique Buyers</span>
            <UserCheck className="w-4 h-4 text-[#14532D]" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
            {customers.length}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Repeat Buyers (2+ Orders)</span>
            <Repeat className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
            {repeatBuyers}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Customer Spend</span>
            <ShoppingBag className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
            {formatInr(totalCustomerRevenue)}
          </div>
        </div>
      </div>

      {/* Customer Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {customers.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No customer orders recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4">Orders</th>
                  <th className="py-3 px-4">Total Spend</th>
                  <th className="py-3 px-4">Last Order</th>
                  <th className="py-3 px-4 text-right">WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => {
                  const cleanDigits = c.phone.replace(/\D/g, '');
                  return (
                    <tr key={c.key} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{c.name}</span>
                          {c.ordersCount >= 2 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Repeat
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">{c.phone}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {[c.city, c.state].filter(Boolean).join(', ') || '-'}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">{c.ordersCount}</td>
                      <td className="py-3 px-4 font-bold text-[#14532D]">
                        {formatInr(c.totalSpend)}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        <span className="font-mono text-slate-700">{c.lastOrderNo}</span> · {c.lastOrderDate}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {cleanDigits.length >= 10 ? (
                          <a
                            href={`https://wa.me/${cleanDigits}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] font-semibold hover:bg-[#E1EFE6]"
                          >
                            <PhoneCall className="w-3 h-3" />
                            <span>Chat</span>
                          </a>
                        ) : (
                          '-'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
