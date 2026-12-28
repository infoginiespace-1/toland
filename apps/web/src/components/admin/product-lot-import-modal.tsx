'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Upload,
  Layers,
  Loader2,
  X,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';

interface ExtractedLotRow {
  sku_code?: string;
  lot_no?: string;
  product_name: string;
  category?: string;
  fit?: string;
  colours: string[];
  sizes: string[];
  fabric?: string;
  mrp?: number;
  std_cost?: number;
  flow?: string;
  status?: string;
  _selected?: boolean;
}

export function ProductLotImportButton() {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rows, setRows] = useState<ExtractedLotRow[]>([]);
  const [activateZeroMrp, setActivateZeroMrp] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setImportResult(null);
    setExtracting(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('document_type', 'product_lot_master');

      const storedKey =
        typeof window !== 'undefined' ? localStorage.getItem('toland_gemini_api_key') || '' : '';

      const res = await fetch('/api/admin/erp/ocr/extract', {
        method: 'POST',
        headers: storedKey ? { 'x-gemini-key': storedKey } : undefined,
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to extract products & lots from file');
      }

      const data = json.data || json;
      const extracted: ExtractedLotRow[] = Array.isArray(data.lots)
        ? data.lots.map((l: any) => ({
            sku_code: String(l.sku_code || '').trim(),
            lot_no: String(l.lot_no || '').trim(),
            product_name: String(l.product_name || 'Denim Jeans').trim(),
            category: String(l.category || 'Denim Jeans').trim(),
            fit: String(l.fit || 'Regular').trim(),
            colours: Array.isArray(l.colours)
              ? l.colours.map((c: any) => String(c).trim()).filter((c: string) => c && c !== '—')
              : [],
            sizes: Array.isArray(l.sizes)
              ? l.sizes.map((s: any) => String(s).trim()).filter(Boolean)
              : ['MIX'],
            fabric: String(l.fabric || '').trim(),
            mrp: Number(l.mrp || 0),
            std_cost: Number(l.std_cost || 0),
            flow: String(l.flow || '').trim(),
            status: String(l.status || 'Active').trim(),
            _selected: true,
          }))
        : [];

      if (extracted.length === 0) {
        throw new Error('No product/lot rows detected in this PDF/Image. Please check clarity.');
      }

      setRows(extracted);
    } catch (err: any) {
      setError(err?.message || 'OCR extraction failed');
    } finally {
      setExtracting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const selectedRows = rows.filter((r) => r._selected !== false);
  const estimatedVariants = selectedRows.reduce((sum, r) => {
    const cCount = r.colours.length > 0 ? r.colours.length : 1;
    const sCount = r.sizes.length > 0 ? r.sizes.length : 1;
    return sum + cCount * sCount;
  }, 0);

  const handleImport = async () => {
    if (selectedRows.length === 0) return;
    setError(null);
    setImporting(true);

    try {
      const res = await fetch('/api/admin/products/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          activate_zero_mrp: activateZeroMrp,
          lots: selectedRows,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Import failed');
      }

      setImportResult(json);
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to save imported lots');
    } finally {
      setImporting(false);
    }
  };

  const toggleRow = (index: number) => {
    setRows((prev) =>
      prev.map((r, i) => (i === index ? { ...r, _selected: r._selected === false } : r))
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-primary bg-white text-primary text-xs font-black uppercase tracking-wider hover:bg-[#F0F7F2] shadow-sm transition-all shrink-0"
      >
        <Layers className="w-4 h-4" />
        <span>Import Lots PDF / Image</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-xl w-full max-w-6xl max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#CFE0D5]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-[#14532D]/10 text-[#14532D]">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#14532D]">
                    Import Products &amp; Lots Master (PDF / Image)
                  </h2>
                  <p className="text-xs text-gray-500">
                    AI extracts Lots, Colours × Sizes Matrix, Fabric, MRP &amp; Std Cost into Catalog
                  </p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="p-2 rounded-lg text-gray-500 hover:bg-gray-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto space-y-5 flex-1">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#F4F7F5] border border-dashed border-[#14532D]/40">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#14532D]" />
                    Upload Multi-Page Products &amp; Lots PDF or Screenshot
                  </div>
                  <p className="text-xs text-gray-600">
                    Expands each Lot&apos;s Colours × Sizes automatically into SKU variants.
                  </p>
                </div>
                <div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={extracting || importing}
                    onClick={() => fileRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 disabled:opacity-60 transition"
                  >
                    {extracting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Extracting Lots...
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        Select PDF / Image
                      </>
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {importResult && (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5 text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Products &amp; Variants Import Completed Successfully
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div>
                      Products (Lots) Saved: <strong>{importResult.products_upserted}</strong>
                    </div>
                    <div>
                      Color×Size Variants Saved: <strong>{importResult.variants_upserted}</strong>
                    </div>
                    <div>
                      Categories Ensured: <strong>{importResult.categories_ensured}</strong>
                    </div>
                  </div>
                </div>
              )}

              {rows.length > 0 && (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-[#CFE0D5] bg-white text-xs">
                    <div className="flex flex-wrap gap-4 text-gray-700">
                      <span>
                        Lots Selected: <strong>{selectedRows.length}</strong> / {rows.length}
                      </span>
                      <span>
                        Color × Size Variants to Generate: <strong>{estimatedVariants}</strong>
                      </span>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer font-medium text-gray-700">
                      <input
                        type="checkbox"
                        checked={activateZeroMrp}
                        onChange={(e) => setActivateZeroMrp(e.target.checked)}
                      />
                      <span>Make ₹0 MRP Lots Active on Storefront (unchecked = Draft)</span>
                    </label>
                  </div>

                  <div className="border border-[#CFE0D5] rounded-xl overflow-hidden">
                    <div className="overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#14532D] text-white sticky top-0">
                          <tr>
                            <th className="p-2.5 w-8">Use</th>
                            <th className="p-2.5">Lot</th>
                            <th className="p-2.5">Product / Category</th>
                            <th className="p-2.5">Fit</th>
                            <th className="p-2.5">Colours</th>
                            <th className="p-2.5">Sizes</th>
                            <th className="p-2.5 text-right">MRP</th>
                            <th className="p-2.5 text-right">Std Cost</th>
                            <th className="p-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {rows.map((r, idx) => (
                            <tr
                              key={`${r.lot_no}-${idx}`}
                              className={r._selected === false ? 'opacity-40 bg-gray-50' : 'hover:bg-gray-50'}
                            >
                              <td className="p-2.5">
                                <input
                                  type="checkbox"
                                  checked={r._selected !== false}
                                  onChange={() => toggleRow(idx)}
                                />
                              </td>
                              <td className="p-2.5 font-mono font-semibold">{r.lot_no || r.sku_code}</td>
                              <td className="p-2.5">
                                <div className="font-medium text-gray-900">{r.product_name}</div>
                                <div className="text-[10px] text-gray-500">{r.category}</div>
                              </td>
                              <td className="p-2.5">{r.fit || 'Regular'}</td>
                              <td className="p-2.5 max-w-[180px]">
                                {r.colours.length > 0 ? r.colours.join(', ') : 'Standard'}
                              </td>
                              <td className="p-2.5 font-mono text-[11px]">{r.sizes.join(' ')}</td>
                              <td className="p-2.5 text-right font-semibold">
                                ₹{Number(r.mrp || 0).toLocaleString('en-IN')}
                              </td>
                              <td className="p-2.5 text-right text-gray-600">
                                ₹{Number(r.std_cost || 0).toFixed(2)}
                              </td>
                              <td className="p-2.5">{r.status || 'Active'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[#CFE0D5] bg-gray-50 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition"
              >
                Close
              </button>
              {rows.length > 0 && (
                <button
                  type="button"
                  disabled={importing || selectedRows.length === 0}
                  onClick={handleImport}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 disabled:opacity-50 transition"
                >
                  {importing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Importing Lots...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Confirm &amp; Save ({selectedRows.length} Lots / {estimatedVariants} Variants)
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
