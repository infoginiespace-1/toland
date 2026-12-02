'use client';

import React, { useState, useMemo } from 'react';
import {
  Landmark,
  Wallet,
  ArrowLeftRight,
  Plus,
  CheckCircle2,
  RefreshCw,
  X,
  Loader2,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { AccountingMigrationBanner } from '@/components/admin/erp/accounting-migration-banner';
import { ErpOcrScanner } from '@/components/admin/erp/erp-ocr-scanner';

interface CashBankManagerProps {
  initialData: {
    migrationMissing?: boolean;
    accounts: any[];
    vouchers: any[];
    settlements: any[];
    d2cOrders: any[];
  };
}

export function CashBankManager({ initialData }: CashBankManagerProps) {
  const [data, setData] = useState(initialData);
  const [activeTab, setActiveTab] = useState<'ledger' | 'reconcile'>('ledger');
  const [refreshing, setRefreshing] = useState(false);

  const [contraOpen, setContraOpen] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [contraForm, setContraForm] = useState({
    from_account_id: '',
    to_account_id: '',
    amount: '',
    voucher_date: new Date().toISOString().split('T')[0],
    utr_ref: '',
    notes: 'Cash deposit / withdrawal transfer',
  });

  const [entryForm, setEntryForm] = useState({
    voucher_type: 'receipt',
    account_id: '',
    amount: '',
    voucher_date: new Date().toISOString().split('T')[0],
    party_name: '',
    payment_mode: 'cash',
    utr_ref: '',
    notes: '',
  });

  const [newAccountForm, setNewAccountForm] = useState({
    name: '',
    account_type: 'bank',
    bank_name: '',
    account_number: '',
    ifsc_code: '',
    opening_balance: '0',
  });

  const refreshData = async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/admin/erp/cash-bank');
      const json = await res.json();
      if (json.success) setData(json);
    } catch (e) {
      console.error(e);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSubmit = async (payload: any, closeModal: () => void) => {
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/erp/cash-bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Request failed');
      closeModal();
      await refreshData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error processing request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReconcileVoucher = async (id: string, current: boolean) => {
    await fetch('/api/admin/erp/cash-bank', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reconcile_voucher', id, is_reconciled: !current }),
    });
    await refreshData();
  };

  const handleReconcileSettlement = async (settlementId: string) => {
    const bankAcc = (data.accounts || []).find((a) => a.account_type === 'bank');
    await fetch('/api/admin/erp/cash-bank', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'reconcile_settlement',
        settlement_id: settlementId,
        bank_account_id: bankAcc?.id || null,
      }),
    });
    await refreshData();
  };

  const d2cChannelSummary = useMemo(() => {
    let razorpayTotal = 0;
    let codTotal = 0;
    let codPendingCount = 0;
    for (const o of data.d2cOrders || []) {
      const amt = Number(o.total) || 0;
      if (String(o.payment_method).toLowerCase() === 'cod') {
        codTotal += amt;
        if (o.payment_status !== 'completed') codPendingCount++;
      } else {
        razorpayTotal += amt;
      }
    }
    return { razorpayTotal, codTotal, codPendingCount };
  }, [data.d2cOrders]);

  const cashBankVouchers = useMemo(
    () =>
      (data.vouchers || []).filter((v) =>
        ['receipt', 'payment', 'contra', 'expense', 'payroll'].includes(v.voucher_type)
      ),
    [data.vouchers]
  );

  return (
    <div className="space-y-6">
      <AccountingMigrationBanner visible={data.migrationMissing} />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 sm:p-6 rounded-2xl border border-[#CFE0D5] shadow-sm">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-[#14532D] uppercase tracking-wider">
            <Landmark className="w-4 h-4" />
            <span>Cash Book, Bank Ledger &amp; Settlement Reconciliation</span>
          </div>
          <h1 className="text-2xl font-black text-gray-900 mt-1">
            Cash, Bank &amp; Channel Reconciliation
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Track live Galla (Cash), Bank A/c balances, Contra transfers, and reconcile Razorpay, COD &amp; Amazon/Flipkart payouts.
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
          <ModuleExportBar
            moduleTitle="Cash & Bank Book"
            filePrefix="TOLAND-Cash-Bank"
            columns={[
              { header: 'Voucher #', key: 'voucher_no' },
              { header: 'Date', key: 'voucher_date' },
              { header: 'Type', key: 'voucher_type' },
              { header: 'Party', key: 'party_name' },
              { header: 'Mode', key: 'payment_mode' },
              { header: 'UTR', key: 'utr_ref' },
              { header: 'Amount (INR)', key: 'total_amount' },
              { header: 'Reconciled', key: 'is_reconciled' },
            ]}
            rows={cashBankVouchers}
          />
          <button
            onClick={() => setAccountOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#CFE0D5] bg-white text-xs font-bold text-gray-800 hover:bg-gray-50"
          >
            <Plus className="w-4 h-4" />
            Add Account
          </button>
          <button
            onClick={() => setContraOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-blue-200 bg-blue-50 text-xs font-bold text-blue-800 hover:bg-blue-100"
          >
            <ArrowLeftRight className="w-4 h-4" />
            Contra Transfer
          </button>
          <button
            onClick={() => setEntryOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90"
          >
            <Plus className="w-4 h-4" />
            Receipt / Payment
          </button>
        </div>
      </div>

      {/* Financial Accounts Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {(data.accounts || []).map((acc) => {
          const isLiquid = ['cash', 'bank', 'upi'].includes(acc.account_type);
          return (
            <div
              key={acc.id}
              className={`p-5 rounded-2xl border shadow-sm ${
                isLiquid ? 'bg-white border-[#CFE0D5]' : 'bg-[#F8FBF9] border-amber-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  {acc.code} · {acc.account_type.replace('_', ' ')}
                </span>
                <Wallet className={`w-4 h-4 ${isLiquid ? 'text-[#14532D]' : 'text-amber-600'}`} />
              </div>
              <h3 className="text-sm font-bold text-gray-900 mt-1">{acc.name}</h3>
              <p className="text-2xl font-black text-gray-900 mt-2">
                ₹{Number(acc.current_balance || 0).toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                {acc.bank_name ? `${acc.bank_name}${acc.account_number ? ` · A/c ${acc.account_number}` : ''}` : acc.notes || 'Active Ledger'}
              </p>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('ledger')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
            activeTab === 'ledger'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Cash &amp; Bank Passbook ({cashBankVouchers.length})
        </button>
        <button
          onClick={() => setActiveTab('reconcile')}
          className={`px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px ${
            activeTab === 'reconcile'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          Gateway, COD &amp; Marketplace Reconciliation
        </button>
      </div>

      {activeTab === 'ledger' && (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-[#F8FBF9] text-gray-500 text-[11px] font-bold uppercase border-b border-gray-100">
              <tr>
                <th className="px-4 py-3">Voucher #</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Account</th>
                <th className="px-4 py-3">Party &amp; Narration</th>
                <th className="px-4 py-3">UTR / Ref</th>
                <th className="px-4 py-3 text-right">Amount (₹)</th>
                <th className="px-4 py-3 text-center">Bank Match</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cashBankVouchers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500 text-xs">
                    No Cash/Bank transactions yet. Use Contra Transfer or Receipt/Payment above, or log any Expense/Payment.
                  </td>
                </tr>
              ) : (
                cashBankVouchers.map((v) => {
                  const isIn = v.voucher_type === 'receipt';
                  return (
                    <tr key={v.id} className="hover:bg-[#F8FBF9]/70">
                      <td className="px-4 py-3 font-mono font-bold text-[#14532D]">{v.voucher_no}</td>
                      <td className="px-4 py-3 text-gray-600">{v.voucher_date}</td>
                      <td className="px-4 py-3 text-xs">
                        <span className="font-semibold text-gray-800">{v.account?.name || 'Default'}</span>
                        {v.contra_account?.name && (
                          <span className="text-blue-700 block">→ {v.contra_account.name}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-gray-900">{v.party_name}</div>
                        <div className="text-[11px] text-gray-500">{v.notes}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600">{v.utr_ref || '-'}</td>
                      <td className={`px-4 py-3 text-right font-bold ${isIn ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {isIn ? '+' : v.voucher_type === 'contra' ? '⇄' : '-'}₹
                        {Number(v.total_amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => handleReconcileVoucher(v.id, v.is_reconciled)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            v.is_reconciled
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-700 border border-amber-200'
                          }`}
                        >
                          {v.is_reconciled ? <ShieldCheck className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                          {v.is_reconciled ? 'Matched' : 'Verify'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'reconcile' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
              <span className="text-xs font-bold uppercase text-gray-500">Razorpay D2C Volume</span>
              <p className="text-xl font-black text-blue-700 mt-1">
                ₹{d2cChannelSummary.razorpayTotal.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
              <span className="text-xs font-bold uppercase text-gray-500">COD D2C Volume</span>
              <p className="text-xl font-black text-amber-700 mt-1">
                ₹{d2cChannelSummary.codTotal.toLocaleString('en-IN')}
              </p>
              <span className="text-[11px] text-gray-500">{d2cChannelSummary.codPendingCount} orders awaiting remittance</span>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
              <span className="text-xs font-bold uppercase text-gray-500">Marketplace Settlements</span>
              <p className="text-xl font-black text-emerald-700 mt-1">
                {(data.settlements || []).filter((s) => s.is_reconciled).length} / {(data.settlements || []).length} Verified
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-x-auto shadow-sm">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-[#F8FBF9] text-gray-500 text-[11px] font-bold uppercase border-b border-gray-100">
                <tr>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Settlement ID</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3 text-right">Net Payout (₹)</th>
                  <th className="px-4 py-3">UTR Reference</th>
                  <th className="px-4 py-3 text-center">Bank Match</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(data.settlements || []).map((st) => (
                  <tr key={st.id} className="hover:bg-[#F8FBF9]/70">
                    <td className="px-4 py-3 font-bold uppercase">{st.channel}</td>
                    <td className="px-4 py-3 font-mono text-xs">{st.settlement_id}</td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {st.period_start} → {st.period_end}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-emerald-700">
                      ₹{Number(st.net_bank_payout || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{st.bank_reference_utr || 'Pending'}</td>
                    <td className="px-4 py-3 text-center">
                      {st.is_reconciled ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Credited &amp; Matched
                        </span>
                      ) : (
                        <button
                          onClick={() => handleReconcileSettlement(st.id)}
                          className="px-3 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#14532D]/90"
                        >
                          Mark Bank Credited
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Contra Transfer Modal */}
      {contraOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold">Contra Transfer (Cash ↔ Bank)</h3>
              <button onClick={() => setContraOpen(false)}><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            {errorMsg && <div className="p-2 rounded-lg bg-rose-50 text-rose-700 text-xs">{errorMsg}</div>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit({ action: 'contra_transfer', ...contraForm, amount: Number(contraForm.amount) }, () => setContraOpen(false));
              }}
              className="space-y-3 text-sm"
            >
              <div>
                <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">From Account *</label>
                <select
                  required
                  value={contraForm.from_account_id}
                  onChange={(e) => setContraForm({ ...contraForm, from_account_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                >
                  <option value="">Select Source Account</option>
                  {(data.accounts || []).map((a) => (
                    <option key={a.id} value={a.id}>{a.name} (₹{Number(a.current_balance || 0).toLocaleString('en-IN')})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">To Account *</label>
                <select
                  required
                  value={contraForm.to_account_id}
                  onChange={(e) => setContraForm({ ...contraForm, to_account_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
                >
                  <option value="">Select Destination Account</option>
                  {(data.accounts || []).map((a) => (
                    <option key={a.id} value={a.id}>{a.name} (₹{Number(a.current_balance || 0).toLocaleString('en-IN')})</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={contraForm.amount}
                    onChange={(e) => setContraForm({ ...contraForm, amount: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={contraForm.voucher_date}
                    onChange={(e) => setContraForm({ ...contraForm, voucher_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200"
                  />
                </div>
              </div>
              <input
                type="text"
                placeholder="Notes / Deposit Slip Ref"
                value={contraForm.notes}
                onChange={(e) => setContraForm({ ...contraForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setContraOpen(false)} className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Confirm Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Receipt / Payment Modal */}
      {entryOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 my-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold">Record Direct Receipt / Payment</h3>
              <button onClick={() => setEntryOpen(false)}><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <ErpOcrScanner
              documentType="bank_receipt_voucher"
              compact
              title="AI UPI / Bank Slip OCR Scanner"
              description="Upload PhonePe/GPay/NEFT/deposit slip — auto-fills amount, UTR & party."
              onExtracted={(ext) => {
                const mode = ['cash', 'bank_transfer', 'upi', 'cheque'].includes(ext.payment_mode)
                  ? ext.payment_mode
                  : 'upi';
                const matchedAcc = (data.accounts || []).find((a) =>
                  mode === 'cash'
                    ? a.account_type === 'cash'
                    : mode === 'upi'
                    ? a.account_type === 'upi'
                    : a.account_type === 'bank'
                );
                setEntryForm((prev) => ({
                  ...prev,
                  voucher_type: ext.voucher_type === 'payment' ? 'payment' : 'receipt',
                  account_id: prev.account_id || matchedAcc?.id || '',
                  amount: ext.amount || ext.total_amount ? String(ext.amount || ext.total_amount) : prev.amount,
                  voucher_date: ext.date || prev.voucher_date,
                  party_name: ext.party_name || ext.vendor || prev.party_name,
                  payment_mode: mode,
                  utr_ref: ext.utr_ref || ext.bill_no || prev.utr_ref,
                  notes: ext.notes || prev.notes,
                }));
              }}
            />
            {errorMsg && <div className="p-2 rounded-lg bg-rose-50 text-rose-700 text-xs">{errorMsg}</div>}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit({ action: 'record_entry', ...entryForm, amount: Number(entryForm.amount) }, () => setEntryOpen(false));
              }}
              className="space-y-3 text-sm"
            >
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={entryForm.voucher_type}
                  onChange={(e) => setEntryForm({ ...entryForm, voucher_type: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 bg-white font-semibold"
                >
                  <option value="receipt">Receipt (+ Money In)</option>
                  <option value="payment">Payment (- Money Out)</option>
                </select>
                <input
                  type="date"
                  value={entryForm.voucher_date}
                  onChange={(e) => setEntryForm({ ...entryForm, voucher_date: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200"
                />
              </div>
              <select
                required
                value={entryForm.account_id}
                onChange={(e) => setEntryForm({ ...entryForm, account_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white"
              >
                <option value="">Select Cash / Bank Account *</option>
                {(data.accounts || []).map((a) => (
                  <option key={a.id} value={a.id}>{a.name} (₹{Number(a.current_balance || 0).toLocaleString('en-IN')})</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Party / Particular *"
                value={entryForm.party_name}
                onChange={(e) => setEntryForm({ ...entryForm, party_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="Amount ₹ *"
                  value={entryForm.amount}
                  onChange={(e) => setEntryForm({ ...entryForm, amount: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 font-bold"
                />
                <input
                  type="text"
                  placeholder="UTR / Cheque #"
                  value={entryForm.utr_ref}
                  onChange={(e) => setEntryForm({ ...entryForm, utr_ref: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 font-mono"
                />
              </div>
              <input
                type="text"
                placeholder="Notes..."
                value={entryForm.notes}
                onChange={(e) => setEntryForm({ ...entryForm, notes: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEntryOpen(false)} className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold">
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Account Modal */}
      {accountOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold">Add Cash / Bank Account</h3>
              <button onClick={() => setAccountOpen(false)}><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSubmit({ action: 'create_account', ...newAccountForm, opening_balance: Number(newAccountForm.opening_balance || 0) }, () => setAccountOpen(false));
              }}
              className="space-y-3 text-sm"
            >
              <input
                type="text"
                required
                placeholder="Account Name (e.g. HDFC Current A/c) *"
                value={newAccountForm.name}
                onChange={(e) => setNewAccountForm({ ...newAccountForm, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={newAccountForm.account_type}
                  onChange={(e) => setNewAccountForm({ ...newAccountForm, account_type: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 bg-white"
                >
                  <option value="bank">Bank Account</option>
                  <option value="cash">Cash Drawer (Galla)</option>
                  <option value="upi">UPI Wallet</option>
                </select>
                <input
                  type="number"
                  placeholder="Opening Bal ₹"
                  value={newAccountForm.opening_balance}
                  onChange={(e) => setNewAccountForm({ ...newAccountForm, opening_balance: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200 font-bold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Bank Name"
                  value={newAccountForm.bank_name}
                  onChange={(e) => setNewAccountForm({ ...newAccountForm, bank_name: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200"
                />
                <input
                  type="text"
                  placeholder="Account / IFSC"
                  value={newAccountForm.account_number}
                  onChange={(e) => setNewAccountForm({ ...newAccountForm, account_number: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-gray-200"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAccountOpen(false)} className="px-4 py-2 rounded-xl bg-gray-100 text-xs font-bold">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold">Create Account</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
