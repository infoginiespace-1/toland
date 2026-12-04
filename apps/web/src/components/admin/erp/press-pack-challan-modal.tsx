'use client';

import React, { useState } from 'react';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  PackageCheck,
} from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface ChallanRow {
  row_id: number;
  selected: boolean;
  color: string;
  sizes: Record<string, number>;
  printed_row_total: number;
  matched_variants: number;
  missing_variants: number;
}

const SIZE_COLS = ['28', '30', '32', '34', '36'];

export function PressPackChallanModal({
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
  const [syncResult, setSyncResult] = useState<any | null>(null);

  const [challanNo, setChallanNo] = useState('');
  const [department, setDepartment] = useState('Press & Pack');
  const [challanDate, setChallanDate] = useState(new Date().toISOString().split('T')[0]);
  const [lotNo, setLotNo] = useState('');
  const [productId, setProductId] = useState('');
  const [candidateProducts, setCandidateProducts] = useState<Array<{ id: string; name: string }>>([]);
  const [duplicateSynced, setDuplicateSynced] = useState(false);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [autoCreateVariants, setAutoCreateVariants] = useState(true);
  const [isDamageLot, setIsDamageLot] = useState(false);
  const [printedGrandTotal, setPrintedGrandTotal] = useState(0);
  const [karigars, setKarigars] = useState<
    Array<{ id: string; name: string; department: string; rate_per_piece: number }>
  >([]);
  const [karigarId, setKarigarId] = useState('');
  const [processStage, setProcessStage] = useState('packing');
  const [ratePerPiece, setRatePerPiece] = useState('0');
  const [rows, setRows] = useState<ChallanRow[]>([]);

  if (!isOpen) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSyncResult(null);
    setExtracting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/erp/stock-ledger/import-challan', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Challan extraction failed');

      const ex = data.extracted;
      setChallanNo(ex.challan_no || '');
      setDepartment(ex.department || 'Press & Pack');
      setChallanDate(ex.challan_date || new Date().toISOString().split('T')[0]);
      setLotNo(ex.lot_no || '');
      setProductId(ex.matched_product_id || (ex.lot_no ? '__CREATE_NEW__' : ''));
      setCandidateProducts(ex.candidate_products || []);
      setDuplicateSynced(Boolean(ex.duplicate_synced));
      setAllowDuplicate(false);
      setIsDamageLot(false);
      setPrintedGrandTotal(Number(ex.printed_grand_total || 0));
      setKarigars(Array.isArray(ex.karigars) ? ex.karigars : []);
      setKarigarId('');
      setProcessStage('packing');
      setRatePerPiece('0');
      setRows(Array.isArray(ex.rows) ? ex.rows : []);
      showAppToast(`Extracted ${ex.computed_grand_total || 0} pcs from Challan`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Failed to read challan');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const updateRow = (idx: number, patch: Partial<ChallanRow>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const updateSizeQty = (idx: number, size: string, val: string) => {
    const qty = Math.max(0, Math.round(Number(val || 0)));
    setRows((prev) =>
      prev.map((r, i) =>
        i === idx ? { ...r, sizes: { ...r.sizes, [size]: qty } } : r
      )
    );
  };

  const rowSum = (r: ChallanRow) =>
    Object.values(r.sizes).reduce((s, n) => s + Number(n || 0), 0);

  const selectedTotal = rows
    .filter((r) => r.selected)
    .reduce((s, r) => s + rowSum(r), 0);

  const handleConfirmSync = async () => {
    setError(null);
    if (!productId || selectedTotal <= 0) {
      setError('Please match a Lot Product and ensure at least 1 piece is selected.');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/erp/stock-ledger/import-challan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_sync',
          challan_no: challanNo,
          department,
          challan_date: challanDate,
          lot_no: lotNo,
          product_id: productId,
          auto_create_variants: autoCreateVariants,
          allow_duplicate: allowDuplicate,
          is_damage: isDamageLot,
          karigar_id: karigarId || null,
          rate_per_piece: Number(ratePerPiece || 0),
          process_stage: processStage,
          rows,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Stock sync failed');
      setSyncResult(data.syncSummary);
      showAppToast(`Added +${data.syncSummary.total_pieces_added} pcs to Ready Stock!`, 'success');
      onImported();
    } catch (err: any) {
      setError(err?.message || 'Stock sync failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#CFE0D5] bg-[#F7FAF8]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <PackageCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-text">
                Import Press &amp; Pack Challan (Photo / PDF)
              </h2>
              <p className="text-xs text-muted">
                AI reads fraction size grids (28/11, 30/12…), verifies totals &amp; adds Ready Stock to Lot variants.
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-dashed border-primary/40 bg-primary/5">
            <div className="flex items-center gap-3">
              <Sparkles className="w-5 h-5 text-primary shrink-0" />
              <div>
                <p className="text-xs font-bold text-text">
                  Upload TOLAND JNS Press &amp; Pack / R.F.D Challan
                </p>
                <p className="text-[11px] text-muted">
                  Auto-matches Lot No (`LOT 62`), cross-checks row sums &amp; prevents duplicate challan imports.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider cursor-pointer hover:bg-primary-hover shrink-0">
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{extracting ? 'Reading Challan...' : 'Select Photo / PDF'}</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                disabled={extracting}
                onChange={handleFileUpload}
              />
            </label>
          </div>

          {duplicateSynced && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Challan #{challanNo} (Lot {lotNo}) is already recorded in Stock Ledger.</span>
              </div>
              <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowDuplicate}
                  onChange={(e) => setAllowDuplicate(e.target.checked)}
                />
                <span>Allow Re-import</span>
              </label>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {syncResult && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
              <div className="font-black flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Challan Stock Inward Completed!</span>
              </div>
              <p>
                Product: <strong>{syncResult.product_name}</strong> | Added:{' '}
                <strong>+{syncResult.total_pieces_added} pcs</strong> | Variants Updated:{' '}
                <strong>{syncResult.variants_updated}</strong> | New Variants Created:{' '}
                <strong>{syncResult.variants_created}</strong> | Ledger Entries:{' '}
                <strong>{syncResult.ledger_entries}</strong>
              </p>
            </div>
          )}

          {rows.length > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Challan No.</label>
                  <input
                    value={challanNo}
                    onChange={(e) => setChallanNo(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Department</label>
                  <input
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Date</label>
                  <input
                    type="date"
                    value={challanDate}
                    onChange={(e) => setChallanDate(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Lot No.</label>
                  <input
                    value={lotNo}
                    onChange={(e) => setLotNo(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[10px] font-bold text-muted uppercase">Matched Lot Product *</label>
                  <select
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    className="mt-1 w-full px-2 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white"
                  >
                    <option value="">-- Select Lot --</option>
                    {lotNo && (
                      <option value="__CREATE_NEW__">
                        + Create New: TOLAND Denim — Lot {lotNo}{isDamageLot ? ' / DAMAGE' : ''}
                      </option>
                    )}
                    {candidateProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="border border-[#CFE0D5] rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-primary text-white text-[11px] uppercase">
                    <tr>
                      <th className="p-2 text-center">Use</th>
                      <th className="p-2 text-left">Color</th>
                      {SIZE_COLS.map((sz) => (
                        <th key={sz} className="p-2 text-center">
                          {sz}
                        </th>
                      ))}
                      <th className="p-2 text-center">Sum / Challan</th>
                      <th className="p-2 text-center">DB Variants</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3ECE6]">
                    {rows.map((r, idx) => {
                      const sum = rowSum(r);
                      const mathOk = sum === r.printed_row_total;
                      return (
                        <tr key={r.row_id}>
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              checked={r.selected}
                              onChange={(e) => updateRow(idx, { selected: e.target.checked })}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              value={r.color}
                              onChange={(e) => updateRow(idx, { color: e.target.value })}
                              className="w-28 px-2 py-1 font-bold rounded border border-[#CFE0D5]"
                            />
                          </td>
                          {SIZE_COLS.map((sz) => (
                            <td key={sz} className="p-1.5 text-center">
                              <input
                                type="number"
                                min={0}
                                value={r.sizes[sz] ?? 0}
                                onChange={(e) => updateSizeQty(idx, sz, e.target.value)}
                                className="w-12 px-1 py-1 text-center rounded border border-[#CFE0D5]"
                              />
                            </td>
                          ))}
                          <td className="p-2 text-center font-bold">
                            <span className={mathOk ? 'text-emerald-700' : 'text-amber-600'}>
                              {sum} / {r.printed_row_total}
                            </span>
                          </td>
                          <td className="p-2 text-center">
                            {r.missing_variants === 0 ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                                {r.matched_variants} Matched
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">
                                +{r.missing_variants} New
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Karigar Work Auto-Assign */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB] text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">
                    Assign Work to Karigar (Optional)
                  </label>
                  <select
                    value={karigarId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setKarigarId(id);
                      const k = karigars.find((x) => x.id === id);
                      if (k) {
                        setRatePerPiece(String(k.rate_per_piece || 0));
                      }
                    }}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                  >
                    <option value="">-- Do Not Assign --</option>
                    {karigars.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({k.department})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">
                    Work Stage
                  </label>
                  <select
                    value={processStage}
                    onChange={(e) => setProcessStage(e.target.value)}
                    disabled={!karigarId}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white disabled:opacity-50"
                  >
                    <option value="packing">Press &amp; Pack</option>
                    <option value="washing">Washing</option>
                    <option value="finishing">Finishing</option>
                    <option value="stitching">Stitching</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">
                    Rate / Piece (₹) — Optional
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={ratePerPiece}
                    onChange={(e) => setRatePerPiece(e.target.value)}
                    disabled={!karigarId}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB] text-xs">
                <div className="flex flex-col gap-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCreateVariants}
                      onChange={(e) => setAutoCreateVariants(e.target.checked)}
                    />
                    <span>Auto-create missing color/size variants under matched Lot</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-bold text-amber-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isDamageLot}
                      onChange={(e) => setIsDamageLot(e.target.checked)}
                    />
                    <span>Mark as Damage / Reject Lot (Hides from Storefront &amp; Logs Quality Check)</span>
                  </label>
                </div>
                <div className="font-black text-sm">
                  Total Inward:{' '}
                  <span
                    className={
                      selectedTotal === printedGrandTotal ? 'text-emerald-700' : 'text-amber-600'
                    }
                  >
                    {selectedTotal} / {printedGrandTotal} pcs
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#CFE0D5] bg-[#F7FAF8]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#CFE0D5] bg-white text-xs font-bold text-text hover:bg-surface-2"
          >
            Close
          </button>
          <button
            type="button"
            disabled={syncing || selectedTotal <= 0}
            onClick={handleConfirmSync}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{syncing ? 'Syncing...' : `Confirm & Add Stock (+${selectedTotal} Pcs)`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
