'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  FileText,
  Plus,
  Search,
  Filter,
  Download,
  Printer,
  CheckCircle2,
  AlertCircle,
  Building2,
  DollarSign,
  TrendingUp,
  CreditCard,
  X,
  ExternalLink,
  ChevronDown,
  MessageSquare,
  Trash2,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { ErpOcrScanner } from '@/components/admin/erp/erp-ocr-scanner';
import { computeReceivableAging, getApparelGstRate } from '@/lib/accounting';
import { sortByPriorityAndLatest, INVOICE_STATUS_PRIORITY } from '@/lib/admin-sort';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import { ProofDocBadge, ProofDocRef } from '@/components/admin/proof-doc-widgets';

interface InvoiceItem {
  description: string;
  hsn_code: string;
  qty: number;
  rate: number;
  taxable_value: number;
}

interface B2BInvoice {
  id: string;
  invoice_no: string;
  wholesale_order_id?: string;
  party_name: string;
  party_gstin?: string;
  party_state: string;
  hsn_code: string;
  invoice_date: string;
  due_date?: string;
  taxable_value: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_tax: number;
  round_off: number;
  grand_total: number;
  eway_bill_no?: string;
  status: 'unpaid' | 'partial' | 'paid' | 'cancelled';
  items: InvoiceItem[];
  created_at: string;
}

interface PartyLedgerEntry {
  id: string;
  party_name: string;
  party_gstin?: string;
  entry_date: string;
  doc_type: 'invoice' | 'payment' | 'return' | 'debit_note' | 'credit_note';
  doc_no?: string;
  debit_amount: number;
  credit_amount: number;
  balance: number;
  notes?: string;
  created_at: string;
}

interface WholesaleOrder {
  id: string;
  quote_no: string;
  buyer_name: string;
  buyer_phone?: string;
  total_amount: number;
  status: string;
}

interface InvoicesManagerProps {
  initialInvoices: B2BInvoice[];
  initialLedger: PartyLedgerEntry[];
  initialWholesaleOrders: WholesaleOrder[];
  initialTab?: 'invoices' | 'ledger';
}

const INDIAN_STATES = [
  'Bihar',
  'Uttar Pradesh',
  'West Bengal',
  'Delhi',
  'Maharashtra',
  'Gujarat',
  'Rajasthan',
  'Haryana',
  'Punjab',
  'Jharkhand',
  'Madhya Pradesh',
  'Assam',
  'Odisha',
  'Karnataka',
  'Tamil Nadu',
];

