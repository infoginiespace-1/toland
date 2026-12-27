'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  FileSpreadsheet,
  Users,
  FileWarning,
  Plus,
  RefreshCw,
  X,
  Loader2,
  IndianRupee,
  Search,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { AccountingMigrationBanner } from '@/components/admin/erp/accounting-migration-banner';
import { ErpOcrScanner } from '@/components/admin/erp/erp-ocr-scanner';

interface PayablesManagerProps {
  initialData: {
    migrationMissing?: boolean;
    suppliers: any[];
    purchaseOrders: any[];
    supplierLedger: any[];
    karigars: any[];
    karigarAdvances: any[];
    creditDebitNotes: any[];
    accounts: any[];
    b2bInvoices: any[];
  };
}

export function PayablesManager({ initialData }: PayablesManagerProps) {
  const searchParams = useSearchParams();
  const urlTab = searchParams?.get('tab');
  const [data, setData] = useState(initialData);
  const [activeTab, setActiveTab] = useState<'suppliers' | 'purchase_invoices' | 'advances' | 'notes'>(
    urlTab === 'purchase_invoices' ? 'purchase_invoices' : 'suppliers'
  );
  useEffect(() => {
    if (urlTab === 'purchase_invoices' || urlTab === 'suppliers' || urlTab === 'advances' || urlTab === 'notes') {
      setActiveTab(urlTab);
    }
  }, [urlTab]);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const [supModal, setSupModal] = useState(false);
  const [advModal, setAdvModal] = useState(false);
  const [noteModal, setNoteModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [supForm, setSupForm] = useState({
    supplier_id: '',
    supplier_name: '',
    doc_type: 'payment',
    po_id: '',
    amount: '',
    entry_date: new Date().toISOString().split('T')[0],
    payment_mode: 'bank_transfer',
    account_id: '',
    utr_ref: '',
    notes: '',
  });

  const [advForm, setAdvForm] = useState({
    karigar_id: '',
    entry_type: 'advance_given',
    amount: '',
    entry_date: new Date().toISOString().split('T')[0],
    payment_mode: 'cash',
    account_id: '',
    notes: '',
  });

  const [noteForm, setNoteForm] = useState({
    note_type: 'credit_note',
    party_type: 'customer',
    party_name: '',
    party_gstin: '',
    party_state: 'Bihar',
    ref_doc_no: '',
    note_date: new Date().toISOString().split('T')[0],
    reason: 'Defective / Size Return',
    taxable_value: '',
    gst_rate: '5',
  });

  const refreshData = async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/admin/erp/payables');
      const json = await res.json();
      if (json.success) setData(json);
    } catch (e) {
      console.error(e);
    } finally {
      setRefreshing(false);
    }
  };

  const handlePost = async (payload: any, close: () => void) => {
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/erp/payables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Failed to save entry');
      close();
      await refreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error processing request');
    } finally {
      setSubmitting(false);
    }
  };

  // Aggregate Vendor Balances (from POs + Supplier Ledger)
  const supplierBalances = useMemo(() => {
    const map: Record<string, { id: string; name: string; gstin: string; poTotal: number; poPaid: number; pending: number }> = {};
    for (const s of data.suppliers || []) {
      map[s.id] = { id: s.id, name: s.name, gstin: s.gst_number || '', poTotal: 0, poPaid: 0, pending: 0 };
    }
    for (const po of data.purchaseOrders || []) {
      if (po.status === 'cancelled' || !po.supplier_id) continue;
      if (!map[po.supplier_id]) {
        map[po.supplier_id] = { id: po.supplier_id, name: 'Supplier', gstin: '', poTotal: 0, poPaid: 0, pending: 0 };
      }
      map[po.supplier_id].poTotal += Number(po.total_amount) || 0;
      map[po.supplier_id].poPaid += Number(po.paid_amount) || 0;
    }
    for (const row of Object.values(map)) {
      row.pending = Math.max(0, Math.round((row.poTotal - row.poPaid) * 100) / 100);
    }
    return Object.values(map).sort((a, b) => b.pending - a.pending);
  }, [data.suppliers, data.purchaseOrders]);

  // Aggregate Karigar Running Advance Balance
  const karigarAdvanceBalances = useMemo(() => {
    const map: Record<string, { id: string; name: string; department: string; given: number; recovered: number; balance: number }> = {};
    for (const k of data.karigars || []) {
      map[k.id] = { id: k.id, name: k.name, department: k.department || 'stitching', given: 0, recovered: 0, balance: 0 };
    }
    for (const adv of data.karigarAdvances || []) {
      if (!adv.karigar_id) continue;
      if (!map[adv.karigar_id]) {
        map[adv.karigar_id] = {
          id: adv.karigar_id,
          name: adv.karigar?.name || 'Karigar',
          department: adv.karigar?.department || '',
          given: 0,
          recovered: 0,
          balance: 0,
        };
      }
      if (adv.entry_type === 'advance_given') map[adv.karigar_id].given += Number(adv.amount) || 0;
      else map[adv.karigar_id].recovered += Number(adv.amount) || 0;
    }
    for (const r of Object.values(map)) {
      r.balance = Math.max(0, Math.round((r.given - r.recovered) * 100) / 100);
    }
    return Object.values(map).sort((a, b) => b.balance - a.balance);
  }, [data.karigars, data.karigarAdvances]);

  const totalSupplierPayable = supplierBalances.reduce((s, r) => s + r.pending, 0);
  const totalKarigarAdvance = karigarAdvanceBalances.reduce((s, r) => s + r.balance, 0);
  const totalCreditNotes = (data.creditDebitNotes || [])
    .filter((n) => n.note_type === 'credit_note')
    .reduce((s, n) => s + Number(n.grand_total || 0), 0);
  const totalDebitNotes = (data.creditDebitNotes || [])
    .filter((n) => n.note_type === 'debit_note')
    .reduce((s, n) => s + Number(n.grand_total || 0), 0);

  return (
    <div className="space-y-6">
      <AccountingMigrationBanner visible={data.migrationMissing} />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#CFE0D5] shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-xs font-bold text-[#14532D] uppercase tracking-wider">
            <FileSpreadsheet className="w-4 h-4" />
            <span>Accounts Payable, Karigar Advances &amp; Return Adjustments</span>
          </div>
          <h1 className="text-2xl font-black text-gray-900 mt-1">
            Payables, Karigar Advances &amp; Credit/Debit Notes
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Track Fabric Mill dues, Karigar running advance khata, and GST-compliant Credit/Debit Notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={refreshData}
            disabled={refreshing}
            className="p-2.5 rounded-xl border border-[#CFE0D5] bg-white text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          {activeTab === 'advances' ? (
            <ModuleExportBar
              moduleTitle="Karigar Advances Khata"
              filePrefix="TOLAND-Karigar-Advances"
              columns={[
                { header: 'Karigar', key: 'name' },
                { header: 'Department', key: 'department' },
                { header: 'Given (INR)', key: 'given' },
                { header: 'Recovered (INR)', key: 'recovered' },
                { header: 'Advance Balance (INR)', key: 'balance' },
              ]}
              rows={karigarAdvanceBalances.filter(
                (k: any) =>
                  !searchTerm.trim() ||
                  `${k.name} ${k.department}`.toLowerCase().includes(searchTerm.toLowerCase())
              )}
            />
          ) : activeTab === 'notes' ? (
            <ModuleExportBar
              moduleTitle="Credit & Debit Notes"
              filePrefix="TOLAND-Credit-Debit-Notes"
              columns={[
                { header: 'Note #', key: 'note_no' },
                { header: 'Date', key: 'note_date' },
                { header: 'Type', key: 'note_type' },
                { header: 'Party', key: 'party_name' },
                { header: 'GST (INR)', key: 'gst_amount' },
                { header: 'Total (INR)', key: 'total_amount' },
                { header: 'Reason', key: 'reason' },
              ]}
              rows={(data.creditDebitNotes || []).filter(
                (n: any) =>
                  !searchTerm.trim() ||
                  `${n.note_no} ${n.party_name} ${n.note_type} ${n.reason || ''}`
                    .toLowerCase()
                    .includes(searchTerm.toLowerCase())
              )}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="Payables & Advances Khata"
              filePrefix="TOLAND-Payables-Advances"
              columns={[
                { header: 'Supplier', key: 'name' },
                { header: 'GSTIN', key: 'gstin' },
                { header: 'PO Billed (INR)', key: 'poTotal' },
                { header: 'Paid (INR)', key: 'poPaid' },
                { header: 'Pending Payable (INR)', key: 'pending' },
              ]}
              rows={supplierBalances.filter(
                (s) =>
                  !searchTerm.trim() ||
                  `${s.name} ${s.gstin || ''}`.toLowerCase().includes(searchTerm.toLowerCase())
              )}
            />
          )}
          <button
            onClick={() => setSupModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90"
          >
            <Plus className="w-4 h-4" />
            Supplier Entry
          </button>
          <button
            onClick={() => setAdvModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2] text-[#14532D] text-xs font-bold hover:bg-[#E3EFE7]"
          >
            <Plus className="w-4 h-4" />
            Karigar Advance
          </button>
          <button
            onClick={() => setNoteModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#CFE0D5] bg-white text-[#14532D] text-xs font-bold hover:bg-[#F0F7F2]"
          >
            <Plus className="w-4 h-4" />
            Credit / Debit Note
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <span className="text-xs font-bold uppercase text-gray-500">Supplier Payable Due</span>
          <p className="text-2xl font-black text-rose-700 mt-2">
            ₹{totalSupplierPayable.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500">Across {supplierBalances.filter((s) => s.pending > 0).length} vendors</span>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <span className="text-xs font-bold uppercase text-gray-500">Karigar Advance Outstanding</span>
          <p className="text-2xl font-black text-amber-700 mt-2">
            ₹{totalKarigarAdvance.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500">Recoverable from piece wages</span>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <span className="text-xs font-bold uppercase text-gray-500">Credit Notes Issued (Sales Ret)</span>
          <p className="text-2xl font-black text-blue-700 mt-2">
            ₹{totalCreditNotes.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500">Reduces Output GST &amp; Buyer Khata</span>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm">
          <span className="text-xs font-bold uppercase text-gray-500">Debit Notes (Purchase Ret)</span>
          <p className="text-2xl font-black text-emerald-700 mt-2">
            ₹{totalDebitNotes.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-gray-500">Defective fabric / supplier claims</span>
        </div>
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-2">
        <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setActiveTab('suppliers')}
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px flex items-center gap-1.5 ${
            activeTab === 'suppliers' ? 'border-[#14532D] text-[#14532D]' : 'border-transparent text-gray-500'
          }`}
        >
          <IndianRupee className="w-4 h-4" />
          Supplier Khata ({supplierBalances.length})
        </button>
        <button
          onClick={() => setActiveTab('purchase_invoices')}
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px flex items-center gap-1.5 ${
            activeTab === 'purchase_invoices' ? 'border-[#14532D] text-[#14532D]' : 'border-transparent text-gray-500'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          Purchase Invoices ({(data.purchaseOrders || []).length})
        </button>
        <button
          onClick={() => setActiveTab('advances')}
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px flex items-center gap-1.5 ${
            activeTab === 'advances' ? 'border-[#14532D] text-[#14532D]' : 'border-transparent text-gray-500'
          }`}
        >
          <Users className="w-4 h-4" />
          Karigar Advances ({karigarAdvanceBalances.length})
        </button>
        <button
          onClick={() => setActiveTab('notes')}
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px flex items-center gap-1.5 ${
            activeTab === 'notes' ? 'border-[#14532D] text-[#14532D]' : 'border-transparent text-gray-500'
          }`}
        >
          <FileWarning className="w-4 h-4" />
          Credit &amp; Debit Notes ({(data.creditDebitNotes || []).length})
        </button>
        </div>
        <div className="relative min-w-[200px] max-w-xs flex-1">
          <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search supplier, karigar, doc #..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-[#CFE0D5] bg-white"
          />
        </div>
      </div>

      {activeTab === 'purchase_invoices' && (() => {
        const supplierById = new Map<string, any>();
        for (const s of data.suppliers || []) supplierById.set(s.id, s);
        const filteredPos = (data.purchaseOrders || []).filter((po: any) => {
          if (!searchTerm.trim()) return true;
          const sup = supplierById.get(po.supplier_id);
          const hay = `${po.po_no || ''} ${po.supplier_invoice_no || ''} ${sup?.name || ''} ${sup?.gst_number || ''}`.toLowerCase();
          return hay.includes(searchTerm.toLowerCase());
        });
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F0F7F2] px-4 py-3 rounded-2xl border border-[#CFE0D5] text-xs">
              <span className="font-bold text-[#14532D]">
                Purchase Invoices &amp; Supplier GST Bills ({filteredPos.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setSupForm((prev) => ({ ...prev, doc_type: 'purchase_bill' }));
                  setSupModal(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-[#14532D] text-white font-bold hover:bg-[#14532D]/90"
              >
                + Record Purchase Bill
              </button>
            </div>
            <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#F8FBF9] text-gray-500 text-[11px] font-bold uppercase border-b border-gray-100">
                  <tr>
                    <th className="px-4 py-3">Bill / Inv #</th>
                    <th className="px-4 py-3">PO #</th>
                    <th className="px-4 py-3">Supplier &amp; GSTIN</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3 text-right">Taxable (₹)</th>
                    <th className="px-4 py-3 text-right">GST (₹)</th>
                    <th className="px-4 py-3 text-right">Total (₹)</th>
                    <th className="px-4 py-3 text-right">Balance Due</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredPos.length > 0 ? (
                    filteredPos.map((po: any) => {
                      const sup = supplierById.get(po.supplier_id);
                      const total = Number(po.total_amount || 0);
                      const gst = Number(po.gst_amount || 0);
                      const paid = Number(po.paid_amount || 0);
                      const bal = Math.max(0, total - paid);
                      return (
                        <tr key={po.id} className="hover:bg-[#F8FBF9]">
                          <td className="px-4 py-3 font-mono font-bold text-[#14532D]">
                            {po.supplier_invoice_no || 'Pending Bill #'}
                          </td>
                          <td className="px-4 py-3 font-mono text-gray-700">{po.po_no}</td>
                          <td className="px-4 py-3">
                            <span className="font-bold text-gray-900 block">{sup?.name || 'Supplier'}</span>
                            <span className="text-[11px] font-mono text-gray-500">{sup?.gst_number || 'No GSTIN'}</span>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-gray-600">
                            {String(po.created_at || '').slice(0, 10)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono">
                            ₹{Math.max(0, total - gst).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-blue-700">
                            ₹{gst.toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold">
                            ₹{total.toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-rose-700">
                            ₹{bal.toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                po.payment_status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : po.payment_status === 'partial'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {po.payment_status || 'unpaid'}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                        No purchase invoices found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[#F8FBF9] text-gray-500 text-[11px] font-bold uppercase border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3">Supplier / Mill</th>
                  <th className="px-4 py-3">GSTIN</th>
                  <th className="px-4 py-3 text-right">PO Billed (₹)</th>
                  <th className="px-4 py-3 text-right">Paid (₹)</th>
                  <th className="px-4 py-3 text-right">Pending Payable (₹)</th>
                  <th className="px-4 py-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {supplierBalances
                  .filter((s) => !searchTerm.trim() || `${s.name} ${s.gstin || ''}`.toLowerCase().includes(searchTerm.toLowerCase()))
                  .map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8FBF9]/70">
                    <td className="px-4 py-3 font-bold text-gray-900">{s.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">{s.gstin || '-'}</td>
                    <td className="px-4 py-3 text-right">₹{s.poTotal.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">₹{s.poPaid.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-bold text-rose-700">
                      ₹{s.pending.toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => {
                          setSupForm((f) => ({
                            ...f,
                            supplier_id: s.id,
                            supplier_name: s.name,
                            doc_type: 'payment',
                            amount: s.pending > 0 ? String(s.pending) : '',
                          }));
                          setSupModal(true);
                        }}
                        className="px-3 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold"
                      >
                        Pay / Entry
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
            <div className="px-4 py-3 border-b border-gray-100 font-bold text-xs uppercase text-gray-500">
              Recent Supplier Ledger Transactions
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FBF9] text-gray-500 uppercase border-b border-gray-100">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Supplier</th>
                  <th className="px-4 py-2.5">Type &amp; Doc #</th>
                  <th className="px-4 py-2.5 text-right">Bill (Cr)</th>
                  <th className="px-4 py-2.5 text-right">Paid/DN (Dr)</th>
                  <th className="px-4 py-2.5 text-right">Running Bal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(data.supplierLedger || [])
                  .filter((row) => !searchTerm.trim() || `${row.supplier_name} ${row.doc_no} ${row.doc_type}`.toLowerCase().includes(searchTerm.toLowerCase()))
                  .map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-2.5">{row.entry_date}</td>
                    <td className="px-4 py-2.5 font-semibold">{row.supplier_name}</td>
                    <td className="px-4 py-2.5 uppercase font-mono">{row.doc_type} · {row.doc_no}</td>
                    <td className="px-4 py-2.5 text-right text-rose-700">
                      {Number(row.credit_amount) > 0 ? `₹${Number(row.credit_amount).toLocaleString('en-IN')}` : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-right text-emerald-700">
                      {Number(row.debit_amount) > 0 ? `₹${Number(row.debit_amount).toLocaleString('en-IN')}` : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold">
                      ₹{Number(row.balance || 0).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'advances' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[#F8FBF9] text-gray-500 text-[11px] font-bold uppercase border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3">Karigar Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3 text-right">Total Advance Given (₹)</th>
                  <th className="px-4 py-3 text-right">Deducted / Refunded (₹)</th>
                  <th className="px-4 py-3 text-right">Net Advance Balance (₹)</th>
                  <th className="px-4 py-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {karigarAdvanceBalances
                  .filter((k) => !searchTerm.trim() || `${k.name} ${k.department}`.toLowerCase().includes(searchTerm.toLowerCase()))
                  .map((k) => (
                  <tr key={k.id}>
                    <td className="px-4 py-3 font-bold text-gray-900">{k.name}</td>
                    <td className="px-4 py-3 capitalize text-gray-600">{k.department}</td>
                    <td className="px-4 py-3 text-right">₹{k.given.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right text-emerald-700">₹{k.recovered.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-bold text-amber-700">₹{k.balance.toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => {
                          setAdvForm((f) => ({ ...f, karigar_id: k.id }));
                          setAdvModal(true);
                        }}
                        className="px-3 py-1 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-[11px] font-bold transition"
                      >
                        Give / Recover
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'notes' && (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#F8FBF9] text-gray-500 text-[11px] font-bold uppercase border-b border-gray-100">
              <tr>
                <th className="px-4 py-3">Note #</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Party &amp; Reason</th>
                <th className="px-4 py-3 text-right">Taxable (₹)</th>
                <th className="px-4 py-3 text-right">GST (₹)</th>
                <th className="px-4 py-3 text-right">Grand Total (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(data.creditDebitNotes || []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500 text-xs">
                    No Credit Notes or Debit Notes issued yet.
                  </td>
                </tr>
              ) : (
                (data.creditDebitNotes || []).map((n) => (
                  <tr key={n.id}>
                    <td className="px-4 py-3 font-mono font-bold text-[#14532D]">{n.note_no}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                          n.note_type === 'credit_note'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {n.note_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3">{n.note_date}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-gray-900">{n.party_name}</div>
                      <div className="text-[11px] text-gray-500">{n.reason} {n.ref_doc_no ? `· Ref: ${n.ref_doc_no}` : ''}</div>
                    </td>
                    <td className="px-4 py-3 text-right">₹{Number(n.taxable_value || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right">₹{Number(n.total_tax || 0).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right font-bold">₹{Number(n.grand_total || 0).toLocaleString('en-IN')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Supplier Payment / Bill Modal */}
      {supModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold">Supplier Khata Entry</h3>
              <button onClick={() => setSupModal(false)}><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <ErpOcrScanner
              documentType="supplier_bill_or_payment"
              compact
              title="AI Mill Bill / NEFT Slip OCR"
              description="Upload supplier bill or payment receipt — auto-fills vendor, amount & UTR."
              onExtracted={(ext) => {
                const rawName = String(ext.supplier_name || ext.vendor || '').toLowerCase();
                const matchedSup = (data.suppliers || []).find(
                  (s) =>
                    rawName &&
                    (s.name.toLowerCase().includes(rawName) || rawName.includes(s.name.toLowerCase()))
                );
                setSupForm((prev) => ({
                  ...prev,
                  supplier_id: matchedSup?.id || prev.supplier_id,
                  supplier_name: matchedSup?.name || ext.supplier_name || prev.supplier_name,
                  doc_type: ext.doc_type === 'purchase_bill' ? 'purchase_bill' : 'payment',
                  amount: ext.amount || ext.total_amount ? String(ext.amount || ext.total_amount) : prev.amount,
                  entry_date: ext.entry_date || ext.invoice_date || prev.entry_date,
                  utr_ref: ext.utr_ref || ext.doc_no || ext.supplier_invoice_no || prev.utr_ref,
                  notes: ext.notes || prev.notes,
                }));
              }}
            />
            {errorMsg && <div className="p-2 rounded-lg bg-rose-50 text-rose-700 text-xs">{errorMsg}</div>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePost({ action: 'supplier_entry', ...supForm, amount: Number(supForm.amount) }, () => setSupModal(false));
              }}
              className="space-y-3 text-sm"
            >
              <select
                required
                value={supForm.supplier_id}
                onChange={(e) => {
                  const sup = (data.suppliers || []).find((s) => s.id === e.target.value);
                  setSupForm({ ...supForm, supplier_id: e.target.value, supplier_name: sup?.name || '' });
                }}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
              >
                <option value="">Select Supplier *</option>
                {(data.suppliers || []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={supForm.doc_type}
                  onChange={(e) => setSupForm({ ...supForm, doc_type: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 bg-white"
                >
                  <option value="payment">Payment Paid (Dr)</option>
                  <option value="purchase_bill">Purchase Bill (Cr)</option>
                </select>
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="Amount ₹ *"
                  value={supForm.amount}
                  onChange={(e) => setSupForm({ ...supForm, amount: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={supForm.account_id}
                  onChange={(e) => setSupForm({ ...supForm, account_id: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                >
                  <option value="">Pay From Account</option>
                  {(data.accounts || []).map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
                <input
                  type="text"
                  placeholder="UTR / Bill #"
                  value={supForm.utr_ref}
                  onChange={(e) => setSupForm({ ...supForm, utr_ref: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSupModal(false)} className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Karigar Advance Modal */}
      {advModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold">Karigar Advance Khata</h3>
              <button onClick={() => setAdvModal(false)}><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <ErpOcrScanner
              documentType="bank_receipt_voucher"
              compact
              title="AI Advance / UPI Slip OCR"
              description="Upload UPI or handwritten advance slip to auto-fill karigar & amount."
              onExtracted={(ext) => {
                const rawName = String(ext.party_name || ext.vendor || '').toLowerCase();
                const matchedKar = (data.karigars || []).find(
                  (k) =>
                    rawName &&
                    (k.name.toLowerCase().includes(rawName) || rawName.includes(k.name.toLowerCase()))
                );
                setAdvForm((prev) => ({
                  ...prev,
                  karigar_id: matchedKar?.id || prev.karigar_id,
                  amount: ext.amount || ext.total_amount ? String(ext.amount || ext.total_amount) : prev.amount,
                  entry_date: ext.date || prev.entry_date,
                  payment_mode: ['cash', 'upi', 'bank_transfer'].includes(ext.payment_mode)
                    ? ext.payment_mode
                    : prev.payment_mode,
                  notes: ext.notes || prev.notes,
                }));
              }}
            />
            {errorMsg && <div className="p-2 rounded-lg bg-rose-50 text-rose-700 text-xs">{errorMsg}</div>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePost({ action: 'karigar_advance', ...advForm, amount: Number(advForm.amount) }, () => setAdvModal(false));
              }}
              className="space-y-3 text-sm"
            >
              <select
                required
                value={advForm.karigar_id}
                onChange={(e) => setAdvForm({ ...advForm, karigar_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
              >
                <option value="">Select Karigar *</option>
                {(data.karigars || []).map((k) => (
                  <option key={k.id} value={k.id}>{k.name} ({k.department})</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={advForm.entry_type}
                  onChange={(e) => setAdvForm({ ...advForm, entry_type: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 bg-white"
                >
                  <option value="advance_given">Give Advance (Out)</option>
                  <option value="cash_refund">Cash Refunded (In)</option>
                </select>
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="Amount ₹ *"
                  value={advForm.amount}
                  onChange={(e) => setAdvForm({ ...advForm, amount: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 font-bold"
                />
              </div>
              <input
                type="text"
                placeholder="Notes (e.g. Hafta kharcha advance)"
                value={advForm.notes}
                onChange={(e) => setAdvForm({ ...advForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAdvModal(false)} className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold">
                  Save Advance
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Credit / Debit Note Modal */}
      {noteModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold">Issue GST Credit / Debit Note</h3>
              <button onClick={() => setNoteModal(false)}><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <ErpOcrScanner
              documentType="credit_debit_note"
              compact
              title="AI Return Challan / Note OCR"
              description="Upload goods return slip or debit/credit note PDF/Photo to auto-fill."
              onExtracted={(ext) => {
                const nextType = ext.note_type === 'debit_note' ? 'debit_note' : 'credit_note';
                setNoteForm((prev) => ({
                  ...prev,
                  note_type: nextType,
                  party_type: nextType === 'credit_note' ? 'customer' : 'supplier',
                  party_name: ext.party_name || ext.supplier_name || prev.party_name,
                  party_gstin: ext.party_gstin ? String(ext.party_gstin).toUpperCase() : prev.party_gstin,
                  party_state: ext.party_state || prev.party_state,
                  ref_doc_no: ext.ref_doc_no || ext.supplier_invoice_no || prev.ref_doc_no,
                  note_date: ext.note_date || prev.note_date,
                  reason: ext.reason || prev.reason,
                  taxable_value:
                    ext.taxable_value || ext.total_amount
                      ? String(ext.taxable_value || ext.total_amount)
                      : prev.taxable_value,
                  gst_rate: ext.gst_rate !== undefined ? String(ext.gst_rate) : prev.gst_rate,
                }));
              }}
            />
            {errorMsg && <div className="p-2 rounded-lg bg-rose-50 text-rose-700 text-xs">{errorMsg}</div>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handlePost(
                  {
                    action: 'create_note',
                    ...noteForm,
                    taxable_value: Number(noteForm.taxable_value),
                    gst_rate: Number(noteForm.gst_rate),
                  },
                  () => setNoteModal(false)
                );
              }}
              className="space-y-3 text-sm"
            >
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={noteForm.note_type}
                  onChange={(e) =>
                    setNoteForm({
                      ...noteForm,
                      note_type: e.target.value,
                      party_type: e.target.value === 'credit_note' ? 'customer' : 'supplier',
                    })
                  }
                  className="px-3 py-2 rounded-xl border border-gray-200 bg-white font-semibold"
                >
                  <option value="credit_note">Credit Note (Sales Return)</option>
                  <option value="debit_note">Debit Note (Purchase Return)</option>
                </select>
                <input
                  type="date"
                  value={noteForm.note_date}
                  onChange={(e) => setNoteForm({ ...noteForm, note_date: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Party / Buyer / Supplier Name *"
                value={noteForm.party_name}
                onChange={(e) => setNoteForm({ ...noteForm, party_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Party State (e.g. Bihar)"
                  value={noteForm.party_state}
                  onChange={(e) => setNoteForm({ ...noteForm, party_state: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200"
                />
                <input
                  type="text"
                  placeholder="Ref Invoice / PO #"
                  value={noteForm.ref_doc_no}
                  onChange={(e) => setNoteForm({ ...noteForm, ref_doc_no: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="Taxable Value ₹ *"
                  value={noteForm.taxable_value}
                  onChange={(e) => setNoteForm({ ...noteForm, taxable_value: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 font-bold"
                />
                <select
                  value={noteForm.gst_rate}
                  onChange={(e) => setNoteForm({ ...noteForm, gst_rate: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 bg-white"
                >
                  <option value="5">5% GST</option>
                  <option value="12">12% GST</option>
                  <option value="18">18% GST</option>
                  <option value="0">0% GST</option>
                </select>
              </div>
              <input
                type="text"
                required
                placeholder="Reason (e.g. Short size / Defective lot) *"
                value={noteForm.reason}
                onChange={(e) => setNoteForm({ ...noteForm, reason: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setNoteModal(false)} className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-bold">
                  Issue Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
