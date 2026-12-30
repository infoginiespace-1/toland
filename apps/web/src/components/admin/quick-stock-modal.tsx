'use client';

import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Loader2, Package, Save, Search, X } from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface QuickStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: any[];
  onUpdated: () => void;
}

const PAGE_SIZE = 50;

export function QuickStockModal({
  isOpen,
  onClose,
  products,
  onUpdated,
}: QuickStockModalProps) {
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [page, setPage] = useState(1);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { stock: string; price: string }>>({});

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list: Array<{
      id: string;
      productName: string;
      sku: string;
      color: string;
      size: string;
      stock: number;
      price: number;
    }> = [];

    for (const p of products || []) {
      for (const v of p.variants || []) {
        const stock = Number(v.stock_qty ?? 0);
        if (stockFilter === 'low' && (stock <= 0 || stock > 5)) continue;
        if (stockFilter === 'out' && stock > 0) continue;
        const text = `${p.name} ${v.sku} ${v.color} ${v.size}`.toLowerCase();
        if (q && !text.includes(q)) continue;
        list.push({
          id: v.id,
          productName: p.name,
          sku: v.sku || '-',
          color: v.color || 'Standard',
          size: v.size || '-',
          stock,
          price: Number(v.price ?? p.base_price ?? 0),
        });
      }
    }
    return list;
  }, [products, search, stockFilter]);

  if (!isOpen) return null;

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const dirtyEntries = Object.entries(drafts);

  const saveRow = async (row: (typeof rows)[number]) => {
    const draft = drafts[row.id];
    const nextStock = draft?.stock !== undefined ? Number(draft.stock) : row.stock;
    const nextPrice = draft?.price !== undefined ? Number(draft.price) : row.price;
    setSavingId(row.id);
    try {
      const res = await fetch('/api/admin/products/quick-stock', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variant_id: row.id,
          stock_qty: nextStock,
          price: nextPrice,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save');
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[row.id];
        return copy;
      });
      setSavedId(row.id);
      showAppToast(`Updated ${row.sku}: ${nextStock} pcs @ ₹${nextPrice}`, 'success');
      onUpdated();
      setTimeout(() => setSavedId((prev) => (prev === row.id ? null : prev)), 1500);
    } catch (err: any) {
      showAppToast(err?.message || 'Error updating stock', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const saveAllChanges = async () => {
    if (dirtyEntries.length === 0) return;
    setSavingAll(true);
    try {
      const updates = dirtyEntries.map(([variantId, d]) => ({
        variant_id: variantId,
        stock_qty: Number(d.stock),
        price: Number(d.price),
      }));
      const res = await fetch('/api/admin/products/quick-stock', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updates }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Bulk update failed');
      setDrafts({});
      showAppToast(`Updated ${json.count || updates.length} SKUs successfully!`, 'success');
      onUpdated();
    } catch (err: any) {
      showAppToast(err?.message || 'Error saving bulk changes', 'error');
    } finally {
      setSavingAll(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#F0F7F2] text-[#14532D] flex items-center justify-center">
              <Package className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Quick Stock &amp; Price Editor ({rows.length} SKUs)
              </h2>
              <p className="text-[11px] text-slate-500">
                Edit stock or price inline across all variants and save individually or in bulk.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {dirtyEntries.length > 0 && (
              <button
                type="button"
                disabled={savingAll}
                onClick={saveAllChanges}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#0F3F22] disabled:opacity-50"
              >
                {savingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save All ({dirtyEntries.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-3 bg-slate-50/70">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search product, SKU, color, size..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#14532D]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            {([
              { key: 'all', label: 'All SKUs' },
              { key: 'low', label: 'Low Stock (1–5)' },
              { key: 'out', label: 'Out of Stock (0)' },
            ] as const).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setStockFilter(tab.key);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  stockFilter === tab.key
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-[#14532D]/40'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {pagedRows.length === 0 ? (
            <p className="text-center text-xs text-slate-500 py-10">No matching SKUs found.</p>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 text-slate-500 uppercase text-[10px]">
                <tr>
                  <th className="pb-2 pr-3">Product / SKU</th>
                  <th className="pb-2 pr-3">Variant</th>
                  <th className="pb-2 pr-3 w-24">Stock</th>
                  <th className="pb-2 pr-3 w-28">Price (₹)</th>
                  <th className="pb-2 text-right w-24">Save</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedRows.map((row) => {
                  const draft = drafts[row.id];
                  const stockVal = draft?.stock ?? String(row.stock);
                  const priceVal = draft?.price ?? String(row.price);
                  const isDirty = Boolean(draft);
                  return (
                    <tr
                      key={row.id}
                      className={isDirty ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'}
                    >
                      <td className="py-2 pr-3">
                        <p className="font-semibold text-slate-900 line-clamp-1">{row.productName}</p>
                        <p className="font-mono text-[10px] text-slate-500">{row.sku}</p>
                      </td>
                      <td className="py-2 pr-3 text-slate-700">
                        {row.color} · <strong>{row.size}</strong>
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="number"
                          min={0}
                          value={stockVal}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [row.id]: { stock: e.target.value, price: priceVal },
                            }))
                          }
                          className="w-20 px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="number"
                          min={0}
                          value={priceVal}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [row.id]: { stock: stockVal, price: e.target.value },
                            }))
                          }
                          className="w-24 px-2 py-1 rounded-lg border border-slate-200 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          disabled={savingId === row.id}
                          onClick={() => saveRow(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#0F3F22] disabled:opacity-50"
                        >
                          {savingId === row.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : savedId === row.id ? (
                            <Check className="w-3 h-3" />
                          ) : null}
                          <span>{savedId === row.id ? 'Saved' : 'Save'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page <strong>{safePage}</strong> of <strong>{totalPages}</strong> ({rows.length} SKUs)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
