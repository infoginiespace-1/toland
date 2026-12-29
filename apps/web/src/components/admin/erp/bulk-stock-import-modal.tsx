'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileSpreadsheet,
  X,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  Loader2,
  PackageCheck,
  MapPin,
  Barcode,
  RefreshCw,
  Layers,
  Tag,
} from 'lucide-react';
import { ErpOcrScanner } from '@/components/admin/erp/erp-ocr-scanner';
import { buildTolandVariantSku, parseLotMetadata } from '@/lib/sku-helper';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

export interface BulkMatrixRow {
  row_index: number;
  lot_raw: string;
  lot_code: string;
  garment_type: 'half_pant' | 'shirt' | 'cotton_linen' | 'jeans';
  fit?: string;
  color: string;
  location?: string;
  unit_cost?: number;
  unit_mrp?: number;
  sizes: Record<string, number>;
  reported_row_total: number;
}

interface CatalogProduct {
  id: string;
  name: string;
  slug: string;
  category_id?: string | null;
  base_price?: number;
  mrp?: number;
  is_active?: boolean;
}

interface CatalogCategory {
  id: string;
  name: string;
  slug: string;
}

interface LotMappingConfig {
  action: 'match' | 'create' | 'skip';
  product_id: string;
  product_name: string;
  category_id: string;
  is_active: boolean;
}

export interface BulkStockImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultLocation?: string;
  onImported?: () => void;
}

