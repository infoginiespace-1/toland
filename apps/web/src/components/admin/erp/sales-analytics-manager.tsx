'use client';

import React, { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import {
  TrendingUp,
  ShoppingBag,
  Briefcase,
  Layers,
  ArrowUpRight,
  CreditCard,
  Banknote,
  Truck,
  RotateCcw,
  Sparkles,
  RefreshCw,
  Package,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  Percent,
  Calendar,
  DollarSign,
  PieChart,
  Sliders,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';

export interface SalesAnalyticsProps {
  initialData: {
    summary: {
      totalOmniRevenue: number;
      totalOmniPieces: number;
      grossEbitdaProfit: number;
      grossProfitMargin: number;
      avgFactoryLandedCost: number;
    };
    d2c: {
      revenue: number;
      ordersCount: number;
      piecesSold: number;
      codCount: number;
      codRevenue: number;
      prepaidCount: number;
      prepaidRevenue: number;
      rtoRate: number;
      aov: number;
      recentOrders: any[];
    };
    b2b: {
      revenue: number;
      invoicesCount: number;
      taxCollected: number;
      paidTotal: number;
      pendingReceivables: number;
      piecesSold: number;
      recentInvoices: any[];
    };
    channelSplit: Array<{
      channel: string;
      revenue: number;
      ordersCount: number;
      percentage: number;
      avgTicket: number;
      pieces: number;
    }>;
    topSellingProducts: Array<{
      name: string;
      qty: number;
      revenue: number;
    }>;
  };
}

export default function SalesAnalyticsManager({ initialData }: SalesAnalyticsProps) {
  const router = useRouter();
  const [data, setData] = useState(initialData);
  const [range, setRange] = useState<'all' | '90d' | '30d'>('all');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchRangeData = async (selectedRange: 'all' | '90d' | '30d') => {
    setIsRefreshing(true);
    setRange(selectedRange);
    try {
      const res = await fetch(`/api/admin/erp/sales-analytics?range=${selectedRange}`);
      const json = await res.json();
      if (json.success) {
        setData(json);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsRefreshing(false);
    }
  };

  const { summary, d2c, b2b, channelSplit, topSellingProducts } = data;

  return (
    <div className="space-y-6">
      {/* Top Banner & Range Switcher */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5]">
              <TrendingUp className="w-6 h-6" />
            </span>
            <h1 className="text-2xl font-bold text-gray-900">Omnichannel Sales & Revenue Radar</h1>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Consolidated revenue comparison: Direct-to-Consumer (D2C Web Storefront) vs B2B Wholesale Khata & Invoices.
          </p>
        </div>

        <div className="flex flex-wrap md:flex-nowrap items-center gap-2 shrink-0">
          <ModuleExportBar
            moduleTitle="Omnichannel Sales Radar"
            filePrefix="TOLAND-Sales-Radar"
            columns={[
              { header: 'Channel', key: 'channel' },
              { header: 'Orders', key: 'ordersCount' },
              { header: 'Pieces', key: 'pieces' },
              { header: 'Avg Ticket (INR)', key: 'avgTicket' },
              { header: 'Share (%)', key: 'percentage' },
              { header: 'Revenue (INR)', key: 'revenue' },
            ]}
            rows={channelSplit}
            summaryPairs={[
              { label: 'Total GMV', value: `₹${(summary?.totalOmniRevenue || 0).toLocaleString('en-IN')}` },
              { label: 'Pieces', value: summary?.totalOmniPieces || 0 },
              { label: 'Gross Margin', value: `${summary?.grossProfitMargin || 0}%` },
            ]}
          />
          <div className="inline-flex rounded-xl p-1 bg-gray-100 border border-gray-200 text-xs font-semibold">
            <button
              onClick={() => fetchRangeData('30d')}
              className={`px-3 py-1.5 rounded-lg transition ${
                range === '30d' ? 'bg-white text-gray-900 shadow-sm font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Last 30 Days
            </button>
            <button
              onClick={() => fetchRangeData('90d')}
              className={`px-3 py-1.5 rounded-lg transition ${
                range === '90d' ? 'bg-white text-gray-900 shadow-sm font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              Last 90 Days
            </button>
            <button
              onClick={() => fetchRangeData('all')}
              className={`px-3 py-1.5 rounded-lg transition ${
                range === 'all' ? 'bg-white text-gray-900 shadow-sm font-bold' : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              All Time
            </button>
          </div>

          <button
            onClick={() => fetchRangeData(range)}
            disabled={isRefreshing}
            className="p-2 text-gray-500 hover:text-gray-700 bg-gray-50 hover:bg-gray-100 rounded-xl border border-gray-200 transition"
            title="Refresh Analytics"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Hero KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white p-5 rounded-2xl shadow-sm space-y-3">
          <div className="flex items-center justify-between text-blue-100 text-xs font-medium uppercase tracking-wider">
            <span>Total Consolidated GMV</span>
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div>
            <div className="text-3xl font-extrabold tracking-tight">
              ₹{(summary?.totalOmniRevenue || 0).toLocaleString('en-IN')}
            </div>
            <div className="text-xs text-blue-100 mt-1 flex items-center gap-1">
              <span>D2C Web + B2B Wholesale Combined</span>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between text-gray-500 text-xs font-medium uppercase tracking-wider">
            <span>Factory EBITDA Margin</span>
            <span className="p-1.5 bg-emerald-50 text-emerald-600 rounded-lg">
              <Percent className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-3xl font-extrabold text-emerald-600 tracking-tight">
              {summary?.grossProfitMargin || 0}%
            </div>
            <div className="text-xs text-gray-400 mt-1">
              Est. Profit: ₹{(summary?.grossEbitdaProfit || 0).toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between text-gray-500 text-xs font-medium uppercase tracking-wider">
            <span>Garment Pieces Sold</span>
            <span className="p-1.5 bg-purple-50 text-purple-600 rounded-lg">
              <Package className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-3xl font-extrabold text-gray-900 tracking-tight">
              {(summary?.totalOmniPieces || 0).toLocaleString('en-IN')}{' '}
              <span className="text-sm font-semibold text-gray-400">Pcs</span>
            </div>
            <div className="text-xs text-gray-400 mt-1">
              D2C: {d2c?.piecesSold || 0} Pcs • B2B: {b2b?.piecesSold || 0} Pcs
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3">
          <div className="flex items-center justify-between text-gray-500 text-xs font-medium uppercase tracking-wider">
            <span>Factory Landed Cost Baseline</span>
            <span className="p-1.5 bg-amber-50 text-amber-600 rounded-lg">
              <DollarSign className="w-4 h-4" />
            </span>
          </div>
          <div>
            <div className="text-3xl font-extrabold text-gray-900 tracking-tight">
              ₹{summary?.avgFactoryLandedCost || 580}{' '}
              <span className="text-sm font-semibold text-gray-400">/ Pc</span>
            </div>
            <div className="text-xs text-gray-400 mt-1">
              From standard BOM & washing recipe sheets
            </div>
          </div>
        </div>
      </div>

      {/* Channel Comparison Cards: D2C Web vs B2B Wholesale */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* D2C Channel Card */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-gray-100 pb-4">
            <div className="flex items-center gap-3">
              <span className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                <ShoppingBag className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-gray-900">Direct-to-Consumer (D2C)</h2>
                <p className="text-xs text-gray-500">Online Storefront Orders via Cart & Checkout</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700">
              {channelSplit?.[0]?.percentage || 0}% of Sales
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100">
              <div className="text-xs text-gray-500 font-medium">D2C Revenue</div>
              <div className="text-lg font-bold text-gray-900 mt-1">
                ₹{(d2c?.revenue || 0).toLocaleString('en-IN')}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100">
              <div className="text-xs text-gray-500 font-medium">Orders Count</div>
              <div className="text-lg font-bold text-gray-900 mt-1">
                {d2c?.ordersCount || 0}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100">
              <div className="text-xs text-gray-500 font-medium">Average Order (AOV)</div>
              <div className="text-lg font-bold text-gray-900 mt-1">
                ₹{(d2c?.aov || 0).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* Payment Split & RTO Radar */}
          <div className="space-y-3 pt-2">
            <div className="text-xs font-semibold text-gray-700 uppercase tracking-wider">
              Payment & Fulfillment Health
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-medium">
                <span className="flex items-center gap-1.5 text-emerald-700">
                  <CreditCard className="w-3.5 h-3.5" />
                  Prepaid (UPI / Razorpay): {d2c?.prepaidCount || 0} orders
                </span>
                <span className="font-bold text-gray-900">
                  ₹{(d2c?.prepaidRevenue || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-xs font-medium">
                <span className="flex items-center gap-1.5 text-amber-700">
                  <Banknote className="w-3.5 h-3.5" />
                  Cash on Delivery (COD): {d2c?.codCount || 0} orders
                </span>
                <span className="font-bold text-gray-900">
                  ₹{(d2c?.codRevenue || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-rose-700 font-medium">
                <RotateCcw className="w-4 h-4" />
                Return to Origin (RTO) Rate:
              </span>
              <span className="font-bold text-rose-900">{d2c?.rtoRate || 0}%</span>
            </div>
          </div>
        </div>

        {/* B2B Wholesale Channel Card */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-gray-100 pb-4">
            <div className="flex items-center gap-3">
              <span className="p-2.5 rounded-xl bg-purple-50 text-purple-600">
                <Briefcase className="w-5 h-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-gray-900">B2B Wholesale & Khata</h2>
                <p className="text-xs text-gray-500">Bulk Distributor Invoices & Running Ledgers</p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-purple-50 text-purple-700">
              {channelSplit?.[1]?.percentage || 0}% of Sales
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100">
              <div className="text-xs text-gray-500 font-medium">Invoiced GMV</div>
              <div className="text-lg font-bold text-gray-900 mt-1">
                ₹{(b2b?.revenue || 0).toLocaleString('en-IN')}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100">
              <div className="text-xs text-gray-500 font-medium">Tax Invoices</div>
              <div className="text-lg font-bold text-gray-900 mt-1">
                {b2b?.invoicesCount || 0}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100">
              <div className="text-xs text-gray-500 font-medium">GST Collected</div>
              <div className="text-lg font-bold text-gray-900 mt-1">
                ₹{(b2b?.taxCollected || 0).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* Khata Realization & Receivables */}
          <div className="space-y-3 pt-2">
            <div className="text-xs font-semibold text-gray-700 uppercase tracking-wider">
              Khata Realization & Credit Health
            </div>

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-emerald-700 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                Realized Cash / Bank Collections:
              </span>
              <span className="font-bold text-emerald-900">
                ₹{(b2b?.paidTotal || 0).toLocaleString('en-IN')}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-amber-700 font-medium">
                <AlertTriangle className="w-4 h-4" />
                Pending Khata Receivables:
              </span>
              <span className="font-bold text-amber-900">
                ₹{(b2b?.pendingReceivables || 0).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Top Selling Denim SKUs & Unit Economics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Products */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-500" />
              <h2 className="text-base font-semibold text-gray-900">Top Velocity Denim Styles</h2>
            </div>
            <span className="text-xs text-gray-400">By Piece Volume Sold</span>
          </div>

          <div className="divide-y divide-gray-100">
            {topSellingProducts && topSellingProducts.length > 0 ? (
              topSellingProducts.map((prod, idx) => (
                <div key={idx} className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-7 h-7 rounded-xl bg-gray-100 text-gray-700 font-bold text-xs flex items-center justify-center">
                      #{idx + 1}
                    </span>
                    <div>
                      <div className="font-semibold text-gray-900 text-sm">{prod.name}</div>
                      <div className="text-xs text-gray-400 mt-0.5">
                        {prod.qty} pieces sold across D2C
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-gray-900 text-sm">
                      ₹{prod.revenue.toLocaleString('en-IN')}
                    </div>
                    <span className="inline-block mt-0.5 px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700">
                      High Velocity
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-8 text-center text-xs text-gray-400">
                No product sales data available for this date filter.
              </div>
            )}
          </div>
        </div>

        {/* Denim Unit Economics Card */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-semibold text-gray-900">Garment Unit Economics</h2>
          </div>

          <p className="text-xs text-gray-500">
            Benchmark waterfall showing how factory landed cost converts into retail & wholesale profit:
          </p>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between p-2 rounded-lg bg-gray-50">
              <span className="text-gray-600">Standard D2C Selling Price (ASP)</span>
              <span className="font-bold text-gray-900">₹1,999</span>
            </div>
            <div className="flex justify-between p-2 rounded-lg bg-gray-50">
              <span className="text-gray-600">Raw Fabric & Trims (BOM)</span>
              <span className="font-medium text-rose-600">- ₹340</span>
            </div>
            <div className="flex justify-between p-2 rounded-lg bg-gray-50">
              <span className="text-gray-600">CMT Karigar Stitching Wages</span>
              <span className="font-medium text-rose-600">- ₹130</span>
            </div>
            <div className="flex justify-between p-2 rounded-lg bg-gray-50">
              <span className="text-gray-600">Washing & Finishing Recipe</span>
              <span className="font-medium text-rose-600">- ₹110</span>
            </div>
            <div className="flex justify-between p-2 rounded-lg bg-gray-50">
              <span className="text-gray-600">E-Com Shipping & Gateway (2%)</span>
              <span className="font-medium text-rose-600">- ₹140</span>
            </div>
            <div className="flex justify-between p-2.5 rounded-xl bg-emerald-50 border border-emerald-100 text-emerald-900 font-bold text-sm">
              <span>Net Factory EBITDA Margin</span>
              <span>₹1,279 / piece (64%)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
