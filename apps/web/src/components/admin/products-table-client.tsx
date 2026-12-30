'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  Search,
  Filter,
  Edit,
  Trash2,
  ExternalLink,
  Layers,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Eye,
  FileSpreadsheet,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { QuickStockModal } from '@/components/admin/quick-stock-modal';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import { sortByPriorityAndLatest, PRODUCT_ACTIVE_PRIORITY } from '@/lib/admin-sort';

interface ProductsTableClientProps {
  products: any[];
  categories: any[];
  initialSearch?: string;
  initialCategoryId?: string;
  initialStatus?: string;
}

export function ProductsTableClient({
  products,
  categories,
  initialSearch = '',
  initialCategoryId = '',
  initialStatus = 'all',
}: ProductsTableClientProps) {
  const router = useRouter();
  const supabase = createClient();
  const [search, setSearch] = useState(initialSearch);
  const [selectedCategory, setSelectedCategory] = useState(initialCategoryId);
  const [selectedStatus, setSelectedStatus] = useState(initialStatus);
  const [fixingUncat, setFixingUncat] = useState(false);

  const uncategorizedCount = products.filter((p) => !p.category?.id && !p.category_id).length;

  const handleFixUncategorized = async () => {
    setFixingUncat(true);
    try {
      const res = await fetch('/api/admin/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'fix_uncategorized' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to categorize');
      showAppToast(data.message || 'Categories assigned!', 'success');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error fixing categories', 'error');
    } finally {
      setFixingUncat(false);
    }
  };
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [quickStockOpen, setQuickStockOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Client-side filtering + Active-first / Latest-first sorting
  const filtered = sortByPriorityAndLatest(
    products.filter((p) => {
      const matchesSearch =
        !search ||
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.slug.toLowerCase().includes(search.toLowerCase());

      const matchesCategory =
        !selectedCategory || p.category_id === selectedCategory;

      const totalStock = (p.variants || []).reduce(
        (s: number, v: any) => s + Number(v.stock_qty || 0),
        0
      );
      const hasLowVariant = (p.variants || []).some(
        (v: any) => Number(v.stock_qty || 0) <= 5
      );

      const matchesStatus =
        selectedStatus === 'all' ||
        (selectedStatus === 'active' && p.is_active) ||
        (selectedStatus === 'inactive' && !p.is_active) ||
        (selectedStatus === 'low_stock' && hasLowVariant) ||
        (selectedStatus === 'out_of_stock' && totalStock === 0);

      return matchesSearch && matchesCategory && matchesStatus;
    }),
    {
      getStatus: (p) => String(Boolean(p.is_active)),
      priorityMap: PRODUCT_ACTIVE_PRIORITY,
    }
  );

  const toggleActiveOrFeatured = async (
    product: any,
    patch: { is_active?: boolean; is_featured?: boolean }
  ) => {
    setTogglingId(product.id);
    try {
      const res = await fetch('/api/admin/products', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: product.id,
          action: 'toggle_active',
          is_active: patch.is_active ?? product.is_active,
          is_featured: patch.is_featured ?? product.is_featured,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update product');
      showAppToast('Product updated!', 'success');
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Update failed', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === filtered.length && filtered.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((p) => p.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const runBulkAction = async (mode: 'publish' | 'archive' | 'delete') => {
    if (selectedIds.length === 0) return;
    if (
      mode === 'delete' &&
      !(await askAppConfirm({
        title: 'Bulk Delete Products',
        message: `Delete ${selectedIds.length} selected products permanently?`,
        confirmLabel: 'Delete All',
        danger: true,
      }))
    ) {
      return;
    }
    setBulkBusy(true);
    try {
      for (const id of selectedIds) {
        if (mode === 'delete') {
          await fetch(`/api/admin/products?id=${id}`, { method: 'DELETE' });
        } else {
          await fetch('/api/admin/products', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id,
              action: 'toggle_active',
              is_active: mode === 'publish',
            }),
          });
        }
      }
      showAppToast(`Updated ${selectedIds.length} products`, 'success');
      setSelectedIds([]);
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Bulk action failed', 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!(await askAppConfirm({ title: 'Confirm Delete', message: `Are you sure you want to delete "${name}"? This will also remove its variants and images.`, confirmLabel: 'Delete', danger: true }))) {
      return;
    }

    try {
      setDeletingId(id);
      const res = await fetch(`/api/admin/products?id=${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete product');
      }
      router.refresh();
    } catch (err: any) {
      showAppToast(`Error deleting product: ${err.message}`, 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const getImageUrl = (images: any[]) => {
    if (!images || images.length === 0) return null;
    const first = images[0];
    const path = typeof first === 'string' ? first : first.path;
    if (!path) return null;
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    const { data } = supabase.storage.from('product-images').getPublicUrl(path);
    return data.publicUrl;
  };

  return (
    <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-sm overflow-hidden space-y-4 p-5">
      {/* Search and Filters Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#CFE0D5]">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products by model name or slug..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/50 text-xs text-text focus:outline-none focus:border-primary font-medium"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Category Dropdown */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/50 text-xs text-text focus:outline-none focus:border-primary font-medium"
          >
            <option value="">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/50 text-xs text-text focus:outline-none focus:border-primary font-medium"
          >
            <option value="all">All Status</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive / Draft</option>
            <option value="low_stock">Low Stock (&le; 5)</option>
            <option value="out_of_stock">Out of Stock (0)</option>
          </select>

          <button
            type="button"
            onClick={() => setQuickStockOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-xs font-bold text-[#14532D] hover:bg-[#E1EFE6] transition shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Quick Stock &amp; Price</span>
          </button>

          {uncategorizedCount > 0 && (
            <button
              type="button"
              disabled={fixingUncat}
              onClick={handleFixUncategorized}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-800 hover:bg-amber-100 transition shrink-0 cursor-pointer disabled:opacity-50"
            >
              {fixingUncat ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Fix Uncategorized ({uncategorizedCount})</span>
            </button>
          )}

          <ModuleExportBar
            compact
            moduleTitle="Products Catalog"
            filePrefix="TOLAND-Products"
            columns={[
              { header: 'Product Name', key: 'name' },
              { header: 'Category', accessor: (p) => p.category?.name || 'Uncategorized' },
              { header: 'Slug', key: 'slug' },
              { header: 'HSN', accessor: (p) => p.hsn_code || '620342' },
              { header: 'GST %', accessor: (p) => Number(p.gst_percent ?? 5) },
              { header: 'MRP (INR)', key: 'mrp' },
              { header: 'Sale Price (INR)', key: 'base_price' },
              {
                header: 'Total Stock',
                accessor: (p) =>
                  (p.variants || []).reduce((s: number, v: any) => s + Number(v.stock_qty || 0), 0),
              },
              { header: 'Active', accessor: (p) => (p.is_active ? 'Active' : 'Draft') },
              {
                header: 'Last Entry',
                accessor: (p) =>
                  p.updated_at || p.created_at
                    ? new Date(p.updated_at || p.created_at).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '-',
              },
            ]}
            rows={filtered}
            summaryPairs={[{ label: 'Total Styles', value: filtered.length }]}
          />
        </div>
      </div>

      {/* Mobile Products Card List (md:hidden) */}
      <div className="md:hidden divide-y divide-[#CFE0D5]">
        {filtered.length > 0 ? (
          filtered.map((product) => {
            const imageUrl = getImageUrl(product.images);
            const totalStock = (product.variants || []).reduce(
              (acc: number, v: any) => acc + Number(v.stock_qty || 0),
              0
            );
            const isLowStock = totalStock <= 10;

            return (
              <div key={product.id} className="p-3.5 space-y-2.5 hover:bg-[#F0F7F2]/30 transition-colors">
                <div className="flex items-start gap-3">
                  <div className="w-14 h-14 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] overflow-hidden shrink-0 flex items-center justify-center">
                    {imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={imageUrl}
                        alt={product.name}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Layers className="w-6 h-6 text-primary/40" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs text-text truncate">{product.name}</span>
                      {product.is_featured && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-4xs font-black bg-warning/20 text-warning uppercase">
                          <Sparkles className="w-2.5 h-2.5" />
                          Featured
                        </span>
                      )}
                    </div>
                    <span className="text-3xs text-primary font-bold block mt-0.5">
                      {product.category?.name || 'Uncategorized'}
                    </span>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs font-black text-slate-900 font-mono">₹{product.base_price}</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-4xs font-mono font-bold ${
                          totalStock === 0
                            ? 'bg-danger/15 text-danger border border-danger/25'
                            : isLowStock
                            ? 'bg-warning/15 text-warning border border-warning/25'
                            : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        Stock: {totalStock} pcs
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-slate-100 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-4xs font-bold ${
                      product.is_active
                        ? 'bg-success/15 text-success border border-success/25'
                        : 'bg-muted/15 text-muted border border-border'
                    }`}
                  >
                    {product.is_active ? 'Active' : 'Archived'}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/products/${product.slug}`}
                      target="_blank"
                      className="p-1.5 rounded-lg text-muted hover:text-text hover:bg-[#F0F7F2]"
                      title="View"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      href={`/admin/products/${product.id}/edit`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary text-white text-3xs font-bold shadow-subtle hover:bg-primary-hover"
                    >
                      <Edit className="w-3 h-3" />
                      <span>Edit</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDelete(product.id, product.name)}
                      disabled={deletingId === product.id}
                      className="p-1 rounded-lg text-danger hover:bg-danger/10 disabled:opacity-50"
                    >
                      {deletingId === product.id ? (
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
          <div className="py-8 text-center text-xs text-muted">No products found matching your search.</div>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-xs">
          <span className="font-bold text-[#14532D]">
            {selectedIds.length} product(s) selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction('publish')}
              className="px-3 py-1 rounded-lg bg-[#14532D] text-white font-bold hover:bg-[#0F3F22] disabled:opacity-50"
            >
              Publish
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction('archive')}
              className="px-3 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold hover:bg-slate-50 disabled:opacity-50"
            >
              Archive
            </button>
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => runBulkAction('delete')}
              className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700 disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Desktop Products Table (hidden md:block) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#CFE0D5] bg-[#F0F7F2] text-primary font-bold text-3xs uppercase tracking-wider">
              <th className="py-3 pl-4 pr-2 w-8">
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && selectedIds.length === filtered.length}
                  onChange={toggleSelectAll}
                  className="rounded border-slate-300"
                />
              </th>
              <th className="py-3 px-4">Product</th>
              <th className="py-3 px-3">Category</th>
              <th className="py-3 px-3">Base Price</th>
              <th className="py-3 px-3">Variants</th>
              <th className="py-3 px-3">Total Stock</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CFE0D5]">
            {filtered.length > 0 ? (
              filtered.map((product) => {
                const imageUrl = getImageUrl(product.images);
                const totalStock = (product.variants || []).reduce(
                  (acc: number, v: any) => acc + Number(v.stock_qty || 0),
                  0
                );
                const isLowStock = totalStock <= 10;

                return (
                  <tr key={product.id} className="hover:bg-[#F0F7F2]/40 transition-colors">
                    <td className="py-3 pl-4 pr-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(product.id)}
                        onChange={() => toggleSelectOne(product.id)}
                        className="rounded border-slate-300"
                      />
                    </td>
                    {/* Product Media + Info */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] overflow-hidden shrink-0 flex items-center justify-center">
                          {imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={imageUrl}
                              alt={product.name}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <Layers className="w-5 h-5 text-primary/40" />
                          )}
                        </div>

                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-text hover:text-primary transition-colors">
                              {product.name}
                            </span>
                            {product.is_featured && (
                              <span className="text-3xs px-1.5 py-0.2 rounded bg-accent/15 text-accent font-bold uppercase">
                                Featured
                              </span>
                            )}
                          </div>
                          <span className="text-3xs font-mono text-muted block mt-0.5">
                            /{product.slug}
                          </span>
                          {(product.updated_at || product.created_at) && (
                            <span className="text-[10px] font-mono text-emerald-700/80 block mt-0.5">
                              Updated:{' '}
                              {new Date(product.updated_at || product.created_at).toLocaleString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Category */}
                    <td className="py-3 px-3 font-medium text-text">
                      <span className="px-2 py-0.5 rounded-lg bg-[#F0F7F2] border border-[#CFE0D5] text-3xs font-semibold">
                        {product.category?.name || 'Uncategorized'}
                      </span>
                    </td>

                    {/* Base Price */}
                    <td className="py-3 px-3">
                      <span className="font-mono font-bold text-text">₹{product.base_price}</span>
                      {product.mrp && product.mrp > product.base_price && (
                        <span className="text-3xs text-muted line-through block">
                          ₹{product.mrp}
                        </span>
                      )}
                    </td>

                    {/* Variant Count */}
                    <td className="py-3 px-3 font-mono text-muted">
                      {(() => {
                        const colors: string[] = Array.from(
                          new Set<string>(
                            (product.variants || [])
                              .map((v: any) => String(v.color || '').trim())
                              .filter(Boolean)
                          )
                        );
                        return (
                          <div className="space-y-1">
                            <div>
                              {colors.length > 0 ? `${colors.length} colors · ` : ''}
                              {product.variants?.length || 0} sizes
                            </div>
                            {colors.length > 0 && (
                              <div className="flex flex-wrap gap-1 font-sans">
                                {colors.slice(0, 3).map((c) => (
                                  <span
                                    key={c}
                                    className="px-1.5 py-0.5 rounded bg-[#F0F7F2] text-[#14532D] text-[10px] font-semibold border border-[#CFE0D5]"
                                  >
                                    {c}
                                  </span>
                                ))}
                                {colors.length > 3 && (
                                  <span className="text-[10px] text-muted">+{colors.length - 3}</span>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>

                    {/* Stock */}
                    <td className="py-3 px-3">
                      <span
                        className={`font-mono font-bold ${
                          totalStock === 0
                            ? 'text-danger'
                            : isLowStock
                            ? 'text-warning font-black'
                            : 'text-text'
                        }`}
                      >
                        {totalStock} pcs
                      </span>
                    </td>

                    {/* Status Badge (1-Click Toggle) */}
                    <td className="py-3 px-3">
                      <div className="flex flex-col items-start gap-1">
                        <button
                          type="button"
                          disabled={togglingId === product.id}
                          onClick={() =>
                            toggleActiveOrFeatured(product, { is_active: !product.is_active })
                          }
                          title="Click to toggle Active / Archived"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-3xs font-bold border transition cursor-pointer disabled:opacity-50 ${
                            product.is_active
                              ? 'bg-success/15 text-success border-success/20 hover:bg-success/25'
                              : 'bg-muted/15 text-muted border-border hover:bg-slate-200'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{product.is_active ? 'Active' : 'Archived'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={togglingId === product.id}
                          onClick={() =>
                            toggleActiveOrFeatured(product, { is_featured: !product.is_featured })
                          }
                          className={`text-[10px] font-semibold px-1.5 py-0.2 rounded cursor-pointer ${
                            product.is_featured
                              ? 'text-amber-700 bg-amber-100'
                              : 'text-slate-400 hover:text-slate-700'
                          }`}
                        >
                          {product.is_featured ? '★ Featured' : '☆ Feature'}
                        </button>
                      </div>
                    </td>

                    {/* Action Buttons */}
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/products/${product.slug}`}
                          target="_blank"
                          title="View on Storefront"
                          className="p-1.5 rounded-lg text-muted hover:text-text hover:bg-[#F0F7F2] transition-colors"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </Link>
                        <Link
                          href={`/admin/products/${product.id}/edit`}
                          title="Edit Product"
                          className="p-1.5 rounded-lg text-primary hover:bg-[#E3EFE7] transition-colors"
                        >
                          <Edit className="w-4 h-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDelete(product.id, product.name)}
                          disabled={deletingId === product.id}
                          title="Delete Product"
                          className="p-1.5 rounded-lg text-danger hover:bg-danger/10 transition-colors disabled:opacity-50"
                        >
                          {deletingId === product.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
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
                  No manufactured products found matching your search criteria.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <QuickStockModal
        isOpen={quickStockOpen}
        onClose={() => setQuickStockOpen(false)}
        products={products}
        onUpdated={() => router.refresh()}
      />
    </div>
  );
}