export function BulkStockImportModal({
  isOpen,
  onClose,
  defaultLocation = 'Room 1',
  onImported,
}: BulkStockImportModalProps) {
  const router = useRouter();

  const [reviewTab, setReviewTab] = useState<'matrix' | 'lots'>('matrix');
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [extractingClosingPdf, setExtractingClosingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commitResult, setCommitResult] = useState<any | null>(null);
  const [clientBatchId, setClientBatchId] = useState<string>(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : ''
  );

  // Catalog metadata
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [existingSkus, setExistingSkus] = useState<Set<string>>(new Set());
  const [lotToProductId, setLotToProductId] = useState<Record<string, string>>({});
  const [existingZones, setExistingZones] = useState<string[]>([]);

  // Import configuration
  const [locationName, setLocationName] = useState(defaultLocation);
  const [stockDate, setStockDate] = useState(new Date().toISOString().split('T')[0]);
  const [mode, setMode] = useState<'set' | 'add'>('set');
  const [syncBins, setSyncBins] = useState(true);
  const [defaultStatus, setDefaultStatus] = useState<'draft' | 'active'>('draft');
  const [defaultPrice, setDefaultPrice] = useState('999');
  const [defaultMrp, setDefaultMrp] = useState('1599');

  // Extracted matrix state
  const [hasExtracted, setHasExtracted] = useState(false);
  const [sizeColumns, setSizeColumns] = useState<string[]>(['28', '30', '32', '34', '36', '38']);
  const [rows, setRows] = useState<BulkMatrixRow[]>([]);
  const [reportedGrandTotal, setReportedGrandTotal] = useState<number>(0);
  const [lotMappings, setLotMappings] = useState<Record<string, LotMappingConfig>>({});
  const [expandedSkuRow, setExpandedSkuRow] = useState<number | null>(null);

  // Load live catalog metadata whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadCatalog = async () => {
      setLoadingCatalog(true);
      try {
        const res = await fetch('/api/admin/erp/stock-ledger/bulk-import');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load catalog metadata');
        if (!active) return;
        setProducts(data.products || []);
        setCategories(data.categories || []);
        setLotToProductId(data.lotToProductId || {});
        setExistingZones(data.zones || []);
        const skuSet = new Set<string>(
          (data.variants || []).map((v: any) => String(v.sku || '').trim().toUpperCase()).filter(Boolean)
        );
        setExistingSkus(skuSet);
      } catch (err: any) {
        if (active) setError(err?.message || 'Failed to load catalog data');
      } finally {
        if (active) setLoadingCatalog(false);
      }
    };
    loadCatalog();
    return () => {
      active = false;
    };
  }, [isOpen]);

  // Build initial lot mappings whenever rows or catalog lotToProductId update
  useEffect(() => {
    if (rows.length === 0) return;
    setLotMappings((prev) => {
      const next = { ...prev };
      for (const r of rows) {
        const meta = parseLotMetadata(r.lot_raw, r.garment_type);
        if (!next[meta.lotCode]) {
          const matchedProdId = lotToProductId[meta.lotCode] || '';
          const matchedCat =
            categories.find((c) =>
              meta.categoryKeywords.some(
                (kw) => c.name.toLowerCase().includes(kw) || c.slug.toLowerCase().includes(kw)
              )
            )?.id ||
            categories[0]?.id ||
            '';

          next[meta.lotCode] = {
            action: matchedProdId ? 'match' : 'create',
            product_id: matchedProdId,
            product_name: meta.defaultProductName,
            category_id: matchedCat,
            is_active: defaultStatus === 'active',
          };
        }
      }
      return next;
    });
  }, [rows, lotToProductId, categories, defaultStatus]);

  const handleOcrExtracted = (data: any) => {
    setError(null);
    setCommitResult(null);

    if (data?.location_name) {
      setLocationName(String(data.location_name).trim());
    }
    if (data?.stock_date && /^\d{4}-\d{2}-\d{2}$/.test(String(data.stock_date))) {
      setStockDate(String(data.stock_date));
    }

    const cols: string[] =
      Array.isArray(data?.size_columns) && data.size_columns.length > 0
        ? data.size_columns.map((c: any) => String(c).trim()).filter(Boolean)
        : ['28', '30', '32', '34', '36', '38'];

    const incomingRows: BulkMatrixRow[] = (Array.isArray(data?.rows) ? data.rows : []).map(
      (r: any, idx: number) => {
        const lotRaw = String(r?.lot_raw || `${idx + 1}`).trim();
        const meta = parseLotMetadata(lotRaw, r?.garment_type);
        const sizesObj: Record<string, number> = {};
        for (const col of cols) {
          const val = Math.max(0, Math.round(Number(r?.sizes?.[col] ?? 0) || 0));
          if (val > 0) sizesObj[col] = val;
        }
        const calcSum = Object.values(sizesObj).reduce((s, n) => s + n, 0);
        return {
          row_index: idx + 1,
          lot_raw: lotRaw,
          lot_code: meta.lotCode,
          garment_type: meta.garmentType,
          fit: String(r?.fit || 'Regular').trim(),
          color: String(r?.color || 'Indigo').trim(),
          location: String(r?.location || locationName || 'Room 1').trim(),
          unit_cost: Number(r?.unit_cost || 0) || 0,
          unit_mrp: Number(r?.unit_mrp || 0) || 0,
          sizes: sizesObj,
          reported_row_total:
            r?.reported_row_total !== undefined ? Number(r.reported_row_total) : calcSum,
        };
      }
    );

    setSizeColumns(cols);
    setRows(incomingRows);
    setReportedGrandTotal(Number(data?.reported_grand_total || 0));
    setLotMappings({});
    setHasExtracted(true);
    setReviewTab('matrix');
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      setClientBatchId(crypto.randomUUID());
    }
  };

  const handleClosingStockPdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCommitResult(null);
    setExtractingClosingPdf(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/erp/stock-ledger/bulk-import/extract', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to extract closing stock PDF');
      handleOcrExtracted(data);
      showAppToast(`Extracted ${data.rows?.length || 0} rows across PDF/image!`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Closing stock PDF extraction failed');
    } finally {
      setExtractingClosingPdf(false);
      e.target.value = '';
    }
  };

  const updateRowField = (
    rowIdx: number,
    field: 'lot_raw' | 'color' | 'fit' | 'location',
    value: string
  ) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== rowIdx) return row;
        if (field === 'lot_raw') {
          const meta = parseLotMetadata(value);
          return {
            ...row,
            lot_raw: value,
            lot_code: meta.lotCode,
            garment_type: meta.garmentType,
          };
        }
        return { ...row, color: value };
      })
    );
  };

  const updateCellQty = (rowIdx: number, sizeCol: string, rawVal: string) => {
    const qty = Math.max(0, Math.round(Number(rawVal) || 0));
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== rowIdx) return row;
        const nextSizes = { ...row.sizes };
        if (qty > 0) {
          nextSizes[sizeCol] = qty;
        } else {
          delete nextSizes[sizeCol];
        }
        return { ...row, sizes: nextSizes };
      })
    );
  };

  const addEmptyRow = () => {
    setHasExtracted(true);
    setRows((prev) => [
      ...prev,
      {
        row_index: prev.length + 1,
        lot_raw: '01',
        lot_code: '01',
        garment_type: 'jeans',
        color: 'Dark Blue',
        sizes: {},
        reported_row_total: 0,
      },
    ]);
  };

  const removeRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };

  const stats = useMemo(() => {
    const sizeTotals: Record<string, number> = {};
    for (const c of sizeColumns) sizeTotals[c] = 0;

    let calcGrand = 0;
    let mismatchRows = 0;
    let totalSkus = 0;
    let existingSkuMatches = 0;
    const lotsSummary = new Map<
      string,
      {
        lotRaw: string;
        lotCode: string;
        garmentType: 'half_pant' | 'shirt' | 'cotton_linen' | 'jeans';
        pcs: number;
        colors: Set<string>;
        pdfMrp: number;
        pdfCost: number;
      }
    >();

    for (const r of rows) {
      const meta = parseLotMetadata(r.lot_raw, r.garment_type);
      let rowCalc = 0;
      for (const c of sizeColumns) {
        const q = Number(r.sizes[c] || 0);
        if (q > 0) {
          rowCalc += q;
          sizeTotals[c] = (sizeTotals[c] || 0) + q;
          totalSkus++;
          const sku = buildTolandVariantSku({
            color: r.color,
            size: c,
            lot: meta.lotCode,
            garmentType: meta.garmentType,
          });
          if (existingSkus.has(sku)) existingSkuMatches++;
        }
      }
      calcGrand += rowCalc;
      if (r.reported_row_total > 0 && rowCalc !== r.reported_row_total) {
        mismatchRows++;
      }

      const existingLot = lotsSummary.get(meta.lotCode);
      if (existingLot) {
        existingLot.pcs += rowCalc;
        existingLot.colors.add(r.color);
        if (!existingLot.pdfMrp && Number(r.unit_mrp || 0) > 0) existingLot.pdfMrp = Number(r.unit_mrp);
        if (!existingLot.pdfCost && Number(r.unit_cost || 0) > 0) existingLot.pdfCost = Number(r.unit_cost);
      } else {
        lotsSummary.set(meta.lotCode, {
          lotRaw: r.lot_raw,
          lotCode: meta.lotCode,
          garmentType: meta.garmentType,
          pcs: rowCalc,
          colors: new Set([r.color]),
          pdfMrp: Number(r.unit_mrp || 0) || 0,
          pdfCost: Number(r.unit_cost || 0) || 0,
        });
      }
    }

    return {
      sizeTotals,
      calcGrand,
      mismatchRows,
      totalSkus,
      existingSkuMatches,
      uniqueLots: Array.from(lotsSummary.values()),
    };
  }, [rows, sizeColumns, existingSkus]);

  const handleCommit = async () => {
    setError(null);
    if (rows.length === 0 || stats.calcGrand <= 0) {
      setError('Kam se kam 1 valid stock row aur positive quantity honi chahiye.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/erp/stock-ledger/bulk-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_batch_id: clientBatchId || undefined,
          mode,
          location_name: locationName.trim() || 'Room 1',
          stock_date: stockDate,
          sync_warehouse_bins: syncBins,
          default_product_status: defaultStatus,
          default_base_price: Number(defaultPrice) || 999,
          default_mrp: Number(defaultMrp) || 1599,
          sync_prices_to_existing: true,
          lot_mappings: lotMappings,
          rows: rows.map((r) => ({
            lot_raw: r.lot_raw,
            lot_code: r.lot_code,
            garment_type: r.garment_type,
            fit: r.fit || 'Regular',
            color: r.color,
            location: r.location || locationName.trim() || 'Room 1',
            unit_cost: Number(r.unit_cost || 0) || 0,
            unit_mrp: Number(r.unit_mrp || 0) || 0,
            sizes: r.sizes,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to sync bulk stock');
      }

      setCommitResult(data);
      showAppToast(data.message || 'Bulk stock imported & synced successfully!', 'success');
      router.refresh();
      onImported?.();
    } catch (err: any) {
      setError(err?.message || 'Error committing bulk stock');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-2 sm:p-4">
      <div className="bg-white rounded-2xl w-full max-w-6xl max-h-[94vh] flex flex-col shadow-2xl border border-[#CFE0D5] overflow-hidden">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-[#CFE0D5] bg-[#F0F7F2]/60 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0 shadow-sm">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-gray-900">
                  Bulk PDF / Photo Stock Importer
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold font-mono">
                  SKU: TPL-COLOR-SIZE-LOT
                </span>
              </div>
              <p className="text-xs text-gray-600 truncate">
                Upload room stock chart PDF or photo — auto-creates TPL SKUs &amp; syncs Catalog, Stock Ledger, Bins &amp; Alerts.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-white transition shrink-0"
            aria-label="Close bulk stock importer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {commitResult && (
            <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-emerald-950 font-black text-sm">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>{commitResult.message}</span>
                </div>
                <span className="text-[11px] font-mono text-emerald-800 bg-white px-2.5 py-1 rounded-lg border border-emerald-200">
                  Batch #{String(commitResult.batch_id || '').slice(0, 8)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                <div className="bg-white p-2.5 rounded-xl border border-emerald-200">
                  <span className="text-[11px] text-gray-500 block">Products Created</span>
                  <span className="font-black text-gray-900 text-base">{commitResult.summary?.products_created ?? 0}</span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-emerald-200">
                  <span className="text-[11px] text-gray-500 block">New TPL SKUs</span>
                  <span className="font-black text-[#14532D] text-base">{commitResult.summary?.variants_created ?? 0}</span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-emerald-200">
                  <span className="text-[11px] text-gray-500 block">Updated SKUs</span>
                  <span className="font-black text-blue-700 text-base">{commitResult.summary?.variants_updated ?? 0}</span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-emerald-200">
                  <span className="text-[11px] text-gray-500 block">Ledger Logs</span>
                  <span className="font-black text-gray-900 text-base">{commitResult.summary?.ledger_entries_created ?? 0}</span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-emerald-200">
                  <span className="text-[11px] text-gray-500 block">Bins Synced</span>
                  <span className="font-black text-gray-900 text-base">{commitResult.summary?.bins_synced ?? 0}</span>
                </div>
                <div className="bg-white p-2.5 rounded-xl border border-emerald-200">
                  <span className="text-[11px] text-gray-500 block">Total Pcs</span>
                  <span className="font-black text-emerald-700 text-base">{commitResult.summary?.total_pieces_synced ?? 0}</span>
                </div>
              </div>

              {Array.isArray(commitResult.sample_skus) && commitResult.sample_skus.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-900">
                  <span className="font-bold">Generated SKUs:</span>
                  {commitResult.sample_skus.map((sku: string) => (
                    <span key={sku} className="px-2 py-0.5 rounded bg-white border border-emerald-200 font-mono font-bold">
                      {sku}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Step 1: Multi-Page Closing Stock PDF / Photo Extractor */}
          <div className="p-4 rounded-xl border border-dashed border-[#14532D]/40 bg-[#F0F7F2]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#14532D]">
                Multi-Page Closing Stock PDF / Photo (All Locations, Fit, Cost &amp; MRP)
              </p>
              <p className="text-[11px] text-gray-600">
                Best for 1–10+ page Closing Stock PDFs (e.g. Outlet Store, Room 1, Room 2 with DM/HP Lots &amp; 503 auto-retry).
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold cursor-pointer hover:bg-[#14532D]/90 shrink-0">
              {extractingClosingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <UploadCloud className="w-4 h-4" />
              )}
              <span>{extractingClosingPdf ? 'Reading All Pages...' : 'Upload Closing Stock PDF / Photo'}</span>
              <input
                type="file"
                accept="application/pdf,image/*"
                className="hidden"
                onChange={handleClosingStockPdfUpload}
                disabled={extractingClosingPdf || submitting}
              />
            </label>
          </div>

          <ErpOcrScanner
            documentType="stock_register_matrix"
            title="Step 1: Upload Stock Chart PDF or Register Photo"
            description="Supports multi-page Lot × Color × Size matrix PDFs (e.g. Room 1 chart) and handwritten/printed photos."
            onExtracted={handleOcrExtracted}
            autoApply={true}
            compact={hasExtracted}
          />

          {!hasExtracted && (
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-600">
              <span>Ya bina PDF ke direct blank matrix table mein manually entries bhar sakte hain.</span>
              <button
                type="button"
                onClick={addEmptyRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-gray-300 font-bold text-gray-800 hover:bg-gray-100 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Manual Entry Start
              </button>
            </div>
          )}

          {/* Step 2: Settings, Math Verification & Preview Matrix */}
          {hasExtracted && (
            <div className="space-y-4">
              {/* Sync Options Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-3.5 rounded-xl bg-[#F0F7F2]/50 border border-[#CFE0D5]">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#14532D]" />
                    Room / Godown Location
                  </label>
                  <input
                    type="text"
                    list="toland-room-zones"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                    placeholder="Room 1"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-semibold"
                  />
                  <datalist id="toland-room-zones">
                    <option value="Room 1" />
                    <option value="Room 2" />
                    {existingZones.map((z) => (
                      <option key={z} value={z} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Stock Sheet Date</label>
                  <input
                    type="date"
                    value={stockDate}
                    onChange={(e) => setStockDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Stock Sync Mode</label>
                  <div className="grid grid-cols-2 gap-1 bg-white p-0.5 rounded-lg border border-[#CFE0D5]">
                    <button
                      type="button"
                      onClick={() => setMode('set')}
                      className={`py-1 px-2 rounded text-[11px] font-bold transition ${
                        mode === 'set' ? 'bg-[#14532D] text-white' : 'text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      Set (= Qty)
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('add')}
                      className={`py-1 px-2 rounded text-[11px] font-bold transition ${
                        mode === 'add' ? 'bg-[#14532D] text-white' : 'text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      Add (+ Qty)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">New Lots Price / MRP (₹)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      value={defaultPrice}
                      onChange={(e) => setDefaultPrice(e.target.value)}
                      className="w-1/2 px-2 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-mono"
                      title="Default Sale Price"
                    />
                    <input
                      type="number"
                      min="1"
                      value={defaultMrp}
                      onChange={(e) => setDefaultMrp(e.target.value)}
                      className="w-1/2 px-2 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-mono"
                      title="Default MRP"
                    />
                  </div>
                </div>

                <div className="flex flex-col justify-between gap-1.5">
                  <label className="block text-[11px] font-bold text-gray-700">New Lot Storefront &amp; Bins</label>
                  <div className="flex items-center gap-2">
                    <select
                      value={defaultStatus}
                      onChange={(e) => setDefaultStatus(e.target.value as 'draft' | 'active')}
                      className="flex-1 px-2 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-semibold"
                    >
                      <option value="draft">New Lots: Draft</option>
                      <option value="active">New Lots: Live</option>
                    </select>
                    <label className="inline-flex items-center gap-1 text-[11px] font-bold text-gray-700 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={syncBins}
                        onChange={(e) => setSyncBins(e.target.checked)}
                        className="rounded border-gray-300 text-[#14532D] focus:ring-[#14532D]"
                      />
                      Bins
                    </label>
                  </div>
                </div>
              </div>

              {/* Reconciliation Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="p-3 rounded-xl border border-gray-200 bg-white">
                  <span className="text-[11px] text-gray-500 font-bold uppercase block">Lots Found</span>
                  <span className="text-lg font-black text-gray-900">{stats.uniqueLots.length} Lots</span>
                  <span className="text-[11px] text-gray-500 block">{rows.length} Color Rows</span>
                </div>

                <div className="p-3 rounded-xl border border-gray-200 bg-white">
                  <span className="text-[11px] text-gray-500 font-bold uppercase block">TPL SKUs</span>
                  <span className="text-lg font-black text-[#14532D]">{stats.totalSkus} SKUs</span>
                  <span className="text-[11px] text-gray-500 block">{stats.existingSkuMatches} existing · {stats.totalSkus - stats.existingSkuMatches} new</span>
                </div>

                <div
                  className={`p-3 rounded-xl border ${
                    reportedGrandTotal > 0 && stats.calcGrand !== reportedGrandTotal
                      ? 'border-amber-300 bg-amber-50'
                      : 'border-emerald-200 bg-emerald-50/50'
                  }`}
                >
                  <span className="text-[11px] text-gray-600 font-bold uppercase block">Calculated Total</span>
                  <span className="text-lg font-black text-gray-900">{stats.calcGrand.toLocaleString('en-IN')} pcs</span>
                  <span className="text-[11px] text-gray-600 block">
                    {reportedGrandTotal > 0
                      ? stats.calcGrand === reportedGrandTotal
                        ? `Matches sheet (${reportedGrandTotal})`
                        : `Sheet says ${reportedGrandTotal} (Diff: ${stats.calcGrand - reportedGrandTotal})`
                      : 'Live sum'}
                  </span>
                </div>

                <div
                  className={`p-3 rounded-xl border ${
                    stats.mismatchRows > 0 ? 'border-rose-300 bg-rose-50' : 'border-gray-200 bg-white'
                  }`}
                >
                  <span className="text-[11px] text-gray-500 font-bold uppercase block">Row Check</span>
                  <span className={`text-lg font-black ${stats.mismatchRows > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {stats.mismatchRows === 0 ? 'All Clean' : `${stats.mismatchRows} Mismatch`}
                  </span>
                  <span className="text-[11px] text-gray-500 block">Row total audit</span>
                </div>

                <div className="p-3 rounded-xl border border-gray-200 bg-white col-span-2 sm:col-span-1">
                  <span className="text-[11px] text-gray-500 font-bold uppercase block">Catalog Sync</span>
                  <span className="text-lg font-black text-gray-900">
                    {loadingCatalog ? 'Loading...' : `${products.length} Styles`}
                  </span>
                  <span className="text-[11px] text-gray-500 block">Ready to map</span>
                </div>
              </div>

              {/* Tab Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewTab('matrix')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      reviewTab === 'matrix'
                        ? 'bg-[#14532D] text-white shadow-sm'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    1. Editable Stock Matrix ({rows.length} rows)
                  </button>
                  <button
                    type="button"
                    onClick={() => setReviewTab('lots')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
                      reviewTab === 'lots'
                        ? 'bg-[#14532D] text-white shadow-sm'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    2. Lot → Product Mapping ({stats.uniqueLots.length} Lots)
                  </button>
                </div>

                {reviewTab === 'matrix' && (
                  <button
                    type="button"
                    onClick={addEmptyRow}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] text-xs font-bold hover:bg-[#E2EFE6]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Row
                  </button>
                )}
              </div>

              {/* TAB 1: MATRIX TABLE */}
              {reviewTab === 'matrix' && (
                <div className="border border-gray-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead className="bg-gray-100 text-gray-700 font-bold uppercase text-[11px]">
                      <tr>
                        <th className="py-2.5 px-2.5 text-left border-b border-gray-200">#</th>
                        <th className="py-2.5 px-2.5 text-left border-b border-gray-200 min-w-[130px]">Design / Lot</th>
                        <th className="py-2.5 px-2.5 text-left border-b border-gray-200 min-w-[95px]">Fit</th>
                        <th className="py-2.5 px-2.5 text-left border-b border-gray-200 min-w-[115px]">Color</th>
                        <th className="py-2.5 px-2.5 text-left border-b border-gray-200 min-w-[105px]">Location</th>
                        {sizeColumns.map((col) => (
                          <th key={col} className="py-2.5 px-1.5 text-center border-b border-gray-200 w-16">
                            Sz {col}
                          </th>
                        ))}
                        <th className="py-2.5 px-2.5 text-right border-b border-gray-200">Calc / PDF</th>
                        <th className="py-2.5 px-2.5 text-center border-b border-gray-200">SKUs</th>
                        <th className="py-2.5 px-2 text-center border-b border-gray-200">Del</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {rows.map((row, idx) => {
                        const rowSum = sizeColumns.reduce(
                          (acc, col) => acc + Number(row.sizes[col] || 0),
                          0
                        );
                        const isMismatch =
                          row.reported_row_total > 0 && rowSum !== row.reported_row_total;
                        const meta = parseLotMetadata(row.lot_raw, row.garment_type);
                        const rowSkus = sizeColumns
                          .filter((c) => Number(row.sizes[c] || 0) > 0)
                          .map((c) => ({
                            size: c,
                            qty: Number(row.sizes[c] || 0),
                            sku: buildTolandVariantSku({
                              color: row.color,
                              size: c,
                              lot: meta.lotCode,
                              garmentType: meta.garmentType,
                            }),
                          }));

                        return (
                          <React.Fragment key={`${idx}-${row.lot_code}`}>
                            <tr className={isMismatch ? 'bg-rose-50/70' : 'hover:bg-gray-50/70'}>
                              <td className="py-2 px-2.5 font-mono text-gray-500">{idx + 1}</td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.lot_raw}
                                  onChange={(e) => updateRowField(idx, 'lot_raw', e.target.value)}
                                  className="w-full px-2 py-1 rounded border border-gray-200 text-xs font-bold text-gray-900 bg-white"
                                />
                                <span className="text-[10px] font-mono text-[#14532D] font-bold">
                                  LOT: {meta.lotCode} {meta.garmentType === 'half_pant' ? '· Half Pant' : ''}
                                </span>
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.fit || 'Regular'}
                                  onChange={(e) => updateRowField(idx, 'fit', e.target.value)}
                                  className="w-full px-2 py-1 rounded border border-gray-200 text-xs text-gray-800 bg-white"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.color}
                                  onChange={(e) => updateRowField(idx, 'color', e.target.value)}
                                  className="w-full px-2 py-1 rounded border border-gray-200 text-xs font-semibold text-gray-800 bg-white"
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={row.location || locationName}
                                  onChange={(e) => updateRowField(idx, 'location', e.target.value)}
                                  className="w-full px-2 py-1 rounded border border-gray-200 text-xs text-gray-700 bg-white"
                                />
                              </td>
                              {sizeColumns.map((col) => (
                                <td key={col} className="py-1.5 px-1 text-center">
                                  <input
                                    type="number"
                                    min="0"
                                    value={row.sizes[col] || ''}
                                    placeholder="-"
                                    onChange={(e) => updateCellQty(idx, col, e.target.value)}
                                    className="w-14 px-1.5 py-1 text-center rounded border border-gray-200 font-mono font-bold text-gray-900 bg-white focus:border-[#14532D] focus:outline-none"
                                  />
                                </td>
                              ))}
                              <td className="py-2 px-2.5 text-right font-mono whitespace-nowrap">
                                <span className={`font-black ${isMismatch ? 'text-rose-700' : 'text-gray-900'}`}>
                                  {rowSum}
                                </span>
                                {row.reported_row_total > 0 && (
                                  <span className="text-gray-400"> / {row.reported_row_total}</span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => setExpandedSkuRow(expandedSkuRow === idx ? null : idx)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] text-[10px] font-bold hover:bg-[#E1EFE6]"
                                >
                                  <Barcode className="w-3 h-3" />
                                  {rowSkus.length}
                                </button>
                              </td>
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() => removeRow(idx)}
                                  className="text-gray-400 hover:text-rose-600 p-1"
                                  title="Remove row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                            {expandedSkuRow === idx && (
                              <tr className="bg-[#F0F7F2]/40">
                                <td colSpan={sizeColumns.length + 6} className="px-4 py-2.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-[11px] font-bold text-gray-700">Auto SKUs:</span>
                                    {rowSkus.map((item) => (
                                      <span
                                        key={item.sku}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#CFE0D5] text-[11px] font-mono"
                                      >
                                        <span className="font-bold text-[#14532D]">{item.sku}</span>
                                        <span className="text-gray-500">× {item.qty} pcs</span>
                                      </span>
                                    ))}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-gray-50 font-black text-gray-900 border-t-2 border-gray-200">
                      <tr>
                        <td colSpan={5} className="py-2.5 px-3 text-right uppercase text-[11px]">
                          Total Pcs
                        </td>
                        {sizeColumns.map((col) => (
                          <td key={col} className="py-2.5 px-1.5 text-center font-mono">
                            {stats.sizeTotals[col] || 0}
                          </td>
                        ))}
                        <td className="py-2.5 px-2.5 text-right font-mono text-[#14532D]">
                          {stats.calcGrand}
                        </td>
                        <td colSpan={2} />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* TAB 2: LOT TO PRODUCT MAPPING */}
              {reviewTab === 'lots' && (
                <div className="border border-gray-200 rounded-xl overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-gray-100 text-gray-700 font-bold uppercase text-[11px]">
                      <tr>
                        <th className="py-2.5 px-3 text-left">Lot Code</th>
                        <th className="py-2.5 px-3 text-left">Colors / Stock</th>
                        <th className="py-2.5 px-3 text-left">Price Sync (DB vs PDF)</th>
                        <th className="py-2.5 px-3 text-left">Action</th>
                        <th className="py-2.5 px-3 text-left">Target Product Name / Catalog Link</th>
                        <th className="py-2.5 px-3 text-left">Category (For New)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {stats.uniqueLots.map((lot) => {
                        const mapping = lotMappings[lot.lotCode] || {
                          action: 'create',
                          product_id: '',
                          product_name: parseLotMetadata(lot.lotRaw, lot.garmentType).defaultProductName,
                          category_id: categories[0]?.id || '',
                          is_active: defaultStatus === 'active',
                        };
                        const matchedProd = products.find((p) => p.id === mapping.product_id);
                        const dbMrp = Number(matchedProd?.mrp || 0);
                        const pdfMrp = Math.round(lot.pdfMrp || 0);
                        const isMrpSynced = matchedProd && pdfMrp > 0 && Math.round(dbMrp) === pdfMrp;

                        return (
                          <tr key={lot.lotCode} className="hover:bg-gray-50/60">
                            <td className="py-2.5 px-3 font-mono font-black text-[#14532D]">
                              {lot.lotCode}
                              <span className="block text-[10px] font-sans font-semibold text-gray-500">
                                {lot.garmentType === 'half_pant' ? 'Half Pant' : 'Denim Jeans'}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-gray-900">{lot.pcs} pcs</span>
                              <span className="block text-[11px] text-gray-500">
                                {Array.from(lot.colors).join(', ')}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              {matchedProd ? (
                                pdfMrp > 0 ? (
                                  isMrpSynced ? (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                      MRP Synced ✓ (₹{pdfMrp})
                                    </span>
                                  ) : (
                                    <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                      MRP: ₹{dbMrp} → ₹{pdfMrp}
                                    </span>
                                  )
                                ) : (
                                  <span className="inline-flex px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 text-[10px] font-semibold">
                                    DB MRP: ₹{dbMrp} (PDF ₹0)
                                  </span>
                                )
                              ) : (
                                <span className="inline-flex px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">
                                  New MRP: ₹{pdfMrp || defaultMrp}
                                </span>
                              )}
                              {lot.pdfCost > 0 && (
                                <span className="block text-[10px] text-gray-500 mt-0.5 font-mono">
                                  Cost: ₹{lot.pdfCost}/pc
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <select
                                value={mapping.action}
                                onChange={(e) => {
                                  const nextAction = e.target.value as 'match' | 'create' | 'skip';
                                  setLotMappings((prev) => ({
                                    ...prev,
                                    [lot.lotCode]: { ...mapping, action: nextAction },
                                  }));
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold"
                              >
                                <option value="create">Auto-Create New Product</option>
                                <option value="match">Map to Existing Product</option>
                                <option value="skip">Skip This Lot</option>
                              </select>
                            </td>
                            <td className="py-2.5 px-3">
                              {mapping.action === 'match' ? (
                                <select
                                  value={mapping.product_id}
                                  onChange={(e) =>
                                    setLotMappings((prev) => ({
                                      ...prev,
                                      [lot.lotCode]: { ...mapping, product_id: e.target.value },
                                    }))
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold"
                                >
                                  <option value="">-- Select Product --</option>
                                  {products.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name} ({p.is_active ? 'Live' : 'Draft'})
                                    </option>
                                  ))}
                                </select>
                              ) : mapping.action === 'create' ? (
                                <input
                                  type="text"
                                  value={mapping.product_name}
                                  onChange={(e) =>
                                    setLotMappings((prev) => ({
                                      ...prev,
                                      [lot.lotCode]: { ...mapping, product_name: e.target.value },
                                    }))
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold"
                                />
                              ) : (
                                <span className="text-gray-400 italic">Excluded from import</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              {mapping.action === 'create' && (
                                <select
                                  value={mapping.category_id}
                                  onChange={(e) =>
                                    setLotMappings((prev) => ({
                                      ...prev,
                                      [lot.lotCode]: { ...mapping, category_id: e.target.value },
                                    }))
                                  }
                                  className="w-full px-2 py-1.5 rounded-lg border border-gray-300 bg-white text-xs"
                                >
                                  {categories.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                                </select>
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
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-t border-[#CFE0D5] bg-gray-50 shrink-0">
          <div className="text-xs text-gray-600 flex items-center gap-2 flex-wrap">
            <Tag className="w-3.5 h-3.5 text-[#14532D]" />
            <span>
              Mode: <strong className="text-gray-900">{mode === 'set' ? 'Exact Stock Overwrite (=Qty)' : 'Inward Addition (+Qty)'}</strong>
              {syncBins ? ` · Location: ${locationName || 'Room 1'}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-2.5 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-gray-300 bg-white text-gray-700 text-xs font-bold hover:bg-gray-100"
            >
              Close
            </button>

            <button
              type="button"
              disabled={submitting || !hasExtracted || stats.calcGrand <= 0 || Boolean(commitResult)}
              onClick={handleCommit}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#14532D] hover:bg-[#0F3E22] text-white text-xs font-black uppercase tracking-wider shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Syncing {stats.totalSkus} SKUs...
                </>
              ) : commitResult ? (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Already Synced ✓
                </>
              ) : (
                <>
                  <PackageCheck className="w-4 h-4" />
                  Confirm &amp; Sync {stats.calcGrand.toLocaleString('en-IN')} Pcs
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
