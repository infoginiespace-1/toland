'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { sortByLatest } from '@/lib/admin-sort';
import { ProofUploadField, ProofDocBadge, ProofDocRef } from '@/components/admin/proof-doc-widgets';
import {
  Receipt,
  Plus,
  Search,
  Filter,
  DollarSign,
  TrendingDown,
  Building2,
  Zap,
  Wrench,
  FlaskConical,
  Package,
  Users,
  Truck,
  Coffee,
  Trash2,
  Edit2,
  Calendar,
  CreditCard,
  Banknote,
  QrCode,
  CheckCircle2,
  AlertCircle,
  FileText,
  Loader2,
  PieChart,
  RefreshCw,
  Camera,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import { ErpOcrScanner } from './erp-ocr-scanner';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';

export interface ExpenseCategory {
  id: string;
  code: string;
  name: string;
  description?: string;
  is_direct_cost: boolean;
  display_order: number;
}

export interface ExpenseRecord {
  id: string;
  voucher_no: string;
  category_id?: string;
  category_name: string;
  expense_date: string;
  title: string;
  amount: number;
  payment_mode: 'cash' | 'bank_transfer' | 'upi' | 'cheque';
  payee_vendor?: string;
  invoice_bill_no?: string;
  batch_reference?: string;
  notes?: string;
  gst_rate?: number;
  gst_amount?: number;
  supplier_gstin?: string | null;
  is_itc_eligible?: boolean;
  tds_amount?: number;
  metadata?: Record<string, any> | null;
  created_at: string;
  category?: ExpenseCategory;
}

export interface ExpensesManagerProps {
  initialExpenses: ExpenseRecord[];
  initialCategories: ExpenseCategory[];
  initialStats: {
    totalSpent: number;
    thisMonthSpent: number;
    cashSpent: number;
    bankSpent: number;
    upiSpent: number;
    directCostTotal: number;
    indirectOverheadTotal: number;
    count: number;
    categoryBreakdown: Array<{ name: string; amount: number; percentage: number }>;
  };
}

export default function ExpensesManager({
  initialExpenses,
  initialCategories,
  initialStats,
}: ExpensesManagerProps) {
  const router = useRouter();
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(initialExpenses || []);
  const [categories, setCategories] = useState<ExpenseCategory[]>(initialCategories || []);
  const [stats, setStats] = useState(initialStats);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    setExpenses(initialExpenses || []);
  }, [initialExpenses]);

  useEffect(() => {
    setCategories(initialCategories || []);
  }, [initialCategories]);

  useEffect(() => {
    setStats(initialStats);
  }, [initialStats]);

  // Filters & Tabs
  const [activeTab, setActiveTab] = useState<'vouchers' | 'analytics'>('vouchers');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedPaymentMode, setSelectedPaymentMode] = useState('all');
  const [datePreset, setDatePreset] = useState<'all' | 'today' | 'week' | 'month' | 'custom'>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortMode, setSortMode] = useState<'latest' | 'doc_date'>('latest');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Form Fields
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState<'cash' | 'bank_transfer' | 'upi' | 'cheque'>('cash');
  const [payeeVendor, setPayeeVendor] = useState('');
  const [invoiceBillNo, setInvoiceBillNo] = useState('');
  const [batchReference, setBatchReference] = useState('');
  const [notes, setNotes] = useState('');
  const [gstRate, setGstRate] = useState('0');
  const [gstAmount, setGstAmount] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [isItcEligible, setIsItcEligible] = useState(false);
  const [tdsAmount, setTdsAmount] = useState('');

  // OCR Handlers
  const handleOcrExtracted = (data: any) => {
    if (data.title) setTitle(data.title);
    if (data.amount) setAmount(String(data.amount));
    if (data.date || data.invoice_date) setExpenseDate(data.date || data.invoice_date);
    if (data.vendor || data.supplier_name) setPayeeVendor(data.vendor || data.supplier_name);
    if (data.bill_no || data.supplier_invoice_no) setInvoiceBillNo(data.bill_no || data.supplier_invoice_no);
    if (data.payment_mode) setPaymentMode(data.payment_mode);
    if (data.notes) setNotes(data.notes);
    if (data.supplier_gstin) setSupplierGstin(String(data.supplier_gstin).toUpperCase());
    if (data.gst_rate !== undefined && data.gst_rate !== null) {
      setGstRate(String(data.gst_rate));
    }
    if (data.gst_amount) {
      setGstAmount(String(data.gst_amount));
      setIsItcEligible(true);
    } else if (data.is_itc_eligible) {
      setIsItcEligible(true);
    }
    if (data.tds_amount) setTdsAmount(String(data.tds_amount));
    if (data._proofDoc?.path) setProofDoc(data._proofDoc);

    if (data.category_suggestion) {
      const matched = categories.find(
        (c) =>
          c.name.toLowerCase().includes(data.category_suggestion.toLowerCase()) ||
          data.category_suggestion.toLowerCase().includes(c.name.toLowerCase())
      );
      if (matched) setCategoryId(matched.id);
    }
  };

  // OCR Scanning State
  const [isOcrScanning, setIsOcrScanning] = useState(false);
  const [ocrSuccessMsg, setOcrSuccessMsg] = useState('');
  const [proofDoc, setProofDoc] = useState<ProofDocRef | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleScanBill = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsOcrScanning(true);
    setFormError('');
    setOcrSuccessMsg('');

    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = reader.result as string;
          // Auto-save scanned bill image/PDF as reference proof
          fetch('/api/admin/erp/proof-docs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              base64,
              fileName: file.name || 'expense_bill.jpg',
              contentType: file.type || 'image/jpeg',
              module: 'expenses',
            }),
          })
            .then((r) => r.json())
            .then((p) => {
              if (p?.success && p?.path) setProofDoc(p);
            })
            .catch(() => {});

          const res = await fetch('/api/admin/erp/ocr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: base64,
              mimeType: file.type || 'image/jpeg',
              documentType: 'expense_voucher',
            }),
          });

          const json = await res.json();
          if (json.success && json.extracted) {
            const ext = json.extracted;
            if (ext.title) setTitle(ext.title);
            if (ext.amount) setAmount(String(ext.amount));
            if (ext.date) setExpenseDate(ext.date);
            if (ext.vendor) setPayeeVendor(ext.vendor);
            if (ext.bill_no) setInvoiceBillNo(ext.bill_no);
            if (ext.payment_mode) setPaymentMode(ext.payment_mode);
            if (ext.notes) setNotes(ext.notes);

            // Auto-match category
            if (ext.category_suggestion) {
              const matched = categories.find(
                (c) =>
                  c.name.toLowerCase().includes(ext.category_suggestion.toLowerCase()) ||
                  ext.category_suggestion.toLowerCase().includes(c.name.toLowerCase())
              );
              if (matched) setCategoryId(matched.id);
            }

            setShowModal(true);
            setOcrSuccessMsg('✨ Bill scanned successfully! Details auto-filled via AI OCR.');
          } else {
            setShowModal(true);
            setFormError('Could not auto-extract fields. Please fill manually.');
          }
        } catch (fetchErr: any) {
          setShowModal(true);
          setFormError('OCR request error: ' + fetchErr.message);
        } finally {
          setIsOcrScanning(false);
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      setIsOcrScanning(false);
      setFormError('OCR scan failed: ' + err.message);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const fetchLatest = async () => {
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/admin/erp/expenses');
      const data = await res.json();
      if (data.success) {
        setExpenses(data.expenses);
        setCategories(data.categories);
        setStats(data.stats);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsRefreshing(false);
    }
  };

  const openEditModal = (exp: ExpenseRecord) => {
    setEditingId(exp.id);
    setTitle(exp.title || '');
    setAmount(String(exp.amount || ''));
    setCategoryId(exp.category_id || '');
    setExpenseDate(exp.expense_date || new Date().toISOString().split('T')[0]);
    setPaymentMode(exp.payment_mode || 'cash');
    setPayeeVendor(exp.payee_vendor || '');
    setInvoiceBillNo(exp.invoice_bill_no || '');
    setBatchReference(exp.batch_reference || '');
    setNotes(exp.notes || '');
    setGstRate(String(exp.gst_rate ?? 0));
    setGstAmount(exp.gst_amount ? String(exp.gst_amount) : '');
    setSupplierGstin(exp.supplier_gstin || '');
    setIsItcEligible(Boolean(exp.is_itc_eligible));
    setTdsAmount(exp.tds_amount ? String(exp.tds_amount) : '');
    setFormError('');
    setOcrSuccessMsg('');
    setShowModal(true);
  };

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !amount || Number(amount) <= 0) {
      setFormError('Please enter a valid title and positive amount.');
      return;
    }

    setIsSubmitting(true);
    setFormError('');

    try {
      const catObj = categories.find((c) => c.id === categoryId);
      const res = await fetch('/api/admin/erp/expenses', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          title,
          amount: Number(amount),
          category_id: categoryId || null,
          category_name: catObj?.name || 'General Factory Overhead',
          expense_date: expenseDate,
          payment_mode: paymentMode,
          payee_vendor: payeeVendor,
          invoice_bill_no: invoiceBillNo,
          batch_reference: batchReference,
          notes,
          gst_rate: Number(gstRate) || 0,
          gst_amount: gstAmount ? Number(gstAmount) : Math.round(((Number(amount) * (Number(gstRate) || 0)) / (100 + (Number(gstRate) || 0))) * 100) / 100,
          supplier_gstin: supplierGstin.trim() || null,
          is_itc_eligible: isItcEligible,
          tds_amount: Number(tdsAmount) || 0,
          proof_doc: proofDoc,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to record expense');
      }

      // Reset form & close
      setEditingId(null);
      setTitle('');
      setAmount('');
      setPayeeVendor('');
      setInvoiceBillNo('');
      setBatchReference('');
      setProofDoc(null);
      setNotes('');
      setGstRate('0');
      setGstAmount('');
      setSupplierGstin('');
      setIsItcEligible(false);
      setTdsAmount('');
      setShowModal(false);
      await fetchLatest();
    } catch (err: any) {
      setFormError(err.message || 'Error recording expense');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteExpense = async (id: string, voucherNo: string) => {
    if (!(await askAppConfirm({ title: 'Confirm Delete', message: `Are you sure you want to delete expense voucher ${voucherNo}?`, confirmLabel: 'Delete', danger: true }))) return;

    try {
      const res = await fetch(`/api/admin/erp/expenses?id=${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        await fetchLatest();
      } else {
        showAppToast(data.error || 'Failed to delete', 'error');
      }
    } catch (err) {
      showAppToast('Error deleting voucher', 'error');
    }
  };

  // Filtered & Sorted List (Latest Entry first by default, or Expense Date)
  const filteredExpenses = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86400000).toISOString().split('T')[0];
    const monthPrefix = todayStr.slice(0, 7);

    const matched = expenses.filter((item) => {
      if (selectedCategory !== 'all' && item.category_id !== selectedCategory) {
        return false;
      }
      if (selectedPaymentMode !== 'all' && item.payment_mode !== selectedPaymentMode) {
        return false;
      }
      const d = String(item.expense_date || '').slice(0, 10);
      if (datePreset === 'today' && d !== todayStr) return false;
      if (datePreset === 'week' && d < weekAgo) return false;
      if (datePreset === 'month' && !d.startsWith(monthPrefix)) return false;
      if (datePreset === 'custom') {
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchTitle = item.title?.toLowerCase().includes(q);
        const matchVoucher = item.voucher_no?.toLowerCase().includes(q);
        const matchPayee = item.payee_vendor?.toLowerCase().includes(q);
        const matchBill = item.invoice_bill_no?.toLowerCase().includes(q);
        if (!matchTitle && !matchVoucher && !matchPayee && !matchBill) {
          return false;
        }
      }
      return true;
    });
    return sortMode === 'latest'
      ? sortByLatest(matched, (x) => x.created_at, (x) => x.expense_date)
      : sortByLatest(matched, (x) => x.expense_date, (x) => x.created_at);
  }, [expenses, selectedCategory, selectedPaymentMode, datePreset, fromDate, toDate, search, sortMode]);

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, x) => sum + Number(x.amount || 0), 0),
    [filteredExpenses]
  );

  const getCategoryIcon = (name: string) => {
    const l = name.toLowerCase();
    if (l.includes('rent')) return <Building2 className="w-4 h-4 text-purple-600" />;
    if (l.includes('power') || l.includes('electric') || l.includes('boiler')) return <Zap className="w-4 h-4 text-amber-600" />;
    if (l.includes('spare') || l.includes('machine')) return <Wrench className="w-4 h-4 text-blue-600" />;
    if (l.includes('wash') || l.includes('chem')) return <FlaskConical className="w-4 h-4 text-cyan-600" />;
    if (l.includes('pack')) return <Package className="w-4 h-4 text-indigo-600" />;
    if (l.includes('salary') || l.includes('staff')) return <Users className="w-4 h-4 text-emerald-600" />;
    if (l.includes('freight') || l.includes('transport')) return <Truck className="w-4 h-4 text-orange-600" />;
    if (l.includes('petty') || l.includes('chai')) return <Coffee className="w-4 h-4 text-rose-600" />;
    return <Receipt className="w-4 h-4 text-gray-600" />;
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Action */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5]">
              <Receipt className="w-6 h-6" />
            </span>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Factory Operational Expenses (OpEx)</h1>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Track factory overheads, heavy power, steam boiler fuel, machinery spares, washing chemicals & petty cash vouchers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <ModuleExportBar
            moduleTitle="Factory Expenses (OpEx)"
            filePrefix="TOLAND-OpEx"
            columns={[
              { header: 'Voucher #', key: 'voucher_no' },
              { header: 'Date', key: 'expense_date' },
              { header: 'Title', key: 'title' },
              { header: 'Category', key: 'category_name' },
              { header: 'Vendor / Payee', key: 'payee_vendor' },
              { header: 'Mode', key: 'payment_mode' },
              { header: 'Bill #', key: 'invoice_bill_no' },
              { header: 'Amount (INR)', key: 'amount' },
            ]}
            rows={filteredExpenses}
            summaryPairs={[
              { label: 'Vouchers', value: filteredExpenses.length },
              {
                label: 'Total Spend',
                value: `₹${filteredExpenses.reduce((s, x) => s + Number(x.amount || 0), 0).toLocaleString('en-IN')}`,
              },
            ]}
          />
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleScanBill}
            accept="image/*,.pdf"
            capture="environment"
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isOcrScanning}
            className="flex items-center gap-2 px-3.5 py-2 text-sm font-semibold text-[#14532D] bg-[#F0F7F2] hover:bg-[#E3EFE7] rounded-xl border border-[#CFE0D5] transition shadow-sm disabled:opacity-50"
            title="Upload or capture photo of bill to auto-fill"
          >
            {isOcrScanning ? (
              <RefreshCw className="w-4 h-4 animate-spin text-[#14532D]" />
            ) : (
              <Camera className="w-4 h-4 text-[#14532D]" />
            )}
            <span>{isOcrScanning ? 'Scanning with AI OCR...' : 'Scan Bill (AI OCR)'}</span>
          </button>
          <button
            onClick={fetchLatest}
            disabled={isRefreshing}
            className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200 transition"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            onClick={() => {
              setEditingId(null);
              if (categories.length > 0 && !categoryId) {
                setCategoryId(categories[0].id);
              }
              setOcrSuccessMsg('');
              setFormError('');
              setShowModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-xl shadow-sm transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Record Expense Voucher
          </button>
        </div>
      </div>

      {/* Compact Accountant KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-gray-500">Total OpEx</span>
            <h2 className="text-lg sm:text-xl font-bold text-gray-900 mt-0.5 font-mono">
              ₹{(stats?.totalSpent || 0).toLocaleString('en-IN')}
            </h2>
            <p className="text-[11px] text-gray-400">{stats?.count || 0} vouchers</p>
          </div>
          <span className="p-2 bg-[#F0F7F2] rounded-xl text-[#14532D] shrink-0">
            <TrendingDown className="w-4 h-4" />
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-gray-500">This Month</span>
            <h2 className="text-lg sm:text-xl font-bold text-gray-900 mt-0.5 font-mono">
              ₹{(stats?.thisMonthSpent || 0).toLocaleString('en-IN')}
            </h2>
            <p className="text-[11px] text-gray-400">Monthly burn</p>
          </div>
          <span className="p-2 bg-amber-50 rounded-xl text-amber-600 shrink-0">
            <Zap className="w-4 h-4" />
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-gray-500">Cash / Petty</span>
            <h2 className="text-lg sm:text-xl font-bold text-[#14532D] mt-0.5 font-mono">
              ₹{(stats?.cashSpent || 0).toLocaleString('en-IN')}
            </h2>
            <p className="text-[11px] text-gray-400">Daily cash</p>
          </div>
          <span className="p-2 bg-emerald-50 rounded-xl text-emerald-600 shrink-0">
            <Banknote className="w-4 h-4" />
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase text-gray-500">Bank &amp; UPI</span>
            <h2 className="text-lg sm:text-xl font-bold text-gray-900 mt-0.5 font-mono">
              ₹{((stats?.bankSpent || 0) + (stats?.upiSpent || 0)).toLocaleString('en-IN')}
            </h2>
            <p className="text-[11px] text-gray-400">Digital &amp; bank</p>
          </div>
          <span className="p-2 bg-[#F0F7F2] rounded-xl text-[#14532D] shrink-0">
            <CreditCard className="w-4 h-4" />
          </span>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="flex items-center gap-2 border-b border-[#CFE0D5] overflow-x-auto whitespace-nowrap">
        <button
          type="button"
          onClick={() => setActiveTab('vouchers')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 -mb-px transition flex items-center gap-2 ${
            activeTab === 'vouchers'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>Expense Vouchers Register ({filteredExpenses.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('analytics')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 -mb-px transition flex items-center gap-2 ${
            activeTab === 'analytics'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <PieChart className="w-4 h-4" />
          <span>Category &amp; Costing Analytics</span>
        </button>
      </div>

      {activeTab === 'analytics' && (
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Category Share */}
        <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PieChart className="w-5 h-5 text-gray-500" />
              <h2 className="text-base font-semibold text-gray-900">Expense Category Breakdown</h2>
            </div>
            <span className="text-xs font-medium text-gray-400">By Amount & Proportion</span>
          </div>

          <div className="space-y-3 pt-2">
            {(stats?.categoryBreakdown || []).slice(0, 6).map((cat, idx) => (
              <div key={idx} className="space-y-1">
                <div className="flex justify-between text-xs font-medium">
                  <span className="flex items-center gap-2 text-gray-700">
                    {getCategoryIcon(cat.name)}
                    {cat.name}
                  </span>
                  <span className="text-gray-900 font-bold">
                    ₹{cat.amount.toLocaleString('en-IN')}{' '}
                    <span className="text-gray-400 font-normal">({cat.percentage}%)</span>
                  </span>
                </div>
                <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-[#14532D] h-2 rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(5, cat.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Cost Type (Direct vs Indirect Overhead) */}
        <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-sm space-y-5">
          <div className="flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-gray-500" />
            <h2 className="text-base font-semibold text-gray-900">Overhead Classification</h2>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex justify-between items-center text-sm font-semibold text-slate-900">
              <span>Indirect Factory Overhead</span>
              <span>₹{(stats?.indirectOverheadTotal || 0).toLocaleString('en-IN')}</span>
            </div>
            <p className="text-xs text-slate-600">
              Rent, 3-Phase Power, Admin/QC fixed salaries, Machine maintenance.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] space-y-2">
            <div className="flex justify-between items-center text-sm font-semibold text-[#14532D]">
              <span>Direct Batch Consumables</span>
              <span>₹{(stats?.directCostTotal || 0).toLocaleString('en-IN')}</span>
            </div>
            <p className="text-xs text-[#14532D]/80">
              Washing enzymes/softeners, cartons, polybags, inward freight.
            </p>
          </div>

          <div className="pt-2 text-xs text-gray-500 bg-gray-50 p-3 rounded-xl border border-gray-100">
            💡 <strong>Costing Tip:</strong> Monthly indirect overheads can be divided by your garment production volume to determine the exact ₹/piece factory loading cost.
          </div>
        </div>
      </div>
      )}

      {activeTab === 'vouchers' && (
      <>
      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'all', label: 'All Time' },
                { key: 'today', label: 'Today' },
                { key: 'week', label: 'Last 7 Days' },
                { key: 'month', label: 'This Month' },
                { key: 'custom', label: 'Custom Date' },
              ] as const
            ).map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setDatePreset(p.key)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  datePreset === p.key
                    ? 'bg-[#14532D] text-white'
                    : 'bg-[#F0F7F2] text-gray-700 hover:bg-[#E3EFE7]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {datePreset === 'custom' && (
            <div className="flex items-center gap-2 text-xs">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-[#CFE0D5]"
              />
              <span className="text-gray-400">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-[#CFE0D5]"
              />
            </div>
          )}
        </div>
      <div className="flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by voucher number, title, vendor or bill no..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          <div className="inline-flex items-center rounded-xl border border-[#CFE0D5] bg-[#F0F7F2] p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setSortMode('latest')}
              className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                sortMode === 'latest' ? 'bg-[#14532D] text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Latest Entry
            </button>
            <button
              type="button"
              onClick={() => setSortMode('doc_date')}
              className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                sortMode === 'doc_date' ? 'bg-[#14532D] text-white shadow-sm' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Bill Date
            </button>
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D] bg-white"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={selectedPaymentMode}
            onChange={(e) => setSelectedPaymentMode(e.target.value)}
            className="px-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D] bg-white"
          >
            <option value="all">All Modes</option>
            <option value="cash">Cash / Petty</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="upi">UPI</option>
            <option value="cheque">Cheque</option>
          </select>
        </div>
      </div>
      </div>

      {/* Expense Vouchers Table */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-gray-900">
            Expense Vouchers ({filteredExpenses.length})
          </h2>
          <div className="flex items-center gap-3">
            <span className="px-3 py-1 rounded-lg bg-[#F0F7F2] border border-[#CFE0D5] text-xs font-bold text-[#14532D] font-mono">
              Filtered Total: ₹{Math.round(filteredTotal).toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-sm text-gray-600">
            <thead className="bg-gray-50 text-xs font-semibold text-gray-700 uppercase tracking-wider border-b border-gray-100">
              <tr>
                <th className="px-4 py-3">Voucher / Date</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Expense Title & Description</th>
                <th className="px-4 py-3">Vendor / Bill No</th>
                <th className="px-4 py-3">Mode / GST</th>
                <th className="px-4 py-3 text-right">Amount (₹)</th>
                <th className="px-4 py-3 text-center sticky right-0 bg-gray-50 z-10">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-gray-400">
                    No expense vouchers found matching the filter criteria.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-gray-50/80 transition">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="font-semibold text-gray-900">{exp.voucher_no}</div>
                      <div className="text-xs text-gray-400 mt-0.5">{exp.expense_date}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 text-gray-800">
                        {getCategoryIcon(exp.category_name)}
                        {exp.category_name}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-gray-900">{exp.title}</div>
                      {exp.notes && (
                        <div className="text-xs text-gray-400 mt-0.5 line-clamp-1">{exp.notes}</div>
                      )}
                      {exp.batch_reference && (
                        <div className="text-xs text-blue-600 font-medium mt-0.5">
                          Ref: {exp.batch_reference}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-gray-900 font-medium">
                        {exp.payee_vendor || 'Factory Direct'}
                      </div>
                      {exp.invoice_bill_no && (
                        <div className="text-xs text-gray-400">Bill: {exp.invoice_bill_no}</div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                          exp.payment_mode === 'cash'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : exp.payment_mode === 'bank_transfer'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : 'bg-purple-50 text-purple-700 border border-purple-200'
                        }`}
                      >
                        {exp.payment_mode === 'cash' ? (
                          <Banknote className="w-3.5 h-3.5" />
                        ) : exp.payment_mode === 'bank_transfer' ? (
                          <Building2 className="w-3.5 h-3.5" />
                        ) : (
                          <QrCode className="w-3.5 h-3.5" />
                        )}
                        {exp.payment_mode.replace('_', ' ').toUpperCase()}
                      </span>
                      {Number(exp.gst_amount || 0) > 0 && (
                        <div className="text-[10px] font-bold text-[#14532D] mt-1">
                          GST ₹{Number(exp.gst_amount).toLocaleString('en-IN')}
                          {exp.is_itc_eligible ? ' · ITC' : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-right font-bold text-gray-900 text-base font-mono">
                      ₹{Number(exp.amount).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-center sticky right-0 bg-white z-10">
                      <div className="inline-flex items-center gap-1">
                        <ProofDocBadge
                          path={exp.metadata?.proof_path}
                          name={exp.metadata?.proof_name}
                          contentType={exp.metadata?.proof_type}
                        />
                        <button
                          type="button"
                          onClick={() => openEditModal(exp)}
                          className="p-1.5 rounded-lg text-gray-500 hover:text-[#14532D] hover:bg-[#F0F7F2] transition"
                          title="Edit Voucher"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteExpense(exp.id, exp.voucher_no)}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-rose-600 hover:bg-rose-50 transition"
                          title="Delete Voucher"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* Record / Edit Expense Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200">
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50 shrink-0">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-rose-600" />
                <h2 className="text-base sm:text-lg font-bold text-gray-900">
                  {editingId ? 'Edit Expense Voucher' : 'Record Expense Voucher'}
                </h2>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="text-gray-400 hover:text-gray-600 text-sm font-semibold p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateExpense} className="p-4 sm:p-6 space-y-3.5 sm:space-y-4 overflow-y-auto flex-1">
              {ocrSuccessMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-medium">{ocrSuccessMsg}</span>
                  </div>
                </div>
              )}

              {/* AI Invoice / Voucher OCR Dropzone */}
              <ErpOcrScanner
                documentType="expense_voucher"
                title="AI Expense Voucher OCR Scanner"
                description="Upload bill photo or PDF — auto-fills title, vendor, amount, date & category via Vision AI."
                onExtracted={handleOcrExtracted}
              />

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                  Expense Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. November 3-Phase Industrial Power & Boiler Diesel"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="e.g. 35000"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D] font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Expense Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={expenseDate}
                    onChange={(e) => setExpenseDate(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Category *
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D] bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Payment Mode
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as any)}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D] bg-white"
                  >
                    <option value="cash">Cash (Petty Register)</option>
                    <option value="bank_transfer">Bank Transfer (NEFT/RTGS)</option>
                    <option value="upi">UPI / QR Code</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Payee / Vendor Name
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Mahaveer Industrial Compound"
                    value={payeeVendor}
                    onChange={(e) => setPayeeVendor(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                    Bill / Invoice Ref #
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. MIC/2026/99"
                    value={invoiceBillNo}
                    onChange={(e) => setInvoiceBillNo(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs sm:text-sm font-mono rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                  Batch / Job Challan Reference (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. BATCH-DENIM-01 (Washing chemical consumption)"
                  value={batchReference}
                  onChange={(e) => setBatchReference(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                />
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
                    GST Input Tax Credit (ITC) & TDS (Optional)
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isItcEligible}
                      onChange={(e) => setIsItcEligible(e.target.checked)}
                      className="rounded border-emerald-400 text-emerald-600"
                    />
                    Claim Input ITC
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 uppercase mb-0.5">
                      GST Slab
                    </label>
                    <select
                      value={gstRate}
                      onChange={(e) => {
                        setGstRate(e.target.value);
                        if (Number(e.target.value) > 0) setIsItcEligible(true);
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 bg-white"
                    >
                      <option value="0">No GST (0%)</option>
                      <option value="5">5% GST</option>
                      <option value="12">12% GST</option>
                      <option value="18">18% GST</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 uppercase mb-0.5">
                      Vendor GSTIN
                    </label>
                    <input
                      type="text"
                      placeholder="10AAACT..."
                      value={supplierGstin}
                      onChange={(e) => setSupplierGstin(e.target.value.toUpperCase())}
                      className="w-full px-2.5 py-1.5 text-xs font-mono uppercase rounded-lg border border-gray-200 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-gray-600 uppercase mb-0.5">
                      TDS Deducted (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="0"
                      value={tdsAmount}
                      onChange={(e) => setTdsAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-200 bg-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase mb-1">
                  Notes & Details
                </label>
                <textarea
                  rows={2}
                  placeholder="Additional supervisor remarks, meter readings, or voucher details..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#14532D]/20 focus:border-[#14532D]"
                />
              </div>

              <ProofUploadField
                module="expenses"
                value={proofDoc}
                onChange={setProofDoc}
                label="Bill / Voucher Proof Doc (Image or PDF)"
              />

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-[#14532D] hover:bg-[#0F3F22] rounded-xl shadow-sm transition disabled:opacity-50"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Save Voucher
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
