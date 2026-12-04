'use client';

import React, { useState } from 'react';
import {
  X,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileText,
} from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface Product {
  id: string;
  name: string;
  base_price: number;
}

interface Variant {
  id: string;
  product_id: string;
  size: string;
  sku: string;
  price: number;
  stock_qty: number;
}

interface ExtractedItem {
  row_id: number;
  selected: boolean;
  code: string;
  last2: string;
  lot_no: string;
  fabric_or_fit: string;
  color: string;
  size: string;
  qty: number;
  unit_price: number;
  product_id: string;
  product_name: string;
  variant_id: string;
  sku: string;
  available_stock: number;
  match_status: 'exact' | 'partial' | 'unmatched';
  candidate_variants: Array<{
    id: string;
    sku: string;
    color: string;
    size: string;
    stock_qty: number;
    price: number;
  }>;
}

export function OrderSlipImporterModal({
  open,
  onClose,
  products,
  variants,
  onSynced,
}: {
  open: boolean;
  onClose: () => void;
  products: Product[];
  variants: Variant[];
  onSynced: () => void;
}) {
  const [extracting, setExtracting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncResult, setSyncResult] = useState<any | null>(null);

  const [customerName, setCustomerName] = useState('');
  const [shopName, setShopName] = useState('');
  const [mobile, setMobile] = useState('');
  const [city, setCity] = useState('');
  const [customerType, setCustomerType] = useState('Retailer');
  const [orderDate, setOrderDate] = useState(new Date().toISOString().split('T')[0]);
  const [salesExec, setSalesExec] = useState('');

  const [oldPaymentCleared, setOldPaymentCleared] = useState('0');
  const [advanceAmount, setAdvanceAmount] = useState('0');
  const [paymentMode, setPaymentMode] = useState('cash');
  const [gstPercent, setGstPercent] = useState('5');
  const [specialNote, setSpecialNote] = useState('');

  const [deductStock, setDeductStock] = useState(true);
  const [syncAccounting, setSyncAccounting] = useState(true);
  const [createFollowup, setCreateFollowup] = useState(true);

  const [items, setItems] = useState<ExtractedItem[]>([]);

  if (!open) return null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSyncResult(null);
    setExtracting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/admin/erp/wholesale/import-slip', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to extract order slip');

      const ex = data.extracted;
      setCustomerName(ex.customer_name || '');
      setShopName(ex.shop_name || '');
      setMobile(ex.mobile || '');
      setCity(ex.city || '');
      setCustomerType(ex.customer_type || 'Retailer');
      setOrderDate(ex.order_date || new Date().toISOString().split('T')[0]);
      setSalesExec(ex.sales_executive || '');
      setOldPaymentCleared(String(ex.old_payment_cleared || 0));
      setAdvanceAmount(String(ex.advance_amount || 0));
      setPaymentMode(ex.payment_mode || 'cash');
      setSpecialNote(ex.special_instructions || '');
      setCreateFollowup(Boolean(ex.special_instructions));
      setItems(Array.isArray(ex.items) ? ex.items : []);
      showAppToast(`Extracted ${ex.items?.length || 0} items from order slip`, 'success');
    } catch (err: any) {
      setError(err?.message || 'Extraction failed');
    } finally {
      setExtracting(false);
      e.target.value = '';
    }
  };

  const updateItem = (idx: number, patch: Partial<ExtractedItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleProductSwitch = (idx: number, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    const pVars = variants.filter((v) => v.product_id === productId);
    const firstVar = pVars[0];
    updateItem(idx, {
      product_id: productId,
      product_name: prod?.name || 'Selected Product',
      variant_id: firstVar?.id || '',
      sku: firstVar?.sku || '',
      size: firstVar?.size || '',
      available_stock: Number(firstVar?.stock_qty || 0),
      unit_price: Number(firstVar?.price || prod?.base_price || 0),
      match_status: firstVar ? 'partial' : 'unmatched',
      candidate_variants: pVars.map((v) => ({
        id: v.id,
        sku: v.sku,
        color: '',
        size: v.size,
        stock_qty: Number(v.stock_qty || 0),
        price: Number(v.price || prod?.base_price || 0),
      })),
    });
  };

  const handleVariantSwitch = (idx: number, variantId: string) => {
    const item = items[idx];
    const cand = item.candidate_variants.find((c) => c.id === variantId);
    const globalVar = variants.find((v) => v.id === variantId);
    const chosen = cand || globalVar;
    if (!chosen) return;
    updateItem(idx, {
      variant_id: chosen.id,
      sku: chosen.sku,
      size: chosen.size,
      available_stock: Number(chosen.stock_qty || 0),
      unit_price: item.unit_price > 0 ? item.unit_price : Number(chosen.price || 0),
      match_status: 'exact',
    });
  };

  const selectedItems = items.filter((i) => i.selected && i.qty > 0);
  const estSubtotal = selectedItems.reduce((s, i) => s + i.qty * i.unit_price, 0);
  const exactCount = items.filter((i) => i.match_status === 'exact').length;

  const handleConfirmSync = async () => {
    setError(null);
    if (!customerName.trim() || !mobile.trim() || selectedItems.length === 0) {
      setError('Customer name, mobile number, and at least 1 selected item are required.');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/erp/wholesale/import-slip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_sync',
          customer: {
            name: customerName,
            company: shopName,
            phone: mobile,
            city,
            customer_type: customerType,
          },
          order: {
            order_date: orderDate,
            sales_executive: salesExec,
            gst_percent: Number(gstPercent || 0),
            status: deductStock ? 'dispatched' : 'confirmed',
            deduct_stock: deductStock,
            notes: specialNote,
            items: selectedItems,
          },
          payments: {
            old_payment_cleared: Number(oldPaymentCleared || 0),
            advance_amount: Number(advanceAmount || 0),
            payment_mode: paymentMode,
            sync_accounting: syncAccounting,
          },
          followup: {
            create_followup: createFollowup,
            note: specialNote,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sync failed');
      setSyncResult(data.syncSummary);
      showAppToast('Order Slip synced across modules!', 'success');
      onSynced();
    } catch (err: any) {
      setError(err?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#CFE0D5] bg-[#F7FAF8]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-text">
                Import Order Book Slip (Photo / PDF)
              </h2>
              <p className="text-xs text-muted">
                AI reads handwritten slips, matches last-2-digit Lot SKUs & syncs Orders, Stock, CRM & Cash/Bank.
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Upload box */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-dashed border-primary/40 bg-primary/5">
            <div className="flex items-center gap-3">
              <Sparkles className="w-5 h-5 text-primary shrink-0" />
              <div>
                <p className="text-xs font-bold text-text">
                  Upload TOLAND Order Book Slip Photo or PDF
                </p>
                <p className="text-[11px] text-muted">
                  Auto-resolves ditto (&quot;) marks, margin payments & Lot numbers (`DM037`..`LN05`).
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider cursor-pointer hover:bg-primary-hover shrink-0">
              {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{extracting ? 'Reading Slip...' : 'Select Photo / PDF'}</span>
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

          {syncResult && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
              <div className="font-black flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Order Slip Synced Successfully!</span>
              </div>
              <p>
                Quote: <strong>{syncResult.wholesale_order?.quote_no}</strong> | Customer:{' '}
                <strong>{syncResult.customer?.action || 'linked'}</strong> | Stock Deducted:{' '}
                <strong>{syncResult.stock_deducted_count} SKUs</strong> | Vouchers Posted:{' '}
                <strong>{syncResult.vouchers_posted}</strong> | Follow-up:{' '}
                <strong>{syncResult.followup_created ? 'Created' : 'Skipped'}</strong>
              </p>
            </div>
          )}

          {items.length > 0 && (
            <>
              {/* Customer & Header Fields */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Customer Name *</label>
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Shop / Firm</label>
                  <input
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Mobile *</label>
                  <input
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">City & Type</label>
                  <div className="mt-1 flex gap-1.5">
                    <input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City"
                      className="w-1/2 px-2 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                    />
                    <select
                      value={customerType}
                      onChange={(e) => setCustomerType(e.target.value)}
                      className="w-1/2 px-1.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                    >
                      <option value="Retailer">Retailer</option>
                      <option value="Wholesale">Wholesale</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Order Date</label>
                  <input
                    type="date"
                    value={orderDate}
                    onChange={(e) => setOrderDate(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Sales Executive</label>
                  <input
                    value={salesExec}
                    onChange={(e) => setSalesExec(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Old Payment Cleared (₹)</label>
                  <input
                    type="number"
                    value={oldPaymentCleared}
                    onChange={(e) => setOldPaymentCleared(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-muted uppercase">Order Advance (₹)</label>
                  <input
                    type="number"
                    value={advanceAmount}
                    onChange={(e) => setAdvanceAmount(e.target.value)}
                    className="mt-1 w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                </div>
              </div>

              {/* Items Table */}
              <div className="border border-[#CFE0D5] rounded-xl overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-primary text-white text-[11px] uppercase">
                    <tr>
                      <th className="p-2 text-center">Use</th>
                      <th className="p-2 text-left">Slip Code</th>
                      <th className="p-2 text-left">Matched Lot / Product</th>
                      <th className="p-2 text-left">Variant (Color/Size)</th>
                      <th className="p-2 text-center">Stock</th>
                      <th className="p-2 text-center">Qty</th>
                      <th className="p-2 text-right">Rate (₹)</th>
                      <th className="p-2 text-center">Match</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3ECE6]">
                    {items.map((it, idx) => (
                      <tr key={it.row_id} className={it.match_status === 'unmatched' ? 'bg-red-50/40' : ''}>
                        <td className="p-2 text-center">
                          <input
                            type="checkbox"
                            checked={it.selected}
                            onChange={(e) => updateItem(idx, { selected: e.target.checked })}
                          />
                        </td>
                        <td className="p-2">
                          <div className="font-bold text-text">{it.code || '—'}</div>
                          <div className="text-[10px] text-muted">
                            {it.fabric_or_fit} · {it.color} {it.size ? `· ${it.size}` : ''}
                          </div>
                        </td>
                        <td className="p-2 min-w-[180px]">
                          <select
                            value={it.product_id}
                            onChange={(e) => handleProductSwitch(idx, e.target.value)}
                            className="w-full px-2 py-1 text-xs rounded border border-[#CFE0D5] bg-white"
                          >
                            <option value="">-- Unmatched (Select Lot) --</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 min-w-[170px]">
                          <select
                            value={it.variant_id}
                            onChange={(e) => handleVariantSwitch(idx, e.target.value)}
                            className="w-full px-2 py-1 text-xs rounded border border-[#CFE0D5] bg-white"
                          >
                            <option value="">-- Select Size/SKU --</option>
                            {it.candidate_variants.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.sku} ({v.color ? `${v.color}/` : ''}{v.size}: {v.stock_qty})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2 text-center font-bold">{it.available_stock}</td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min={1}
                            value={it.qty}
                            onChange={(e) => updateItem(idx, { qty: Math.max(1, Number(e.target.value || 1)) })}
                            className="w-14 px-1.5 py-1 text-center rounded border border-[#CFE0D5]"
                          />
                        </td>
                        <td className="p-2 text-right">
                          <input
                            type="number"
                            min={0}
                            value={it.unit_price}
                            onChange={(e) => updateItem(idx, { unit_price: Math.max(0, Number(e.target.value || 0)) })}
                            className="w-20 px-1.5 py-1 text-right rounded border border-[#CFE0D5]"
                          />
                        </td>
                        <td className="p-2 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              it.match_status === 'exact'
                                ? 'bg-emerald-100 text-emerald-700'
                                : it.match_status === 'partial'
                                  ? 'bg-amber-100 text-amber-700'
                                  : 'bg-red-100 text-red-700'
                            }`}
                          >
                            {it.match_status === 'exact'
                              ? 'Exact'
                              : it.match_status === 'partial'
                                ? 'Check'
                                : 'Unmatched'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Bottom Sync Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
                <div className="space-y-2">
                  <label className="block text-[10px] font-bold text-muted uppercase">
                    Special Instructions / Follow-up Note
                  </label>
                  <input
                    value={specialNote}
                    onChange={(e) => setSpecialNote(e.target.value)}
                    placeholder="e.g. Daily payment करना चाहते है।"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5]"
                  />
                  <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold text-text">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={deductStock}
                        onChange={(e) => setDeductStock(e.target.checked)}
                      />
                      <span>Deduct Stock &amp; Log Ledger</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={syncAccounting}
                        onChange={(e) => setSyncAccounting(e.target.checked)}
                      />
                      <span>Post to Cash &amp; Bank</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={createFollowup}
                        onChange={(e) => setCreateFollowup(e.target.checked)}
                      />
                      <span>Create Follow-up</span>
                    </label>
                  </div>
                </div>
                <div className="flex flex-col justify-between text-xs bg-white p-3 rounded-xl border border-[#E3ECE6]">
                  <div className="flex justify-between">
                    <span className="text-muted">Matched Exact / Total Rows:</span>
                    <span className="font-bold">{exactCount} / {items.length}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted">Payment Mode &amp; GST %:</span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={paymentMode}
                        onChange={(e) => setPaymentMode(e.target.value)}
                        className="px-1.5 py-0.5 rounded border border-[#CFE0D5]"
                      >
                        <option value="cash">Cash</option>
                        <option value="upi">UPI</option>
                        <option value="bank_transfer">Bank</option>
                      </select>
                      <input
                        type="number"
                        value={gstPercent}
                        onChange={(e) => setGstPercent(e.target.value)}
                        className="w-12 px-1.5 py-0.5 text-right rounded border border-[#CFE0D5]"
                      />
                      <span>%</span>
                    </div>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-[#E3ECE6] text-sm font-black">
                    <span>Estimated Subtotal ({selectedItems.length} rows):</span>
                    <span className="text-primary">₹{estSubtotal.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#CFE0D5] bg-[#F7FAF8]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#CFE0D5] bg-white text-xs font-bold text-text hover:bg-surface-2"
          >
            Close
          </button>
          <button
            type="button"
            disabled={syncing || items.length === 0}
            onClick={handleConfirmSync}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover disabled:opacity-50"
          >
            {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{syncing ? 'Syncing...' : `Confirm & Sync (${selectedItems.length} Items)`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
