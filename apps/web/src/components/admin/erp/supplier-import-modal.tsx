'use client';

import React, { useState } from 'react';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Building2,
} from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface ExtractedSupplier {
  row_id: number;
  selected: boolean;
  name: string;
  supplier_type: string;
  contact_person: string;
  phone: string;
  email: string;
  gst_number: string;
  state: string;
  district: string;
  address: string;
  payment_terms_days: number;
  bank_details: string;
  opening_payable: number;
  opening_as_of: string;
  migration_ref: string;
  existing_id: string | null;
  duplicate: boolean;
  gst_warning: string | null;
}

export function SupplierImportModal({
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
  const [rows, setRows] = useState<ExtractedSupplier[]>([]);
  const [updateExisting, setUpdateExisting] = useState(true);
  const [syncOpeningPayable, setSyncOpeningPayable] = useState(true);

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
      const res = await fetch('/api/admin/erp/suppliers/import', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extraction failed');
      setRows(Array.isArray(data.suppliers) ? data.suppliers : []);
      showAppToast(`Extracted ${data.suppliers?.length || 0} supplier(s)`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Failed to read supplier document');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const updateRow = (idx: number, patch: Partial<ExtractedSupplier>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const selectedCount = rows.filter((r) => r.selected && r.name.trim()).length;

  const handleConfirmSync = async () => {
    setError(null);
    if (selectedCount === 0) {
      setError('Select at least one valid supplier to sync.');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/erp/suppliers/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_sync',
          suppliers: rows,
          update_existing: updateExisting,
          sync_opening_payable: syncOpeningPayable,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setSummary(data.summary);
      showAppToast('Suppliers synced successfully!', 'success');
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
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#CFE0D5] bg-[#F7FAF8]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-text">
                Import Supplier Profile (Photo / PDF)
              </h2>
              <p className="text-xs text-muted">
                AI reads GSTIN, Bank Details, Payment Terms &amp; Opening Payable with duplicate &amp; state checks.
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
                  Upload Supplier Detail Screenshot or Vendor List PDF
                </p>
                <p className="text-[11px] text-muted">
                  Auto-validates GSTIN state code vs State &amp; syncs Opening Payable to Supplier Ledger.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider cursor-pointer hover:bg-primary-hover shrink-0">
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{extracting ? 'Reading Profile...' : 'Select Photo / PDF'}</span>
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
                <span>Supplier Sync Completed!</span>
              </div>
              <p>
                Added: <strong>{summary.added}</strong> | Updated: <strong>{summary.updated}</strong> | Skipped:{' '}
                <strong>{summary.skipped}</strong> | Opening Payables Posted:{' '}
                <strong>{summary.payables_posted}</strong>
              </p>
            </div>
          )}

          {rows.map((r, idx) => (
            <div
              key={r.row_id}
              className="p-4 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB] space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E3ECE6]">
                <label className="inline-flex items-center gap-2 font-black text-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={r.selected}
                    onChange={(e) => updateRow(idx, { selected: e.target.checked })}
                  />
                  <span>Supplier #{r.row_id}</span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  {r.duplicate && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">
                      Existing Match
                    </span>
                  )}
                  {r.gst_warning && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>{r.gst_warning}</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Name *</label>
                  <input
                    value={r.name}
                    onChange={(e) => updateRow(idx, { name: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Mobile / Phone</label>
                  <input
                    value={r.phone}
                    onChange={(e) => updateRow(idx, { phone: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">GSTIN</label>
                  <input
                    value={r.gst_number}
                    onChange={(e) => updateRow(idx, { gst_number: e.target.value.toUpperCase() })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Type &amp; Terms (Days)</label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={r.supplier_type}
                      onChange={(e) => updateRow(idx, { supplier_type: e.target.value })}
                      placeholder="Fabric"
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                    />
                    <input
                      type="number"
                      value={r.payment_terms_days}
                      onChange={(e) => updateRow(idx, { payment_terms_days: Number(e.target.value || 0) })}
                      placeholder="30"
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">State / District</label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={r.state}
                      onChange={(e) => updateRow(idx, { state: e.target.value })}
                      placeholder="State"
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                    />
                    <input
                      value={r.district}
                      onChange={(e) => updateRow(idx, { district: e.target.value })}
                      placeholder="District"
                      className="w-1/2 px-2 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Opening Payable (₹)</label>
                  <input
                    type="number"
                    value={r.opening_payable}
                    onChange={(e) => updateRow(idx, { opening_payable: Number(e.target.value || 0) })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-muted uppercase">Address</label>
                  <input
                    value={r.address}
                    onChange={(e) => updateRow(idx, { address: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Bank Details</label>
                  <input
                    value={r.bank_details}
                    onChange={(e) => updateRow(idx, { bank_details: e.target.value })}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
              </div>
            </div>
          ))}

          {rows.length > 0 && (
            <div className="flex flex-wrap gap-4 p-3 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB] text-xs font-semibold">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                />
                <span>Update existing supplier if matched</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncOpeningPayable}
                  onChange={(e) => setSyncOpeningPayable(e.target.checked)}
                />
                <span>Post Opening Payable (&gt; ₹0) to Supplier Ledger</span>
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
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
            disabled={syncing || selectedCount === 0}
            onClick={handleConfirmSync}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{syncing ? 'Syncing...' : `Confirm & Sync (${selectedCount})`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
