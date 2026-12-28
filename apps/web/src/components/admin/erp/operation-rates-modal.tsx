'use client';

import React, { useMemo, useState } from 'react';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ClipboardList,
} from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

export interface ExtractedOperationRate {
  row_id: number;
  selected: boolean;
  sequence_order: number;
  name: string;
  section: 'cutting' | 'stitching' | 'finishing' | 'packing' | 'washing';
  rate_mode: 'sectional' | 'full_piece';
  piece_rate: number;
  default_station: string;
  existing_id: string | null;
  existing_rate: number | null;
}

export function OperationRatesModal({
  isOpen,
  onClose,
  onImported,
}: {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const [extracting, setExtracting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<any | null>(null);
  const [operations, setOperations] = useState<ExtractedOperationRate[]>([]);
  const [syncKarigarZeroRates, setSyncKarigarZeroRates] = useState(true);

  const selectedOps = useMemo(
    () => operations.filter((op) => op.selected && op.name.trim()),
    [operations]
  );

  const rateTotals = useMemo(() => {
    const cutting = selectedOps
      .filter((o) => o.section === 'cutting')
      .reduce((s, o) => s + Number(o.piece_rate || 0), 0);
    const sectionalStitching = selectedOps
      .filter((o) => o.section === 'stitching' && o.rate_mode === 'sectional')
      .reduce((s, o) => s + Number(o.piece_rate || 0), 0);
    const fullPieceStitching = selectedOps
      .filter((o) => o.section === 'stitching' && o.rate_mode === 'full_piece')
      .reduce((s, o) => s + Number(o.piece_rate || 0), 0);
    const finishingAndPacking = selectedOps
      .filter((o) => o.section === 'finishing' || o.section === 'packing')
      .reduce((s, o) => s + Number(o.piece_rate || 0), 0);

    const totalFullMode = Math.round((cutting + fullPieceStitching + finishingAndPacking) * 100) / 100;
    const totalSectionalMode = Math.round((cutting + sectionalStitching + finishingAndPacking) * 100) / 100;

    return {
      cutting: Math.round(cutting * 100) / 100,
      sectionalStitching: Math.round(sectionalStitching * 100) / 100,
      fullPieceStitching: Math.round(fullPieceStitching * 100) / 100,
      finishingAndPacking: Math.round(finishingAndPacking * 100) / 100,
      totalFullMode,
      totalSectionalMode,
    };
  }, [selectedOps]);

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSummary(null);
    setExtracting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/erp/operation-rates', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to read Operation Rates sheet');
      setOperations(Array.isArray(data.operations) ? data.operations : []);
      showAppToast(`Extracted ${data.operations?.length || 0} operation rate(s)`, 'success');
    } catch (err: any) {
      setError(err?.message || 'AI extraction failed');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const updateOp = (idx: number, patch: Partial<ExtractedOperationRate>) => {
    setOperations((prev) => prev.map((op, i) => (i === idx ? { ...op, ...patch } : op)));
  };

  const handleConfirmSync = async () => {
    setError(null);
    if (selectedOps.length === 0) {
      setError('Select at least one operation row to sync.');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/erp/operation-rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_sync',
          operations: selectedOps,
          sync_karigar_zero_rates: syncKarigarZeroRates,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to sync operation rates');
      setSummary(data.summary);
      showAppToast(
        `Synced ${data.summary?.operations_total || 0} operations (${data.summary?.created || 0} new, ${data.summary?.updated || 0} updated)`,
        'success'
      );
      onImported();
    } catch (err: any) {
      setError(err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-5xl shadow-2xl border border-[#CFE0D5] overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-[#E8EFEA] flex items-center justify-between bg-[#F7FAF8]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-text">
                Import Operation Rates (Photo / PDF)
              </h2>
              <p className="text-[11px] text-muted">
                Syncs piece-rates to Bundle QR Operations, Karigar Work Challans & Costing Simulator without duplicates.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-muted hover:text-text rounded-xl"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          <div className="p-4 rounded-2xl border border-dashed border-primary/40 bg-primary/5 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Sparkles className="w-5 h-5 text-primary shrink-0" />
              <div>
                <p className="text-xs font-bold text-text">Upload Operation Rate Card (Image or PDF)</p>
                <p className="text-[11px] text-muted">
                  AI extracts every operation & ₹/piece rate and matches existing operations to prevent duplicates.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider cursor-pointer hover:bg-primary-hover shrink-0">
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{extracting ? 'Reading Rates...' : 'Select Photo / PDF'}</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={handleFileUpload}
                disabled={extracting || syncing}
              />
            </label>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {summary && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs space-y-1">
              <p className="font-black flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Operation Rates Synced!
              </p>
              <p>
                Synced: <b>{summary.operations_total}</b> operations (<b>{summary.created}</b> new,{' '}
                <b>{summary.updated}</b> updated) • Karigars auto-rated: <b>{summary.karigars_updated}</b>
              </p>
            </div>
          )}

          {operations.length > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="p-3 rounded-xl border border-[#CFE0D5] bg-[#F7FAF8]">
                  <span className="text-[10px] font-bold uppercase text-muted block">Cutting</span>
                  <span className="text-sm font-black font-mono text-text">₹{rateTotals.cutting}/pc</span>
                </div>
                <div className="p-3 rounded-xl border border-[#CFE0D5] bg-[#F7FAF8]">
                  <span className="text-[10px] font-bold uppercase text-muted block">Sectional Stitch</span>
                  <span className="text-sm font-black font-mono text-text">₹{rateTotals.sectionalStitching}/pc</span>
                </div>
                <div className="p-3 rounded-xl border border-[#CFE0D5] bg-[#F7FAF8]">
                  <span className="text-[10px] font-bold uppercase text-muted block">Full Piece Stitch</span>
                  <span className="text-sm font-black font-mono text-primary">₹{rateTotals.fullPieceStitching}/pc</span>
                </div>
                <div className="p-3 rounded-xl border border-[#CFE0D5] bg-[#F7FAF8]">
                  <span className="text-[10px] font-bold uppercase text-muted block">Finishing + Pack</span>
                  <span className="text-sm font-black font-mono text-text">₹{rateTotals.finishingAndPacking}/pc</span>
                </div>
                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50">
                  <span className="text-[10px] font-bold uppercase text-emerald-800 block">Total (Full / Sect.)</span>
                  <span className="text-sm font-black font-mono text-emerald-700">
                    ₹{rateTotals.totalFullMode} / ₹{rateTotals.totalSectionalMode}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-text">
                  Preview ({selectedOps.length} of {operations.length} selected)
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncKarigarZeroRates}
                    onChange={(e) => setSyncKarigarZeroRates(e.target.checked)}
                    className="rounded border-[#CFE0D5]"
                  />
                  <span>Auto-fill ₹0 Karigar rates by department</span>
                </label>
              </div>

              <div className="overflow-x-auto border border-[#CFE0D5] rounded-2xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7FAF8] text-[10px] font-bold uppercase text-muted border-b border-[#E8EFEA]">
                    <tr>
                      <th className="p-2.5 w-8">Use</th>
                      <th className="p-2.5 w-12">#</th>
                      <th className="p-2.5">Operation Name</th>
                      <th className="p-2.5">Section</th>
                      <th className="p-2.5">Rate Mode</th>
                      <th className="p-2.5 text-right">Rate (₹/pc)</th>
                      <th className="p-2.5">Sync Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EFEA]">
                    {operations.map((op, idx) => (
                      <tr key={op.row_id} className={!op.selected ? 'opacity-50 bg-gray-50' : ''}>
                        <td className="p-2.5">
                          <input
                            type="checkbox"
                            checked={op.selected}
                            onChange={(e) => updateOp(idx, { selected: e.target.checked })}
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            min={1}
                            value={op.sequence_order}
                            onChange={(e) => updateOp(idx, { sequence_order: Number(e.target.value) || 1 })}
                            className="w-12 px-1.5 py-1 border border-[#CFE0D5] rounded-lg text-xs font-mono"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            value={op.name}
                            onChange={(e) => updateOp(idx, { name: e.target.value })}
                            className="w-full min-w-[170px] px-2 py-1 border border-[#CFE0D5] rounded-lg text-xs font-bold"
                          />
                        </td>
                        <td className="p-2.5">
                          <select
                            value={op.section}
                            onChange={(e) => updateOp(idx, { section: e.target.value as any })}
                            className="px-2 py-1 border border-[#CFE0D5] rounded-lg text-xs bg-white"
                          >
                            <option value="cutting">Cutting</option>
                            <option value="stitching">Stitching</option>
                            <option value="washing">Washing</option>
                            <option value="finishing">Finishing</option>
                            <option value="packing">Packing</option>
                          </select>
                        </td>
                        <td className="p-2.5">
                          <select
                            value={op.rate_mode}
                            onChange={(e) => updateOp(idx, { rate_mode: e.target.value as any })}
                            className="px-2 py-1 border border-[#CFE0D5] rounded-lg text-xs bg-white"
                          >
                            <option value="sectional">Sectional</option>
                            <option value="full_piece">Full Piece</option>
                          </select>
                        </td>
                        <td className="p-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            value={op.piece_rate}
                            onChange={(e) => updateOp(idx, { piece_rate: Number(e.target.value) || 0 })}
                            className="w-20 px-2 py-1 border border-[#CFE0D5] rounded-lg text-xs font-mono font-bold text-right"
                          />
                        </td>
                        <td className="p-2.5">
                          {op.existing_id ? (
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-bold">
                              Update (₹{op.existing_rate ?? 0} → ₹{op.piece_rate})
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                              New Operation
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#E8EFEA] bg-[#F7FAF8] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#CFE0D5] bg-white text-xs font-bold text-text"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleConfirmSync}
            disabled={syncing || extracting || selectedOps.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>Confirm & Sync ({selectedOps.length} Operations)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
