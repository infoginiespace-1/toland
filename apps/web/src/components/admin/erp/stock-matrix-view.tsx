'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Edit3,
  X,
  Loader2,
  CheckCircle2,
  Palette,
  Layers,
  Package,
} from 'lucide-react';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import {
  classifyLotGarmentCategory,
  classifyLotOrigin,
  compareLotNumbers,
  GARMENT_CATEGORY_META,
  GarmentCategoryKey,
  GarmentCategoryMeta,
  LotOriginKey,
  LotOriginMeta,
  matchesLotSearch,
  ProductWipSummary,
  resolveLotDisplay,
  ResolvedLotDisplay,
} from '@/lib/lot-classification';

export interface MatrixVariantItem {
  id: string;
  product_id: string;
  size: string;
  color?: string | null;
  fit?: string | null;
  wash?: string | null;
  sku?: string | null;
  stock_qty: number;
  created_at?: string | null;
  updated_at?: string | null;
  product?: { name: string } | null;
}

export interface MatrixProductItem {
  id: string;
  name: string;
  slug?: string;
  base_price?: number;
  mrp?: number;
  created_at?: string | null;
  updated_at?: string | null;
  category?: { name?: string | null } | null;
}

const DEFAULT_SIZES = ['28', '30', '32', '34', '36', '38', '40'];

function sortSizeLabels(a: string, b: string): number {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  if (Number.isFinite(na)) return -1;
  if (Number.isFinite(nb)) return 1;
  return a.localeCompare(b);
}

