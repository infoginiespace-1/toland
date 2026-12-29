'use client';

import React, { useState } from 'react';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ClipboardCheck,
} from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface ExtractedWorkSlip {
  row_id: number;
  selected: boolean;
  worker_name: string;
  work_date: string;
  lot_no: string;
  matched_lot_name: string;
  production_order_id?: string;
  matched_batch_no?: string;
  work_type: string;
  process_stage: string;
  qty: number;
  rate_per_piece: number;
  karigar_id: string;
  karigar_matched: boolean;
  duplicate: boolean;
}

export function WorkSlipImporterModal({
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
  const [slips, setSlips] = useState<ExtractedWorkSlip[]>([]);
  const [karigars, setKarigars] = useState<Array<{ id: string; name: string; department: string }>>([]);
  const [batches, setBatches] = useState<
    Array<{ id: string; batch_no: string; status: string; product_name: string; lot_number?: number | null }>
  >([]);
  const [allowDuplicate, setAllowDuplicate] = useState(false);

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
      const res = await fetch('/api/admin/erp/job-work/import-slip', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to read work slip');
      setSlips(Array.isArray(data.slips) ? data.slips : []);
      setKarigars(Array.isArray(data.karigars) ? data.karigars : []);
      setBatches(Array.isArray(data.batches) ? data.batches : []);
      setAllowDuplicate(false);
      showAppToast(`Extracted ${data.slips?.length || 0} work slip(s)`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Extraction failed');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const updateSlip = (idx: number, patch: Partial<ExtractedWorkSlip>) => {
    setSlips((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        const next = { ...s, ...patch };
        if (patch.lot_no !== undefined && patch.production_order_id === undefined) {
          const m = String(patch.lot_no || '').match(/(\d{1,4})/);
          const num = m ? Number(m[1]) : null;
          if (num !== null) {
            const rank: Record<string, number> = { in_progress: 1, planned: 2, completed: 3 };
            const found = [...batches]
              .filter((b) => b.lot_number === num)
              .sort((a, b) => (rank[a.status] || 9) - (rank[b.status] || 9))[0];
            next.production_order_id = found ? found.id : '__NONE__';
          } else {
            next.production_order_id = '__NONE__';
          }
        }
        return next;
      })
    );
  };

  const selectedSlips = slips.filter((s) => s.selected && s.worker_name.trim() && s.qty > 0);
  const totalQty = selectedSlips.reduce((sum, s) => sum + Number(s.qty || 0), 0);

  const handleConfirmSync = async () => {
    setError(null);
    if (selectedSlips.length === 0) {
      setError('Select at least one valid work slip with quantity > 0.');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/erp/job-work/import-slip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_sync',
          slips: selectedSlips,
          allow_duplicate: allowDuplicate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setSummary(data.summary);
      showAppToast(
        `Assigned ${data.summary.challans_created} challan(s) & synced ${data.summary.stages_synced || 0} production stage(s)!`,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#CFE0D5] bg-[#F7FAF8]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-text">
                Import Karigar Work Slip (Photo / PDF)
              </h2>
              <p className="text-xs text-muted">
                AI reads worker name, Lot No., work type &amp; pieces; auto-creates missing karigars and assigns work.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-muted hover:text-text hover:bg-surface-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-dashed border-primary/40 bg-primary/5">
            <div className="flex items-center gap-3">
              <Sparkles className="w-5 h-5 text-primary shrink-0" />
              <div>
                <p className="text-xs font-bold text-text">
                  Upload Piece-Rate Work Slip Card or Multi-Slip PDF
                </p>
                <p className="text-[11px] text-muted">
                  Rate/pc is optional (₹0 allowed) — you can update rates anytime later.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider cursor-pointer hover:bg-primary-hover shrink-0">
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{extracting ? 'Reading Slip...' : 'Select Photo / PDF'}</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                disabled={extracting}
                onChange={handleFileUpload}
              />
            </label>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {summary && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
              <div className="font-black flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Work Slips Assigned Successfully!</span>
              </div>
              <p>
                New Karigars Created: <strong>{summary.karigars_created}</strong> | Work Challans Assigned:{' '}
                <strong>{summary.challans_created}</strong> | Duplicates Skipped:{' '}
                <strong>{summary.skipped_duplicates}</strong>
              </p>
            </div>
          )}

          {slips.length > 0 && (
            <>
              <div className="border border-[#CFE0D5] rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-primary text-white text-[11px] uppercase">
                    <tr>
                      <th className="p-2 text-center">Use</th>
                      <th className="p-2 text-left">Worker / Karigar</th>
                      <th className="p-2 text-left">Date &amp; Lot</th>
                      <th className="p-2 text-left">Work &amp; Stage</th>
                      <th className="p-2 text-center">Qty (Pcs)</th>
                      <th className="p-2 text-right">Rate (₹)</th>
                      <th className="p-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3ECE6]">
                    {slips.map((s, idx) => (
                      <tr key={s.row_id}>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={s.selected}
                            onChange={(e) => updateSlip(idx, { selected: e.target.checked })}
                          />
                        </td>
                        <td className="p-2 min-w-[180px] space-y-1">
                          <input
                            value={s.worker_name}
                            onChange={(e) => updateSlip(idx, { worker_name: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5] font-bold"
                          />
                          <select
                            value={s.karigar_id}
                            onChange={(e) => updateSlip(idx, { karigar_id: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5] bg-white text-[11px]"
                          >
                            <option value="__CREATE_NEW__">+ Auto-Create: {s.worker_name}</option>
                            {karigars.map((k) => (
                              <option key={k.id} value={k.id}>
                                {k.name} ({k.department})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 min-w-[140px] space-y-1">
                          <input
                            type="date"
                            value={s.work_date}
                            onChange={(e) => updateSlip(idx, { work_date: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5]"
                          />
                          <input
                            value={s.lot_no}
                            onChange={(e) => updateSlip(idx, { lot_no: e.target.value })}
                            placeholder="Lot #"
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5]"
                          />
                          <select
                            value={s.production_order_id || '__NONE__'}
                            onChange={(e) => updateSlip(idx, { production_order_id: e.target.value })}
                            className={`w-full px-2 py-1 rounded border bg-white text-[10px] ${
                              !s.production_order_id || s.production_order_id === '__NONE__'
                                ? 'border-amber-300 text-amber-800'
                                : 'border-[#CFE0D5] text-emerald-800 font-semibold'
                            }`}
                            title="Linked Production Batch"
                          >
                            <option value="__NONE__">No Batch Link (Create Batch First)</option>
                            {batches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.lot_number ? `Lot ${b.lot_number} • ` : ''}
                                {b.batch_no} ({b.status}) — {b.product_name.slice(0, 20)}
                              </option>
                            ))}
                          </select>
                          {(!s.production_order_id || s.production_order_id === '__NONE__') && (
                            <span className="block text-[9px] text-amber-700 leading-tight">
                              Batch nahi mila — sirf Wage Challan save hoga (Stage update nahi hoga)
                            </span>
                          )}
                        </td>
                        <td className="p-2 min-w-[160px] space-y-1">
                          <input
                            value={s.work_type}
                            onChange={(e) => updateSlip(idx, { work_type: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5]"
                          />
                          <select
                            value={s.process_stage}
                            onChange={(e) => updateSlip(idx, { process_stage: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5] bg-white text-[11px]"
                          >
                            <option value="packing">Press &amp; Pack / Tagging</option>
                            <option value="finishing">Finishing</option>
                            <option value="washing">Washing</option>
                            <option value="stitching">Stitching</option>
                            <option value="cutting">Cutting</option>
                          </select>
                        </td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min={1}
                            value={s.qty}
                            onChange={(e) => updateSlip(idx, { qty: Math.max(1, Number(e.target.value || 1)) })}
                            className="w-16 px-1.5 py-1 text-center rounded border border-[#CFE0D5] font-bold"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={s.rate_per_piece}
                            onChange={(e) =>
                              updateSlip(idx, { rate_per_piece: Math.max(0, Number(e.target.value || 0)) })
                            }
                            className="w-16 px-1.5 py-1 text-right rounded border border-[#CFE0D5]"
                          />
                        </td>
                        <td className="p-2 text-center">
                          {s.duplicate ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              Duplicate
                            </span>
                          ) : s.karigar_matched ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                              Matched
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">
                              New Karigar
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB] text-xs">
                <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDuplicate}
                    onChange={(e) => setAllowDuplicate(e.target.checked)}
                  />
                  <span>Allow re-import if duplicate</span>
                </label>
                <div className="font-black">
                  Total Selected: <span className="text-primary">{totalQty} Pieces</span>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#CFE0D5] bg-[#F7FAF8]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#CFE0D5] bg-white text-xs font-bold text-text"
          >
            Close
          </button>
          <button
            type="button"
            disabled={syncing || selectedSlips.length === 0}
            onClick={handleConfirmSync}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{syncing ? 'Assigning...' : `Confirm & Assign (${totalQty} Pcs)`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
