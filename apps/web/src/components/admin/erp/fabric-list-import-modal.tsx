'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Upload,
  Boxes,
  Loader2,
  X,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';

interface ExtractedFabricRow {
  code: string;
  name: string;
  composition?: string;
  fabric_type?: string;
  gsm?: number;
  width_inches?: number;
  in_stock_meters?: number;
  status?: string;
  _selected?: boolean;
}

interface FabricListImportModalProps {
  open: boolean;
  onClose: () => void;
}

export function FabricListImportModal({ open, onClose }: FabricListImportModalProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rows, setRows] = useState<ExtractedFabricRow[]>([]);
  const [reportedTotalMeters, setReportedTotalMeters] = useState<number>(0);

  const [syncRolls, setSyncRolls] = useState(true);
  const [includeInactive, setIncludeInactive] = useState(true);
  const [importResult, setImportResult] = useState<any>(null);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setImportResult(null);
    setExtracting(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('document_type', 'fabric_list');

      const storedKey =
        typeof window !== 'undefined' ? localStorage.getItem('toland_gemini_api_key') || '' : '';

      const res = await fetch('/api/admin/erp/ocr/extract', {
        method: 'POST',
        headers: storedKey ? { 'x-gemini-key': storedKey } : undefined,
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to extract fabrics from file');
      }

      const data = json.data || json;
      const extracted: ExtractedFabricRow[] = Array.isArray(data.fabrics)
        ? data.fabrics.map((f: any) => ({
            code: String(f.code || '').trim(),
            name: String(f.name || '').trim(),
            composition: String(f.composition || '').trim(),
            fabric_type: String(f.fabric_type || '').trim(),
            gsm: Number(f.gsm || 0),
            width_inches: Number(f.width_inches || 0),
            in_stock_meters: Number(f.in_stock_meters || 0),
            status: String(f.status || 'Active').trim(),
            _selected: true,
          }))
        : [];

      if (extracted.length === 0) {
        throw new Error('No fabric rows detected in this PDF/Image.');
      }

      setReportedTotalMeters(Number(data.total_stock_meters || 0));
      setRows(extracted);
    } catch (err: any) {
      setError(err?.message || 'OCR extraction failed');
    } finally {
      setExtracting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const selectedRows = rows.filter((r) => r._selected !== false);
  const calcMeters = selectedRows.reduce((s, r) => s + Number(r.in_stock_meters || 0), 0);

  const handleImport = async () => {
    if (selectedRows.length === 0) return;
    setError(null);
    setImporting(true);

    try {
      const res = await fetch('/api/admin/erp/raw-materials/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sync_rolls: syncRolls,
          include_inactive: includeInactive,
          fabrics: selectedRows,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Import failed');
      }

      setImportResult(json);
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Failed to save fabrics');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-xl w-full max-w-5xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#CFE0D5]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#14532D]/10 text-[#14532D]">
              <Boxes className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#14532D]">
                Import Fabrics &amp; Stock (PDF / Image)
              </h2>
              <p className="text-xs text-gray-500">
                Syncs into Raw Materials Inventory &amp; Fabric Rolls (&gt; 0 m stock)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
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
                Upload Fabrics Master PDF or Screenshot
              </div>
              <p className="text-xs text-gray-600">
                Supports JPG, PNG, WEBP, and PDF. Matches by Code (FAB-xxx) to prevent duplicates.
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
                    Extracting Fabrics...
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
                Fabrics Sync Completed Successfully
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>Materials Added: <strong>{importResult.materials_inserted}</strong></div>
                <div>Materials Updated: <strong>{importResult.materials_updated}</strong></div>
                <div>Fabric Rolls Added: <strong>{importResult.rolls_inserted}</strong></div>
              </div>
            </div>
          )}

          {rows.length > 0 && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-[#CFE0D5] bg-white space-y-1.5 text-xs">
                  <div className="font-bold text-gray-800">Extraction Summary</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-gray-700">
                    <span>
                      Fabrics: <strong>{selectedRows.length}</strong> / {rows.length}
                    </span>
                    <span>
                      Calculated Stock: <strong>{calcMeters.toLocaleString('en-IN')} m</strong>
                    </span>
                    {reportedTotalMeters > 0 && (
                      <span>
                        PDF Total: <strong>{reportedTotalMeters.toLocaleString('en-IN')} m</strong>{' '}
                        {Math.abs(calcMeters - reportedTotalMeters) <= 1 ? '✅' : '⚠️'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[#CFE0D5] bg-white space-y-2 text-xs">
                  <div className="font-bold text-gray-800">Sync Options</div>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncRolls}
                        onChange={(e) => setSyncRolls(e.target.checked)}
                      />
                      <span>Also Create Fabric Rolls (&gt; 0 m)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeInactive}
                        onChange={(e) => setIncludeInactive(e.target.checked)}
                      />
                      <span>Include Inactive Rows</span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="border border-[#CFE0D5] rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#14532D] text-white sticky top-0">
                      <tr>
                        <th className="p-2.5 w-8">Use</th>
                        <th className="p-2.5">Code</th>
                        <th className="p-2.5">Fabric</th>
                        <th className="p-2.5">Composition</th>
                        <th className="p-2.5">Type</th>
                        <th className="p-2.5 text-right">GSM</th>
                        <th className="p-2.5 text-right">Width</th>
                        <th className="p-2.5 text-right">In Stock</th>
                        <th className="p-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {rows.map((r, idx) => (
                        <tr
                          key={`${r.code}-${idx}`}
                          className={r._selected === false ? 'opacity-40 bg-gray-50' : 'hover:bg-gray-50'}
                        >
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              checked={r._selected !== false}
                              onChange={() => toggleRow(idx)}
                            />
                          </td>
                          <td className="p-2.5 font-mono font-semibold">{r.code}</td>
                          <td className="p-2.5 font-medium text-gray-900">{r.name}</td>
                          <td className="p-2.5">{r.composition || '—'}</td>
                          <td className="p-2.5">{r.fabric_type || '—'}</td>
                          <td className="p-2.5 text-right">{r.gsm ? r.gsm : '—'}</td>
                          <td className="p-2.5 text-right">{r.width_inches ? `${r.width_inches}"` : '—'}</td>
                          <td className="p-2.5 text-right font-semibold">
                            {Number(r.in_stock_meters || 0).toLocaleString('en-IN')} m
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
            onClick={onClose}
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
                  Syncing Fabrics...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm &amp; Sync ({selectedRows.length} Fabrics)
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
