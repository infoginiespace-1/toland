'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Upload,
  Users,
  Loader2,
  X,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';

export interface ExtractedEmployeeRow {
  emp_code: string;
  name: string;
  department?: string;
  unit?: string;
  type?: string;
  current_rate?: number;
  advance_os?: number;
  status?: string;
  phone?: string;
  _selected?: boolean;
}

interface EmployeeListImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: () => void;
}

export function EmployeeListImportModal({
  open,
  onClose,
  onImported,
}: EmployeeListImportModalProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [extracting, setExtracting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [reportDate, setReportDate] = useState(new Date().toISOString().split('T')[0]);
  const [rows, setRows] = useState<ExtractedEmployeeRow[]>([]);

  const [includeInactive, setIncludeInactive] = useState(true);
  const [syncToKarigars, setSyncToKarigars] = useState(true);
  const [importAdvances, setImportAdvances] = useState(true);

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
      formData.append('document_type', 'employee_list');

      const storedKey =
        typeof window !== 'undefined' ? localStorage.getItem('toland_gemini_api_key') || '' : '';

      const res = await fetch('/api/admin/erp/ocr/extract', {
        method: 'POST',
        headers: storedKey ? { 'x-gemini-key': storedKey } : undefined,
        body: formData,
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to extract employees from file');
      }

      const data = json.data || json;
      const extracted: ExtractedEmployeeRow[] = Array.isArray(data.employees)
        ? data.employees.map((emp: any) => ({
            emp_code: String(emp.emp_code || '').trim(),
            name: String(emp.name || '').trim(),
            department: String(emp.department || 'Stitching').trim(),
            unit: String(emp.unit || '').trim(),
            type: String(emp.type || 'Salary').trim(),
            current_rate: Number(emp.current_rate || 0),
            advance_os: Number(emp.advance_os || 0),
            status: String(emp.status || 'Active').trim(),
            phone: String(emp.phone || '').replace(/\D/g, '').slice(-10),
            _selected: true,
          }))
        : [];

      if (extracted.length === 0) {
        throw new Error('No employee rows detected in this PDF/Image. Please check clarity.');
      }

      if (data.report_date && /^\d{4}-\d{2}-\d{2}$/.test(data.report_date)) {
        setReportDate(data.report_date);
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
  const activeCount = selectedRows.filter(
    (r) => String(r.status || '').toLowerCase() !== 'inactive'
  ).length;
  const inactiveCount = selectedRows.length - activeCount;

  const handleImport = async () => {
    if (selectedRows.length === 0) return;
    setError(null);
    setImporting(true);

    try {
      const res = await fetch('/api/admin/erp/employees/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          report_date: reportDate,
          include_inactive: includeInactive,
          sync_to_karigars: syncToKarigars,
          import_advances: importAdvances,
          employees: selectedRows,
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
      setError(err?.message || 'Failed to save imported employees');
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
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#14532D]">
                Import Employees & Workers (PDF / Image)
              </h2>
              <p className="text-xs text-gray-500">
                AI extracts staff &amp; karigars into HR Payroll Directory (and optionally syncs factory karigars)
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
                Upload Employees &amp; Workers PDF or Screenshot
              </div>
              <p className="text-xs text-gray-600">
                Supports JPG, PNG, WEBP, and multi-page PDF. Upserts safely by Employee ID.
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
                Employees Import Completed Successfully
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>
                  Employees Saved/Updated: <strong>{importResult.employees_upserted}</strong>
                </div>
                <div>
                  Factory Karigars Synced: <strong>{importResult.karigars_synced}</strong>
                </div>
                <div>
                  Opening Advances Added: <strong>{importResult.advances_inserted}</strong>
                </div>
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
                      Selected: <strong>{selectedRows.length}</strong> / {rows.length}
                    </span>
                    <span>
                      Active: <strong className="text-emerald-700">{activeCount}</strong>
                    </span>
                    <span>
                      Inactive: <strong className="text-amber-700">{inactiveCount}</strong>
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[#CFE0D5] bg-white space-y-2 text-xs">
                  <div className="font-bold text-gray-800">Import Options</div>
                  <div className="flex flex-wrap gap-4">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeInactive}
                        onChange={(e) => setIncludeInactive(e.target.checked)}
                      />
                      <span>Include Inactive Rows</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncToKarigars}
                        onChange={(e) => setSyncToKarigars(e.target.checked)}
                      />
                      <span>Sync Factory Workers to Karigars</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importAdvances}
                        onChange={(e) => setImportAdvances(e.target.checked)}
                      />
                      <span>Import Opening Advances (&gt; ₹0)</span>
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
                        <th className="p-2.5">Emp ID</th>
                        <th className="p-2.5">Name</th>
                        <th className="p-2.5">Department</th>
                        <th className="p-2.5">Unit</th>
                        <th className="p-2.5">Type</th>
                        <th className="p-2.5 text-right">Rate</th>
                        <th className="p-2.5 text-right">Adv O/S</th>
                        <th className="p-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {rows.map((r, idx) => (
                        <tr
                          key={`${r.emp_code}-${idx}`}
                          className={r._selected === false ? 'opacity-40 bg-gray-50' : 'hover:bg-gray-50'}
                        >
                          <td className="p-2.5">
                            <input
                              type="checkbox"
                              checked={r._selected !== false}
                              onChange={() => toggleRow(idx)}
                            />
                          </td>
                          <td className="p-2.5 font-mono text-[11px]">{r.emp_code}</td>
                          <td className="p-2.5 font-medium text-gray-900">{r.name}</td>
                          <td className="p-2.5">{r.department || '-'}</td>
                          <td className="p-2.5">{r.unit || '—'}</td>
                          <td className="p-2.5">{r.type || 'Salary'}</td>
                          <td className="p-2.5 text-right">
                            ₹{Number(r.current_rate || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="p-2.5 text-right">
                            ₹{Number(r.advance_os || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="p-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                String(r.status || '').toLowerCase() === 'inactive'
                                  ? 'bg-gray-200 text-gray-700'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {r.status || 'Active'}
                            </span>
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
                  Saving Employees...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Confirm &amp; Save ({selectedRows.length} Employees)
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
