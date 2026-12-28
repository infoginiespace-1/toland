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

export interface ExtractedPartyRow {
  party_id?: string;
  name: string;
  party_class?: string;
  mobile?: string;
  district?: string;
  outstanding?: number;
  credit_limit?: number;
  status?: string;
  _selected?: boolean;
}

interface PartyListImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: () => void;
}

export function PartyListImportModal({
  open,
  onClose,
  onImported,
}: PartyListImportModalProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [reportDate, setReportDate] = useState(new Date().toISOString().split('T')[0]);
  const [headerTotal, setHeaderTotal] = useState<number>(0);
  const [rows, setRows] = useState<ExtractedPartyRow[]>([]);

  const [saveToLedger, setSaveToLedger] = useState(true);
  const [saveToCrm, setSaveToCrm] = useState(true);
  const [includeOtherStaff, setIncludeOtherStaff] = useState(false);
  const [includeZeroOutstanding, setIncludeZeroOutstanding] = useState(false);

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
      formData.append('document_type', 'party_list');

      const storedKey =
        typeof window !== 'undefined' ? localStorage.getItem('toland_gemini_api_key') || '' : '';

      const res = await fetch('/api/admin/erp/ocr/extract', {
        method: 'POST',
        headers: storedKey ? { 'x-gemini-key': storedKey } : undefined,
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to extract party list from file');
      }

      const data = json.data || json;
      const extractedParties: ExtractedPartyRow[] = Array.isArray(data.parties)
        ? data.parties.map((p: any) => ({
            party_id: String(p.party_id || '').trim(),
            name: String(p.name || '').trim(),
            party_class: String(p.party_class || 'Retailer').trim(),
            mobile: String(p.mobile || '').replace(/\D/g, '').slice(-10),
            district: String(p.district || '').trim(),
            outstanding: Number(p.outstanding || 0),
            credit_limit: Number(p.credit_limit || 0),
            status: String(p.status || 'Active').trim(),
            _selected: true,
          }))
        : [];

      if (extractedParties.length === 0) {
        throw new Error('No party rows detected in this PDF/Image. Please check clarity.');
      }

      if (data.report_date && /^\d{4}-\d{2}-\d{2}$/.test(data.report_date)) {
        setReportDate(data.report_date);
      }
      setHeaderTotal(Number(data.total_outstanding || 0));
      setRows(extractedParties);
    } catch (err: any) {
      setError(err?.message || 'OCR extraction failed');
    } finally {
      setExtracting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const selectedRows = rows.filter((r) => r._selected !== false);
  const extractedSum = selectedRows.reduce((s, r) => s + Number(r.outstanding || 0), 0);
  const missingPhoneCount = selectedRows.filter((r) => !r.mobile || r.mobile.length < 10).length;
  const otherStaffCount = selectedRows.filter(
    (r) => String(r.party_class || '').toLowerCase() === 'other'
  ).length;

  const handleImport = async () => {
    if (selectedRows.length === 0) return;
    setError(null);
    setImporting(true);

    try {
      const res = await fetch('/api/admin/erp/parties/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          report_date: reportDate,
          save_to_ledger: saveToLedger,
          save_to_crm: saveToCrm,
          include_other_staff: includeOtherStaff,
          include_zero_outstanding: includeZeroOutstanding,
          parties: selectedRows,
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
      setError(err?.message || 'Failed to save imported parties');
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
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#14532D]">
                Import Parties & Opening Balances (PDF / Image)
              </h2>
              <p className="text-xs text-gray-500">
                AI extracts all party rows into ERP Party Ledger & CRM Customer Directory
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
          {/* Upload Box */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#F4F7F5] border border-dashed border-[#14532D]/40">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#14532D]" />
                Upload Multi-Page Party List PDF or Screenshot
              </div>
              <p className="text-xs text-gray-600">
                Supports JPG, PNG, WEBP, and PDF. Review extracted rows before saving.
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
                    Extracting with AI...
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
                Import Completed Successfully
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <div>
                  Ledger Inserted: <strong>{importResult.ledger_inserted}</strong>
                </div>
                <div>
                  Ledger Skipped (Existing): <strong>{importResult.ledger_skipped_existing}</strong>
                </div>
                <div>
                  CRM Saved/Updated: <strong>{importResult.crm_upserted}</strong>
                </div>
                <div>
                  CRM Skipped (No Phone): <strong>{importResult.crm_skipped_no_phone}</strong>
                </div>
              </div>
            </div>
          )}

          {rows.length > 0 && (
            <>
              {/* Reconciliation + Options */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-[#CFE0D5] bg-white space-y-2 text-xs">
                  <div className="font-bold text-gray-800">Extraction Summary</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-gray-700">
                    <span>
                      Parties: <strong>{selectedRows.length}</strong> / {rows.length}
                    </span>
                    <span>
                      Extracted Total: <strong>₹{extractedSum.toLocaleString('en-IN')}</strong>
                    </span>
                    {headerTotal > 0 && (
                      <span>
                        PDF Total: <strong>₹{headerTotal.toLocaleString('en-IN')}</strong>{' '}
                        {Math.abs(extractedSum - headerTotal) <= 1 ? '✅' : '⚠️'}
                      </span>
                    )}
                  </div>
                  <div className="text-gray-500">
                    Missing Mobile: {missingPhoneCount} | Staff/Other Class: {otherStaffCount}
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[#CFE0D5] bg-white space-y-2 text-xs">
                  <div className="font-bold text-gray-800">Save Targets & Filters</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveToLedger}
                        onChange={(e) => setSaveToLedger(e.target.checked)}
                      />
                      <span>Save to ERP Party Ledger</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveToCrm}
                        onChange={(e) => setSaveToCrm(e.target.checked)}
                      />
                      <span>Save to CRM Customers</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeOtherStaff}
                        onChange={(e) => setIncludeOtherStaff(e.target.checked)}
                      />
                      <span>Include &quot;Other&quot; / Staff</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeZeroOutstanding}
                        onChange={(e) => setIncludeZeroOutstanding(e.target.checked)}
                      />
                      <span>Include ₹0 in Ledger</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Preview Table */}
              <div className="border border-[#CFE0D5] rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#14532D] text-white sticky top-0">
                      <tr>
                        <th className="p-2.5 w-8">Use</th>
                        <th className="p-2.5">Party ID</th>
                        <th className="p-2.5">Name</th>
                        <th className="p-2.5">Class</th>
                        <th className="p-2.5">Mobile</th>
                        <th className="p-2.5">District</th>
                        <th className="p-2.5 text-right">Outstanding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {rows.map((r, idx) => (
                        <tr
                          key={`${r.party_id}-${idx}`}
                          className={r._selected === false ? 'opacity-40 bg-gray-50' : 'hover:bg-gray-50'}
                        >
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              checked={r._selected !== false}
                              onChange={() => toggleRow(idx)}
                            />
                          </td>
                          <td className="p-2.5 font-mono text-[11px]">{r.party_id || '-'}</td>
                          <td className="p-2.5 font-medium text-gray-900">{r.name}</td>
                          <td className="p-2.5">{r.party_class || '-'}</td>
                          <td className="p-2.5 font-mono">{r.mobile || '—'}</td>
                          <td className="p-2.5">{r.district || '—'}</td>
                          <td className="p-2.5 text-right font-semibold">
                            ₹{Number(r.outstanding || 0).toLocaleString('en-IN')}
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
              disabled={importing || selectedRows.length === 0 || (!saveToLedger && !saveToCrm)}
              onClick={handleImport}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 disabled:opacity-50 transition"
            >
              {importing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving to App...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm & Save ({selectedRows.length} Parties)
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
