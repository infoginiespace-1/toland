'use client';

import React, { useState, useMemo } from 'react';
import { BarcodeSvg } from '@/lib/barcode';
import {
  Printer,
  X,
  Tag,
  Package,
  Layers,
  Sparkles,
  CheckCircle2,
  Copy,
  Check,
  Sliders,
  FileText,
} from 'lucide-react';

export interface SizeAllocationItem {
  variant_id: string;
  size: string;
  sku: string;
  planned_qty: number;
  completed_qty?: number;
}

export interface ProductionOrderForTags {
  id: string;
  order_no: string;
  product_id: string;
  variant_id: string | null;
  planned_qty: number;
  completed_qty: number;
  status: string;
  size_allocations?: SizeAllocationItem[];
  created_at: string;
  product?: {
    id: string;
    name: string;
    slug?: string;
    mrp?: number;
    base_price?: number;
    hsn_code?: string;
  };
  variant?: {
    id: string;
    size: string;
    sku: string;
    fit?: string | null;
    wash?: string | null;
    barcode?: string | null;
    price?: number;
  };
}

interface PriceTagBarcodeModalProps {
  order: ProductionOrderForTags;
  variants?: Array<{
    id: string;
    product_id: string;
    size: string;
    fit?: string | null;
    wash?: string | null;
    sku: string;
    barcode?: string | null;
  }>;
  onClose: () => void;
}

