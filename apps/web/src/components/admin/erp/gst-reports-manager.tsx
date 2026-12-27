'use client';

import React, { useState } from 'react';
import {
  FileCheck2,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  Calculator,
  ShieldAlert,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { AccountingMigrationBanner } from '@/components/admin/erp/accounting-migration-banner';
import type { GstComplianceSummary } from '@/lib/accounting';

interface GstReportsProps {
  initialData: {
    migrationMissing?: boolean;
    summary: GstComplianceSummary;
    b2bInvoices: any[];
    b2cStateSummary: Array<{ state: string; orders: number; taxable: number; tax: number }>;
    itcPurchaseOrders: any[];
    itcExpenses: any[];
    marketplaceSettlements: any[];
    creditDebitNotes: any[];
  };
}

export function GstReportsManager({ initialData }: GstReportsProps) {
  const [data, setData] = useState(initialData);
  const [activeTab, setActiveTab] = useState<'gstr1' | 'itc' | 'tds'>('gstr1');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const fetchFiltered = async () => {
    setRefreshing(true);
    try {
      const qs = new URLSearchParams();
      if (startDate) qs.set('start_date', startDate);
      if (endDate) qs.set('end_date', endDate);
      const res = await fetch(`/api/admin/erp/gst-reports?${qs.toString()}`);
      const json = await res.json();
      if (json.success) setData(json);
    } catch (e) {
      console.error(e);
    } finally {
      setRefreshing(false);
    }
  };

  const { summary } = data;

  return (
    <div className="space-y-6">
      <AccountingMigrationBanner visible={data.migrationMissing} />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#CFE0D5] shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#14532D] uppercase tracking-wider">
            <FileCheck2 className="w-4 h-4" />
            <span>Indian GST Filing &amp; Input Tax Credit (CA Ready)</span>
          </div>
          <h1 className="text-2xl font-black text-gray-900 mt-1">
            GST Reports (GSTR-1, ITC, GSTR-3B &amp; TDS/TCS)
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Output GST across B2B, D2C &amp; Marketplaces minus Input Tax Credit from POs, Factory Bills &amp; Seller Fees.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="px-2.5 py-2 text-xs rounded-xl border border-[#CFE0D5] bg-white"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="px-2.5 py-2 text-xs rounded-xl border border-[#CFE0D5] bg-white"
          />
          <button
            onClick={fetchFiltered}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Apply Period
          </button>

          <ModuleExportBar
            moduleTitle="GST Compliance GSTR-1 & ITC"
            filePrefix="TOLAND-GST-Compliance"
            columns={[
              { header: 'Invoice #', key: 'invoice_no' },
              { header: 'Date', key: 'invoice_date' },
              { header: 'Party', key: 'party_name' },
              { header: 'GSTIN', key: 'party_gstin' },
              { header: 'State', key: 'party_state' },
              { header: 'Taxable (INR)', key: 'taxable_value' },
              { header: 'CGST (INR)', key: 'cgst_amount' },
              { header: 'SGST (INR)', key: 'sgst_amount' },
              { header: 'IGST (INR)', key: 'igst_amount' },
              { header: 'Total Tax (INR)', key: 'total_tax' },
              { header: 'Grand Total (INR)', key: 'grand_total' },
            ]}
            rows={data.b2bInvoices || []}
            summaryPairs={[
              { label: 'Total Output GST', value: `₹${summary.totalOutputGst.toLocaleString('en-IN')}` },
              { label: 'Total Input ITC', value: `₹${summary.totalInputItc.toLocaleString('en-IN')}` },
              { label: 'Net GST Payable', value: `₹${summary.netGstPayable.toLocaleString('en-IN')}` },
            ]}
          />
        </div>
      </div>

      {/* GSTR-3B Liability Estimator Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-gray-500">
            <span>Output GST Liability</span>
            <ArrowUpRight className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-black text-rose-700 mt-2">
            ₹{summary.totalOutputGst.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500 mt-1 block">
            B2B ₹{summary.outputB2bTax.toLocaleString('en-IN')} · B2C ₹{(summary.outputB2cD2cTax + summary.outputMktTax).toLocaleString('en-IN')}
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-gray-500">
            <span>Input Tax Credit (ITC)</span>
            <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-emerald-700 mt-2">
            ₹{summary.totalInputItc.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500 mt-1 block">
            PO ₹{summary.inputPoGst.toLocaleString('en-IN')} · Bills ₹{summary.inputExpenseGst.toLocaleString('en-IN')} · Mkt ₹{summary.inputMarketplaceFeeGst.toLocaleString('en-IN')}
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-gray-500">
            <span>Net GSTR-3B Cash Payable</span>
            <Calculator className="w-4 h-4 text-[#14532D]" />
          </div>
          <p className="text-2xl font-black text-[#14532D] mt-2">
            ₹{summary.netGstPayable.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500 mt-1 block">
            {summary.itcCarryForward > 0
              ? `ITC Credit Carry Forward: ₹${summary.itcCarryForward.toLocaleString('en-IN')}`
              : 'After adjusting eligible Input ITC'}
          </span>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between text-xs font-bold uppercase text-gray-500">
            <span>TDS / Marketplace TCS</span>
            <ShieldAlert className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-amber-700 mt-2">
            ₹{(summary.tdsPayable194c + summary.marketplaceTcsCredit).toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500 mt-1 block">
            194C TDS ₹{summary.tdsPayable194c.toLocaleString('en-IN')} · Mkt TCS ₹{summary.marketplaceTcsCredit.toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('gstr1')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
            activeTab === 'gstr1' ? 'border-[#14532D] text-[#14532D]' : 'border-transparent text-gray-500'
          }`}
        >
          GSTR-1 Outward Supplies ({(data.b2bInvoices || []).length} B2B · {(data.b2cStateSummary || []).length} States)
        </button>
        <button
          onClick={() => setActiveTab('itc')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
            activeTab === 'itc' ? 'border-[#14532D] text-[#14532D]' : 'border-transparent text-gray-500'
          }`}
        >
          Input Tax Credit (GSTR-2B Register)
        </button>
        <button
          onClick={() => setActiveTab('tds')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
            activeTab === 'tds' ? 'border-[#14532D] text-[#14532D]' : 'border-transparent text-gray-500'
          }`}
        >
          Credit/Debit Notes &amp; TCS/TDS
        </button>
      </div>

      {activeTab === 'gstr1' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
            <div className="px-4 py-3 border-b border-gray-100 font-bold text-xs uppercase text-gray-500">
              GSTR-1 Table 4 — B2B GSTIN Invoices
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FBF9] text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Buyer GSTIN &amp; Name</th>
                  <th className="px-4 py-3">Place of Supply</th>
                  <th className="px-4 py-3 text-right">Taxable (₹)</th>
                  <th className="px-4 py-3 text-right">CGST</th>
                  <th className="px-4 py-3 text-right">SGST</th>
                  <th className="px-4 py-3 text-right">IGST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(data.b2bInvoices || []).length === 0 ? (
                  <tr><td colSpan={8} className="px-4 py-6 text-center text-gray-500">No B2B invoices in selected period.</td></tr>
                ) : (
                  (data.b2bInvoices || []).map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#14532D]">{inv.invoice_no}</td>
                      <td className="px-4 py-2.5">{inv.invoice_date}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-semibold">{inv.party_name}</div>
                        <div className="font-mono text-[11px] text-gray-500">{inv.party_gstin || 'Unregistered B2B'}</div>
                      </td>
                      <td className="px-4 py-2.5">{inv.party_state}</td>
                      <td className="px-4 py-2.5 text-right">₹{Number(inv.taxable_value || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-right">₹{Number(inv.cgst_amount || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-right">₹{Number(inv.sgst_amount || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-right">₹{Number(inv.igst_amount || 0).toLocaleString('en-IN')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
            <div className="px-4 py-3 border-b border-gray-100 font-bold text-xs uppercase text-gray-500">
              GSTR-1 Table 7 — B2C State-Wise Summary (D2C + Amazon/Flipkart)
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FBF9] text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3">State / Place of Supply</th>
                  <th className="px-4 py-3 text-right">Orders</th>
                  <th className="px-4 py-3 text-right">Taxable Value (₹)</th>
                  <th className="px-4 py-3 text-right">Estimated GST (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(data.b2cStateSummary || []).map((row) => (
                  <tr key={row.state}>
                    <td className="px-4 py-2.5 font-semibold">{row.state}</td>
                    <td className="px-4 py-2.5 text-right">{row.orders}</td>
                    <td className="px-4 py-2.5 text-right">₹{row.taxable.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-[#14532D]">₹{row.tax.toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'itc' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
            <div className="px-4 py-3 border-b border-gray-100 font-bold text-xs uppercase text-gray-500">
              Raw Material POs Input GST
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FBF9] text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="px-4 py-2.5">PO # / Inv</th>
                  <th className="px-4 py-2.5">Supplier</th>
                  <th className="px-4 py-2.5 text-right">Total (₹)</th>
                  <th className="px-4 py-2.5 text-right">Input GST (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(data.itcPurchaseOrders || []).length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-500">No PO GST recorded yet.</td></tr>
                ) : (
                  (data.itcPurchaseOrders || []).map((po) => (
                    <tr key={po.id}>
                      <td className="px-4 py-2.5 font-mono font-bold">{po.po_no}</td>
                      <td className="px-4 py-2.5">{po.supplier?.name || 'Vendor'}</td>
                      <td className="px-4 py-2.5 text-right">₹{Number(po.total_amount || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-700">₹{Number(po.gst_amount || 0).toLocaleString('en-IN')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
            <div className="px-4 py-3 border-b border-gray-100 font-bold text-xs uppercase text-gray-500">
              Factory Expenses ITC Eligible Bills
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FBF9] text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="px-4 py-2.5">Voucher #</th>
                  <th className="px-4 py-2.5">Vendor &amp; GSTIN</th>
                  <th className="px-4 py-2.5 text-right">Bill Amt (₹)</th>
                  <th className="px-4 py-2.5 text-right">ITC GST (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(data.itcExpenses || []).length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-500">No ITC-marked expense bills yet. Enable &quot;Claim Input ITC&quot; in Factory Expenses.</td></tr>
                ) : (
                  (data.itcExpenses || []).map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-2.5 font-mono font-bold">{e.voucher_no}</td>
                      <td className="px-4 py-2.5">
                        <div>{e.payee_vendor || e.title}</div>
                        <div className="font-mono text-[11px] text-gray-500">{e.supplier_gstin || ''}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right">₹{Number(e.amount || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-emerald-700">₹{Number(e.gst_amount || 0).toLocaleString('en-IN')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'tds' && (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
          <div className="px-4 py-3 border-b border-gray-100 font-bold text-xs uppercase text-gray-500">
            Credit / Debit Notes (GSTR-1 Table 9B Adjustments)
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FBF9] text-gray-500 uppercase border-b border-gray-100">
              <tr>
                <th className="px-4 py-2.5">Note #</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Party</th>
                <th className="px-4 py-2.5 text-right">Taxable (₹)</th>
                <th className="px-4 py-2.5 text-right">GST Impact (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(data.creditDebitNotes || []).length === 0 ? (
                <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-500">No Credit/Debit notes in period.</td></tr>
              ) : (
                (data.creditDebitNotes || []).map((n) => (
                  <tr key={n.id}>
                    <td className="px-4 py-2.5 font-mono font-bold">{n.note_no}</td>
                    <td className="px-4 py-2.5 uppercase">{n.note_type}</td>
                    <td className="px-4 py-2.5">{n.party_name}</td>
                    <td className="px-4 py-2.5 text-right">₹{Number(n.taxable_value || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-2.5 text-right font-bold">₹{Number(n.total_tax || 0).toLocaleString('en-IN')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