export function StockMatrixView({
  variants,
  products,
  productionProductIds = [],
  wipByProductId = {},
  onRefresh,
  onMatrixSnapshot,
}: {
  variants: MatrixVariantItem[];
  products: MatrixProductItem[];
  productionProductIds?: string[];
  wipByProductId?: Record<string, ProductWipSummary>;
  onRefresh: () => void;
  onMatrixSnapshot?: (snap: { rows: any[]; sizes: string[]; totalPieces: number }) => void;
}) {
  const [search, setSearch] = useState('');
  const [lotFilter, setLotFilter] = useState('all');
  const [colorFilter, setColorFilter] = useState('all');
  const [sizeFilter, setSizeFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | GarmentCategoryKey>('all');
  const [originFilter, setOriginFilter] = useState<'all' | LotOriginKey>('all');
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [sortBy, setSortBy] = useState<'lot_asc' | 'lot_desc' | 'latest' | 'lot'>('lot_asc');
  const [syncingLot70, setSyncingLot70] = useState(false);
  const [showEmptyLots, setShowEmptyLots] = useState(false);

  const productionSet = useMemo(
    () => new Set(productionProductIds),
    [productionProductIds]
  );

  const variantProductIds = useMemo(
    () => new Set(variants.map((v) => v.product_id)),
    [variants]
  );

  const emptyLots = useMemo(() => {
    return products
      .filter((p) => !variantProductIds.has(p.id))
      .map((p) => ({
        ...p,
        lotDisplay: resolveLotDisplay({ name: p.name, slug: p.slug }),
        wip: wipByProductId[p.id] || null,
      }))
      .sort((a, b) => {
        const cmp = compareLotNumbers(a.lotDisplay.lotNumber, b.lotDisplay.lotNumber, 'asc');
        return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
      });
  }, [products, variantProductIds, wipByProductId]);

  const handleSyncLot70 = async () => {
    setSyncingLot70(true);
    try {
      const res = await fetch('/api/admin/erp/production/sync-lot-70', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Lot 70 sync failed');
      showAppToast(data.message || 'Lot 70 synced from Tracker!', 'success');
      onRefresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Failed to sync Lot 70', 'error');
    } finally {
      setSyncingLot70(false);
    }
  };

  // Add / Upsert Lot+Color+Sizes Modal
  const [addOpen, setAddOpen] = useState(false);
  const [useNewLot, setUseNewLot] = useState(false);
  const [formProductId, setFormProductId] = useState(products[0]?.id || '');
  const [formNewLot, setFormNewLot] = useState('');
  const [formColor, setFormColor] = useState('Dark Blue');
  const [formFit, setFormFit] = useState('');
  const [formWash, setFormWash] = useState('');
  const [formMode, setFormMode] = useState<'set' | 'add'>('set');
  const [sizeInputs, setSizeInputs] = useState<Record<string, string>>({
    '28': '',
    '30': '',
    '32': '',
    '34': '',
    '36': '',
    '38': '',
    '40': '',
  });
  const [customSizeLabel, setCustomSizeLabel] = useState('');
  const [savingMatrix, setSavingMatrix] = useState(false);

  // Inline Edit Single Variant Modal
  const [editVariant, setEditVariant] = useState<MatrixVariantItem | null>(null);
  const [editQty, setEditQty] = useState('0');
  const [editColor, setEditColor] = useState('');
  const [editSize, setEditSize] = useState('');
  const [editFit, setEditFit] = useState('');
  const [editWash, setEditWash] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const uniqueColors = useMemo(() => {
    const set = new Set<string>();
    for (const v of variants) {
      set.add((v.color || 'Standard').trim() || 'Standard');
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [variants]);

  const uniqueSizes = useMemo(() => {
    const set = new Set<string>();
    for (const v of variants) {
      if (v.size) set.add(v.size.trim());
    }
    return Array.from(set).sort(sortSizeLabels);
  }, [variants]);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const filteredVariants = useMemo(() => {
    return variants.filter((v) => {
      const color = (v.color || 'Standard').trim() || 'Standard';
      if (lotFilter !== 'all' && v.product_id !== lotFilter) return false;
      if (colorFilter !== 'all' && color.toLowerCase() !== colorFilter.toLowerCase()) return false;
      if (sizeFilter !== 'all' && v.size.trim().toLowerCase() !== sizeFilter.toLowerCase()) return false;
      if (onlyInStock && Number(v.stock_qty || 0) <= 0) return false;
      if (search.trim()) {
        const prodMeta = productById.get(v.product_id);
        const ok = matchesLotSearch(search, {
          name: v.product?.name || prodMeta?.name,
          slug: prodMeta?.slug,
          color,
          size: v.size,
          sku: v.sku,
          fit: v.fit,
          wash: v.wash,
        });
        if (!ok) return false;
      }
      return true;
    });
  }, [variants, productById, lotFilter, colorFilter, sizeFilter, onlyInStock, search]);

  const displaySizes = useMemo(() => {
    if (sizeFilter !== 'all') return [sizeFilter];
    const set = new Set<string>();
    for (const v of filteredVariants) {
      if (v.size) set.add(v.size.trim());
    }
    if (set.size === 0) return DEFAULT_SIZES;
    return Array.from(set).sort(sortSizeLabels);
  }, [filteredVariants, sizeFilter]);

  const sortedProductsForFilter = useMemo(() => {
    return [...products]
      .map((p) => ({
        ...p,
        lotDisplay: resolveLotDisplay({ name: p.name, slug: p.slug }),
      }))
      .sort((a, b) => {
        const cmp = compareLotNumbers(a.lotDisplay.lotNumber, b.lotDisplay.lotNumber, 'asc');
        return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
      });
  }, [products]);

  const groupedRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        product_id: string;
        product_name: string;
        color: string;
        fit: string;
        wash: string;
        mrp?: number | null;
        base_price?: number | null;
        lastUpdatedAt?: string | null;
        category: GarmentCategoryMeta;
        origin: LotOriginMeta;
        lotDisplay: ResolvedLotDisplay;
        skus: string[];
        bySize: Record<string, MatrixVariantItem>;
        totalQty: number;
      }
    >();

    for (const v of filteredVariants) {
      const color = (v.color || 'Standard').trim() || 'Standard';
      const key = `${v.product_id}__${color.toLowerCase()}`;
      const prodMeta = productById.get(v.product_id);
      const ts = v.updated_at || v.created_at || prodMeta?.updated_at || prodMeta?.created_at || null;
      if (!map.has(key)) {
        const prodName = v.product?.name || prodMeta?.name || 'Unnamed Lot';
        map.set(key, {
          key,
          product_id: v.product_id,
          product_name: prodName,
          color,
          fit: v.fit || '',
          wash: v.wash || '',
          mrp: prodMeta?.mrp ?? null,
          base_price: prodMeta?.base_price ?? null,
          lastUpdatedAt: ts,
          category: classifyLotGarmentCategory({
            name: prodName,
            slug: prodMeta?.slug,
            fit: v.fit,
            wash: v.wash,
            categoryName: prodMeta?.category?.name,
          }),
          origin: classifyLotOrigin(productionSet.has(v.product_id)),
          lotDisplay: resolveLotDisplay({
            name: prodName,
            slug: prodMeta?.slug,
            skus: v.sku ? [v.sku] : [],
          }),
          skus: v.sku ? [v.sku] : [],
          bySize: {},
          totalQty: 0,
        });
      }
      const row = map.get(key)!;
      if (v.sku && !row.lotDisplay.lotBadge) {
        row.skus.push(v.sku);
        row.lotDisplay = resolveLotDisplay({
          name: row.product_name,
          slug: prodMeta?.slug,
          skus: row.skus,
        });
      }
      if (ts && (!row.lastUpdatedAt || new Date(ts).getTime() > new Date(row.lastUpdatedAt).getTime())) {
        row.lastUpdatedAt = ts;
      }
      row.bySize[v.size.trim()] = v;
      row.totalQty += Number(v.stock_qty || 0);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (sortBy === 'lot_asc' || sortBy === 'lot_desc') {
        const dir = sortBy === 'lot_asc' ? 'asc' : 'desc';
        const lotCmp = compareLotNumbers(a.lotDisplay.lotNumber, b.lotDisplay.lotNumber, dir);
        if (lotCmp !== 0) return lotCmp;
      } else if (sortBy === 'latest') {
        const ta = a.lastUpdatedAt ? new Date(a.lastUpdatedAt).getTime() : 0;
        const tb = b.lastUpdatedAt ? new Date(b.lastUpdatedAt).getTime() : 0;
        if (tb !== ta) return tb - ta;
      }
      const pCmp = a.product_name.localeCompare(b.product_name);
      return pCmp !== 0 ? pCmp : a.color.localeCompare(b.color);
    });
  }, [filteredVariants, productById, productionSet, sortBy]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: groupedRows.length };
    for (const r of groupedRows) {
      counts[r.category.key] = (counts[r.category.key] || 0) + 1;
    }
    return counts;
  }, [groupedRows]);

  const visibleRows = useMemo(() => {
    return groupedRows.filter((r) => {
      if (categoryFilter !== 'all' && r.category.key !== categoryFilter) return false;
      if (originFilter !== 'all' && r.origin.key !== originFilter) return false;
      return true;
    });
  }, [groupedRows, categoryFilter, originFilter]);

  const totalPieces = useMemo(
    () => visibleRows.reduce((s, r) => s + Number(r.totalQty || 0), 0),
    [visibleRows]
  );

  useEffect(() => {
    onMatrixSnapshot?.({
      rows: visibleRows,
      sizes: displaySizes,
      totalPieces,
    });
  }, [visibleRows, displaySizes, totalPieces, onMatrixSnapshot]);

  const openAddModal = (preset?: { product_id?: string; color?: string }) => {
    setUseNewLot(false);
    setFormProductId(preset?.product_id || products[0]?.id || '');
    setFormNewLot('');
    setFormColor(preset?.color || 'Dark Blue');
    setFormFit('');
    setFormWash('');
    setFormMode('set');
    setSizeInputs({
      '28': '',
      '30': '',
      '32': '',
      '34': '',
      '36': '',
      '38': '',
      '40': '',
    });
    setCustomSizeLabel('');
    setAddOpen(true);
  };

  const handleSaveMatrix = async (e: React.FormEvent) => {
    e.preventDefault();
    const sizes = Object.entries(sizeInputs)
      .filter(([, val]) => val.trim() !== '')
      .map(([size, val]) => ({ size, qty: Math.max(0, Math.round(Number(val) || 0)) }));

    if (sizes.length === 0) {
      showAppToast('Kam se kam ek size ki quantity daalein', 'error');
      return;
    }

    setSavingMatrix(true);
    try {
      const res = await fetch('/api/admin/erp/stock-ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_matrix',
          product_id: useNewLot ? '' : formProductId,
          new_lot_name: useNewLot ? formNewLot : '',
          color: formColor,
          fit: formFit,
          wash: formWash,
          mode: formMode,
          sizes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save stock matrix');
      showAppToast(data.message || 'Stock matrix saved', 'success');
      setAddOpen(false);
      onRefresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Error saving stock matrix', 'error');
    } finally {
      setSavingMatrix(false);
    }
  };

  const openEditVariant = (v: MatrixVariantItem) => {
    setEditVariant(v);
    setEditQty(String(v.stock_qty ?? 0));
    setEditColor(v.color || 'Standard');
    setEditSize(v.size || '');
    setEditFit(v.fit || '');
    setEditWash(v.wash || '');
  };

  const handleUpdateVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editVariant) return;
    setSavingEdit(true);
    try {
      const res = await fetch('/api/admin/erp/stock-ledger', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variant_id: editVariant.id,
          stock_qty: Math.max(0, Math.round(Number(editQty) || 0)),
          color: editColor,
          size: editSize,
          fit: editFit,
          wash: editWash,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update stock');
      showAppToast('Variant stock updated', 'success');
      setEditVariant(null);
      onRefresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Update failed', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteVariant = async (v: MatrixVariantItem) => {
    const ok = await askAppConfirm({
      title: 'Delete Variant Stock?',
      message: `${v.product?.name || 'Lot'} • ${v.color || 'Standard'} • Size ${v.size} (${v.stock_qty} pcs) ko delete karna hai? (Agar orders me linked hoga to stock 0 ho jayega.)`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
    });
    if (!ok) return;

    try {
      const res = await fetch(
        `/api/admin/erp/stock-ledger?type=variant&id=${encodeURIComponent(v.id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      showAppToast(data.message || 'Variant deleted', 'success');
      setEditVariant(null);
      onRefresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Failed to delete variant', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5]">
          <span className="text-[10px] font-bold uppercase text-gray-500 block">Lot × Color Rows</span>
          <p className="text-2xl font-black text-[#14532D] mt-1">{groupedRows.length}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5]">
          <span className="text-[10px] font-bold uppercase text-gray-500 block">Active Colors</span>
          <p className="text-2xl font-black text-slate-900 mt-1">{uniqueColors.length}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5]">
          <span className="text-[10px] font-bold uppercase text-gray-500 block">Size Variants</span>
          <p className="text-2xl font-black text-slate-900 mt-1">{filteredVariants.length}</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-emerald-200 bg-emerald-50/40">
          <span className="text-[10px] font-bold uppercase text-emerald-800 block">Total Finished Pcs</span>
          <p className="text-2xl font-black font-mono text-emerald-700 mt-1">
            {totalPieces.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Filters & Insert Button */}
      <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[180px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search Lot, Color, Size, SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-[#CFE0D5] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#14532D]"
            />
          </div>

          <select
            value={lotFilter}
            onChange={(e) => setLotFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-[#CFE0D5] rounded-lg bg-[#F0F7F2] font-semibold max-w-[220px]"
          >
            <option value="all">All Lots / Styles</option>
            {sortedProductsForFilter.map((p) => (
              <option key={p.id} value={p.id}>
                {p.lotDisplay.lotBadge ? `${p.lotDisplay.lotBadge} — ${p.name}` : p.name}
              </option>
            ))}
          </select>

          <select
            value={colorFilter}
            onChange={(e) => setColorFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-[#CFE0D5] rounded-lg bg-[#F0F7F2] font-semibold"
          >
            <option value="all">All Colors</option>
            {uniqueColors.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-[#CFE0D5] rounded-lg bg-[#F0F7F2] font-semibold"
          >
            <option value="all">All Sizes</option>
            {uniqueSizes.map((s) => (
              <option key={s} value={s}>
                Size {s}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 cursor-pointer px-2">
            <input
              type="checkbox"
              checked={onlyInStock}
              onChange={(e) => setOnlyInStock(e.target.checked)}
              className="rounded border-[#CFE0D5]"
            />
            <span>In-Stock Only (&gt;0)</span>
          </label>

          <select
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'all' | LotOriginKey)}
            className="px-2.5 py-1.5 text-xs border border-[#CFE0D5] rounded-lg bg-[#F0F7F2] font-semibold"
          >
            <option value="all">All Stock Origins</option>
            <option value="in_house_production">In-House Production</option>
            <option value="direct_stock">Direct Stock (No Production)</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'lot_asc' | 'lot_desc' | 'latest' | 'lot')}
            className="px-2.5 py-1.5 text-xs border border-[#CFE0D5] rounded-lg bg-[#F0F7F2] font-semibold"
          >
            <option value="lot_asc">Sort: Lot No. (1 → 99)</option>
            <option value="lot_desc">Sort: Lot No. (99 → 1)</option>
            <option value="latest">Sort: Latest Entry First</option>
            <option value="lot">Sort: Style Name A–Z</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => openAddModal()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Add Lot / Color / Size</span>
        </button>
      </div>

      {/* Category Filter Pills + Sync Lot 70 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'all', label: 'All Categories' },
              { key: 'denim_jeans', label: GARMENT_CATEGORY_META.denim_jeans.label },
              { key: 'half_pant', label: GARMENT_CATEGORY_META.half_pant.label },
              { key: 'shirt', label: GARMENT_CATEGORY_META.shirt.label },
              { key: 'cotton_linen', label: GARMENT_CATEGORY_META.cotton_linen.label },
              { key: 'other', label: GARMENT_CATEGORY_META.other.label },
            ] as const
          ).map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setCategoryFilter(cat.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                categoryFilter === cat.key
                  ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                  : 'bg-white text-gray-700 border-[#CFE0D5] hover:bg-[#F0F7F2]'
              }`}
            >
              {cat.label} ({categoryCounts[cat.key] || 0})
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={syncingLot70}
          onClick={handleSyncLot70}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-800 text-xs font-bold hover:bg-amber-100 transition disabled:opacity-50 cursor-pointer"
        >
          {syncingLot70 && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>Sync Lot 70 (Tracker WIP)</span>
        </button>
      </div>

      {/* Lots Without Size x Color Matrix Alert */}
      {emptyLots.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-900">
              {emptyLots.length} Lot(s) me abhi Size × Color variants nahi bane hain (isliye table me nahi dikh rahe)
            </span>
            <button
              type="button"
              onClick={() => setShowEmptyLots((v) => !v)}
              className="text-xs font-bold text-amber-800 underline cursor-pointer"
            >
              {showEmptyLots ? 'Hide List' : 'View Lots & Add Sizes'}
            </button>
          </div>
          {showEmptyLots && (
            <div className="flex flex-wrap gap-2 pt-1">
              {emptyLots.slice(0, 24).map((ep) => (
                <button
                  key={ep.id}
                  type="button"
                  onClick={() => openAddModal({ product_id: ep.id })}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-gray-800 hover:bg-amber-100 transition cursor-pointer"
                >
                  <span>{ep.lotDisplay.lotBadge ? `${ep.lotDisplay.lotBadge} — ` : ''}{ep.name}</span>
                  {ep.wip && (
                    <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                      WIP {ep.wip.totalWipQty}
                    </span>
                  )}
                  <span className="text-[#14532D] font-bold">+ Add</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Matrix Table */}
      <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
        {visibleRows.length === 0 ? (
          <div className="p-12 text-center text-gray-500 text-xs">
            No matching Lot / Color / Size stock found. Click <b>Add Lot / Color / Size</b> to insert stock.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F0F7F2]/80 text-gray-700 font-bold border-b border-[#CFE0D5]">
                <tr>
                  <th className="py-3 px-4 min-w-[200px]">Lot / Style</th>
                  <th className="py-3 px-3 min-w-[110px]">Color</th>
                  {displaySizes.map((sz) => (
                    <th key={sz} className="py-3 px-2 text-center min-w-[58px]">
                      {sz}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right">Total Pcs</th>
                  <th className="py-3 px-3 text-right">Quick Add</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {visibleRows.map((row) => {
                  const prodInfo = productById.get(row.product_id);
                  const mrpVal = Number(prodInfo?.mrp || 0);
                  const baseVal = Number(prodInfo?.base_price || 0);
                  return (
                  <tr key={row.key} className="hover:bg-gray-50/70 transition">
                    <td className="py-2.5 px-4 font-bold text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <Package className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                        {row.lotDisplay.lotBadge && (
                          <span className="px-1.5 py-0.5 rounded bg-[#14532D] text-white text-[10px] font-black font-mono shrink-0">
                            {row.lotDisplay.lotBadge}
                          </span>
                        )}
                        <span className="truncate max-w-[210px]" title={row.product_name}>
                          {row.product_name}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 pl-5 mt-1">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${row.category.badgeClass}`}
                        >
                          {row.category.shortLabel}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${row.origin.badgeClass}`}
                        >
                          {row.origin.shortLabel}
                        </span>
                        {wipByProductId[row.product_id] && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold border bg-blue-50 text-blue-700 border-blue-200">
                            WIP: {wipByProductId[row.product_id].totalWipQty} pcs ({wipByProductId[row.product_id].currentStageLabel})
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] font-normal text-gray-500 block pl-5">
                        {[
                          row.fit,
                          row.wash,
                          mrpVal > 0 ? `MRP ₹${mrpVal}${mrpVal === 1599 ? ' (Default)' : ''}` : null,
                          baseVal > 0 ? `Sale ₹${baseVal}` : null,
                        ]
                          .filter(Boolean)
                          .join(' • ')}
                      </span>
                      {row.lastUpdatedAt && (
                        <span className="text-[10px] font-mono text-emerald-700/80 block pl-5 mt-0.5">
                          Entry:{' '}
                          {new Date(row.lastUpdatedAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-semibold text-[11px]">
                        <Palette className="w-3 h-3 text-slate-500" />
                        {row.color}
                      </span>
                    </td>
                    {displaySizes.map((sz) => {
                      const variant = row.bySize[sz];
                      if (!variant) {
                        return (
                          <td key={sz} className="py-2.5 px-2 text-center text-gray-300">
                            —
                          </td>
                        );
                      }
                      const qty = Number(variant.stock_qty || 0);
                      return (
                        <td key={sz} className="py-2.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => openEditVariant(variant)}
                            title={`Click to Edit/Delete (${variant.sku || sz})`}
                            className={`px-2 py-1 rounded-lg font-mono font-bold text-xs border transition ${
                              qty > 0
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100'
                            }`}
                          >
                            {qty}
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-2.5 px-3 text-right font-mono font-black text-[#14532D]">
                      {row.totalQty}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          openAddModal({ product_id: row.product_id, color: row.color })
                        }
                        className="px-2 py-1 rounded-lg border border-[#CFE0D5] text-[11px] font-bold text-[#14532D] hover:bg-[#F0F7F2]"
                      >
                        + Sizes
                      </button>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal 1: Add / Upsert Lot x Color x Sizes */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-[#CFE0D5] space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#CFE0D5] pb-3">
              <div>
                <h2 className="text-base font-black text-[#14532D]">
                  Add / Update Lot × Color × Size Stock
                </h2>
                <p className="text-[11px] text-gray-500">
                  Existing size+color update honge (duplicate nahi banega), naye sizes auto-insert honge.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMatrix} className="space-y-4 text-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-gray-700">1. Select Lot / Style *</label>
                  <button
                    type="button"
                    onClick={() => setUseNewLot((v) => !v)}
                    className="text-[11px] font-bold text-[#14532D] underline"
                  >
                    {useNewLot ? 'Select Existing Lot' : '+ Create New Lot'}
                  </button>
                </div>
                {useNewLot ? (
                  <input
                    type="text"
                    required
                    placeholder="e.g. Lot 75 or 30 (Half Pant)"
                    value={formNewLot}
                    onChange={(e) => setFormNewLot(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                ) : (
                  <select
                    value={formProductId}
                    onChange={(e) => setFormProductId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] bg-white"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">2. Color *</label>
                  <input
                    type="text"
                    required
                    value={formColor}
                    onChange={(e) => setFormColor(e.target.value)}
                    placeholder="e.g. Dark Blue"
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Fit (Optional)</label>
                  <input
                    type="text"
                    value={formFit}
                    onChange={(e) => setFormFit(e.target.value)}
                    placeholder="Slim / Baggy"
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Wash (Optional)</label>
                  <input
                    type="text"
                    value={formWash}
                    onChange={(e) => setFormWash(e.target.value)}
                    placeholder="Enzyme / Ice"
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {['Dark Blue', 'Black', 'Ice Blue', 'Grey', 'B Grey', 'RFD'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFormColor(c)}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      formColor.toLowerCase() === c.toLowerCase()
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-[#F0F7F2] text-gray-700 border-[#CFE0D5]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-gray-700">3. Size-Wise Quantities</label>
                  <div className="inline-flex rounded-lg border border-[#CFE0D5] overflow-hidden text-[11px]">
                    <button
                      type="button"
                      onClick={() => setFormMode('set')}
                      className={`px-2.5 py-1 font-bold ${
                        formMode === 'set' ? 'bg-[#14532D] text-white' : 'bg-white text-gray-600'
                      }`}
                    >
                      Set Exact Qty
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormMode('add')}
                      className={`px-2.5 py-1 font-bold ${
                        formMode === 'add' ? 'bg-[#14532D] text-white' : 'bg-white text-gray-600'
                      }`}
                    >
                      Add (+) Qty
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                  {Object.keys(sizeInputs)
                    .sort(sortSizeLabels)
                    .map((sz) => (
                      <div key={sz} className="p-2 rounded-xl border border-[#CFE0D5] bg-[#F7FAF8]">
                        <span className="text-[10px] font-bold text-gray-500 block text-center mb-1">
                          Size {sz}
                        </span>
                        <input
                          type="number"
                          min="0"
                          placeholder="—"
                          value={sizeInputs[sz]}
                          onChange={(e) =>
                            setSizeInputs((prev) => ({ ...prev, [sz]: e.target.value }))
                          }
                          className="w-full px-1.5 py-1 text-center font-mono font-bold border border-[#CFE0D5] rounded-lg bg-white"
                        />
                      </div>
                    ))}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Custom size (e.g. 26 or XL)"
                    value={customSizeLabel}
                    onChange={(e) => setCustomSizeLabel(e.target.value)}
                    className="px-2.5 py-1.5 border border-[#CFE0D5] rounded-lg text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const s = customSizeLabel.trim();
                      if (!s) return;
                      setSizeInputs((prev) => ({ ...prev, [s]: prev[s] ?? '' }));
                      setCustomSizeLabel('');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#CFE0D5] font-bold text-[#14532D] hover:bg-[#F0F7F2]"
                  >
                    + Add Size Box
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#CFE0D5]">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#CFE0D5] font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingMatrix}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#14532D] text-white font-bold disabled:opacity-50"
                >
                  {savingMatrix ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>Save Matrix Stock</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Edit / Delete Single Variant */}
      {editVariant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#CFE0D5] space-y-4">
            <div className="flex items-center justify-between border-b border-[#CFE0D5] pb-3">
              <div>
                <h2 className="text-base font-black text-[#14532D] flex items-center gap-1.5">
                  <Edit3 className="w-4 h-4" /> Edit / Delete Variant Stock
                </h2>
                <p className="text-[11px] text-gray-500">
                  {editVariant.product?.name} • SKU: {editVariant.sku || 'N/A'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditVariant(null)}
                className="p-1 text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateVariant} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Color</label>
                  <input
                    type="text"
                    value={editColor}
                    onChange={(e) => setEditColor(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Size</label>
                  <input
                    type="text"
                    value={editSize}
                    onChange={(e) => setEditSize(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-bold mb-1">Fit</label>
                  <input
                    type="text"
                    value={editFit}
                    onChange={(e) => setEditFit(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Wash</label>
                  <input
                    type="text"
                    value={editWash}
                    onChange={(e) => setEditWash(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">
                  Stock Quantity (Current: {editVariant.stock_qty} pcs)
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono text-base font-black"
                />
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#CFE0D5]">
                <button
                  type="button"
                  onClick={() => handleDeleteVariant(editVariant)}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 font-bold hover:bg-rose-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditVariant(null)}
                    className="px-4 py-2 rounded-xl border border-[#CFE0D5] font-bold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-5 py-2 rounded-xl bg-[#14532D] text-white font-bold disabled:opacity-50"
                  >
                    {savingEdit ? 'Saving...' : 'Save Stock'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