export function InvoicesManager({
  initialInvoices = [],
  initialLedger = [],
  initialWholesaleOrders = [],
  initialTab = 'invoices',
}: InvoicesManagerProps) {
  const searchParams = useSearchParams();
  const urlTab = searchParams?.get('tab');
  const [activeTab, setActiveTab] = useState<'invoices' | 'ledger'>(
    urlTab === 'ledger' ? 'ledger' : initialTab
  );

  useEffect(() => {
    if (urlTab === 'ledger') {
      setActiveTab('ledger');
    } else if (urlTab === 'invoices') {
      setActiveTab('invoices');
    } else if (!urlTab) {
      setActiveTab(initialTab);
    }
  }, [urlTab, initialTab]);
  const [invoices, setInvoices] = useState<B2BInvoice[]>(initialInvoices);
  const [ledger, setLedger] = useState<PartyLedgerEntry[]>(initialLedger);

  useEffect(() => {
    setInvoices(initialInvoices);
  }, [initialInvoices]);

  useEffect(() => {
    setLedger(initialLedger);
  }, [initialLedger]);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [partyLedgerFilter, setPartyLedgerFilter] = useState('all');

  // Modals
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<B2BInvoice | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [invoiceProofDoc, setInvoiceProofDoc] = useState<ProofDocRef | null>(null);

  const handleDeleteInvoice = async (inv: B2BInvoice) => {
    const confirmed = await askAppConfirm({
      title: 'Delete B2B Tax Invoice',
      message: `Delete invoice ${inv.invoice_no} (${inv.party_name}, ₹${Number(inv.grand_total).toLocaleString('en-IN')}) and its linked Khata entry?`,
      confirmLabel: 'Delete Invoice',
      danger: true,
    });
    if (!confirmed) return;

    setDeletingId(inv.id);
    try {
      const res = await fetch(`/api/admin/erp/invoices?target=invoice&id=${encodeURIComponent(inv.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete invoice');
      setInvoices((prev) => prev.filter((item) => item.id !== inv.id));
      setLedger((prev) => prev.filter((l) => l.doc_no !== inv.invoice_no));
      showAppToast(`Invoice ${inv.invoice_no} deleted`, 'success');
    } catch (err: any) {
      showAppToast(err?.message || 'Error deleting invoice', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteLedgerEntry = async (entry: PartyLedgerEntry) => {
    const confirmed = await askAppConfirm({
      title: 'Delete Khata Entry',
      message: `Delete ${entry.doc_type.toUpperCase()} entry (${entry.party_name}${entry.doc_no ? `, ${entry.doc_no}` : ''}) from Party Khata?`,
      confirmLabel: 'Delete Entry',
      danger: true,
    });
    if (!confirmed) return;

    setDeletingId(entry.id);
    try {
      const res = await fetch(`/api/admin/erp/invoices?target=ledger&id=${encodeURIComponent(entry.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete Khata entry');
      setLedger((prev) => prev.filter((l) => l.id !== entry.id));
      showAppToast('Khata entry deleted', 'success');
    } catch (err: any) {
      showAppToast(err?.message || 'Error deleting Khata entry', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  // Form State - New Invoice
  const [invoiceForm, setInvoiceForm] = useState({
    party_name: '',
    party_gstin: '',
    party_state: 'Bihar',
    invoice_date: new Date().toISOString().split('T')[0],
    due_date: new Date(Date.now() + 15 * 24 * 3600 * 1000).toISOString().split('T')[0],
    eway_bill_no: '',
    wholesale_order_id: '',
    items: [
      {
        description:"Men's Relaxed Fit Cotton Denim Jeans (Dark Indigo)",
        hsn_code: '62034200',
        qty: 100,
        rate: 550,
      },
    ],
  });

  // Form State - Record Payment
  const [paymentForm, setPaymentForm] = useState({
    party_name: '',
    party_gstin: '',
    entry_date: new Date().toISOString().split('T')[0],
    amount: '',
    doc_no: '',
    invoice_id: '',
    notes: 'Bank RTGS / NEFT transfer',
  });

  const [loading, setLoading] = useState(false);
  const [waModalInv, setWaModalInv] = useState<B2BInvoice | null>(null);
  const [waPhoneInput, setWaPhoneInput] = useState('');

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    showAppToast(text, type);
  };

  // Top Metrics
  const metrics = useMemo(() => {
    const totalInvoices = invoices.length;
    const totalTurnover = invoices.reduce((sum, inv) => sum + (Number(inv.grand_total) || 0), 0);
    const totalTax = invoices.reduce((sum, inv) => sum + (Number(inv.total_tax) || 0), 0);

    // Latest unique balances per party
    const partyBalances: Record<string, number> = {};
    const sortedLedger = [...ledger].sort(
      (a, b) => new Date(a.entry_date).getTime() - new Date(b.entry_date).getTime()
    );
    sortedLedger.forEach((entry) => {
      partyBalances[entry.party_name] = entry.balance;
    });
    const totalOutstanding = Object.values(partyBalances).reduce(
      (sum, bal) => sum + Math.max(0, bal),
      0
    );

    return { totalInvoices, totalTurnover, totalTax, totalOutstanding };
  }, [invoices, ledger]);

  // Unique Parties
  const uniqueParties = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach((i) => set.add(i.party_name));
    ledger.forEach((l) => set.add(l.party_name));
    return Array.from(set);
  }, [invoices, ledger]);

  // Invoice Items helper
  const addLineItem = () => {
    setInvoiceForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          description:"Men's Cotton Denim Jeans (Mid Blue)",
          hsn_code: '62034200',
          qty: 50,
          rate: 550,
        },
      ],
    }));
  };

  const removeLineItem = (index: number) => {
    if (invoiceForm.items.length <= 1) return;
    setInvoiceForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index),
    }));
  };

  const updateLineItem = (index: number, field: string, val: any) => {
    setInvoiceForm((prev) => {
      const nextItems = [...prev.items];
      nextItems[index] = { ...nextItems[index], [field]: val };
      return { ...prev, items: nextItems };
    });
  };

  // Live tax calculations for form (auto-applies 5% <= ₹1000 / 12% > ₹1000 unless overridden)
  const [gstRateOverride, setGstRateOverride] = useState<'auto' | '5' | '12' | '18'>('auto');

  const formTaxPreview = useMemo(() => {
    const isInterstate = invoiceForm.party_state.trim().toLowerCase() !== 'bihar';
    let taxable = 0;
    let totalTaxRaw = 0;

    for (const item of invoiceForm.items) {
      const lineTaxable = (Number(item.qty) || 0) * (Number(item.rate) || 0);
      const itemRate =
        gstRateOverride === 'auto'
          ? getApparelGstRate(Number(item.rate) || 0)
          : Number(gstRateOverride);
      taxable += lineTaxable;
      totalTaxRaw += lineTaxable * (itemRate / 100);
    }

    const effectiveRatePct = taxable > 0 ? Math.round((totalTaxRaw / taxable) * 1000) / 10 : 5;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    if (isInterstate) {
      igst = Math.round(totalTaxRaw * 100) / 100;
    } else {
      cgst = Math.round((totalTaxRaw / 2) * 100) / 100;
      sgst = Math.round((totalTaxRaw / 2) * 100) / 100;
    }
    const totalTax = isInterstate ? igst : Math.round((cgst + sgst) * 100) / 100;
    const rawTotal = taxable + totalTax;
    const grandTotal = Math.round(rawTotal);
    const roundOff = Math.round((grandTotal - rawTotal) * 100) / 100;

    return { isInterstate, taxable, cgst, sgst, igst, totalTax, roundOff, grandTotal, effectiveRatePct };
  }, [invoiceForm, gstRateOverride]);

  const agingSummary = useMemo(() => computeReceivableAging(invoices), [invoices]);

  // Submit Invoice
  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceForm.party_name.trim()) {
      showToast('Party Name is required', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_invoice',
          ...invoiceForm,
          ...(invoiceProofDoc ? { proof_doc: invoiceProofDoc } : {}),
          ...(gstRateOverride !== 'auto' ? { gst_rate: Number(gstRateOverride) } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create invoice');

      setInvoices([data.invoice, ...invoices]);
      setIsInvoiceModalOpen(false);
      setInvoiceProofDoc(null);
      showToast(`Tax Invoice ${data.invoice.invoice_no} created and ledger debited!`);

      // Refresh ledger
      const legRes = await fetch('/api/admin/erp/invoices');
      const legData = await legRes.json();
      if (legData.ledger) setLedger(legData.ledger);
    } catch (err: any) {
      showToast(err.message || 'Error generating invoice', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Submit Payment
  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentForm.party_name || !paymentForm.amount) {
      showToast('Party and amount are required', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record_payment',
          ...paymentForm,
          amount: Number(paymentForm.amount),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record payment');

      setLedger([data.ledgerEntry, ...ledger]);
      setIsPaymentModalOpen(false);
      setPaymentForm({
        party_name: '',
        party_gstin: '',
        entry_date: new Date().toISOString().split('T')[0],
        amount: '',
        doc_no: '',
        invoice_id: '',
        notes: 'Bank RTGS / NEFT transfer',
      });
      showToast('Payment credited to Party Ledger successfully');

      // Refresh invoices if linked
      const invRes = await fetch('/api/admin/erp/invoices');
      const invData = await invRes.json();
      if (invData.invoices) setInvoices(invData.invoices);
    } catch (err: any) {
      showToast(err.message || 'Error recording payment', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Send WhatsApp Invoice (opens branded ModalDialog instead of native window.prompt)
  const handleSendWhatsAppInvoice = (inv: B2BInvoice) => {
    setWaPhoneInput('');
    setWaModalInv(inv);
  };

  const submitSendWhatsAppInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!waModalInv) return;
    const digits = waPhoneInput.replace(/\D/g, '');
    if (digits.length < 10) {
      showToast('Please enter a valid 10-digit WhatsApp mobile number.', 'error');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_whatsapp_invoice',
          invoice_id: waModalInv.id,
          recipient_phone: digits.slice(-10),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send WhatsApp invoice');
      showToast(`Tax invoice details sent on WhatsApp to ${data.phone}!`);
      setWaModalInv(null);
      setWaPhoneInput('');
    } catch (err: any) {
      showToast(err.message || 'Error sending WhatsApp invoice', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Export E-Way Bill JSON
  const handleExportEWayBill = (inv: B2BInvoice) => {
    const ewayPayload = {
      version: '1.0.0421',
      billLists: [
        {
          userGstin: '10AAACT1234F1Z5', // TOLAND Bihar GSTIN
          supplyType: 'O',
          subSupplyType: '1',
          docType: 'INV',
          docNo: inv.invoice_no,
          docDate: inv.invoice_date.split('-').reverse().join('/'),
          fromGstin: '10AAACT1234F1Z5',
          fromTrdName: 'TOLAND',
          fromAddr1: 'Nalanda, Bihar',
          fromPlace: 'Nalanda',
          fromPincode: 803101,
          fromStateCode: 10,
          toGstin: inv.party_gstin || 'URP',
          toTrdName: inv.party_name,
          toAddr1: `${inv.party_name} Commercial Complex`,
          toPlace: inv.party_state,
          toPincode: 800001,
          toStateCode: inv.party_state.toLowerCase() === 'bihar' ? 10 : 9,
          totalValue: inv.taxable_value,
          cgstValue: inv.cgst_amount,
          sgstValue: inv.sgst_amount,
          igstValue: inv.igst_amount,
          totInvValue: inv.grand_total,
          mainHsnCode: 62034200,
          itemList: (inv.items || []).map((it, idx) => ({
            itemNo: idx + 1,
            productName: it.description,
            productDesc: 'Cotton Denim Jeans',
            hsnCode: 62034200,
            quantity: it.qty,
            qtyUnit: 'NOS',
            taxableAmount: it.taxable_value,
            sgstRate: inv.sgst_amount > 0 ? 2.5 : 0,
            cgstRate: inv.cgst_amount > 0 ? 2.5 : 0,
            igstRate: inv.igst_amount > 0 ? 5 : 0,
          })),
        },
      ],
    };

    const blob = new Blob([JSON.stringify(ewayPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EWayBill_${inv.invoice_no.replace(/\//g, '_')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`E-Way Bill JSON exported for ${inv.invoice_no}`);
  };

  // Filtered & Priority-Sorted Invoices (Overdue > Unpaid > Partial > Paid > Cancelled, latest first inside each)
  const filteredInvoices = useMemo(() => {
    return sortByPriorityAndLatest(
      invoices.filter((inv) => {
        const matchSearch =
          inv.invoice_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
          inv.party_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (inv.party_gstin || '').toLowerCase().includes(searchTerm.toLowerCase());
        const matchStatus = statusFilter === 'all' || inv.status === statusFilter;
        return matchSearch && matchStatus;
      }),
      {
        getStatus: (inv) => inv.status,
        priorityMap: INVOICE_STATUS_PRIORITY,
      }
    );
  }, [invoices, searchTerm, statusFilter]);

  // Filtered Ledger
  const filteredLedger = useMemo(() => {
    return ledger.filter((l) => {
      const matchParty = partyLedgerFilter === 'all' || l.party_name === partyLedgerFilter;
      const matchSearch =
        l.party_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (l.doc_no || '').toLowerCase().includes(searchTerm.toLowerCase());
      return matchParty && matchSearch;
    });
  }, [ledger, partyLedgerFilter, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2.5">
            <FileText className="w-7 h-7 text-[#14532D]" />
            B2B GST Invoicing & Party Running Ledger
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Generate HSN 62034200 GST tax invoices, export government E-Way bills, and reconcile party running credit khata.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'ledger' ? (
            <ModuleExportBar
              moduleTitle="B2B Party Running Ledger (Khata)"
              filePrefix="TOLAND-Party-Khata"
              columns={[
                { header: 'Date', key: 'entry_date' },
                { header: 'Party Name', key: 'party_name' },
                { header: 'Doc Type', key: 'doc_type' },
                { header: 'Ref / Doc No', key: 'doc_no' },
                { header: 'Debit (+)', key: 'debit_amount' },
                { header: 'Credit (-)', key: 'credit_amount' },
                { header: 'Closing Balance (INR)', key: 'balance' },
                { header: 'Notes', key: 'notes' },
              ]}
              rows={filteredLedger}
              summaryPairs={[
                { label: 'Khata Entries', value: filteredLedger.length },
                {
                  label: 'Total Debit',
                  value: `₹${filteredLedger.reduce((s, l) => s + Number(l.debit_amount || 0), 0).toLocaleString('en-IN')}`,
                },
                {
                  label: 'Total Credit',
                  value: `₹${filteredLedger.reduce((s, l) => s + Number(l.credit_amount || 0), 0).toLocaleString('en-IN')}`,
                },
              ]}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="B2B GST Tax Invoices"
              filePrefix="TOLAND-GST-Invoices"
              columns={[
                { header: 'Invoice #', key: 'invoice_no' },
                { header: 'Date', key: 'invoice_date' },
                { header: 'Party', key: 'party_name' },
                { header: 'GSTIN', key: 'party_gstin' },
                { header: 'State', key: 'party_state' },
                { header: 'Taxable (INR)', key: 'taxable_value' },
                { header: 'Total Tax (INR)', key: 'total_tax' },
                { header: 'Grand Total (INR)', key: 'grand_total' },
                { header: 'Status', key: 'status' },
              ]}
              rows={filteredInvoices}
              summaryPairs={[
                { label: 'Invoices', value: filteredInvoices.length },
                {
                  label: 'Total Billed',
                  value: `₹${filteredInvoices.reduce((s, i) => s + Number(i.grand_total || 0), 0).toLocaleString('en-IN')}`,
                },
              ]}
            />
          )}
          <button
            onClick={() => setIsPaymentModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 text-sm font-medium transition"
          >
            <CreditCard className="w-4 h-4 text-emerald-600" />
            Record Payment
          </button>
          <button
            onClick={() => setIsInvoiceModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-sm font-medium shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            New Tax Invoice
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Invoices Generated</span>
            <FileText className="w-4 h-4 text-[#14532D]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {metrics.totalInvoices}
          </p>
          <p className="text-xs text-gray-500 mt-1">Official B2B invoices</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Invoiced Value</span>
            <DollarSign className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            ₹{metrics.totalTurnover.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="text-xs text-gray-500 mt-1">Total billing turnover</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Total GST Tax</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 mt-2">
            ₹{metrics.totalTax.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="text-xs text-gray-500 mt-1">CGST / SGST / IGST booked</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Outstanding Khata</span>
            <Building2 className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-600 mt-2">
            ₹{metrics.totalOutstanding.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="text-xs text-gray-500 mt-1">Pending buyer collections</p>
        </div>
      </div>

      {/* Receivable Aging Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-amber-50/70 border border-amber-200 rounded-xl p-3.5 text-xs">
        <div>
          <span className="text-gray-500 font-semibold uppercase block text-[11px]">0–30 Days Due</span>
          <span className="text-sm font-bold text-gray-900">
            ₹{agingSummary.bucket0to30.toLocaleString('en-IN')}
          </span>
        </div>
        <div>
          <span className="text-amber-700 font-semibold uppercase block text-[11px]">31–60 Days Overdue</span>
          <span className="text-sm font-bold text-amber-700">
            ₹{agingSummary.bucket31to60.toLocaleString('en-IN')}
          </span>
        </div>
        <div>
          <span className="text-orange-700 font-semibold uppercase block text-[11px]">61–90 Days Overdue</span>
          <span className="text-sm font-bold text-orange-700">
            ₹{agingSummary.bucket61to90.toLocaleString('en-IN')}
          </span>
        </div>
        <div>
          <span className="text-rose-700 font-semibold uppercase block text-[11px]">90+ Days Critical</span>
          <span className="text-sm font-bold text-rose-700">
            ₹{agingSummary.bucket90Plus.toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('invoices')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'invoices'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <FileText className="w-4 h-4" />
          B2B GST Tax Invoices ({invoices.length})
        </button>

        <button
          onClick={() => setActiveTab('ledger')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'ledger'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          Party Running Ledger (Khata) ({ledger.length})
        </button>
      </div>

      {/* Tab 1: Tax Invoices List */}
      {activeTab === 'invoices' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search invoice no, party, gstin..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-4 h-4 text-gray-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm"
              >
                <option value="all">All Payment Statuses</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partial</option>
                <option value="paid">Fully Paid</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3">Invoice No</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Party Name & GSTIN</th>
                  <th className="px-4 py-3">Supply State</th>
                  <th className="px-4 py-3 text-right">Taxable (₹)</th>
                  <th className="px-4 py-3 text-right">Tax (₹)</th>
                  <th className="px-4 py-3 text-right font-bold text-gray-900">Grand Total</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-gray-400">
                      No B2B tax invoices found. Click "New Tax Invoice" to generate one.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const isInterstate = inv.party_state.toLowerCase() !== 'bihar';
                    return (
                      <tr key={inv.id} className="hover:bg-gray-50/50">
                        <td className="px-4 py-3 font-mono font-semibold text-gray-900">
                          {inv.invoice_no}
                          {inv.eway_bill_no && (
                            <span className="block text-[11px] text-emerald-600 font-sans">
                              EWB: {inv.eway_bill_no}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                          {inv.invoice_date}
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-900">
                          {inv.party_name}
                          <span className="block text-xs text-gray-400 font-mono">
                            {inv.party_gstin || 'URP (Unregistered)'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${
                              isInterstate
                                ? 'bg-purple-100 text-purple-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {inv.party_state} ({isInterstate ? 'IGST' : 'CGST+SGST'})
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-gray-600">
                          ₹{Number(inv.taxable_value).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right text-gray-600">
                          ₹{Number(inv.total_tax).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-[#14532D]">
                          ₹{Number(inv.grand_total).toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                              inv.status === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : inv.status === 'partial'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                          <ProofDocBadge
                            path={(inv as any).metadata?.proof_path}
                            name={(inv as any).metadata?.proof_name}
                            contentType={(inv as any).metadata?.proof_type}
                          />
                          <button
                            onClick={() => handleSendWhatsAppInvoice(inv)}
                            className="px-2 py-1 text-xs font-medium rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 transition"
                            title="Send via WhatsApp"
                          >
                            <MessageSquare className="w-3.5 h-3.5 inline mr-1" /> WA
                          </button>
                          <button
                            onClick={() => setSelectedInvoice(inv)}
                            className="px-2 py-1 text-xs font-medium rounded border border-gray-200 hover:bg-gray-100 transition"
                            title="Print / View Tax Invoice"
                          >
                            <Printer className="w-3.5 h-3.5 inline mr-1" /> View
                          </button>
                          <button
                            onClick={() => handleExportEWayBill(inv)}
                            className="px-2 py-1 text-xs font-medium rounded bg-emerald-50 text-[#14532D] hover:bg-emerald-100 transition"
                            title="Download E-Way Bill JSON"
                          >
                            <Download className="w-3.5 h-3.5 inline mr-1" /> E-Way
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === inv.id}
                            onClick={() => handleDeleteInvoice(inv)}
                            className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 transition cursor-pointer disabled:opacity-50"
                            title="Delete Invoice"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* Tab 2: Party Running Ledger (Khata) */}
      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between items-center bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <Building2 className="w-5 h-5 text-[#14532D]" />
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase block">
                  Select B2B Party Account
                </label>
                <select
                  value={partyLedgerFilter}
                  onChange={(e) => setPartyLedgerFilter(e.target.value)}
                  className="mt-0.5 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-sm font-semibold"
                >
                  <option value="all">-- All Parties Khata --</option>
                  {uniqueParties.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="text-sm text-gray-500">
              Total Recorded Khata Entries: <strong className="text-gray-900">{filteredLedger.length}</strong>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Party Name</th>
                  <th className="px-4 py-3">Doc Type</th>
                  <th className="px-4 py-3">Ref / Doc No</th>
                  <th className="px-4 py-3 text-right text-rose-600 font-semibold">Debit (+)</th>
                  <th className="px-4 py-3 text-right text-emerald-600 font-semibold">Credit (-)</th>
                  <th className="px-4 py-3 text-right font-bold text-gray-900">Closing Balance</th>
                  <th className="px-4 py-3">Notes</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredLedger.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-gray-400">
                      No ledger entries found for this selection.
                    </td>
                  </tr>
                ) : (
                  filteredLedger.map((l) => (
                    <tr key={l.id} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                        {l.entry_date}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {l.party_name}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-medium uppercase ${
                            l.doc_type === 'invoice'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {l.doc_type}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600">
                        {l.doc_no || '-'}
                      </td>
                      <td className="px-4 py-3 text-right text-rose-600 font-semibold">
                        {Number(l.debit_amount) > 0 ? `₹${Number(l.debit_amount).toLocaleString('en-IN')}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-600 font-semibold">
                        {Number(l.credit_amount) > 0 ? `₹${Number(l.credit_amount).toLocaleString('en-IN')}` : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#14532D]">
                        ₹{Number(l.balance).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500 max-w-xs truncate">
                        {l.notes || '-'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={deletingId === l.id}
                          onClick={() => handleDeleteLedgerEntry(l)}
                          className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 transition cursor-pointer disabled:opacity-50"
                          title="Delete Khata Entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Invoice Modal */}
      {isInvoiceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-gray-200 shadow-2xl p-6 space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">
                Generate B2B GST Tax Invoice (HSN 62034200)
              </h3>
              <button
                onClick={() => setIsInvoiceModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ErpOcrScanner
              documentType="b2b_order_slip"
              compact
              title="AI Order Parchi / Proforma OCR Scanner"
              description="Upload buyer order slip or proforma PDF/Photo — auto-fills party, GSTIN & items."
              onExtracted={(ext) => {
                if (ext._proofDoc?.path) {
                  setInvoiceProofDoc(ext._proofDoc);
                }
                setInvoiceForm((prev) => ({
                  ...prev,
                  party_name: ext.party_name || ext.supplier_name || prev.party_name,
                  party_gstin: ext.party_gstin ? String(ext.party_gstin).toUpperCase() : prev.party_gstin,
                  party_state: ext.party_state || prev.party_state,
                  invoice_date: ext.invoice_date || prev.invoice_date,
                  eway_bill_no: ext.eway_bill_no || prev.eway_bill_no,
                  items:
                    Array.isArray(ext.items) && ext.items.length > 0
                      ? ext.items.map((it: any) => ({
                          description: it.description ||"Men's Denim Jeans",
                          hsn_code: it.hsn_code || '62034200',
                          qty: Number(it.qty) || 1,
                          rate: Number(it.rate) || 550,
                        }))
                      : prev.items,
                }));
              }}
            />

            <form onSubmit={handleCreateInvoice} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Buyer / Party Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Royal Garments Wholesale Hub"
                    value={invoiceForm.party_name}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, party_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Party GSTIN (15-Digit)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    placeholder="e.g. 10ABCDE1234F1Z5"
                    value={invoiceForm.party_gstin}
                    onChange={(e) =>
                      setInvoiceForm({ ...invoiceForm, party_gstin: e.target.value.toUpperCase() })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white uppercase font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Place of Supply (State) *
                  </label>
                  <select
                    value={invoiceForm.party_state}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, party_state: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs font-semibold"
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st} {st === 'Bihar' ? '(Intrastate 2.5% CGST + 2.5% SGST)' : '(Interstate 5% IGST)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Invoice Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={invoiceForm.invoice_date}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, invoice_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Payment Due Date
                  </label>
                  <input
                    type="date"
                    value={invoiceForm.due_date}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, due_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  />
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2 border-t pt-3 border-gray-200">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-semibold text-gray-600 uppercase">
                    Invoice Line Items (HSN 62034200 Denim)
                  </label>
                  <button
                    type="button"
                    onClick={addLineItem}
                    className="text-xs text-[#14532D] font-semibold hover:underline"
                  >
                    + Add Another Item
                  </button>
                </div>

                {invoiceForm.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center bg-gray-50 p-2.5 rounded-lg border border-gray-200 text-xs"
                  >
                    <div className="col-span-5">
                      <input
                        type="text"
                        required
                        placeholder="Garment Description"
                        value={item.description}
                        onChange={(e) => updateLineItem(idx, 'description', e.target.value)}
                        className="w-full px-2 py-1.5 rounded border border-gray-300 bg-white"
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="text"
                        value={item.hsn_code}
                        readOnly
                        className="w-full px-2 py-1.5 rounded border border-gray-200 bg-gray-100 font-mono text-center text-gray-500"
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="Qty (pcs)"
                        value={item.qty}
                        onChange={(e) => updateLineItem(idx, 'qty', Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded border border-gray-300 bg-white text-right"
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min="1"
                        required
                        placeholder="Rate (₹)"
                        value={item.rate}
                        onChange={(e) => updateLineItem(idx, 'rate', Number(e.target.value))}
                        className="w-full px-2 py-1.5 rounded border border-gray-300 bg-white text-right"
                      />
                    </div>
                    <div className="col-span-1 text-center">
                      {invoiceForm.items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLineItem(idx)}
                          className="text-rose-500 hover:text-rose-700"
                        >
                          <X className="w-4 h-4 inline" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Tax & Total Summary */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-emerald-200/70">
                  <span className="font-semibold text-emerald-900">GST Slab Mode:</span>
                  <select
                    value={gstRateOverride}
                    onChange={(e) => setGstRateOverride(e.target.value as any)}
                    className="px-2 py-1 rounded border border-emerald-300 bg-white text-xs font-semibold text-gray-800"
                  >
                    <option value="auto">Auto Apparel Slab (5% ≤ ₹1,000 / 12% &gt; ₹1,000)</option>
                    <option value="5">Force 5% GST</option>
                    <option value="12">Force 12% GST</option>
                    <option value="18">Force 18% GST</option>
                  </select>
                </div>
                <div className="flex justify-between text-gray-700">
                  <span>Taxable Amount:</span>
                  <span>₹{formTaxPreview.taxable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                </div>
                {formTaxPreview.isInterstate ? (
                  <div className="flex justify-between text-purple-700">
                    <span>IGST ({formTaxPreview.effectiveRatePct}% Interstate):</span>
                    <span>₹{formTaxPreview.igst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between text-blue-700">
                      <span>CGST ({(formTaxPreview.effectiveRatePct / 2).toFixed(2)}% Central Tax):</span>
                      <span>₹{formTaxPreview.cgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                    <div className="flex justify-between text-blue-700">
                      <span>SGST ({(formTaxPreview.effectiveRatePct / 2).toFixed(2)}% Bihar State Tax):</span>
                      <span>₹{formTaxPreview.sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                    </div>
                  </>
                )}
                {formTaxPreview.roundOff !== 0 && (
                  <div className="flex justify-between text-gray-500">
                    <span>Round Off:</span>
                    <span>{formTaxPreview.roundOff > 0 ? `+₹${formTaxPreview.roundOff}` : `-₹${Math.abs(formTaxPreview.roundOff)}`}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-emerald-950 border-t border-emerald-200 pt-1.5">
                  <span>Grand Total (Payable):</span>
                  <span>₹{formTaxPreview.grandTotal.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsInvoiceModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold shadow-sm transition"
                >
                  {loading ? 'Generating...' : 'Confirm & Generate Tax Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full border border-gray-200 shadow-2xl p-6 space-y-4 my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200">
              <h3 className="text-lg font-bold text-gray-900">
                Record B2B Party Payment (Credit Ledger)
              </h3>
              <button
                onClick={() => setIsPaymentModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ErpOcrScanner
              documentType="payment_receipt"
              compact
              title="AI Payment Screenshot / UTR Scanner"
              description="Upload buyer NEFT/RTGS/UPI screenshot — auto-fills party, amount & UTR ref."
              onExtracted={(ext) => {
                const rawName = String(ext.party_name || ext.vendor || '').toLowerCase();
                const matchedParty = uniqueParties.find(
                  (p) => rawName && (p.toLowerCase().includes(rawName) || rawName.includes(p.toLowerCase()))
                );
                setPaymentForm((prev) => ({
                  ...prev,
                  party_name: matchedParty || prev.party_name,
                  amount: ext.amount || ext.total_amount ? String(ext.amount || ext.total_amount) : prev.amount,
                  entry_date: ext.entry_date || ext.date || prev.entry_date,
                  doc_no: ext.doc_no || ext.bill_no || prev.doc_no,
                  notes: ext.notes || prev.notes,
                }));
              }}
            />

            <form onSubmit={handleRecordPayment} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Select Party *
                </label>
                <select
                  required
                  value={paymentForm.party_name}
                  onChange={(e) => setPaymentForm({ ...paymentForm, party_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white"
                >
                  <option value="">-- Choose Party --</option>
                  {uniqueParties.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Amount Received (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    placeholder="e.g. 50000"
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-semibold text-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Payment Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={paymentForm.entry_date}
                    onChange={(e) => setPaymentForm({ ...paymentForm, entry_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Bank Reference / UTR No
                </label>
                <input
                  type="text"
                  placeholder="e.g. UTR12849102910 / HDFC Cheque #4920"
                  value={paymentForm.doc_no}
                  onChange={(e) => setPaymentForm({ ...paymentForm, doc_no: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Link to Invoice (Optional)
                </label>
                <select
                  value={paymentForm.invoice_id}
                  onChange={(e) => setPaymentForm({ ...paymentForm, invoice_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                >
                  <option value="">-- No specific invoice (General Credit) --</option>
                  {invoices
                    .filter((inv) => !paymentForm.party_name || inv.party_name === paymentForm.party_name)
                    .map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoice_no} (₹{inv.grand_total} - {inv.status})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition"
                >
                  {loading ? 'Recording...' : 'Record Credit in Ledger'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Printable GST Invoice Modal */}
      {selectedInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full border border-gray-200 shadow-2xl p-6 space-y-4 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3 border-gray-200">
              <span className="text-xs font-bold uppercase tracking-wider text-[#14532D]">
                GST Tax Invoice Document
              </span>
              <button onClick={() => setSelectedInvoice(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border border-gray-300 p-5 rounded-xl space-y-4 bg-white font-sans text-xs">
              {/* Invoice Top Header */}
              <div className="flex justify-between items-start border-b border-gray-200 pb-3">
                <div>
                  <h3 className="font-extrabold text-lg text-gray-900 uppercase tracking-tight">
                    TOLAND
                  </h3>
                  <p className="text-gray-500 text-xs">TOLAND Pvt. Ltd.</p>
                  <p className="text-gray-500 text-xs">Nalanda, Bihar - 803101 (India)</p>
                  <p className="font-mono text-xs font-semibold text-gray-700 mt-1">
                    GSTIN: 10AAACT1234F1Z5 | State: 10-Bihar
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-2.5 py-1 bg-[#14532D] text-white font-bold text-xs uppercase rounded">
                    Tax Invoice
                  </span>
                  <p className="font-mono font-bold text-sm text-gray-900 mt-1">
                    {selectedInvoice.invoice_no}
                  </p>
                  <p className="text-gray-500 text-xs">Date: {selectedInvoice.invoice_date}</p>
                </div>
              </div>

              {/* Bill To */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 bg-gray-50 p-3 rounded-lg border border-gray-200">
                <div>
                  <span className="text-[11px] font-bold uppercase text-gray-400 block">Billed To (Buyer):</span>
                  <p className="font-bold text-sm text-gray-900">{selectedInvoice.party_name}</p>
                  <p className="text-gray-500 text-xs">State: {selectedInvoice.party_state}</p>
                  <p className="font-mono text-xs text-gray-700">
                    GSTIN: {selectedInvoice.party_gstin || 'URP'}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[11px] font-bold uppercase text-gray-400 block">Dispatch Details:</span>
                  <p className="text-xs text-gray-600">Place of Supply: {selectedInvoice.party_state}</p>
                  <p className="text-xs text-gray-600">
                    E-Way Bill: {selectedInvoice.eway_bill_no || 'Pending / Under Limit'}
                  </p>
                </div>
              </div>

              {/* Items Table */}
              <table className="w-full text-left text-xs border border-gray-200">
                <thead className="bg-gray-100 text-gray-600 uppercase font-semibold">
                  <tr>
                    <th className="p-2 border-r border-gray-200">Description of Goods</th>
                    <th className="p-2 border-r border-gray-200 text-center">HSN</th>
                    <th className="p-2 border-r border-gray-200 text-right">Qty (Pcs)</th>
                    <th className="p-2 border-r border-gray-200 text-right">Rate (₹)</th>
                    <th className="p-2 text-right">Taxable (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {(selectedInvoice.items || []).map((it, idx) => (
                    <tr key={idx}>
                      <td className="p-2 border-r border-gray-200 font-medium">
                        {it.description}
                      </td>
                      <td className="p-2 border-r border-gray-200 text-center font-mono text-gray-500">
                        {it.hsn_code}
                      </td>
                      <td className="p-2 border-r border-gray-200 text-right font-semibold">
                        {it.qty}
                      </td>
                      <td className="p-2 border-r border-gray-200 text-right">
                        ₹{Number(it.rate).toFixed(2)}
                      </td>
                      <td className="p-2 text-right font-medium">
                        ₹{Number(it.taxable_value).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Tax Summary & Bank */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 pt-2">
                <div className="space-y-1 text-[11px] text-gray-500">
                  <p className="font-bold text-gray-700">Bank Details for RTGS / NEFT:</p>
                  <p>Bank: State Bank of India | Current A/C: 409182390192</p>
                  <p>IFSC: SBIN0001234 | Branch: Nalanda, Bihar</p>
                  <p className="pt-2 text-[11px] text-gray-400">
                    Subject to Nalanda, Bihar Jurisdiction. Goods once sold will not be returned.
                  </p>
                </div>
                <div className="space-y-1 text-right text-xs">
                  <div className="flex justify-between">
                    <span className="text-gray-500">Total Taxable Value:</span>
                    <span>₹{Number(selectedInvoice.taxable_value).toFixed(2)}</span>
                  </div>
                  {Number(selectedInvoice.igst_amount) > 0 ? (
                    <div className="flex justify-between text-purple-600">
                      <span>IGST (5%):</span>
                      <span>₹{Number(selectedInvoice.igst_amount).toFixed(2)}</span>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between text-blue-600">
                        <span>CGST (2.5%):</span>
                        <span>₹{Number(selectedInvoice.cgst_amount).toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-blue-600">
                        <span>SGST (2.5%):</span>
                        <span>₹{Number(selectedInvoice.sgst_amount).toFixed(2)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between font-bold text-base text-gray-900 border-t border-gray-200 pt-1">
                    <span>Grand Total:</span>
                    <span>₹{Number(selectedInvoice.grand_total).toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>

              {/* Signatures */}
              <div className="flex justify-between items-end pt-8 text-[11px] text-gray-500">
                <div>Buyer Signature / Seal</div>
                <div className="text-right">
                  <p className="font-semibold text-gray-800">For TOLAND</p>
                  <div className="h-10"></div>
                  <p>Authorized Signatory</p>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => handleSendWhatsAppInvoice(selectedInvoice)}
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <MessageSquare className="w-4 h-4" /> Send on WhatsApp
              </button>
              <button
                onClick={() => handleExportEWayBill(selectedInvoice)}
                className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Export E-Way Bill JSON
              </button>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print Tax Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      <ModalDialog
        open={Boolean(waModalInv)}
        onClose={() => setWaModalInv(null)}
        title={waModalInv ? `Send Invoice ${waModalInv.invoice_no} on WhatsApp` : 'Send WhatsApp Invoice'}
        subtitle={waModalInv ? `Party: ${waModalInv.party_name}` : undefined}
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setWaModalInv(null)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="wa-invoice-form"
              disabled={loading}
              className="px-4 py-2 rounded-xl bg-[#14532D] hover:bg-[#14532D]/90 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{loading ? 'Sending...' : 'Send Tax Invoice'}</span>
            </button>
          </>
        }
      >
        <form id="wa-invoice-form" onSubmit={submitSendWhatsAppInvoice} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Buyer WhatsApp Number (10-digit Indian) *
            </label>
            <div className="flex">
              <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-slate-200 bg-slate-50 text-slate-600 font-mono text-xs font-bold">
                +91
              </span>
              <input
                type="tel"
                required
                maxLength={10}
                value={waPhoneInput}
                onChange={(e) => setWaPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="Enter 10-digit WhatsApp number"
                className="w-full px-3.5 py-2.5 rounded-r-xl border border-[#CFE0D5] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
              />
            </div>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
