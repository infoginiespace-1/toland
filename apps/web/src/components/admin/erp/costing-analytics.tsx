'use client';

import React, { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  Calculator,
  TrendingUp,
  Percent,
  Scissors,
  Layers,
  Sparkles,
  PieChart,
  ArrowRight,
  ShieldCheck,
  Package,
  CheckCircle2,
  DollarSign,
  ChevronRight,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { OperationRatesModal } from './operation-rates-modal';

interface LotCostingRow {
  id: string;
  style_name: string;
  product_id?: string | null;
  target_cost_per_piece: number;
  fabric_cost: number;
  trims_cost: number;
  labor_cost: number;
  washing_cost: number;
  overhead_cost: number;
  product?: {
    id: string;
    name: string;
    base_price?: number;
    mrp?: number;
  } | null;
}

interface RateMasterRow {
  id: string;
  operation_name: string;
  rate_per_piece: number;
  remarks?: string | null;
}

interface Product {
  id: string;
  name: string;
  price?: number;
  labor_cost_per_piece?: number;
  overhead_cost_per_piece?: number;
}

interface Bom {
  id: string;
  product_id: string;
  qty_per_piece: number;
  scrap_percent: number;
  raw_material?: {
    id: string;
    name: string;
    unit_price: number;
    category: string;
  };
}

interface ProductionOrder {
  id: string;
  order_no: string;
  status: string;
  planned_qty: number;
  completed_qty: number;
}

interface ProductionOperationRate {
  id: string;
  code: string;
  name: string;
  section: string;
  piece_rate: number;
  sequence_order: number;
}

interface CostingAnalyticsProps {
  products: Product[];
  boms: Bom[];
  productionOrders: ProductionOrder[];
  operations?: ProductionOperationRate[];
  lotCostings?: LotCostingRow[];
  rateMaster?: RateMasterRow[];
}

export function CostingAnalytics({
  products = [],
  boms = [],
  productionOrders = [],
  operations = [],
  lotCostings = [],
  rateMaster = [],
}: CostingAnalyticsProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'net_costing' | 'rate_master' | 'costing' | 'marker' | 'throughput'>('net_costing');
  const [costingSearch, setCostingSearch] = useState('');
  const [costingStatusFilter, setCostingStatusFilter] = useState<'ALL' | 'DIRECTOR' | 'ADHOORA'>('ALL');
  const [ratesModalOpen, setRatesModalOpen] = useState(false);

  // Selected product for costing
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id || '');

  // Cost Parameters State (Live Simulator)
  const [costParams, setCostParams] = useState({
    fabricMeters: 1.35,
    fabricRatePerMeter: 165,
    fabricScrapPct: 5,
    trimsAndAccessories: 38, // Buttons, rivets, zippers, labels, pocketing
    cmtStitchingLabor: 68, // Operation piece rates sum
    washLaundryCost: 42, // Enzyme / stone wash & tint
    finishingAndPacking: 18, // Trimming, iron, polybag, carton
    wholesaleSellPrice: 550,
    retailSellPrice: 1499,
  });

  const liveOpRates = useMemo(() => {
    const cutting = operations
      .filter((o) => String(o.section).toLowerCase() === 'cutting')
      .reduce((s, o) => s + Number(o.piece_rate || 0), 0);
    const fullPiece = operations
      .filter(
        (o) =>
          String(o.section).toLowerCase() === 'stitching' &&
          o.name.toLowerCase().includes('full')
      )
      .reduce((s, o) => s + Number(o.piece_rate || 0), 0);
    const sectional = operations
      .filter(
        (o) =>
          String(o.section).toLowerCase() === 'stitching' &&
          !o.name.toLowerCase().includes('full')
      )
      .reduce((s, o) => s + Number(o.piece_rate || 0), 0);
    const finishingAndPacking = operations
      .filter(
        (o) =>
          String(o.section).toLowerCase() === 'finishing' ||
          String(o.section).toLowerCase() === 'packing'
      )
      .reduce((s, o) => s + Number(o.piece_rate || 0), 0);

    return {
      cutting: Math.round(cutting * 100) / 100,
      fullPiece: Math.round(fullPiece * 100) / 100,
      sectional: Math.round(sectional * 100) / 100,
      finishingAndPacking: Math.round(finishingAndPacking * 100) / 100,
    };
  }, [operations]);

  // Size Ratio Calculator State
  const [markerOrderQty, setMarkerOrderQty] = useState<number>(1200);
  const [sizeRatios, setSizeRatios] = useState({
    r28: 1,
    r30: 2,
    r32: 3,
    r34: 3,
    r36: 2,
    r38: 1,
  });

  // Live Unit Economics Calculation
  const unitEconomics = useMemo(() => {
    const rawFabricCost = costParams.fabricMeters * costParams.fabricRatePerMeter;
    const fabricWithScrap = rawFabricCost * (1 + costParams.fabricScrapPct / 100);

    const totalLandedCost =
      fabricWithScrap +
      costParams.trimsAndAccessories +
      costParams.cmtStitchingLabor +
      costParams.washLaundryCost +
      costParams.finishingAndPacking;

    const wholesaleProfit = costParams.wholesaleSellPrice - totalLandedCost;
    const wholesaleMarginPct =
      costParams.wholesaleSellPrice > 0
        ? Math.round((wholesaleProfit / costParams.wholesaleSellPrice) * 1000) / 10
        : 0;

    const retailProfit = costParams.retailSellPrice - totalLandedCost;
    const retailMarginPct =
      costParams.retailSellPrice > 0
        ? Math.round((retailProfit / costParams.retailSellPrice) * 1000) / 10
        : 0;

    const fabricSharePct = Math.round((fabricWithScrap / totalLandedCost) * 100);
    const laborSharePct = Math.round((costParams.cmtStitchingLabor / totalLandedCost) * 100);
    const washSharePct = Math.round((costParams.washLaundryCost / totalLandedCost) * 100);
    const trimsSharePct = Math.round((costParams.trimsAndAccessories / totalLandedCost) * 100);
    const finishingSharePct = 100 - fabricSharePct - laborSharePct - washSharePct - trimsSharePct;

    return {
      fabricCost: fabricWithScrap,
      totalLandedCost: Math.round(totalLandedCost * 10) / 10,
      wholesaleProfit: Math.round(wholesaleProfit * 10) / 10,
      wholesaleMarginPct,
      retailProfit: Math.round(retailProfit * 10) / 10,
      retailMarginPct,
      fabricSharePct,
      laborSharePct,
      washSharePct,
      trimsSharePct,
      finishingSharePct,
    };
  }, [costParams]);

  // Marker Breakdown Calculation
  const markerBreakdown = useMemo(() => {
    const totalRatio =
      sizeRatios.r28 +
      sizeRatios.r30 +
      sizeRatios.r32 +
      sizeRatios.r34 +
      sizeRatios.r36 +
      sizeRatios.r38;

    const pliesNeeded = totalRatio > 0 ? Math.ceil(markerOrderQty / totalRatio) : 0;
    const totalActualCut = pliesNeeded * totalRatio;

    const sizes = [
      { size: '28', ratio: sizeRatios.r28, qty: pliesNeeded * sizeRatios.r28 },
      { size: '30', ratio: sizeRatios.r30, qty: pliesNeeded * sizeRatios.r30 },
      { size: '32', ratio: sizeRatios.r32, qty: pliesNeeded * sizeRatios.r32 },
      { size: '34', ratio: sizeRatios.r34, qty: pliesNeeded * sizeRatios.r34 },
      { size: '36', ratio: sizeRatios.r36, qty: pliesNeeded * sizeRatios.r36 },
      { size: '38', ratio: sizeRatios.r38, qty: pliesNeeded * sizeRatios.r38 },
    ];

    const fabricRequiredMeters = Math.round(totalActualCut * costParams.fabricMeters);
    const fabricWithScrapMeters = Math.round(
      fabricRequiredMeters * (1 + costParams.fabricScrapPct / 100)
    );

    return {
      totalRatio,
      pliesNeeded,
      totalActualCut,
      sizes,
      fabricRequiredMeters,
      fabricWithScrapMeters,
    };
  }, [markerOrderQty, sizeRatios, costParams]);

  // Factory Output Throughput
  const throughput = useMemo(() => {
    const planned = productionOrders.reduce((s, o) => s + (o.planned_qty || 0), 0);
    const inProgress = productionOrders
      .filter((o) => o.status === 'in_progress')
      .reduce((s, o) => s + (o.planned_qty || 0), 0);
    const completed = productionOrders
      .filter((o) => o.status === 'completed')
      .reduce((s, o) => s + (o.completed_qty || o.planned_qty || 0), 0);

    return {
      planned,
      inProgress,
      completed,
      efficiencyPct: planned > 0 ? Math.round((completed / planned) * 100) : 88,
    };
  }, [productionOrders]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2.5">
            <Calculator className="w-7 h-7 text-[#14532D]" />
            Landed Cost-Per-Piece & Factory Output Analytics
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Analyze true unit economics, calculate cutting marker size ratios, and track factory stage throughput.
          </p>
        </div>
        <div className="flex flex-wrap md:flex-nowrap items-center gap-2 shrink-0">
          <ModuleExportBar
            moduleTitle="Landed Costing & Size Marker"
            filePrefix="TOLAND-Costing-Marker"
            columns={[
              { header: 'Size', key: 'size' },
              { header: 'Ratio', key: 'ratio' },
              { header: 'Cut Qty (Pcs)', key: 'qty' },
            ]}
            rows={markerBreakdown.sizes}
            summaryPairs={[
              { label: 'Landed Cost / Pc', value: `₹${unitEconomics.totalLandedCost}` },
              { label: 'Wholesale Margin', value: `${unitEconomics.wholesaleMarginPct}%` },
              { label: 'Retail Margin', value: `${unitEconomics.retailMarginPct}%` },
              { label: 'Fabric Needed (m)', value: markerBreakdown.fabricWithScrapMeters },
            ]}
          />
          <span className="inline-flex items-center h-9 px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-[#14532D] whitespace-nowrap shrink-0">
            True Landed: ₹{unitEconomics.totalLandedCost} / pc
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 overflow-x-auto whitespace-nowrap">
        <button
          onClick={() => setActiveTab('net_costing')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'net_costing'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <DollarSign className="w-4 h-4" />
          Lot Net Costing ({lotCostings.length})
        </button>

        <button
          onClick={() => setActiveTab('rate_master')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'rate_master'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Layers className="w-4 h-4" />
          Rate Master ({rateMaster.length})
        </button>

        <button
          onClick={() => setActiveTab('costing')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'costing'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <PieChart className="w-4 h-4" />
          Unit Economics Simulator
        </button>

        <button
          onClick={() => setActiveTab('marker')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'marker'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Scissors className="w-4 h-4" />
          Cutting Marker & Size Ratio Calculator
        </button>

        <button
          onClick={() => setActiveTab('throughput')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'throughput'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          Factory Output Throughput
        </button>
      </div>

      {/* Tab 0A: Lot-wise Net Costing (from Tracker Net Costing / erp_costings) */}
      {activeTab === 'net_costing' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase">Costed Lots</span>
              <p className="text-2xl font-bold text-gray-900 mt-1">{lotCostings.length}</p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 shadow-sm">
              <span className="text-xs font-semibold text-emerald-700 uppercase">Director Real Avg / Jeans</span>
              <p className="text-2xl font-bold text-[#14532D] mt-1">
                ₹{(() => {
                  const dir = lotCostings.filter((c) => c.style_name.includes('[DIRECTOR'));
                  return dir.length > 0
                    ? Math.round((dir.reduce((s, c) => s + Number(c.target_cost_per_piece || 0), 0) / dir.length) * 100) / 100
                    : 0;
                })()}
              </p>
            </div>
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase">Director Verified Lots</span>
              <p className="text-2xl font-bold text-gray-900 mt-1">
                {lotCostings.filter((c) => c.style_name.includes('[DIRECTOR')).length}
              </p>
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              placeholder="Search Lot No or Style (e.g. Lot 62, Baggie)..."
              value={costingSearch}
              onChange={(e) => setCostingSearch(e.target.value)}
              className="px-3 py-2 rounded-lg border border-gray-200 text-sm w-full sm:w-72 focus:outline-none focus:border-[#14532D]"
            />
            <div className="flex items-center gap-2">
              {(['ALL', 'DIRECTOR', 'ADHOORA'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCostingStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    costingStatusFilter === st
                      ? 'bg-[#14532D] text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {st === 'ALL' ? 'All Lots' : st === 'DIRECTOR' ? 'Director Verified' : 'Adhoora (Partial)'}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm text-left">
              <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3 sticky left-0 bg-gray-50 z-10 min-w-[200px]">Lot / Style</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Fabric</th>
                  <th className="px-4 py-3 text-right">Trims</th>
                  <th className="px-4 py-3 text-right">Labour</th>
                  <th className="px-4 py-3 text-right">Washing</th>
                  <th className="px-4 py-3 text-right">Overhead</th>
                  <th className="px-4 py-3 text-right">Net Cost / Pc</th>
                  <th className="px-4 py-3 text-right">MRP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {lotCostings
                  .filter((c) => {
                    const q = costingSearch.trim().toLowerCase();
                    const matchQ = !q || c.style_name.toLowerCase().includes(q);
                    const matchSt =
                      costingStatusFilter === 'ALL' ||
                      (costingStatusFilter === 'DIRECTOR' && c.style_name.includes('[DIRECTOR')) ||
                      (costingStatusFilter === 'ADHOORA' && c.style_name.includes('[ADHOORA'));
                    return matchQ && matchSt;
                  })
                  .map((c) => {
                    const statusMatch = c.style_name.match(/\[(.*?)\]/);
                    const statusTag = statusMatch ? statusMatch[1] : 'SAVED';
                    const cleanName = c.style_name.replace(/\s*\[.*?\]/, '');
                    const mrp = Number(c.product?.mrp || c.product?.base_price || 0);
                    return (
                      <tr key={c.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3 font-semibold text-gray-900 sticky left-0 bg-white z-10 min-w-[200px]" title={cleanName}>{cleanName}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              statusTag.startsWith('DIRECTOR')
                                ? 'bg-emerald-100 text-emerald-800'
                                : statusTag === 'PAKKA'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {statusTag}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono">₹{Number(c.fabric_cost || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono">₹{Number(c.trims_cost || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono">₹{Number(c.labor_cost || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono">₹{Number(c.washing_cost || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono">₹{Number(c.overhead_cost || 0).toFixed(2)}</td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-[#14532D]">
                          ₹{Number(c.target_cost_per_piece || 0).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-gray-600">
                          {mrp > 0 ? `₹${mrp}` : '—'}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 0B: Rate Master (erp_operation_rates) */}
      {activeTab === 'rate_master' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-gray-900">Rate Master — Operation Piece Rates (₹ / Jeans)</h3>
              <p className="text-xs text-gray-500">
                Synced from Tracker Rate Master sheet (`erp_operation_rates`). Edit rates directly below.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRatesModalOpen(true)}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition"
            >
              Edit Operation Rates
            </button>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-gray-50 border-b border-gray-200 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Work / Operation</th>
                  <th className="px-4 py-3 text-right">Rate (₹ / pc)</th>
                  <th className="px-4 py-3">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rateMaster.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-2.5 font-semibold text-gray-900">{r.operation_name}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-[#14532D]">
                      {Number(r.rate_per_piece || 0) > 0 ? `₹${Number(r.rate_per_piece).toFixed(2)}` : '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-500">{r.remarks || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <OperationRatesModal
            isOpen={ratesModalOpen}
            onClose={() => setRatesModalOpen(false)}
            onImported={() => router.refresh()}
          />
        </div>
      )}

      {/* Tab 1: Unit Economics Simulator */}
      {activeTab === 'costing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Controls Column */}
          <div className="lg:col-span-6 bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-sm text-gray-900 uppercase tracking-wider flex items-center gap-2">
                <Calculator className="w-4 h-4 text-emerald-600" />
                Direct Cost Component Parameters
              </h3>
              {operations.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {liveOpRates.fullPiece > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCostParams((p) => ({
                          ...p,
                          cmtStitchingLabor: Math.round((liveOpRates.cutting + liveOpRates.fullPiece) * 100) / 100,
                          finishingAndPacking: liveOpRates.finishingAndPacking || p.finishingAndPacking,
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold hover:bg-emerald-100 transition"
                    >
                      Sync Full-Piece Ops (₹{Math.round((liveOpRates.cutting + liveOpRates.fullPiece + liveOpRates.finishingAndPacking) * 100) / 100})
                    </button>
                  )}
                  {liveOpRates.sectional > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCostParams((p) => ({
                          ...p,
                          cmtStitchingLabor: Math.round((liveOpRates.cutting + liveOpRates.sectional) * 100) / 100,
                          finishingAndPacking: liveOpRates.finishingAndPacking || p.finishingAndPacking,
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold hover:bg-slate-100 transition"
                    >
                      Sync Sectional Ops (₹{Math.round((liveOpRates.cutting + liveOpRates.sectional + liveOpRates.finishingAndPacking) * 100) / 100})
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-3.5 text-xs">
              {/* Fabric Cost */}
              <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-2">
                <span className="font-semibold text-gray-900 uppercase block">
                  1. Fabric Consumption & Scrap
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[11px] text-gray-500 uppercase block">Consumption (m)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={costParams.fabricMeters}
                      onChange={(e) =>
                        setCostParams({ ...costParams, fabricMeters: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 rounded border border-gray-300 bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-gray-500 uppercase block">Rate / Meter (₹)</label>
                    <input
                      type="number"
                      value={costParams.fabricRatePerMeter}
                      onChange={(e) =>
                        setCostParams({ ...costParams, fabricRatePerMeter: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 rounded border border-gray-300 bg-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-gray-500 uppercase block">Scrap % (Ends)</label>
                    <input
                      type="number"
                      value={costParams.fabricScrapPct}
                      onChange={(e) =>
                        setCostParams({ ...costParams, fabricScrapPct: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 rounded border border-gray-300 bg-white font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Trims & CMT */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                  <label className="text-[11px] text-gray-500 uppercase block font-semibold mb-1">
                    2. Trims & Accessories (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.trimsAndAccessories}
                    onChange={(e) =>
                      setCostParams({ ...costParams, trimsAndAccessories: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-gray-300 bg-white font-bold"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">Buttons, zipper, rivets, labels</p>
                </div>

                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                  <label className="text-[11px] text-gray-500 uppercase block font-semibold mb-1">
                    3. CMT Stitching Labor (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.cmtStitchingLabor}
                    onChange={(e) =>
                      setCostParams({ ...costParams, cmtStitchingLabor: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-gray-300 bg-white font-bold"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">Karigar piece-rate operations</p>
                </div>
              </div>

              {/* Wash & Overhead */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                  <label className="text-[11px] text-gray-500 uppercase block font-semibold mb-1">
                    4. Laundry / Denim Wash (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.washLaundryCost}
                    onChange={(e) =>
                      setCostParams({ ...costParams, washLaundryCost: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-gray-300 bg-white font-bold"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">Enzyme, stone wash & tint</p>
                </div>

                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                  <label className="text-[11px] text-gray-500 uppercase block font-semibold mb-1">
                    5. Finishing & Packing (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.finishingAndPacking}
                    onChange={(e) =>
                      setCostParams({ ...costParams, finishingAndPacking: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-gray-300 bg-white font-bold"
                  />
                  <p className="text-[11px] text-gray-400 mt-1">Trimming, iron, polybag, overhead</p>
                </div>
              </div>

              {/* Selling Prices Target */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                <div>
                  <label className="text-[11px] text-emerald-800 uppercase block font-semibold mb-1">
                    B2B Wholesale Price (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.wholesaleSellPrice}
                    onChange={(e) =>
                      setCostParams({ ...costParams, wholesaleSellPrice: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-emerald-300 bg-white font-bold text-emerald-800"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-emerald-800 uppercase block font-semibold mb-1">
                    D2C Retail MRP (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.retailSellPrice}
                    onChange={(e) =>
                      setCostParams({ ...costParams, retailSellPrice: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-emerald-300 bg-white font-bold text-emerald-800"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Results Summary Column */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
              <h3 className="font-bold text-sm text-gray-900 uppercase tracking-wider">
                True Cost Breakdown Per Garment
              </h3>

              {/* Cost Component Bar */}
              <div className="space-y-2">
                <div className="h-6 w-full rounded-lg overflow-hidden flex text-[11px] font-bold text-white text-center">
                  <div
                    style={{ width: `${unitEconomics.fabricSharePct}%` }}
                    className="bg-blue-600 flex items-center justify-center truncate"
                    title={`Fabric: ${unitEconomics.fabricSharePct}%`}
                  >
                    Fabric {unitEconomics.fabricSharePct}%
                  </div>
                  <div
                    style={{ width: `${unitEconomics.laborSharePct}%` }}
                    className="bg-purple-600 flex items-center justify-center truncate"
                    title={`Stitching: ${unitEconomics.laborSharePct}%`}
                  >
                    Labor {unitEconomics.laborSharePct}%
                  </div>
                  <div
                    style={{ width: `${unitEconomics.washSharePct}%` }}
                    className="bg-cyan-600 flex items-center justify-center truncate"
                    title={`Wash: ${unitEconomics.washSharePct}%`}
                  >
                    Wash {unitEconomics.washSharePct}%
                  </div>
                  <div
                    style={{ width: `${unitEconomics.trimsSharePct}%` }}
                    className="bg-amber-600 flex items-center justify-center truncate"
                    title={`Trims: ${unitEconomics.trimsSharePct}%`}
                  >
                    Trims
                  </div>
                  <div
                    style={{ width: `${unitEconomics.finishingSharePct}%` }}
                    className="bg-emerald-600 flex items-center justify-center truncate"
                    title={`Overhead: ${unitEconomics.finishingSharePct}%`}
                  >
                    Pack
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs pt-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
                    <span className="text-gray-500">Fabric:</span>
                    <strong>₹{unitEconomics.fabricCost.toFixed(1)}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-600"></span>
                    <span className="text-gray-500">Stitching:</span>
                    <strong>₹{costParams.cmtStitchingLabor}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-600"></span>
                    <span className="text-gray-500">Washing:</span>
                    <strong>₹{costParams.washLaundryCost}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-600"></span>
                    <span className="text-gray-500">Trims:</span>
                    <strong>₹{costParams.trimsAndAccessories}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                    <span className="text-gray-500">Pack/OH:</span>
                    <strong>₹{costParams.finishingAndPacking}</strong>
                  </div>
                  <div className="flex items-center gap-1.5 font-bold text-[#14532D]">
                    <span>Landed:</span>
                    <span>₹{unitEconomics.totalLandedCost}</span>
                  </div>
                </div>
              </div>

              {/* Profitability Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {/* Wholesale Tier */}
                <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-200 space-y-1">
                  <span className="text-[11px] font-bold uppercase text-emerald-700 tracking-wider">
                    B2B Wholesale Profitability
                  </span>
                  <p className="text-2xl font-bold text-emerald-900">
                    {unitEconomics.wholesaleMarginPct}% <span className="text-xs font-normal">Margin</span>
                  </p>
                  <div className="flex justify-between text-xs text-emerald-800 pt-1">
                    <span>Profit / Piece:</span>
                    <strong>+₹{unitEconomics.wholesaleProfit}</strong>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Sale Price:</span>
                    <span>₹{costParams.wholesaleSellPrice}</span>
                  </div>
                </div>

                {/* Retail D2C Tier */}
                <div className="bg-blue-50 p-4 rounded-xl border border-blue-200 space-y-1">
                  <span className="text-[11px] font-bold uppercase text-blue-700 tracking-wider">
                    D2C Retail Profitability
                  </span>
                  <p className="text-2xl font-bold text-blue-900">
                    {unitEconomics.retailMarginPct}% <span className="text-xs font-normal">Margin</span>
                  </p>
                  <div className="flex justify-between text-xs text-blue-800 pt-1">
                    <span>Profit / Piece:</span>
                    <strong>+₹{unitEconomics.retailProfit}</strong>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Retail MRP:</span>
                    <span>₹{costParams.retailSellPrice}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Cutting Marker & Size Ratio Calculator */}
      {activeTab === 'marker' && (
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
            <h3 className="font-bold text-sm text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <Scissors className="w-4 h-4 text-emerald-600" />
              Size Ratio & Cutting Marker Planner
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Planned Production Run Quantity (Pieces)
                </label>
                <input
                  type="number"
                  min="50"
                  step="50"
                  value={markerOrderQty}
                  onChange={(e) => setMarkerOrderQty(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-bold text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Marker Size Ratio (Standard Indian Denim Ratio)
                </label>
                <div className="grid grid-cols-6 gap-2 text-center text-xs">
                  {Object.entries(sizeRatios).map(([key, val]) => (
                    <div key={key} className="bg-gray-50 p-2 rounded-lg border border-gray-200">
                      <span className="font-bold text-gray-500 uppercase block">Size {key.replace('r', '')}</span>
                      <input
                        type="number"
                        min="0"
                        value={val}
                        onChange={(e) =>
                          setSizeRatios({ ...sizeRatios, [key]: Number(e.target.value) })
                        }
                        className="w-full text-center mt-1 py-1 font-bold border rounded bg-white"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Marker Results */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-gray-200">
              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-xs">
                <span className="text-gray-400 block text-[11px] uppercase font-semibold">Lay Plies Needed:</span>
                <p className="text-xl font-bold text-gray-900 mt-1">
                  {markerBreakdown.pliesNeeded} Plies
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Total Ratio: {markerBreakdown.totalRatio} pcs per ply
                </p>
              </div>

              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-xs">
                <span className="text-gray-400 block text-[11px] uppercase font-semibold">Total Cut Yield:</span>
                <p className="text-xl font-bold text-emerald-600 mt-1">
                  {markerBreakdown.totalActualCut} Garments
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Target order: {markerOrderQty} pcs
                </p>
              </div>

              <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 text-xs">
                <span className="text-gray-400 block text-[11px] uppercase font-semibold">Total Fabric Required:</span>
                <p className="text-xl font-bold text-blue-600 mt-1">
                  {markerBreakdown.fabricWithScrapMeters.toLocaleString()} m
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Includes {costParams.fabricScrapPct}% end-bit scrap allowance
                </p>
              </div>
            </div>

            {/* Size Breakdown Table */}
            <div className="rounded-xl border border-gray-200 overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-gray-100 text-gray-600 font-semibold uppercase">
                  <tr>
                    <th className="p-2.5">Waist Size</th>
                    <th className="p-2.5 text-center">Marker Ratio</th>
                    <th className="p-2.5 text-right">Total Pieces Cut</th>
                    <th className="p-2.5 text-right">% of Run</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {markerBreakdown.sizes.map((s) => (
                    <tr key={s.size} className="hover:bg-gray-50/50">
                      <td className="p-2.5 font-bold text-gray-900">Size {s.size}"</td>
                      <td className="p-2.5 text-center font-mono">{s.ratio}</td>
                      <td className="p-2.5 text-right font-bold text-[#14532D]">
                        {s.qty} pcs
                      </td>
                      <td className="p-2.5 text-right text-gray-500">
                        {markerBreakdown.totalActualCut > 0
                          ? Math.round((s.qty / markerBreakdown.totalActualCut) * 100)
                          : 0}
                        %
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Factory Output Throughput */}
      {activeTab === 'throughput' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase block">1. Cutting Stage</span>
              <p className="text-xl font-bold text-gray-900 mt-1">100% Spreads</p>
              <p className="text-xs text-gray-500 mt-1">Markers cut & bundles numbered</p>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase block">2. Stitching Line</span>
              <p className="text-xl font-bold text-blue-600 mt-1">Karigar Assembly</p>
              <p className="text-xs text-gray-500 mt-1">Inseam, waistband & bartacks</p>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase block">3. Denim Laundry</span>
              <p className="text-xl font-bold text-purple-600 mt-1">Wet Wash QC</p>
              <p className="text-xs text-gray-500 mt-1">Enzyme wash & shade check</p>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase block">4. Final Bins</span>
              <p className="text-xl font-bold text-emerald-600 mt-1">Carton Packed</p>
              <p className="text-xs text-gray-500 mt-1">B2B wholesale ready</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
