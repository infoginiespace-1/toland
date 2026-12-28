'use client';

import React, { useMemo, useState } from 'react';
import { X, ArrowRightLeft, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface VariantItem {
  id: string;
  product_id: string;
  size: string;
  color?: string | null;
  sku?: string | null;
  stock_qty: number;
  product?: { name: string } | null;
}

export function LotTransferModal({
  isOpen,
  onClose,
  variants,
  onTransferred,
}: {
  isOpen: boolean;
  onClose: () => void;
  variants: VariantItem[];
  onTransferred: () => void;
}) {
  const products = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of variants) {
      if (v.product_id && !map.has(v.product_id)) {
        map.set(v.product_id, v.product?.name || `Product ${v.product_id.slice(0, 6)}`);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [variants]);

  const [sourceProductId, setSourceProductId] = useState('');
  const [targetProductId, setTargetProductId] = useState('');
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const [autoCreate, setAutoCreate] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const sourceVariants = variants.filter(
    (v) => v.product_id === sourceProductId && Number(v.stock_qty || 0) > 0
  );

  const totalToMove = sourceVariants.reduce(
    (s, v) => s + Math.min(Number(qtys[v.id] || 0), Number(v.stock_qty || 0)),
    0
  );

  const handleSelectAllSource = () => {
    const next: Record<string, number> = {};
    for (const v of sourceVariants) next[v.id] = Number(v.stock_qty || 0);
    setQtys(next);
  };

  const handleTransfer = async () => {
    setError(null);
    if (!sourceProductId || !targetProductId || sourceProductId === targetProductId) {
      setError('Please select different Source and Target Lot products.');
      return;
    }
    if (totalToMove <= 0) {
      setError('Enter quantity (> 0) for at least one variant to transfer.');
      return;
    }

    setLoading(true);
    try {
      const items = sourceVariants
        .map((v) => ({
          source_variant_id: v.id,
          qty: Math.min(Number(qtys[v.id] || 0), Number(v.stock_qty || 0)),
        }))
        .filter((i) => i.qty > 0);

      const res = await fetch('/api/admin/erp/stock-ledger/transfer-lot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_product_id: sourceProductId,
          target_product_id: targetProductId,
          items,
          auto_create_variants: autoCreate,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Transfer failed');

      showAppToast(`Transferred ${data.summary.transferred_pcs} pcs cleanly!`, 'success');
      setQtys({});
      onTransferred();
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Transfer failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-6">
      <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#CFE0D5] bg-[#F7FAF8]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-text">Transfer Stock (Lot → Lot)</h2>
              <p className="text-xs text-muted">
                Move stock between Lots with automatic SKU creation and Stock Ledger audit trail.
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
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-[#CFE0D5] bg-[#FAFCFB]">
            <div>
              <label className="block text-[10px] font-bold text-muted uppercase">From Source Lot *</label>
              <select
                value={sourceProductId}
                onChange={(e) => {
                  setSourceProductId(e.target.value);
                  setQtys({});
                }}
                className="mt-1 w-full px-2.5 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-white"
              >
                <option value="">-- Select Source Lot --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold text-muted uppercase">To Target Lot *</label>
              <select
                value={targetProductId}
                onChange={(e) => setTargetProductId(e.target.value)}
                className="mt-1 w-full px-2.5 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-white"
              >
                <option value="">-- Select Target Lot --</option>
                {products
                  .filter((p) => p.id !== sourceProductId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {sourceProductId && (
            <div className="border border-[#CFE0D5] rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 bg-[#F7FAF8] border-b border-[#CFE0D5] text-xs">
                <span className="font-bold text-text">
                  Available Variants ({sourceVariants.length})
                </span>
                <button
                  type="button"
                  onClick={handleSelectAllSource}
                  className="text-primary font-bold hover:underline"
                >
                  Move All Available
                </button>
              </div>
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-primary text-white text-[11px] uppercase sticky top-0">
                    <tr>
                      <th className="p-2 text-left">SKU</th>
                      <th className="p-2 text-left">Color / Size</th>
                      <th className="p-2 text-center">Available</th>
                      <th className="p-2 text-center">Move Qty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3ECE6]">
                    {sourceVariants.map((v) => (
                      <tr key={v.id}>
                        <td className="p-2 font-mono font-semibold">{v.sku || '—'}</td>
                        <td className="p-2">
                          {v.color || '—'} / {v.size}
                        </td>
                        <td className="p-2 text-center font-bold">{v.stock_qty}</td>
                        <td className="p-2 text-center">
                          <input
                            type="number"
                            min={0}
                            max={v.stock_qty}
                            value={qtys[v.id] ?? 0}
                            onChange={(e) =>
                              setQtys((prev) => ({
                                ...prev,
                                [v.id]: Math.max(0, Math.min(v.stock_qty, Number(e.target.value || 0))),
                              }))
                            }
                            className="w-16 px-1.5 py-1 text-center rounded border border-[#CFE0D5]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-text cursor-pointer">
            <input
              type="checkbox"
              checked={autoCreate}
              onChange={(e) => setAutoCreate(e.target.checked)}
            />
            <span>Auto-create missing color/size SKUs in Target Lot</span>
          </label>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#CFE0D5] bg-[#F7FAF8]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#CFE0D5] bg-white text-xs font-bold text-text"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading || totalToMove <= 0}
            onClick={handleTransfer}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{loading ? 'Transferring...' : `Transfer ${totalToMove} Pcs`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
