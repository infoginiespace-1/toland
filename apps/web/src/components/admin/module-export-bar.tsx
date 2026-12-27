'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  MessageSquare,
  Share2,
  ChevronDown,
  X,
  Send,
  Loader2,
  CheckCircle2,
  ExternalLink,
  Copy,
  Table2,
  AlertCircle,
} from 'lucide-react';
import {
  ExportColumn,
  ExportSummaryPair,
  buildGoogleSheetsTsv,
  buildPdfUint8Array,
  buildWhatsAppSummaryText,
  buildXlsxUint8Array,
  downloadBinaryFile,
  extractCellValue,
  uint8ArrayToBase64,
} from '@/lib/export-utils';

export interface ModuleExportBarProps<T = any> {
  moduleTitle: string;
  filePrefix?: string;
  subtitle?: string;
  columns: ExportColumn<T>[];
  rows: T[];
  summaryPairs?: ExportSummaryPair[];
  compact?: boolean;
}

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var payload = JSON.parse(e.postData.contents);
  var ss = SpreadsheetApp.create(payload.title || "TOLAND Report");
  var sheet = ss.getActiveSheet();
  sheet.appendRow(payload.headers || []);
  (payload.rows || []).forEach(function(r) { sheet.appendRow(r); });
  return ContentService.createTextOutput(
    JSON.stringify({ success: true, sheetUrl: ss.getUrl() })
  ).setMimeType(ContentService.MimeType.JSON);
}`;

export function ModuleExportBar<T = any>({
  moduleTitle,
  filePrefix,
  subtitle = 'Live Module Export',
  columns,
  rows,
  summaryPairs = [],
  compact = false,
}: ModuleExportBarProps<T>) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [gsModalOpen, setGsModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // WhatsApp State
  const [waPhone, setWaPhone] = useState('');
  const [waFormat, setWaFormat] = useState<'summary' | 'pdf' | 'xlsx'>('pdf');
  const [waNote, setWaNote] = useState('');
  const [waSending, setWaSending] = useState(false);
  const [waStatus, setWaStatus] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [recentPhones, setRecentPhones] = useState<string[]>([]);

  // Google Sheets State
  const [gsWebhook, setGsWebhook] = useState('');
  const [gsSyncing, setGsSyncing] = useState(false);
  const [gsResult, setGsResult] = useState<{ type: 'success' | 'error'; msg: string; url?: string } | null>(null);
  const [showScriptHelp, setShowScriptHelp] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);

  const safePrefix = (filePrefix || moduleTitle)
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const dateStamp = new Date().toISOString().split('T')[0];

  useEffect(() => {
    try {
      const savedPhones = JSON.parse(localStorage.getItem('toland_wa_recent_numbers') || '[]');
      if (Array.isArray(savedPhones)) setRecentPhones(savedPhones);
      const savedWebhook = localStorage.getItem('toland_gsheet_webhook') || '';
      if (savedWebhook) setGsWebhook(savedWebhook);
    } catch {
      // ignore storage read issues
    }
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setWaModalOpen(false);
        setGsModalOpen(false);
      }
    };
    if (menuOpen) document.addEventListener('mousedown', handleOutside);
    if (menuOpen || waModalOpen || gsModalOpen) window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen, waModalOpen, gsModalOpen]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleDownloadExcel = () => {
    setMenuOpen(false);
    const bytes = buildXlsxUint8Array(moduleTitle, columns, rows, summaryPairs);
    downloadBinaryFile(
      bytes,
      `${safePrefix}-${dateStamp}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    showToast(`Downloaded Excel (${rows.length} rows)`);
  };

  const handleDownloadPdf = () => {
    setMenuOpen(false);
    const bytes = buildPdfUint8Array(moduleTitle, subtitle, columns, rows, summaryPairs);
    downloadBinaryFile(bytes, `${safePrefix}-${dateStamp}.pdf`, 'application/pdf');
    showToast(`Downloaded PDF Report (${rows.length} rows)`);
  };

  const handleCopyAndOpenGoogleSheets = async () => {
    const tsv = buildGoogleSheetsTsv(columns, rows);
    try {
      await navigator.clipboard.writeText(tsv);
      showToast('Copied to clipboard! Press Ctrl+V inside Google Sheets.');
      setGsResult({
        type: 'success',
        msg: 'Data copied! A blank Google Sheet is opening — press Ctrl+V (or Paste) in cell A1.',
      });
    } catch {
      setGsResult({
        type: 'error',
        msg: 'Could not copy automatically. Download Excel (.xlsx) and import into Google Sheets.',
      });
    }
    window.open('https://sheets.new', '_blank', 'noopener,noreferrer');
  };

  const handlePushGoogleSheetsWebhook = async () => {
    if (!gsWebhook.trim()) {
      setGsResult({ type: 'error', msg: 'Please paste your Google Apps Script Web App URL first.' });
      return;
    }
    setGsSyncing(true);
    setGsResult(null);
    try {
      localStorage.setItem('toland_gsheet_webhook', gsWebhook.trim());
    } catch {
      // ignore
    }

    try {
      const headers = columns.map((c) => c.header);
      const matrix = rows.map((r, rIdx) => columns.map((c) => extractCellValue(r, c, rIdx)));

      const res = await fetch('/api/admin/export/google-sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `${moduleTitle} (${dateStamp})`,
          headers,
          rows: matrix,
          summary: summaryPairs,
          webhookUrl: gsWebhook.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setGsResult({
          type: 'success',
          msg: data.message || 'Live Google Sheet created!',
          url: data.sheetUrl || undefined,
        });
      } else {
        setGsResult({ type: 'error', msg: data.error || data.message || 'Sync failed' });
      }
    } catch (err: any) {
      setGsResult({ type: 'error', msg: err?.message || 'Network error pushing to Google Sheets' });
    } finally {
      setGsSyncing(false);
    }
  };

  const handleSendWhatsApp = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = waPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setWaStatus({ type: 'error', msg: 'Enter a valid 10-digit WhatsApp mobile number.' });
      return;
    }

    setWaSending(true);
    setWaStatus(null);

    try {
      const summaryText = buildWhatsAppSummaryText(
        moduleTitle,
        columns,
        rows,
        summaryPairs,
        waNote
      );

      let attachment:
        | { fileName: string; mimetype: string; base64: string }
        | undefined;

      if (waFormat === 'pdf') {
        const pdfBytes = buildPdfUint8Array(moduleTitle, subtitle, columns, rows, summaryPairs);
        attachment = {
          fileName: `${safePrefix}-${dateStamp}.pdf`,
          mimetype: 'application/pdf',
          base64: uint8ArrayToBase64(pdfBytes),
        };
      } else if (waFormat === 'xlsx') {
        const xlsxBytes = buildXlsxUint8Array(moduleTitle, columns, rows, summaryPairs);
        attachment = {
          fileName: `${safePrefix}-${dateStamp}.xlsx`,
          mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          base64: uint8ArrayToBase64(xlsxBytes),
        };
      }

      const res = await fetch('/api/admin/whatsapp/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: digits,
          message: summaryText,
          priority: 2,
          ...(attachment ? { attachment } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to queue WhatsApp report');
      }

      // Save number in recent chips
      try {
        const nextPhones = [digits.slice(-10), ...recentPhones.filter((p) => p !== digits.slice(-10))].slice(0, 4);
        setRecentPhones(nextPhones);
        localStorage.setItem('toland_wa_recent_numbers', JSON.stringify(nextPhones));
      } catch {
        // ignore
      }

      setWaStatus({
        type: 'success',
        msg:
          waFormat === 'summary'
            ? `WhatsApp summary queued for +91 ${digits.slice(-10)}!`
            : `${waFormat.toUpperCase()} report + summary queued for +91 ${digits.slice(-10)}!`,
      });
    } catch (err: any) {
      setWaStatus({ type: 'error', msg: err?.message || 'Error queuing WhatsApp delivery' });
    } finally {
      setWaSending(false);
    }
  };

  return (
    <div className="relative inline-block shrink-0" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-[#CFE0D5] bg-white hover:border-[#14532D] hover:bg-[#F0F7F2] text-slate-800 font-bold transition shadow-subtle cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'h-8 px-2.5 text-[11px]' : 'h-9 px-3.5 text-xs'
        }`}
      >
        <Share2 className="w-3.5 h-3.5 text-[#14532D]" />
        <span>Export</span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
      </button>

      {toastMsg && (
        <div className="fixed bottom-4 right-4 z-[70] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {menuOpen && (
        <div className="absolute left-0 sm:left-auto sm:right-0 mt-1.5 w-60 max-w-[calc(100vw-2rem)] rounded-2xl bg-white border border-[#CFE0D5] shadow-xl z-50 p-1.5 space-y-1 text-left">
          <div className="px-2.5 py-1.5 border-b border-slate-100 flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Export {rows.length} Record(s)
            </span>
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700 transition cursor-pointer"
          >
            <FileText className="w-4 h-4 text-rose-600 shrink-0" />
            <div className="text-left">
              <div className="font-bold">Download PDF Report</div>
              <div className="text-[11px] text-slate-400 font-normal">Formatted table + summary</div>
            </div>
          </button>

          <button
            type="button"
            onClick={handleDownloadExcel}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
            <div className="text-left">
              <div className="font-bold">Download Excel (.xlsx)</div>
              <div className="text-[11px] text-slate-400 font-normal">Styled workbook &amp; numbers</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setGsResult(null);
              setGsModalOpen(true);
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition cursor-pointer"
          >
            <Table2 className="w-4 h-4 text-blue-600 shrink-0" />
            <div className="text-left">
              <div className="font-bold">Export to Google Sheets</div>
              <div className="text-[11px] text-slate-400 font-normal">1-click copy/open or webhook</div>
            </div>
          </button>

          <div className="pt-1 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setWaStatus(null);
                setWaModalOpen(true);
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold text-emerald-800 bg-emerald-50/70 hover:bg-emerald-100 transition cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-emerald-600 shrink-0" />
              <div className="text-left">
                <div>Send on WhatsApp</div>
                <div className="text-[11px] text-emerald-700 font-normal">PDF, Excel or text summary</div>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* WHATSAPP SHARE MODAL */}
      {waModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl p-4 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto text-left">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <MessageSquare className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    Send Report via WhatsApp
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {moduleTitle} ({rows.length} rows)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {waStatus && (
              <div
                className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${
                  waStatus.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {waStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{waStatus.msg}</span>
              </div>
            )}

            <form onSubmit={handleSendWhatsApp} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1.5">
                  Delivery Format
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'pdf', label: 'PDF File', sub: '+ Summary' },
                    { key: 'xlsx', label: 'Excel File', sub: '+ Summary' },
                    { key: 'summary', label: 'Text Only', sub: 'Fastest' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setWaFormat(opt.key as any)}
                      className={`p-2 rounded-xl border text-center transition cursor-pointer ${
                        waFormat === opt.key
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-900 shadow-subtle'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-xs font-bold">{opt.label}</div>
                      <div className="text-[11px] text-slate-500">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Recipient WhatsApp Number *
                </label>
                <input
                  type="tel"
                  required
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="e.g. 9876543210 or 919876543210"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 font-mono"
                />
                {recentPhones.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <span className="text-[11px] text-slate-400 font-semibold">Recent:</span>
                    {recentPhones.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setWaPhone(p)}
                        className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-emerald-50 border border-slate-200 text-[11px] font-mono font-bold text-slate-700 cursor-pointer"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                  Optional Note / Remark
                </label>
                <input
                  type="text"
                  value={waNote}
                  onChange={(e) => setWaNote(e.target.value)}
                  placeholder="e.g. Please review today's ledger report"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setWaModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-xl"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={waSending}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition disabled:opacity-50 cursor-pointer"
                >
                  {waSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{waSending ? 'Queuing...' : 'Send on WhatsApp'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* GOOGLE SHEETS EXPORT MODAL */}
      {gsModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl p-4 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto text-left">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] flex items-center justify-center">
                  <Table2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    Export to Google Sheets
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {moduleTitle} ({rows.length} rows)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {gsResult && (
              <div
                className={`p-3 rounded-xl border text-xs font-semibold space-y-1.5 ${
                  gsResult.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                <div>{gsResult.msg}</div>
                {gsResult.url && (
                  <a
                    href={gsResult.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#14532D] underline font-bold"
                  >
                    <span>Open Created Google Sheet</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            )}

            {/* Instant Mode */}
            <div className="p-3.5 rounded-xl bg-[#F0F7F2]/80 border border-[#CFE0D5] space-y-2.5">
              <div className="text-xs font-bold text-[#14532D]">
                Option 1: Instant Copy &amp; Open Google Sheets
              </div>
              <p className="text-[11px] text-slate-600">
                Copies all rows in clean tabular format and opens a fresh Google Sheet — simply press Ctrl+V (or Paste).
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleCopyAndOpenGoogleSheets}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-bold cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Copy &amp; Open sheets.new</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#CFE0D5] text-[#14532D] text-xs font-bold hover:bg-[#F0F7F2] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download .xlsx</span>
                </button>
              </div>
            </div>

            {/* Direct Auto-Sync Webhook Mode */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Option 2: Direct Drive Sync (Apps Script URL)
                </span>
                <button
                  type="button"
                  onClick={() => setShowScriptHelp((s) => !s)}
                  className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                >
                  {showScriptHelp ? 'Hide Script' : 'Get Free Script'}
                </button>
              </div>

              {showScriptHelp && (
                <div className="space-y-1.5 bg-slate-900 text-slate-100 p-2.5 rounded-xl text-[11px] font-mono">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Deploy as Web App at script.google.com:</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET);
                        showToast('Apps Script copied!');
                      }}
                      className="text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  </div>
                  <pre className="overflow-x-auto whitespace-pre-wrap leading-relaxed">
                    {APPS_SCRIPT_SNIPPET}
                  </pre>
                </div>
              )}

              <input
                type="url"
                value={gsWebhook}
                onChange={(e) => setGsWebhook(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-mono"
              />
              <button
                type="button"
                disabled={gsSyncing}
                onClick={handlePushGoogleSheetsWebhook}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
              >
                {gsSyncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Table2 className="w-3.5 h-3.5" />}
                <span>{gsSyncing ? 'Pushing to Google Drive...' : 'Push Live to Google Sheets'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
