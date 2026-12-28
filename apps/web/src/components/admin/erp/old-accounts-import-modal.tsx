'use client';

import React, { useState } from 'react';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  History,
} from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface OldAccountEntry {
  row_id: number;
  selected: boolean;
  ref: string;
  date: string;
  type: string;
  bucket: string;
  voucher_type: string;
  party_type: string;
  party_name: string;
  description: string;
  account_name: string;
  account_unknown: boolean;
  payment_note: string;
  amount: number;
  balance: number;
  dept: string;
  duplicate: boolean;
}

export function OldAccountsImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported?: () => void;
}) {
  const [extracting, setExtracting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [entries, setEntries] = useState<OldAccountEntry[]>([]);
  const [stats, setStats] = useState<any | null>(null);
  const [summary, setSummary] = useState<any | null>(null);
  const [filterBucket, setFilterBucket] = useState<string>('all');

  const [defaultUnknownAccount, setDefaultUnknownAccount] = useState('Cash');
  const [syncDaybook, setSyncDaybook] = useState(true);
  const [syncExpenses, setSyncExpenses] = useState(true);
  const [syncPurchases, setSyncPurchases] = useState(true);
  const [syncPendingParties, setSyncPendingParties] = useState(true);

  if (!open) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSummary(null);
    setExtracting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/erp/accounting/import-old-accounts', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to parse PDF');
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setStats(data.stats || null);
      showAppToast(`Extracted ${data.entries?.length || 0} entries from Old Accounts PDF`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Extraction failed');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const toggleRow = (rowId: number, checked: boolean) => {
    setEntries((prev) => prev.map((r) => (r.row_id === rowId ? { ...r, selected: checked } : r)));
  };

  const selectedEntries = entries.filter((e) => e.selected && !e.duplicate && e.amount > 0);
  const filteredEntries = entries.filter((e) => {
    if (filterBucket === 'all') return true;
    if (filterBucket === 'dup') return e.duplicate;
    if (filterBucket === 'kh') return e.bucket.startsWith('kh_');
    return e.bucket === filterBucket;
  });

  const handleConfirmSync = async () => {
    setError(null);
    if (selectedEntries.length === 0) {
      setError('No non-duplicate entries selected to sync.');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/erp/accounting/import-old-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_sync',
          entries: selectedEntries,
          default_unknown_account: defaultUnknownAccount,
          sync_daybook: syncDaybook,
          sync_expenses: syncExpenses,
          sync_purchases: syncPurchases,
          sync_pending_parties: syncPendingParties,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setSummary(data.summary);
      showAppToast(`Synced ${data.summary.vouchers_inserted} vouchers cleanly!`, 'success');
      if (onImported) onImported();
    } catch (err: any) {
      setError(err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#CFE0D5] bg-[#F7FAF8]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-text">
                Import Old Accounts History (Purana Hisaab PDF)
              </h2>
              <p className="text-xs text-muted">
                Multi-page parser for BIKRI, VAS, KH &amp; FAB entries with strict duplicate Ref guard.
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
                  Upload 14-Page &quot;Old Accounts History&quot; PDF
                </p>
                <p className="text-[11px] text-muted">
                  Auto-skips duplicate Refs already in Day Book &amp; lets you pick default account for unknown rows.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider cursor-pointer hover:bg-primary-hover shrink-0">
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{extracting ? 'Extracting All Pages...' : 'Select History PDF'}</span>
              <input
                type="file"
                accept="application/pdf,image/*"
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
                <span>Old Accounts History Synced!</span>
              </div>
              <p>
                Vouchers Added: <strong>{summary.vouchers_inserted}</strong> | Duplicates Skipped:{' '}
                <strong>{summary.vouchers_skipped_dup}</strong> | Expenses:{' '}
                <strong>{summary.expenses_inserted}</strong> | Suppliers Synced:{' '}
                <strong>{summary.suppliers_synced}</strong> | Follow-ups:{' '}
                <strong>{summary.followups_created}</strong>
              </p>
            </div>
          )}

          {stats && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
              <div className="p-2.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <span className="text-[10px] font-bold text-muted uppercase">Total Rows</span>
                <p className="text-base font-black text-text">{stats.total}</p>
              </div>
              <div className="p-2.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <span className="text-[10px] font-bold text-muted uppercase">BIKRI / VAS</span>
                <p className="text-base font-black text-primary">
                  {stats.bikri} / {stats.vas}
                </p>
              </div>
              <div className="p-2.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <span className="text-[10px] font-bold text-muted uppercase">KH / FAB</span>
                <p className="text-base font-black text-text">
                  {stats.kh} / {stats.fab}
                </p>
              </div>
              <div className="p-2.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <span className="text-[10px] font-bold text-muted uppercase">Duplicates</span>
                <p className="text-base font-black text-amber-600">{stats.duplicates}</p>
              </div>
              <div className="p-2.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <span className="text-[10px] font-bold text-muted uppercase">Unknown Acc</span>
                <p className="text-base font-black text-text">{stats.unknown_accounts}</p>
              </div>
              <div className="p-2.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <span className="text-[10px] font-bold text-muted uppercase">Pending Bal</span>
                <p className="text-base font-black text-rose-700">
                  ₹{Number(stats.pending_balance_total || 0).toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          )}

          {entries.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {[
                    { k: 'all', label: `All (${entries.length})` },
                    { k: 'bikri', label: `BIKRI (${stats?.bikri || 0})` },
                    { k: 'vas', label: `VAS (${stats?.vas || 0})` },
                    { k: 'kh', label: `KH (${stats?.kh || 0})` },
                    { k: 'fab', label: `FAB (${stats?.fab || 0})` },
                    { k: 'dup', label: `Duplicates (${stats?.duplicates || 0})` },
                  ].map((t) => (
                    <button
                      key={t.k}
                      type="button"
                      onClick={() => setFilterBucket(t.k)}
                      className={`px-2.5 py-1 rounded-lg font-bold ${
                        filterBucket === t.k
                          ? 'bg-primary text-white'
                          : 'bg-[#F0F7F2] text-text hover:bg-[#E1EFE6]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-muted">Unknown Account →</span>
                  <select
                    value={defaultUnknownAccount}
                    onChange={(e) => setDefaultUnknownAccount(e.target.value)}
                    className="px-2 py-1 rounded-lg border border-[#CFE0D5] bg-white font-semibold"
                  >
                    <option value="Cash">Cash</option>
                    <option value="HDFC Bank">HDFC Bank</option>
                    <option value="Sonu bhai cash">Sonu bhai cash</option>
                    <option value="Abhay ji cash">Abhay ji cash</option>
                  </select>
                </div>
              </div>

              <div className="border border-[#CFE0D5] rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-primary text-white text-[11px] uppercase sticky top-0">
                      <tr>
                        <th className="p-2 text-center">Use</th>
                        <th className="p-2 text-left">Ref &amp; Date</th>
                        <th className="p-2 text-left">Type</th>
                        <th className="p-2 text-left">Party / Description</th>
                        <th className="p-2 text-left">Account</th>
                        <th className="p-2 text-right">Amount</th>
                        <th className="p-2 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3ECE6]">
                      {filteredEntries.slice(0, 250).map((e) => (
                        <tr key={e.row_id} className={e.duplicate ? 'bg-amber-50/50 opacity-70' : ''}>
                          <td className="p-2 text-center">
                            <input
                              type="checkbox"
                              disabled={e.duplicate}
                              checked={e.selected}
                              onChange={(ev) => toggleRow(e.row_id, ev.target.checked)}
                            />
                          </td>
                          <td className="p-2">
                            <div className="font-mono font-bold text-text">{e.ref}</div>
                            <div className="text-[10px] text-muted">{e.date}</div>
                          </td>
                          <td className="p-2">
                            <span className="px-1.5 py-0.5 rounded bg-surface-2 font-semibold">
                              {e.type || e.bucket}
                            </span>
                            {e.duplicate && (
                              <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                Dup
                              </span>
                            )}
                          </td>
                          <td className="p-2 max-w-[240px] truncate" title={e.description}>
                            {e.party_name}
                          </td>
                          <td className="p-2">
                            {e.account_unknown ? (
                              <span className="text-amber-700 font-semibold">{defaultUnknownAccount} (auto)</span>
                            ) : (
                              e.account_name
                            )}
                          </td>
                          <td className="p-2 text-right font-bold">
                            ₹{Number(e.amount || 0).toLocaleString('en-IN')}
                          </td>
                          <td className="p-2 text-right text-rose-700 font-semibold">
                            {e.balance > 0 ? `₹${Number(e.balance).toLocaleString('en-IN')}` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filteredEntries.length > 250 && (
                  <div className="px-3 py-1.5 bg-[#FAFCFB] border-t border-[#CFE0D5] text-[11px] text-muted">
                    Showing first 250 of {filteredEntries.length} rows in preview (all {selectedEntries.length} selected rows will sync).
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-4 p-3 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB] text-xs font-semibold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={syncDaybook} onChange={(e) => setSyncDaybook(e.target.checked)} />
                  <span>Sync Day Book Vouchers</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={syncExpenses} onChange={(e) => setSyncExpenses(e.target.checked)} />
                  <span>Sync KH Expenses</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={syncPurchases} onChange={(e) => setSyncPurchases(e.target.checked)} />
                  <span>Sync FAB Fabric Purchases</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncPendingParties}
                    onChange={(e) => setSyncPendingParties(e.target.checked)}
                  />
                  <span>Create Follow-ups for Pending BIKRI</span>
                </label>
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
            disabled={syncing || selectedEntries.length === 0}
            onClick={handleConfirmSync}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{syncing ? 'Syncing...' : `Confirm & Sync (${selectedEntries.length} Entries)`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
