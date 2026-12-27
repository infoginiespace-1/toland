'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  BookOpen,
  TrendingUp,
  TrendingDown,
  Wallet,
  Plus,
  Search,
  RefreshCw,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { AccountingMigrationBanner } from '@/components/admin/erp/accounting-migration-banner';
import { ErpOcrScanner } from '@/components/admin/erp/erp-ocr-scanner';
import { PartyListImportModal } from '@/components/admin/erp/party-list-import-modal';
import { DayBookImportModal } from '@/components/admin/erp/daybook-import-modal';
import { OldAccountsImportModal } from '@/components/admin/erp/old-accounts-import-modal';
import type { TruePnlSummary } from '@/lib/accounting';
import { askAppConfirm } from '@/components/ui/toast-confirm-provider';
import { sortByLatest } from '@/lib/admin-sort';

interface AccountingHubProps {
  initialData: {
    migrationMissing?: boolean;
    pnl: TruePnlSummary;
    vouchers: any[];
    accounts: any[];
    liquidity: {
      totalLiquidFunds: number;
      totalClearingFunds: number;
    };
  };
}

export function AccountingHubManager({ initialData }: AccountingHubProps) {
  const [data, setData] = useState(initialData);
  const [range, setRange] = useState<'all' | 'month' | '30d' | '90d'>('all');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortMode, setSortMode] = useState<'latest' | 'doc_date'>('latest');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  // Manual Voucher Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [partyImportOpen, setPartyImportOpen] = useState(false);
  const [dayBookImportOpen, setDayBookImportOpen] = useState(false);
  const [oldAccountsOpen, setOldAccountsOpen] = useState(false);
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState({
    voucher_type: 'journal',
    voucher_date: new Date().toISOString().split('T')[0],
    account_id: '',
    party_name: '',
    total_amount: '',
    gst_amount: '0',
    tds_amount: '0',
    payment_mode: 'bank_transfer',
    utr_ref: '',
    notes: '',
  });

  const fetchRange = async (nextRange: 'all' | 'month' | '30d' | '90d') => {
    setRange(nextRange);
    setRefreshing(true);
    try {
      const res = await fetch(`/api/admin/erp/accounting?range=${nextRange}`);
      const json = await res.json();
      if (json.success) setData(json);
    } catch (err) {
      console.error(err);
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/erp/accounting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          total_amount: Number(form.total_amount),
          gst_amount: Number(form.gst_amount || 0),
          tds_amount: Number(form.tds_amount || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to save voucher');
      setModalOpen(false);
      setForm({
        voucher_type: 'journal',
        voucher_date: new Date().toISOString().split('T')[0],
        account_id: '',
        party_name: '',
        total_amount: '',
        gst_amount: '0',
        tds_amount: '0',
        payment_mode: 'bank_transfer',
        utr_ref: '',
        notes: '',
      });
      await fetchRange(range);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error creating voucher');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteVoucher = async (id: string, no: string) => {
    if (!(await askAppConfirm({ title: 'Confirm Delete', message: `Delete accounting voucher ${no}?`, confirmLabel: 'Delete', danger: true }))) return;
    try {
      const res = await fetch(`/api/admin/erp/accounting?id=${id}`, { method: 'DELETE' });
      if (res.ok) await fetchRange(range);
    } catch (err) {
      console.error(err);
    }
  };

  const filteredVouchers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = (data.vouchers || []).filter((v) => {
      if (typeFilter !== 'all' && v.voucher_type !== typeFilter) return false;
      if (!q) return true;
      return (
        String(v.voucher_no || '').toLowerCase().includes(q) ||
        String(v.party_name || '').toLowerCase().includes(q) ||
        String(v.utr_ref || '').toLowerCase().includes(q) ||
        String(v.notes || '').toLowerCase().includes(q)
      );
    });
    return sortMode === 'latest'
      ? sortByLatest(matched, (v) => v.created_at, (v) => v.voucher_date)
      : sortByLatest(matched, (v) => v.voucher_date, (v) => v.created_at);
  }, [data.vouchers, search, typeFilter, sortMode]);

  const { pnl, liquidity } = data;

  return (
    <div className="space-y-6">
      <AccountingMigrationBanner visible={data.migrationMissing} />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#CFE0D5] shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#14532D] uppercase tracking-wider">
            <BookOpen className="w-4 h-4" />
            <span>TOLAND Central Finance &amp; Day Book</span>
          </div>
          <h1 className="text-2xl font-black text-gray-900 mt-1">
            Accounts Overview, Live P&amp;L &amp; Day Book
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Consolidated real-time Profit &amp; Loss statement across D2C, B2B &amp; Marketplaces minus actual COGS, Wages &amp; OpEx.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#CFE0D5] bg-[#F8FBF9] p-1 text-xs">
            {[
              { id: 'month', label: 'This Month' },
              { id: '30d', label: '30D' },
              { id: '90d', label: '90D' },
              { id: 'all', label: 'All Time' },
            ].map((opt) => (
              <button
                key={opt.id}
                onClick={() => fetchRange(opt.id as any)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition ${
                  range === opt.id
                    ? 'bg-[#14532D] text-white shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => fetchRange(range)}
            disabled={refreshing}
            className="p-2.5 rounded-xl border border-[#CFE0D5] bg-white text-gray-700 hover:bg-gray-50 transition"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>

          <ModuleExportBar
            moduleTitle="Accounts Day Book & P&L"
            filePrefix="TOLAND-Accounts-DayBook"
            columns={[
              { header: 'Voucher #', key: 'voucher_no' },
              { header: 'Date', key: 'voucher_date' },
              { header: 'Type', key: 'voucher_type' },
              { header: 'Party', key: 'party_name' },
              { header: 'Mode', key: 'payment_mode' },
              { header: 'UTR / Ref', key: 'utr_ref' },
              { header: 'GST (INR)', key: 'gst_amount' },
              { header: 'Amount (INR)', key: 'total_amount' },
              { header: 'Notes', key: 'notes' },
            ]}
            rows={filteredVouchers}
            summaryPairs={[
              { label: 'Net Revenue', value: `₹${pnl.netRevenue.toLocaleString('en-IN')}` },
              { label: 'Total COGS', value: `₹${pnl.totalCogs.toLocaleString('en-IN')}` },
              { label: 'True Net Profit', value: `₹${pnl.netProfit.toLocaleString('en-IN')} (${pnl.netMarginPct}%)` },
            ]}
          />

          <div className="relative">
            <button
              type="button"
              onClick={() => setImportMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#CFE0D5] bg-white text-[#14532D] text-xs font-bold hover:bg-[#F0F7F2] transition shadow-sm"
            >
              <BookOpen className="w-4 h-4" />
              <span>Import PDF ▾</span>
            </button>
            {importMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-48 rounded-xl bg-white border border-[#CFE0D5] shadow-lg py-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    setDayBookImportOpen(true);
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs font-semibold text-gray-800 hover:bg-[#F0F7F2]"
                >
                  Import Day Book PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    setPartyImportOpen(true);
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs font-semibold text-gray-800 hover:bg-[#F0F7F2]"
                >
                  Import Parties PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportMenuOpen(false);
                    setOldAccountsOpen(true);
                  }}
                  className="w-full text-left px-3.5 py-2 text-xs font-semibold text-primary hover:bg-[#F0F7F2] border-t border-[#E3ECE6]"
                >
                  Import Old Accounts (406)
                </button>
              </div>
            )}
          </div>

          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            New Journal / Entry
          </button>
        </div>
      </div>

      {/* Top Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-gray-500">
            <span>Net Omnichannel Revenue</span>
            <ArrowUpRight className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-gray-900 mt-2">
            ₹{pnl.netRevenue.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500 mt-1 block">
            D2C ₹{pnl.d2cRevenue.toLocaleString('en-IN')} · B2B ₹{pnl.b2bRevenue.toLocaleString('en-IN')} · Mkt ₹{pnl.marketplaceGrossRevenue.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-gray-500">
            <span>Factory COGS + OpEx</span>
            <ArrowDownRight className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-black text-rose-700 mt-2">
            ₹{(pnl.totalCogs + pnl.totalOperatingExpenses).toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500 mt-1 block">
            POs + Wages + OpEx + Mkt Fees
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-gray-500">
            <span>True Net Profit (EBITDA)</span>
            {pnl.netProfit >= 0 ? (
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            ) : (
              <TrendingDown className="w-4 h-4 text-rose-600" />
            )}
          </div>
          <p className={`text-2xl font-black mt-2 ${pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            ₹{pnl.netProfit.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] font-semibold text-gray-600 mt-1 block">
            Net Margin: {pnl.netMarginPct}% · Gross Margin: {pnl.grossMarginPct}%
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-gray-500">
            <span>Liquid Cash &amp; Bank</span>
            <Wallet className="w-4 h-4 text-[#14532D]" />
          </div>
          <p className="text-2xl font-black text-[#14532D] mt-2">
            ₹{liquidity.totalLiquidFunds.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500 mt-1 block">
            + ₹{liquidity.totalClearingFunds.toLocaleString('en-IN')} in Gateway/COD Clearing
          </span>
        </div>
      </div>

      {/* Live Profit & Loss Statement Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#CFE0D5] p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider border-b border-gray-100 pb-2.5">
            Trading &amp; Revenue Breakdown
          </h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">D2C Storefront Sales</span>
              <span className="font-semibold">₹{pnl.d2cRevenue.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">B2B Wholesale Invoices</span>
              <span className="font-semibold">₹{pnl.b2bRevenue.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Amazon &amp; Flipkart Gross Sales</span>
              <span className="font-semibold">₹{pnl.marketplaceGrossRevenue.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between text-rose-600">
              <span>Less: Credit Notes / Sales Returns</span>
              <span>-₹{pnl.creditNotesTotal.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-gray-100 font-bold text-gray-900">
              <span>Net Sales Revenue</span>
              <span>₹{pnl.netRevenue.toLocaleString('en-IN')}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#CFE0D5] p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-900 uppercase tracking-wider border-b border-gray-100 pb-2.5">
            Cost of Goods &amp; Operating Expenses
          </h2>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Raw Material &amp; Fabric POs</span>
              <span className="font-semibold">₹{pnl.rawMaterialPurchaseCost.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Karigar Piece Wages &amp; Outwork Challans</span>
              <span className="font-semibold">
                ₹{(pnl.karigarWagesCost + pnl.jobWorkCost).toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Direct Factory Costs (Chemicals, Packing, Freight)</span>
              <span className="font-semibold">₹{pnl.directExpensesCost.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Marketplace Fees, Shipping &amp; Penalties</span>
              <span className="font-semibold text-amber-700">
                ₹{pnl.marketplaceDeductionsCost.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-600">Indirect Overheads (Rent, Power, Admin Salary)</span>
              <span className="font-semibold">₹{pnl.indirectExpensesCost.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between text-emerald-700">
              <span>Less: Purchase Debit Note Recoveries</span>
              <span>-₹{pnl.debitNotesRecovery.toLocaleString('en-IN')}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-gray-100 font-bold text-gray-900">
              <span>Net Profit / (Loss)</span>
              <span className={pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                ₹{pnl.netProfit.toLocaleString('en-IN')} ({pnl.netMarginPct}%)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Unified Day Book Table */}
      <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-gray-900">Unified Accounting Day Book ({filteredVouchers.length})</h2>
            <p className="text-xs text-gray-500">Auto-posted entries from Invoices, Expenses, PO Payments, Payroll &amp; Marketplaces.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-[#CFE0D5] bg-[#F0F7F2] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setSortMode('latest')}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  sortMode === 'latest' ? 'bg-[#14532D] text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Latest Entry
              </button>
              <button
                type="button"
                onClick={() => setSortMode('doc_date')}
                className={`px-2 py-1 rounded-md transition cursor-pointer ${
                  sortMode === 'doc_date' ? 'bg-[#14532D] text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Voucher Date
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search voucher, party, UTR..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-200 w-52 focus:outline-none focus:border-[#14532D]"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-gray-200 bg-white"
            >
              <option value="all">All Voucher Types</option>
              <option value="sales">Sales</option>
              <option value="receipt">Receipt</option>
              <option value="purchase">Purchase</option>
              <option value="payment">Payment</option>
              <option value="expense">Expense</option>
              <option value="payroll">Payroll</option>
              <option value="contra">Contra</option>
              <option value="journal">Journal</option>
              <option value="credit_note">Credit Note</option>
              <option value="debit_note">Debit Note</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#F8FBF9] text-gray-500 text-[11px] font-bold uppercase border-b border-gray-100">
              <tr>
                <th className="px-4 py-3">Voucher #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Party / Particular</th>
                <th className="px-4 py-3">Account &amp; Mode</th>
                <th className="px-4 py-3 text-right">Amount (₹)</th>
                <th className="px-4 py-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredVouchers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500 text-xs">
                    No accounting vouchers logged for this period yet. Record any Expense, Invoice, Payment, or Manual Journal entry to populate Day Book automatically.
                  </td>
                </tr>
              ) : (
                filteredVouchers.map((v) => {
                  const isInflow = v.voucher_type === 'receipt' || v.voucher_type === 'sales';
                  return (
                    <tr key={v.id} className="hover:bg-[#F8FBF9]/70">
                      <td className="px-4 py-3 font-mono text-xs font-bold text-[#14532D]">
                        {v.voucher_no}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{v.voucher_date}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            isInflow
                              ? 'bg-emerald-50 text-emerald-700'
                              : v.voucher_type === 'contra' || v.voucher_type === 'journal'
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {v.voucher_type.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-gray-900">{v.party_name || 'Internal'}</div>
                        <div className="text-[11px] text-gray-500 truncate max-w-xs">{v.notes || v.utr_ref || ''}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600">
                        <div>{v.account?.name || 'Ledger'}</div>
                        <div className="text-[11px] uppercase text-gray-400">
                          {v.payment_mode} {v.utr_ref ? `· ${v.utr_ref}` : ''}
                        </div>
                      </td>
                      <td className={`px-4 py-3 text-right font-bold ${isInflow ? 'text-emerald-700' : 'text-gray-900'}`}>
                        {isInflow ? '+' : ''}₹{Number(v.total_amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => handleDeleteVoucher(v.id, v.voucher_no)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          title="Delete voucher"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Journal / Manual Voucher Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-gray-200 space-y-4 my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-bold text-gray-900">Record Accounting Voucher</h3>
              <button onClick={() => setModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <ErpOcrScanner
              documentType="accounting_voucher"
              compact
              title="AI Voucher / Bill / Bank Advice OCR"
              description="Upload voucher slip, bill or bank advice PDF/Photo to auto-fill details."
              onExtracted={(ext) => {
                setForm((prev) => ({
                  ...prev,
                  voucher_type: ['journal', 'receipt', 'payment', 'expense'].includes(ext.voucher_type)
                    ? ext.voucher_type
                    : prev.voucher_type,
                  voucher_date: ext.voucher_date || ext.date || prev.voucher_date,
                  party_name: ext.party_name || ext.vendor || prev.party_name,
                  total_amount: ext.total_amount || ext.amount ? String(ext.total_amount || ext.amount) : prev.total_amount,
                  gst_amount: ext.gst_amount !== undefined ? String(ext.gst_amount) : prev.gst_amount,
                  tds_amount: ext.tds_amount !== undefined ? String(ext.tds_amount) : prev.tds_amount,
                  payment_mode: ['bank_transfer', 'cash', 'upi', 'cheque', 'adjustment'].includes(ext.payment_mode)
                    ? ext.payment_mode
                    : prev.payment_mode,
                  utr_ref: ext.utr_ref || ext.bill_no || prev.utr_ref,
                  notes: ext.notes || prev.notes,
                }));
              }}
            />

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleCreateVoucher} className="space-y-3.5 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Voucher Type</label>
                  <select
                    value={form.voucher_type}
                    onChange={(e) => setForm({ ...form, voucher_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm"
                  >
                    <option value="journal">Journal Adjustment</option>
                    <option value="receipt">Cash/Bank Receipt</option>
                    <option value="payment">Cash/Bank Payment</option>
                    <option value="expense">Expense Voucher</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={form.voucher_date}
                    onChange={(e) => setForm({ ...form, voucher_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Financial Account</label>
                  <select
                    value={form.account_id}
                    onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm"
                  >
                    <option value="">Auto Select by Mode</option>
                    {(data.accounts || []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} (₹{Number(a.current_balance || 0).toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Payment Mode</label>
                  <select
                    value={form.payment_mode}
                    onChange={(e) => setForm({ ...form, payment_mode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm"
                  >
                    <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
                    <option value="cash">Cash (Galla)</option>
                    <option value="upi">UPI</option>
                    <option value="cheque">Cheque</option>
                    <option value="adjustment">Non-Cash Adjustment</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Party / Head *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Owner Capital / Freight Adjustment"
                    value={form.party_name}
                    onChange={(e) => setForm({ ...form, party_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min="1"
                    placeholder="0.00"
                    value={form.total_amount}
                    onChange={(e) => setForm({ ...form, total_amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">GST (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.gst_amount}
                    onChange={(e) => setForm({ ...form, gst_amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">TDS (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.tds_amount}
                    onChange={(e) => setForm({ ...form, tds_amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">UTR / Ref</label>
                  <input
                    type="text"
                    placeholder="UTR123..."
                    value={form.utr_ref}
                    onChange={(e) => setForm({ ...form, utr_ref: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Narration / Notes</label>
                <input
                  type="text"
                  placeholder="Voucher remarks..."
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-gray-100 text-gray-700 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Save Voucher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PartyListImportModal
        open={partyImportOpen}
        onClose={() => setPartyImportOpen(false)}
      />

      <DayBookImportModal
        open={dayBookImportOpen}
        onClose={() => setDayBookImportOpen(false)}
        onImported={() => fetchRange(range)}
      />

      <OldAccountsImportModal
        open={oldAccountsOpen}
        onClose={() => setOldAccountsOpen(false)}
        onImported={() => fetchRange(range)}
      />
    </div>
  );
}
