'use client';

import React, { useState } from 'react';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  MapPin,
} from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface ExtractedVisit {
  row_id: number;
  selected: boolean;
  shop_name: string;
  market_area: string;
  mobile: string;
  status_label: string;
  outcome: string;
  notes: string;
  duplicate: boolean;
}

export function DvrImportModal({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const [extracting, setExtracting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<any | null>(null);

  const [reportDate, setReportDate] = useState(new Date().toISOString().split('T')[0]);
  const [beatCity, setBeatCity] = useState('');
  const [repName, setRepName] = useState('');
  const [visits, setVisits] = useState<ExtractedVisit[]>([]);
  const [totalKm, setTotalKm] = useState('0');
  const [fuelLiters, setFuelLiters] = useState('0');
  const [fuelCost, setFuelCost] = useState('0');
  const [route, setRoute] = useState('');

  const [syncLeads, setSyncLeads] = useState(true);
  const [syncFollowups, setSyncFollowups] = useState(true);
  const [syncFuelExpense, setSyncFuelExpense] = useState(true);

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
      const res = await fetch('/api/admin/crm/field-sales/import-dvr', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extraction failed');

      const r = data.report;
      setReportDate(r.report_date || new Date().toISOString().split('T')[0]);
      setBeatCity(r.beat_city || '');
      setRepName(r.rep_name || '');
      setVisits(Array.isArray(r.visits) ? r.visits : []);
      setRoute(r.travel_summary?.route || '');
      setTotalKm(String(r.travel_summary?.total_km || 0));
      setFuelLiters(String(r.travel_summary?.fuel_liters || 0));
      setFuelCost(String(r.travel_summary?.fuel_cost || 0));
      showAppToast(`Extracted ${r.visits?.length || 0} shop visits!`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Failed to read Visit Report');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const updateVisit = (idx: number, patch: Partial<ExtractedVisit>) => {
    setVisits((prev) => prev.map((v, i) => (i === idx ? { ...v, ...patch } : v)));
  };

  const selectedCount = visits.filter((v) => v.selected && !v.duplicate && v.shop_name.trim()).length;

  const handleConfirmSync = async () => {
    setError(null);
    if (selectedCount === 0) {
      setError('Select at least one non-duplicate shop visit to sync.');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/crm/field-sales/import-dvr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_sync',
          report_date: reportDate,
          beat_city: beatCity,
          rep_name: repName,
          visits: visits.filter((v) => v.selected && !v.duplicate),
          travel_summary: {
            route,
            total_km: Number(totalKm || 0),
            fuel_liters: Number(fuelLiters || 0),
            fuel_cost: Number(fuelCost || 0),
          },
          sync_leads: syncLeads,
          sync_followups: syncFollowups,
          sync_fuel_expense: syncFuelExpense,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setSummary(data.summary);
      showAppToast(`Synced ${data.summary.visits_logged} visits!`, 'success');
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
              <MapPin className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-text">
                Import Daily Visit Report (Photo / PDF)
              </h2>
              <p className="text-xs text-muted">
                AI reads shop visits, mobiles, Lot remarks &amp; fuel claim; syncs Visits, Leads, Follow-ups &amp; TA/DA.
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
                  Upload Field Sales Daily Visit Report (DVR)
                </p>
                <p className="text-[11px] text-muted">
                  Safely skips Leads for N/A mobiles &amp; prevents duplicate visits or duplicate fuel claims.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider cursor-pointer hover:bg-primary-hover shrink-0">
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{extracting ? 'Reading Report...' : 'Select Photo / PDF'}</span>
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
                <span>Daily Visit Report Synced!</span>
              </div>
              <p>
                Visits Logged: <strong>{summary.visits_logged}</strong> | Leads Created:{' '}
                <strong>{summary.leads_synced}</strong> | Follow-ups:{' '}
                <strong>{summary.followups_created}</strong> | Fuel Claim:{' '}
                <strong>{summary.fuel_expense_logged ? 'Logged' : 'Skipped/Exists'}</strong>
              </p>
            </div>
          )}

          {visits.length > 0 && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB] text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Date</label>
                  <input
                    type="date"
                    value={reportDate}
                    onChange={(e) => setReportDate(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Beat City</label>
                  <input
                    value={beatCity}
                    onChange={(e) => setBeatCity(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Sales Executive</label>
                  <input
                    value={repName}
                    onChange={(e) => setRepName(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Distance (km)</label>
                  <input
                    type="number"
                    value={totalKm}
                    onChange={(e) => setTotalKm(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Fuel Cost (₹)</label>
                  <input
                    type="number"
                    value={fuelCost}
                    onChange={(e) => setFuelCost(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-bold"
                  />
                </div>
              </div>

              <div className="border border-[#CFE0D5] rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-primary text-white text-[11px] uppercase">
                    <tr>
                      <th className="p-2 text-center">Use</th>
                      <th className="p-2 text-left">Shop &amp; Location</th>
                      <th className="p-2 text-left">Mobile</th>
                      <th className="p-2 text-left">Outcome</th>
                      <th className="p-2 text-left">Remarks / Lots</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3ECE6]">
                    {visits.map((v, idx) => (
                      <tr key={v.row_id} className={v.duplicate ? 'bg-amber-50/50 opacity-70' : ''}>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            disabled={v.duplicate}
                            checked={v.selected}
                            onChange={(e) => updateVisit(idx, { selected: e.target.checked })}
                          />
                        </td>
                        <td className="p-2 min-w-[180px] space-y-1">
                          <input
                            value={v.shop_name}
                            onChange={(e) => updateVisit(idx, { shop_name: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5] font-bold"
                          />
                          <input
                            value={v.market_area}
                            onChange={(e) => updateVisit(idx, { market_area: e.target.value })}
                            placeholder="Area / Market"
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5] text-[11px]"
                          />
                        </td>
                        <td className="p-2 min-w-[110px]">
                          <input
                            value={v.mobile}
                            onChange={(e) => updateVisit(idx, { mobile: e.target.value })}
                            placeholder="N/A"
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5] font-mono"
                          />
                        </td>
                        <td className="p-2 min-w-[130px]">
                          <select
                            value={v.outcome}
                            onChange={(e) => updateVisit(idx, { outcome: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5] bg-white"
                          >
                            <option value="interested">Pending / Interested</option>
                            <option value="follow_up">Revisit / Follow-up</option>
                            <option value="sample_shown">Sample Shown</option>
                            <option value="order_booked">Order Booked</option>
                            <option value="not_interested">Not Interested</option>
                          </select>
                          {v.duplicate && (
                            <span className="mt-1 inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                              Already Logged
                            </span>
                          )}
                        </td>
                        <td className="p-2 min-w-[220px]">
                          <textarea
                            rows={2}
                            value={v.notes}
                            onChange={(e) => updateVisit(idx, { notes: e.target.value })}
                            className="w-full px-2 py-1 rounded border border-[#CFE0D5]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap gap-4 p-3 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB] text-xs font-semibold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={syncLeads} onChange={(e) => setSyncLeads(e.target.checked)} />
                  <span>Create CRM Leads (for valid mobiles)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncFollowups}
                    onChange={(e) => setSyncFollowups(e.target.checked)}
                  />
                  <span>Schedule Next-Day Follow-ups</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncFuelExpense}
                    onChange={(e) => setSyncFuelExpense(e.target.checked)}
                  />
                  <span>Submit Fuel Expense Claim (₹{fuelCost})</span>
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
            disabled={syncing || selectedCount === 0}
            onClick={handleConfirmSync}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{syncing ? 'Syncing...' : `Confirm & Sync (${selectedCount} Visits)`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