export function PriceTagBarcodeModal({
  order,
  variants = [],
  onClose,
}: PriceTagBarcodeModalProps) {
  const [tab, setTab] = useState<'hang_tag' | 'polybag_sticker' | 'carton_slip'>('hang_tag');
  const [printMode, setPrintMode] = useState<'sample' | 'full_batch' | 'custom'>('sample');
  const [customQuantities, setCustomQuantities] = useState<Record<string, number>>({});
  const [pcsPerCarton, setPcsPerCarton] = useState('50');
  const [copiedSku, setCopiedSku] = useState<string | null>(null);

  // Fallback date: Month Year (e.g., Nov 2026)
  const pkdDate = useMemo(() => {
    const d = order.created_at ? new Date(order.created_at) : new Date();
    return d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }).toUpperCase();
  }, [order.created_at]);

  // Extract all variant items in this batch
  const items = useMemo(() => {
    if (order.size_allocations && order.size_allocations.length > 0) {
      return order.size_allocations.map((alloc) => {
        const fullVar = variants.find((v) => v.id === alloc.variant_id);
        const qty = alloc.completed_qty ?? alloc.planned_qty ?? 1;
        return {
          variantId: alloc.variant_id,
          size: alloc.size,
          sku: alloc.sku || fullVar?.sku || `TLD-${order.order_no}-${alloc.size}`,
          barcode: fullVar?.barcode || alloc.sku || `TLD-${order.order_no}-${alloc.size}`,
          fit: fullVar?.fit || 'Regular Fit',
          wash: fullVar?.wash || 'Raw Indigo Stonewash',
          qty: Math.max(1, qty),
        };
      });
    }

    if (order.variant) {
      const qty = order.completed_qty || order.planned_qty || 1;
      return [
        {
          variantId: order.variant.id,
          size: order.variant.size,
          sku: order.variant.sku,
          barcode: order.variant.barcode || order.variant.sku,
          fit: order.variant.fit || 'Regular Fit',
          wash: order.variant.wash || 'Standard Stonewash',
          qty: Math.max(1, qty),
        },
      ];
    }

    // Default fallback
    return [
      {
        variantId: 'std',
        size: '32',
        sku: `${order.product?.slug?.toUpperCase() || 'TLD'}-32`,
        barcode: `${order.product?.slug?.toUpperCase() || 'TLD'}-32`,
        fit: 'Regular Fit',
        wash: 'Raw Stonewash',
        qty: order.completed_qty || order.planned_qty || 50,
      },
    ];
  }, [order, variants]);

  // Product price & details
  const productName = order.product?.name || 'TOLAND Premium Denim Jeans';
  const mrp = Number(order.product?.mrp || 1999);
  const hsnCode = order.product?.hsn_code || '620342';

  // Calculate items to print based on printMode
  const printableList = useMemo(() => {
    const list: Array<{
      variantId: string;
      size: string;
      sku: string;
      barcode: string;
      fit: string;
      wash: string;
      tagIndex: number;
      totalOfSize: number;
    }> = [];

    items.forEach((item) => {
      let printCount = 1;
      if (printMode === 'full_batch') {
        printCount = item.qty;
      } else if (printMode === 'custom') {
        printCount = customQuantities[item.variantId] ?? 1;
      }

      for (let i = 0; i < printCount; i++) {
        list.push({
          ...item,
          tagIndex: i + 1,
          totalOfSize: printCount,
        });
      }
    });

    return list;
  }, [items, printMode, customQuantities]);

  const handleCopy = (txt: string) => {
    navigator.clipboard.writeText(txt);
    setCopiedSku(txt);
    setTimeout(() => setCopiedSku(null), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:p-0 print:bg-white print:fixed print:inset-0">
      <div className="bg-white rounded-3xl max-w-4xl w-full p-4 sm:p-8 shadow-2xl border border-[#CFE0D5] space-y-5 sm:space-y-6 max-h-[95vh] overflow-y-auto print:shadow-none print:border-none print:max-w-full print:p-0">
        {/* Top Header - Hidden in Print */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 print:hidden">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Tag className="w-4 h-4" />
              </span>
              <h2 className="text-lg font-black text-slate-900">
                Garment Price Tag &amp; Barcode Generator
              </h2>
            </div>
            <p className="text-xs text-muted">
              Batch: <strong className="font-mono text-primary">{order.order_no}</strong> · {productName}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-hover shadow-md transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Tags ({printableList.length} Labels)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Selection & Print Options Bar - Hidden in Print */}
        <div className="space-y-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 p-1.5 rounded-2xl bg-surface-alt border border-border text-xs">
            {/* Tabs */}
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setTab('hang_tag')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
                  tab === 'hang_tag'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted hover:text-text'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>Price Hang-Tags (Retail)</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('polybag_sticker')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
                  tab === 'polybag_sticker'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted hover:text-text'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Polybag Barcode Stickers (50×30mm)</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('carton_slip')}
                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold transition cursor-pointer ${
                  tab === 'carton_slip'
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-muted hover:text-text'
                }`}
              >
                <Package className="w-3.5 h-3.5" />
                <span>Master Carton Slip</span>
              </button>
            </div>

            {/* Print Quantity Controls */}
            {tab !== 'carton_slip' && (
              <div className="flex items-center gap-2 px-2 py-1">
                <span className="text-3xs font-bold uppercase tracking-wider text-muted">
                  Print Count:
                </span>
                <select
                  value={printMode}
                  onChange={(e) => setPrintMode(e.target.value as any)}
                  className="px-2.5 py-1 rounded-lg border border-border bg-white text-xs font-semibold text-text focus:outline-none focus:border-primary"
                >
                  <option value="sample">1 Sample per Size ({items.length} Tags)</option>
                  <option value="full_batch">
                    Full Batch Quantity ({items.reduce((s, i) => s + i.qty, 0)} Tags)
                  </option>
                  <option value="custom">Custom Quantities</option>
                </select>
              </div>
            )}

            {tab === 'carton_slip' && (
              <div className="flex items-center gap-2 px-2 py-1">
                <span className="text-3xs font-bold uppercase tracking-wider text-muted">
                  Carton Size:
                </span>
                <select
                  value={pcsPerCarton}
                  onChange={(e) => setPcsPerCarton(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-border bg-white text-xs font-semibold text-text"
                >
                  <option value="25">25 Pcs / Box</option>
                  <option value="50">50 Pcs / Box</option>
                  <option value="100">100 Pcs / Bale</option>
                </select>
              </div>
            )}
          </div>

          {/* Custom Quantity Inputs if printMode === 'custom' */}
          {printMode === 'custom' && tab !== 'carton_slip' && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center gap-4 text-xs animate-in fade-in">
              <span className="font-bold text-amber-900">Custom Count per Size:</span>
              {items.map((it) => (
                <label key={it.variantId} className="flex items-center gap-1.5 font-bold">
                  <span>Size {it.size}:</span>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={customQuantities[it.variantId] ?? 1}
                    onChange={(e) =>
                      setCustomQuantities((prev) => ({
                        ...prev,
                        [it.variantId]: Math.max(1, Number(e.target.value || 1)),
                      }))
                    }
                    className="w-16 px-2 py-1 rounded border border-amber-300 bg-white font-mono text-center"
                  />
                </label>
              ))}
            </div>
          )}
        </div>

        {/* =================================================================== */}
        {/* PREVIEW & PRINTABLE CANVAS */}
        {/* =================================================================== */}

        {/* 1. HANG-TAGS VIEW (Retail Luxury Fashion Tag) */}
        {tab === 'hang_tag' && (
          <div className="space-y-4">
            <div className="text-xs font-bold text-muted flex items-center justify-between print:hidden">
              <span>Preview (Showing {printableList.length} Tags)</span>
              <span className="text-3xs text-muted">
                Standard Apparel Tag Size: 50mm × 100mm (2&quot; × 4&quot;)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6 max-h-[520px] overflow-y-auto p-2 print:grid-cols-2 print:gap-4 print:max-h-none print:overflow-visible print:p-0">
              {printableList.map((tagItem, idx) => (
                <div
                  key={idx}
                  className="relative w-full max-w-[280px] mx-auto rounded-2xl border-2 border-slate-900 bg-white p-5 shadow-md flex flex-col justify-between text-slate-900 space-y-3 print:shadow-none print:border-slate-800 break-inside-avoid"
                  style={{ minHeight: '380px' }}
                >
                  {/* Kimble Punch Hole Indicator */}
                  <div className="w-3.5 h-3.5 rounded-full border-2 border-slate-900 mx-auto bg-slate-100 flex items-center justify-center shrink-0 mb-1" />

                  {/* Brand Header */}
                  <div className="text-center border-b border-slate-200 pb-2">
                    <h1 className="text-lg font-black tracking-widest text-slate-900 uppercase">
                      TOLAND
                    </h1>
                    <span className="text-[8px] font-mono tracking-widest uppercase text-slate-500 block">
                      Authentic Denim Mill · Nalanda
                    </span>
                  </div>

                  {/* Garment Title & Specs */}
                  <div className="space-y-1 text-center">
                    <h3 className="text-xs font-bold leading-tight line-clamp-2">
                      {productName}
                    </h3>
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold text-slate-700">
                      <span>{tagItem.fit}</span>
                      <span>·</span>
                      <span>{tagItem.wash}</span>
                    </div>
                  </div>

                  {/* Waist Size Badge */}
                  <div className="border-y-2 border-slate-900 py-1.5 text-center bg-slate-50">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Waist Size
                    </div>
                    <div className="text-2xl font-black font-mono tracking-tight text-slate-900">
                      {tagItem.size} <span className="text-xs font-normal text-slate-500">/ 81 cm</span>
                    </div>
                  </div>

                  {/* Scannable Code-128 Barcode */}
                  <div className="pt-1 flex flex-col items-center justify-center text-center">
                    <BarcodeSvg value={tagItem.barcode} height={40} barWidth={1.3} showText={true} />
                  </div>

                  {/* MRP & Compliance Pricing Box */}
                  <div className="pt-2 border-t border-slate-200 space-y-0.5 text-center">
                    <div className="text-base font-black text-slate-900">
                      M.R.P.: ₹{mrp.toLocaleString('en-IN')}.00
                    </div>
                    <div className="text-[8px] text-slate-500 font-medium">
                      (Inclusive of all taxes)
                    </div>
                  </div>

                  {/* Legal Metrology Footer */}
                  <div className="text-[7.5px] leading-tight text-slate-500 border-t border-slate-200 pt-2 space-y-0.5">
                    <div className="flex justify-between font-mono">
                      <span>HSN: {hsnCode}</span>
                      <span>PKD: {pkdDate}</span>
                    </div>
                    <p className="line-clamp-2">
                      <strong>Mfg &amp; Mkt by:</strong> TOLAND, Nalanda, Bihar - 803101
                    </p>
                    <p>
                      <strong>Support:</strong> care@toland.in | +91 87971 86001
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 2. POLYBAG BARCODE STICKERS (Compact 50×30mm Thermal Stickers) */}
        {tab === 'polybag_sticker' && (
          <div className="space-y-4">
            <div className="text-xs font-bold text-muted flex items-center justify-between print:hidden">
              <span>Polybag Thermal Sticker Grid ({printableList.length} Labels)</span>
              <span className="text-3xs text-muted">Thermal Roll: 50mm × 30mm (2&quot; × 1.2&quot;)</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 max-h-[500px] overflow-y-auto p-2 print:grid-cols-3 print:gap-3 print:max-h-none print:overflow-visible print:p-0">
              {printableList.map((tagItem, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-800 bg-white p-3 shadow-sm flex flex-col justify-between text-slate-900 space-y-1.5 print:shadow-none break-inside-avoid"
                  style={{ minHeight: '140px' }}
                >
                  <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider border-b border-slate-200 pb-1">
                    <span>TOLAND</span>
                    <span className="font-mono text-primary">SZ {tagItem.size}</span>
                  </div>

                  <p className="text-[11px] font-bold text-slate-800 truncate">
                    {productName}
                  </p>

                  <div className="flex items-center justify-center py-1">
                    <BarcodeSvg value={tagItem.barcode} height={32} barWidth={1.1} showText={true} />
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-black border-t border-slate-200 pt-1">
                    <span>MRP: ₹{mrp}</span>
                    <span className="font-mono text-[8px] text-slate-500">{pkdDate}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. MASTER CARTON SLIP (Box Logistics Slip) */}
        {tab === 'carton_slip' && (
          <div className="rounded-2xl border-2 border-slate-900 bg-white p-6 sm:p-8 space-y-6 text-slate-900 max-w-2xl mx-auto shadow-sm">
            <div className="flex justify-between items-start border-b-2 border-slate-900 pb-4">
              <div>
                <h1 className="text-xl font-black uppercase tracking-widest text-slate-900">
                  TOLAND DISPATCH &amp; CARTON SLIP
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  Direct Mill Manufacturing Unit, Nalanda 803101 (Bihar)
                </p>
              </div>
              <div className="text-right">
                <span className="font-mono text-lg font-black text-primary">
                  {order.order_no}
                </span>
                <p className="text-xs text-slate-600 font-mono">
                  {new Date().toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-3xs uppercase font-bold text-slate-500 block">Style Name</span>
                <span className="text-sm font-black text-slate-900">{productName}</span>
              </div>
              <div>
                <span className="text-3xs uppercase font-bold text-slate-500 block">Packing Standard</span>
                <span className="text-sm font-black text-slate-900">
                  {pcsPerCarton} Pieces per Master Carton
                </span>
              </div>
            </div>

            {/* Size Ratio Breakdown Table */}
            <div className="overflow-x-auto border border-slate-300 rounded-xl overflow-hidden text-xs">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-100 border-b border-slate-300 text-3xs uppercase font-black">
                  <tr>
                    <th className="p-2.5">Waist Size</th>
                    <th className="p-2.5">SKU Code</th>
                    <th className="p-2.5 text-center">Batch Quantity</th>
                    <th className="p-2.5 text-right">QC Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {items.map((it, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="p-2.5 font-black text-sm">Size {it.size}</td>
                      <td className="p-2.5 font-mono text-xs">{it.sku}</td>
                      <td className="p-2.5 text-center font-black font-mono text-sm">{it.qty} PCS</td>
                      <td className="p-2.5 text-right">
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>PASS</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 font-black text-sm border-t-2 border-slate-400">
                    <td colSpan={2} className="p-2.5 uppercase tracking-wider">
                      Total Carton Units
                    </td>
                    <td className="p-2.5 text-center font-mono">
                      {items.reduce((s, i) => s + i.qty, 0)} PCS
                    </td>
                    <td className="p-2.5 text-right text-xs">
                      {Math.ceil(items.reduce((s, i) => s + i.qty, 0) / Number(pcsPerCarton))} Cartons
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Master Barcode */}
            <div className="flex flex-col items-center justify-center p-4 border border-dashed border-slate-300 rounded-xl bg-slate-50/50">
              <BarcodeSvg
                value={`BOX-${order.order_no}`}
                height={48}
                barWidth={1.5}
                showText={true}
              />
              <span className="text-[11px] text-slate-500 mt-1 font-mono">
                BOX ID: BOX-{order.order_no} · NALANDA DISPATCH
              </span>
            </div>

            {/* Verification Sign-offs */}
            <div className="grid grid-cols-2 gap-8 pt-4 border-t border-slate-300 text-xs text-slate-600">
              <div>
                <div className="border-b border-slate-400 pb-1 mb-1 font-semibold">
                  QC &amp; Finishing Supervisor:
                </div>
                <span className="text-3xs text-slate-500">Sign &amp; Stamp</span>
              </div>
              <div>
                <div className="border-b border-slate-400 pb-1 mb-1 font-semibold">
                  Warehouse Packing Handler:
                </div>
                <span className="text-3xs text-slate-500">Sign &amp; Stamp</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
