'use client';

import React, { useState, useMemo } from 'react';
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

interface CostingAnalyticsProps {
  products: Product[];
  boms: Bom[];
  productionOrders: ProductionOrder[];
}

export function CostingAnalytics({
  products = [],
  boms = [],
  productionOrders = [],
}: CostingAnalyticsProps) {
  const [activeTab, setActiveTab] = useState<'costing' | 'marker' | 'throughput'>('costing');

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
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white flex items-center gap-2.5">
            <Calculator className="w-7 h-7 text-[#14532D] dark:text-emerald-500" />
            Landed Cost-Per-Piece & Factory Output Analytics
          </h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
            Analyze true unit economics, calculate cutting marker size ratios, and track factory stage throughput.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-[#14532D] dark:text-emerald-300">
            True Landed: ₹{unitEconomics.totalLandedCost} / pc
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 dark:border-neutral-800">
        <button
          onClick={() => setActiveTab('costing')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'costing'
              ? 'border-[#14532D] text-[#14532D] dark:border-emerald-500 dark:text-emerald-400 font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:text-neutral-400 dark:hover:text-white'
          }`}
        >
          <PieChart className="w-4 h-4" />
          Unit Economics Simulator
        </button>

        <button
          onClick={() => setActiveTab('marker')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'marker'
              ? 'border-[#14532D] text-[#14532D] dark:border-emerald-500 dark:text-emerald-400 font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:text-neutral-400 dark:hover:text-white'
          }`}
        >
          <Scissors className="w-4 h-4" />
          Cutting Marker & Size Ratio Calculator
        </button>

        <button
          onClick={() => setActiveTab('throughput')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'throughput'
              ? 'border-[#14532D] text-[#14532D] dark:border-emerald-500 dark:text-emerald-400 font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:text-neutral-400 dark:hover:text-white'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          Factory Output Throughput
        </button>
      </div>

      {/* Tab 1: Unit Economics Simulator */}
      {activeTab === 'costing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Controls Column */}
          <div className="lg:col-span-6 bg-white dark:bg-neutral-900 p-5 rounded-xl border border-gray-200 dark:border-neutral-800 shadow-sm space-y-4">
            <h3 className="font-bold text-sm text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Calculator className="w-4 h-4 text-emerald-600" />
              Direct Cost Component Parameters
            </h3>

            <div className="space-y-3.5 text-xs">
              {/* Fabric Cost */}
              <div className="bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl border border-gray-200 dark:border-neutral-700 space-y-2">
                <span className="font-semibold text-gray-900 dark:text-white uppercase block">
                  1. Fabric Consumption & Scrap
                </span>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-gray-500 uppercase block">Consumption (m)</label>
                    <input
                      type="number"
                      step="0.05"
                      value={costParams.fabricMeters}
                      onChange={(e) =>
                        setCostParams({ ...costParams, fabricMeters: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-500 uppercase block">Rate / Meter (₹)</label>
                    <input
                      type="number"
                      value={costParams.fabricRatePerMeter}
                      onChange={(e) =>
                        setCostParams({ ...costParams, fabricRatePerMeter: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-500 uppercase block">Scrap % (Ends)</label>
                    <input
                      type="number"
                      value={costParams.fabricScrapPct}
                      onChange={(e) =>
                        setCostParams({ ...costParams, fabricScrapPct: Number(e.target.value) })
                      }
                      className="w-full px-2 py-1 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                    />
                  </div>
                </div>
              </div>

              {/* Trims & CMT */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl border border-gray-200 dark:border-neutral-700">
                  <label className="text-[10px] text-gray-500 uppercase block font-semibold mb-1">
                    2. Trims & Accessories (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.trimsAndAccessories}
                    onChange={(e) =>
                      setCostParams({ ...costParams, trimsAndAccessories: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                  />
                  <p className="text-[10px] text-gray-400 mt-1">Buttons, zipper, rivets, labels</p>
                </div>

                <div className="bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl border border-gray-200 dark:border-neutral-700">
                  <label className="text-[10px] text-gray-500 uppercase block font-semibold mb-1">
                    3. CMT Stitching Labor (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.cmtStitchingLabor}
                    onChange={(e) =>
                      setCostParams({ ...costParams, cmtStitchingLabor: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                  />
                  <p className="text-[10px] text-gray-400 mt-1">Karigar piece-rate operations</p>
                </div>
              </div>

              {/* Wash & Overhead */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl border border-gray-200 dark:border-neutral-700">
                  <label className="text-[10px] text-gray-500 uppercase block font-semibold mb-1">
                    4. Laundry / Denim Wash (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.washLaundryCost}
                    onChange={(e) =>
                      setCostParams({ ...costParams, washLaundryCost: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                  />
                  <p className="text-[10px] text-gray-400 mt-1">Enzyme, stone wash & tint</p>
                </div>

                <div className="bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl border border-gray-200 dark:border-neutral-700">
                  <label className="text-[10px] text-gray-500 uppercase block font-semibold mb-1">
                    5. Finishing & Packing (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.finishingAndPacking}
                    onChange={(e) =>
                      setCostParams({ ...costParams, finishingAndPacking: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                  />
                  <p className="text-[10px] text-gray-400 mt-1">Trimming, iron, polybag, overhead</p>
                </div>
              </div>

              {/* Selling Prices Target */}
              <div className="grid grid-cols-2 gap-3 bg-emerald-50 dark:bg-emerald-950/30 p-3 rounded-xl border border-emerald-200 dark:border-emerald-800">
                <div>
                  <label className="text-[10px] text-emerald-800 dark:text-emerald-300 uppercase block font-semibold mb-1">
                    B2B Wholesale Price (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.wholesaleSellPrice}
                    onChange={(e) =>
                      setCostParams({ ...costParams, wholesaleSellPrice: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-neutral-800 font-bold text-emerald-800 dark:text-emerald-300"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-emerald-800 dark:text-emerald-300 uppercase block font-semibold mb-1">
                    D2C Retail MRP (₹)
                  </label>
                  <input
                    type="number"
                    value={costParams.retailSellPrice}
                    onChange={(e) =>
                      setCostParams({ ...costParams, retailSellPrice: Number(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-neutral-800 font-bold text-emerald-800 dark:text-emerald-300"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Results Summary Column */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-gray-200 dark:border-neutral-800 shadow-sm space-y-4">
              <h3 className="font-bold text-sm text-gray-900 dark:text-white uppercase tracking-wider">
                True Cost Breakdown Per Garment
              </h3>

              {/* Cost Component Bar */}
              <div className="space-y-2">
                <div className="h-6 w-full rounded-lg overflow-hidden flex text-[10px] font-bold text-white text-center">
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
                  <div className="flex items-center gap-1.5 font-bold text-[#14532D] dark:text-emerald-400">
                    <span>Landed:</span>
                    <span>₹{unitEconomics.totalLandedCost}</span>
                  </div>
                </div>
              </div>

              {/* Profitability Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {/* Wholesale Tier */}
                <div className="bg-emerald-50 dark:bg-emerald-950/40 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 tracking-wider">
                    B2B Wholesale Profitability
                  </span>
                  <p className="text-2xl font-bold text-emerald-900 dark:text-emerald-200">
                    {unitEconomics.wholesaleMarginPct}% <span className="text-xs font-normal">Margin</span>
                  </p>
                  <div className="flex justify-between text-xs text-emerald-800 dark:text-emerald-300 pt-1">
                    <span>Profit / Piece:</span>
                    <strong>+₹{unitEconomics.wholesaleProfit}</strong>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Sale Price:</span>
                    <span>₹{costParams.wholesaleSellPrice}</span>
                  </div>
                </div>

                {/* Retail D2C Tier */}
                <div className="bg-blue-50 dark:bg-blue-950/40 p-4 rounded-xl border border-blue-200 dark:border-blue-800 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-400 tracking-wider">
                    D2C Retail Profitability
                  </span>
                  <p className="text-2xl font-bold text-blue-900 dark:text-blue-200">
                    {unitEconomics.retailMarginPct}% <span className="text-xs font-normal">Margin</span>
                  </p>
                  <div className="flex justify-between text-xs text-blue-800 dark:text-blue-300 pt-1">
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
          <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-gray-200 dark:border-neutral-800 shadow-sm space-y-4">
            <h3 className="font-bold text-sm text-gray-900 dark:text-white uppercase tracking-wider flex items-center gap-2">
              <Scissors className="w-4 h-4 text-emerald-600" />
              Size Ratio & Cutting Marker Planner
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                  Planned Production Run Quantity (Pieces)
                </label>
                <input
                  type="number"
                  min="50"
                  step="50"
                  value={markerOrderQty}
                  onChange={(e) => setMarkerOrderQty(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                  Marker Size Ratio (Standard Indian Denim Ratio)
                </label>
                <div className="grid grid-cols-6 gap-2 text-center text-xs">
                  {Object.entries(sizeRatios).map(([key, val]) => (
                    <div key={key} className="bg-gray-50 dark:bg-neutral-800/50 p-2 rounded-lg border border-gray-200 dark:border-neutral-700">
                      <span className="font-bold text-gray-500 uppercase block">Size {key.replace('r', '')}</span>
                      <input
                        type="number"
                        min="0"
                        value={val}
                        onChange={(e) =>
                          setSizeRatios({ ...sizeRatios, [key]: Number(e.target.value) })
                        }
                        className="w-full text-center mt-1 py-1 font-bold border rounded bg-white dark:bg-neutral-900"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Marker Results */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-gray-200 dark:border-neutral-800">
              <div className="p-3 bg-gray-50 dark:bg-neutral-800/40 rounded-xl border border-gray-200 dark:border-neutral-700 text-xs">
                <span className="text-gray-400 block text-[10px] uppercase font-semibold">Lay Plies Needed:</span>
                <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">
                  {markerBreakdown.pliesNeeded} Plies
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Total Ratio: {markerBreakdown.totalRatio} pcs per ply
                </p>
              </div>

              <div className="p-3 bg-gray-50 dark:bg-neutral-800/40 rounded-xl border border-gray-200 dark:border-neutral-700 text-xs">
                <span className="text-gray-400 block text-[10px] uppercase font-semibold">Total Cut Yield:</span>
                <p className="text-xl font-bold text-emerald-600 mt-1">
                  {markerBreakdown.totalActualCut} Garments
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Target order: {markerOrderQty} pcs
                </p>
              </div>

              <div className="p-3 bg-gray-50 dark:bg-neutral-800/40 rounded-xl border border-gray-200 dark:border-neutral-700 text-xs">
                <span className="text-gray-400 block text-[10px] uppercase font-semibold">Total Fabric Required:</span>
                <p className="text-xl font-bold text-blue-600 mt-1">
                  {markerBreakdown.fabricWithScrapMeters.toLocaleString()} m
                </p>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Includes {costParams.fabricScrapPct}% end-bit scrap allowance
                </p>
              </div>
            </div>

            {/* Size Breakdown Table */}
            <div className="rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-neutral-400 font-semibold uppercase">
                  <tr>
                    <th className="p-2.5">Waist Size</th>
                    <th className="p-2.5 text-center">Marker Ratio</th>
                    <th className="p-2.5 text-right">Total Pieces Cut</th>
                    <th className="p-2.5 text-right">% of Run</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                  {markerBreakdown.sizes.map((s) => (
                    <tr key={s.size} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30">
                      <td className="p-2.5 font-bold text-gray-900 dark:text-white">Size {s.size}"</td>
                      <td className="p-2.5 text-center font-mono">{s.ratio}</td>
                      <td className="p-2.5 text-right font-bold text-[#14532D] dark:text-emerald-400">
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
            <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase block">1. Cutting Stage</span>
              <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">100% Spreads</p>
              <p className="text-xs text-gray-500 mt-1">Markers cut & bundles numbered</p>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase block">2. Stitching Line</span>
              <p className="text-xl font-bold text-blue-600 mt-1">Karigar Assembly</p>
              <p className="text-xs text-gray-500 mt-1">Inseam, waistband & bartacks</p>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
              <span className="text-xs font-semibold text-gray-400 uppercase block">3. Denim Laundry</span>
              <p className="text-xl font-bold text-purple-600 mt-1">Wet Wash QC</p>
              <p className="text-xs text-gray-500 mt-1">Enzyme wash & shade check</p>
            </div>

            <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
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
