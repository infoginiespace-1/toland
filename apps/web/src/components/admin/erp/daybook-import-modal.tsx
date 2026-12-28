'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Upload,
  FileSpreadsheet,
  Loader2,
  X,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';

interface ExtractedVoucherRow {
  voucher_no: string;
  voucher_date?: string;
  voucher_kind?: string;
  description?: string;
  party_name?: string;
  bank_cash_account?: string;
  expense_category?: string;
  taxable_amount?: number;
  gst_amount?: number;
  total_amount: number;
  payment_mode?: string;
  _selected?: boolean;
}

interface DayBookImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: () => void;
}

export function DayBookImportModal({
  open,
  onClose,
  onImported,
}: DayBookImportModalProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rows, setRows] = useState<ExtractedVoucherRow[]>([]);
  const [pdfTotals, setPdfTotals] = useState<{ dr: number; cr: number }>({ dr: 0, cr: 0 });

  const [syncAccounts, setSyncAccounts] = useState(true);
  const [syncVouchers, setSyncVouchers] = useState(true);
  const [syncExpenses, setSyncExpenses] = useState(true);
  const [syncSuppliers, setSyncSuppliers] = useState(true);
  const [syncParties, setSyncParties] = useState(true);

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
      formData.append('document_type', 'day_book');

      const storedKey =
        typeof window !== 'undefined' ? localStorage.getItem('toland_gemini_api_key') || '' : '';

      const res = await fetch('/api/admin/erp/ocr/extract', {
        method: 'POST',
        headers: storedKey ? { 'x-gemini-key': storedKey } : undefined,
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to extract Day Book from file');
      }

      const data = json.data || json;
      const extracted: ExtractedVoucherRow[] = Array.isArray(data.vouchers)
        ? data.vouchers.map((v: any) => ({
            voucher_no: String(v.voucher_no || '').trim(),
            voucher_date: String(v.voucher_date || '').trim(),
            voucher_kind: String(v.voucher_kind || 'journal').trim(),
            description: String(v.description || '').trim(),
            party_name: String(v.party_name || '').trim(),
            bank_cash_account: String(v.bank_cash_account || '').trim(),
            expense_category: String(v.expense_category || '').trim(),
            taxable_amount: Number(v.taxable_amount || 0),
            gst_amount: Number(v.gst_amount || 0),
            total_amount: Number(v.total_amount || 0),
            payment_mode: String(v.payment_mode || 'bank_transfer').trim(),
            _selected: true,
          }))
        : [];

      if (extracted.length === 0) {
        throw new Error('No vouchers detected in this Day Book PDF/Image.');
      }

      setPdfTotals({
        dr: Number(data.total_dr || 0),
        cr: Number(data.total_cr || 0),
      });
      setRows(extracted);
    } catch (err: any) {
      setError(err?.message || 'OCR extraction failed');
    } finally {
      setExtracting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const selectedRows = rows.filter((r) => r._selected !== false);
  const extractedValue = selectedRows.reduce((s, r) => s + Number(r.total_amount || 0), 0);

  const handleImport = async () => {
    if (selectedRows.length === 0) return;
    setError(null);
    setImporting(true);

    try {
      const res = await fetch('/api/admin/erp/accounting/import-daybook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sync_accounts: syncAccounts,
          sync_vouchers: syncVouchers,
          sync_expenses: syncExpenses,
          sync_suppliers: syncSuppliers,
          sync_parties: syncParties,
          vouchers: selectedRows,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Import failed');
      }

      setImportResult(json);
      router.refresh();
      if (onImported) onImported();
    } catch (err: any) {
      setError(err?.message || 'Failed to sync Day Book');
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
      <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-xl w-full max-w-6xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#CFE0D5]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#14532D]/10 text-[#14532D]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#14532D]">
                Import Day Book PDF / Image (5-Module Auto-Sync)
              </h2>
              <p className="text-xs text-gray-500">
                Extracts Vouchers, Bank/Cash Accounts, Expenses, Supplier &amp; Party Ledgers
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
                Upload Multi-Page Day Book PDF or Screenshot
              </div>
              <p className="text-xs text-gray-600">
                Groups Dr/Cr lines into clean vouchers with idempotent duplicate protection.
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
                    Extracting Vouchers...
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
                Day Book Sync Completed Across Modules
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                <div>Accounts: <strong>{importResult.accounts_upserted}</strong></div>
                <div>Vouchers: <strong>{importResult.vouchers_upserted}</strong></div>
                <div>Expenses: <strong>{importResult.expenses_upserted}</strong></div>
                <div>Supplier Entries: <strong>{importResult.supplier_ledger_inserted}</strong></div>
                <div>Party Entries: <strong>{importResult.party_ledger_inserted}</strong></div>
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
                      Vouchers: <strong>{selectedRows.length}</strong> / {rows.length}
                    </span>
                    <span>
                      Total Value: <strong>₹{extractedValue.toLocaleString('en-IN')}</strong>
                    </span>
                    {pdfTotals.dr > 0 && (
                      <span>
                        PDF Dr/Cr: <strong>₹{pdfTotals.dr.toLocaleString('en-IN')}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[#CFE0D5] bg-white space-y-2 text-xs">
                  <div className="font-bold text-gray-800">Sync Targets</div>
                  <div className="flex flex-wrap gap-3">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={syncAccounts} onChange={(e) => setSyncAccounts(e.target.checked)} />
                      <span>Bank/Cash</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={syncVouchers} onChange={(e) => setSyncVouchers(e.target.checked)} />
                      <span>Day Book Vouchers</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={syncExpenses} onChange={(e) => setSyncExpenses(e.target.checked)} />
                      <span>Expenses</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={syncSuppliers} onChange={(e) => setSyncSuppliers(e.target.checked)} />
                      <span>Supplier Ledger</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input type="checkbox" checked={syncParties} onChange={(e) => setSyncParties(e.target.checked)} />
                      <span>Party Ledger</span>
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
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Voucher</th>
                        <th className="p-2.5">Kind</th>
                        <th className="p-2.5">Party / Account</th>
                        <th className="p-2.5">Description</th>
                        <th className="p-2.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {rows.map((r, idx) => (
                        <tr
                          key={`${r.voucher_no}-${idx}`}
                          className={r._selected === false ? 'opacity-40 bg-gray-50' : 'hover:bg-gray-50'}
                        >
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              checked={r._selected !== false}
                              onChange={() => toggleRow(idx)}
                            />
                          </td>
                          <td className="p-2.5 font-mono text-[11px]">{r.voucher_date || '-'}</td>
                          <td className="p-2.5 font-mono font-semibold">{r.voucher_no}</td>
                          <td className="p-2.5">{r.voucher_kind}</td>
                          <td className="p-2.5">{r.party_name || r.bank_cash_account || '—'}</td>
                          <td className="p-2.5 max-w-[220px] truncate">{r.description || '—'}</td>
                          <td className="p-2.5 text-right font-semibold">
                            ₹{Number(r.total_amount || 0).toLocaleString('en-IN')}
                          </td>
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
                  Syncing Day Book...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm &amp; Sync ({selectedRows.length} Vouchers)
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
