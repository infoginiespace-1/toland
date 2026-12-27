'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import {
  Layers,
  QrCode,
  ScanLine,
  CheckCircle2,
  AlertTriangle,
  Printer,
  Scissors,
  Activity,
  UserCheck,
  RefreshCw,
  Search,
  Plus,
  X,
  Loader2,
  ArrowRight,
  Sparkles,
  Zap,
  Tag,
  Check,
  ChevronRight,
  AlertCircle,
  Clock,
  Shirt,
} from 'lucide-react';
import { BarcodeSvg } from '@/lib/barcode';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { OperationRatesModal } from './operation-rates-modal';
import { sortByPriorityAndLatest, BUNDLE_STATUS_PRIORITY } from '@/lib/admin-sort';

export interface ProductionOperation {
  id: string;
  code: string;
  name: string;
  section: string;
  default_station: string;
  machine_type: string;
  standard_smv: number;
  piece_rate: number;
  sequence_order: number;
  is_active: boolean;
}

export interface ProductionBundle {
  id: string;
  bundle_no: string;
  production_order_id: string;
  product_id?: string;
  variant_id?: string;
  size: string;
  lot_no: string;
  piece_qty: number;
  qr_code: string;
  current_operation_id?: string;
  current_station: string;
  status: 'cut_ready' | 'in_progress' | 'hold_defect' | 'completed';
  completed_operations_count: number;
  total_operations_count: number;
  started_at?: string;
  completed_at?: string;
  created_at: string;
  production_order?: {
    id: string;
    order_no: string;
    planned_qty: number;
    completed_qty: number;
    product_id: string;
    product?: {
      id: string;
      name: string;
      slug: string;
    };
  };
  operation?: ProductionOperation;
}

export interface BundleScanRecord {
  id: string;
  bundle_id: string;
  operation_id: string;
  station_name: string;
  scanned_by_karigar_id?: string;
  karigar_name?: string;
  machine_id?: string;
  pass_qty: number;
  defect_qty: number;
  defect_reason?: string;
  scanned_at: string;
  notes?: string;
  bundle?: {
    id: string;
    bundle_no: string;
    size: string;
    piece_qty: number;
  };
  operation?: {
    code: string;
    name: string;
    piece_rate: number;
    sequence_order: number;
  };
}

export interface StationBalancingItem {
  station: string;
  operationName: string;
  bundleCount: number;
  totalPieces: number;
  isBottleneck: boolean;
}

export interface KarigarItem {
  id: string;
  name: string;
  phone: string;
  skill_level: string;
  active: boolean;
}

export interface MachineItem {
  id: string;
  machine_code: string;
  name: string;
  machine_type: string;
  floor_location: string;
  status: string;
}

export interface ProductionOrderItem {
  id: string;
  order_no: string;
  planned_qty: number;
  completed_qty: number;
  status: string;
  size_allocations?: Array<{ size: string; planned_qty: number }>;
  product?: {
    id: string;
    name: string;
  };
}

interface BundlesManagerProps {
  initialBundles: ProductionBundle[];
  operations: ProductionOperation[];
  initialScans: BundleScanRecord[];
  karigars: KarigarItem[];
  machines: MachineItem[];
  productionOrders: ProductionOrderItem[];
  initialMetrics: {
    totalBundles: number;
    totalPcsInWip: number;
    completedBundles: number;
    holdDefectBundles: number;
    stationBalancing: StationBalancingItem[];
  };
}

export function BundlesManager({
  initialBundles,
  operations,
  initialScans,
  karigars,
  machines,
  productionOrders,
  initialMetrics,
}: BundlesManagerProps) {
  const router = useRouter();

  // Active Main Tab
  const [activeTab, setActiveTab] = useState<'wip_radar' | 'bundles_list' | 'floor_scanner' | 'scan_history'>('wip_radar');

  // State
  const [bundles, setBundles] = useState<ProductionBundle[]>(initialBundles);
  const [scans, setScans] = useState<BundleScanRecord[]>(initialScans);
  const [metrics, setMetrics] = useState(initialMetrics);

  useEffect(() => {
    setBundles(initialBundles);
  }, [initialBundles]);

  useEffect(() => {
    setScans(initialScans);
  }, [initialScans]);

  useEffect(() => {
    setMetrics(initialMetrics);
  }, [initialMetrics]);
  const [loading, setLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters for bundle list
  const [filterOrder, setFilterOrder] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals
  const [generateModalOpen, setGenerateModalOpen] = useState(false);
  const [printTicketsModalOpen, setPrintTicketsModalOpen] = useState(false);
  const [rateCardOpen, setRateCardOpen] = useState(false);
  const [selectedBundleForPrint, setSelectedBundleForPrint] = useState<ProductionBundle | null>(null);

  // Form: Generate Bundles
  const [genOrderId, setGenOrderId] = useState<string>(productionOrders[0]?.id || '');
  const [genLotNo, setGenLotNo] = useState<string>('LOT-01');
  const [genBundleSize, setGenBundleSize] = useState<number>(20);
  const [generating, setGenerating] = useState(false);

  // Form: Floor Scanner
  const [scanCodeInput, setScanCodeInput] = useState<string>('');
  const [scanOperationId, setScanOperationId] = useState<string>(operations[0]?.id || '');
  const [scanKarigarId, setScanKarigarId] = useState<string>(karigars[0]?.id || '');
  const [scanMachineId, setScanMachineId] = useState<string>(machines[0]?.id || '');
  const [scanPassQty, setScanPassQty] = useState<string>('');
  const [scanDefectQty, setScanDefectQty] = useState<string>('0');
  const [scanDefectReason, setScanDefectReason] = useState<string>('');
  const [scanNotes, setScanNotes] = useState<string>('');
  const [scanning, setScanning] = useState(false);
  const [lastScanResult, setLastScanResult] = useState<any>(null);

  // Notification helper
  const showNotification = (type: 'success' | 'error', text: string) => {
    setFeedbackMsg({ type, text });
    setTimeout(() => setFeedbackMsg(null), 4500);
  };

  // Reload data from API
  const refreshData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/bundles');
      const data = await res.json();
      if (data.success) {
        setBundles(data.bundles || []);
        setScans(data.recentScans || []);
        setMetrics(data.metrics || initialMetrics);
      }
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Handle Generate Bundles Submit
  const handleGenerateBundles = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genOrderId) {
      showNotification('error', 'Please select a production order batch');
      return;
    }
    setGenerating(true);
    try {
      const res = await fetch('/api/admin/erp/bundles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_bundles',
          production_order_id: genOrderId,
          lot_no: genLotNo,
          bundle_size: genBundleSize,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate bundles');
      }
      showNotification('success', data.message || 'Bundles generated successfully!');
      setGenerateModalOpen(false);
      await refreshData();
      setActiveTab('bundles_list');
    } catch (err: any) {
      showNotification('error', err.message);
    } finally {
      setGenerating(false);
    }
  };

  // Handle Floor Scan Submit
  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanCodeInput.trim()) {
      showNotification('error', 'Please scan or type bundle number / QR code');
      return;
    }
    setScanning(true);
    setLastScanResult(null);

    const selectedKarigar = karigars.find((k) => k.id === scanKarigarId);

    try {
      const res = await fetch('/api/admin/erp/bundles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'scan_bundle',
          bundle_code: scanCodeInput.trim(),
          operation_id: scanOperationId || null,
          scanned_by_karigar_id: scanKarigarId || null,
          karigar_name: selectedKarigar?.name || null,
          machine_id: scanMachineId || null,
          pass_qty: scanPassQty ? Number(scanPassQty) : undefined,
          defect_qty: Number(scanDefectQty || 0),
          defect_reason: scanDefectReason.trim() || undefined,
          notes: scanNotes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to scan bundle');
      }

      setLastScanResult(data);
      showNotification('success', data.message);
      setScanCodeInput('');
      setScanPassQty('');
      setScanDefectQty('0');
      setScanDefectReason('');
      setScanNotes('');

      await refreshData();
    } catch (err: any) {
      showNotification('error', err.message);
    } finally {
      setScanning(false);
    }
  };

  // Filtered & Priority-Sorted bundles (QC Hold > Cutting/In Progress > Stitched > Completed, latest first inside each)
  const filteredBundles = useMemo(() => {
    return sortByPriorityAndLatest(
      bundles.filter((b) => {
        if (filterOrder !== 'all' && b.production_order_id !== filterOrder) return false;
        if (filterStatus !== 'all' && b.status !== filterStatus) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const bNo = b.bundle_no.toLowerCase();
          const ordNo = b.production_order?.order_no?.toLowerCase() || '';
          const pName = b.production_order?.product?.name?.toLowerCase() || '';
          const size = b.size.toLowerCase();
          if (!bNo.includes(q) && !ordNo.includes(q) && !pName.includes(q) && !size.includes(q)) {
            return false;
          }
        }
        return true;
      }),
      {
        getStatus: (b) => b.status,
        priorityMap: BUNDLE_STATUS_PRIORITY,
      }
    );
  }, [bundles, filterOrder, filterStatus, searchQuery]);

  // Selected Order for bundle creation preview
  const selectedGenOrder = useMemo(() => {
    return productionOrders.find((o) => o.id === genOrderId);
  }, [productionOrders, genOrderId]);

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {feedbackMsg && (
        <div
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-xl shadow-xl text-sm font-semibold transition-all duration-300 animate-in fade-in slide-in-from-top-4 ${
            feedbackMsg.type === 'success'
              ? 'bg-[#14532D] text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          {feedbackMsg.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {/* Top Banner & KPI Stat Cards */}
      <div className="flex flex-col gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#CFE0D5] shadow-sm">
        <div className="min-w-0">
          <div className="flex items-start sm:items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-[#14532D]/10 text-[#14532D] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight">
                Bundle QR Tracking &amp; WIP Line Balancing
              </h1>
              <p className="text-xs text-gray-500 mt-0.5">
                Cutting bundle tickets, floor station scans, real-time bottleneck radar &amp; karigar piece-rate sync
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#CFE0D5]/60">
          {activeTab === 'scan_history' ? (
            <ModuleExportBar
              moduleTitle="Bundle Floor Scan History"
              filePrefix="TOLAND-Bundle-Scans"
              columns={[
                { header: 'Scanned At', accessor: (s) => new Date(s.scanned_at).toLocaleString('en-IN') },
                { header: 'Bundle #', accessor: (s) => s.bundle?.bundle_no || '' },
                { header: 'Operation', accessor: (s) => s.operation?.name || '' },
                { header: 'Station', key: 'station_name' },
                { header: 'Karigar', key: 'karigar_name' },
                { header: 'Pass Qty', key: 'pass_qty' },
                { header: 'Defect Qty', key: 'defect_qty' },
              ]}
              rows={scans}
              summaryPairs={[{ label: 'Scans', value: scans.length }]}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="Bundle QR Tracking"
              filePrefix="TOLAND-Bundles"
              columns={[
                { header: 'Bundle #', key: 'bundle_no' },
                { header: 'Batch #', accessor: (b) => b.production_order?.order_no || '' },
                { header: 'Product', accessor: (b) => b.production_order?.product?.name || '' },
                { header: 'Size', key: 'size' },
                { header: 'Qty', key: 'piece_qty' },
                { header: 'Station', key: 'current_station' },
                { header: 'Status', key: 'status' },
              ]}
              rows={filteredBundles}
              summaryPairs={[{ label: 'Bundles', value: filteredBundles.length }]}
            />
          )}
          <button
            onClick={() => refreshData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#CFE0D5] text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 transition"
            title="Refresh Data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={() => setRateCardOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CFE0D5] text-xs font-bold text-[#14532D] bg-white hover:bg-[#F0F7F2] transition shadow-subtle"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Import Rate Card</span>
          </button>

          <button
            onClick={() => {
              setSelectedBundleForPrint(null);
              setPrintTicketsModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CFE0D5] text-xs font-semibold text-[#14532D] bg-[#F0F7F2] hover:bg-[#E3EFE7] transition shadow-subtle"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Bundle Tickets</span>
          </button>

          <button
            onClick={() => setActiveTab('floor_scanner')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2] text-[#14532D] text-xs font-bold hover:bg-[#E3EFE7] transition shadow-sm"
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>Floor QR Scanner</span>
          </button>

          <button
            onClick={() => setGenerateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Generate Bundles (Cutting)</span>
          </button>
        </div>
      </div>

      {/* KPI Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Active WIP Pieces</span>
            <span className="p-2 rounded-lg bg-emerald-50 text-[#14532D]">
              <Shirt className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">{metrics.totalPcsInWip}</p>
          <span className="text-[11px] text-gray-500 mt-1 block">In cutting &amp; assembly lines</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Bundles</span>
            <span className="p-2 rounded-lg bg-blue-50 text-blue-700">
              <Layers className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">{metrics.totalBundles}</p>
          <span className="text-[11px] text-gray-500 mt-1 block">Active bundle lot tickets</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Completed Bundles</span>
            <span className="p-2 rounded-lg bg-teal-50 text-teal-700">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-slate-900 mt-2">{metrics.completedBundles}</p>
          <span className="text-[11px] text-teal-600 font-medium mt-1 block">
            Passed all {operations.length} operations
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Defect / Rework Hold</span>
            <span className="p-2 rounded-lg bg-rose-50 text-rose-700">
              <AlertTriangle className="w-4 h-4" />
            </span>
          </div>
          <p className="text-2xl font-black text-rose-600 mt-2">{metrics.holdDefectBundles}</p>
          <span className="text-[11px] text-rose-500 font-medium mt-1 block">Under inspection / alteration</span>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-[#CFE0D5] space-x-1 sm:space-x-3 bg-white px-4 pt-2 rounded-xl shadow-subtle">
        <button
          onClick={() => setActiveTab('wip_radar')}
          className={`pb-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 ${
            activeTab === 'wip_radar'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>WIP Line Balancing Radar</span>
        </button>

        <button
          onClick={() => setActiveTab('bundles_list')}
          className={`pb-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 ${
            activeTab === 'bundles_list'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Bundles Directory ({filteredBundles.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('floor_scanner')}
          className={`pb-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 ${
            activeTab === 'floor_scanner'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <ScanLine className="w-4 h-4 text-[#14532D]" />
          <span>Station Fast Scanner</span>
        </button>

        <button
          onClick={() => setActiveTab('scan_history')}
          className={`pb-3 px-3 text-xs sm:text-sm font-bold border-b-2 transition flex items-center gap-2 ${
            activeTab === 'scan_history'
              ? 'border-[#14532D] text-[#14532D]'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>Floor Scan Audit ({scans.length})</span>
        </button>
      </div>

      {/* --------------------------------------------------------------------- */}
      {/* TAB 1: WIP LINE BALANCING & BOTTLENECK RADAR                          */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'wip_radar' && (
        <div className="space-y-6">
          {/* Bottleneck Warning Banner if any station is overloaded */}
          {metrics.stationBalancing.some((s) => s.isBottleneck) && (
            <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-amber-900">Line Balancing Bottleneck Warning!</h4>
                <p className="text-xs text-amber-800 mt-0.5">
                  The following stations have accumulated heavy bundle queue ($\ge$ 120 pieces). Consider deploying extra
                  operators or re-assigning nearby skilled karigars to prevent upstream starvation:
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {metrics.stationBalancing
                    .filter((s) => s.isBottleneck)
                    .map((s) => (
                      <span
                        key={s.station}
                        className="px-2.5 py-1 bg-amber-200 text-amber-900 rounded-lg text-xs font-extrabold flex items-center gap-1"
                      >
                        <Zap className="w-3.5 h-3.5 text-amber-700" />
                        {s.station} ({s.totalPieces} pcs / {s.bundleCount} bundles)
                      </span>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* Sequential Workstation Flow Line */}
          <div className="bg-white p-6 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-black text-slate-900">Station-by-Station WIP Density &amp; Flow</h3>
                <p className="text-xs text-gray-500">
                  Track live piece accumulation across sequential denim manufacturing operations
                </p>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 bg-[#F0F7F2] text-[#14532D] rounded-lg border border-[#CFE0D5]">
                Standard Assembly Line A
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5 pt-2">
              {/* Cutting Station */}
              <div className="p-4 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase text-slate-600">0. Cutting Lay</span>
                  <Scissors className="w-3.5 h-3.5 text-gray-400" />
                </div>
                <div className="text-xl font-black text-slate-900">
                  {metrics.stationBalancing.find((s) => s.station === 'Cutting Table')?.totalPieces || 0}
                  <span className="text-xs font-medium text-gray-500 ml-1">pcs</span>
                </div>
                <p className="text-[11px] text-gray-500">
                  {metrics.stationBalancing.find((s) => s.station === 'Cutting Table')?.bundleCount || 0} cut bundles ready
                </p>
              </div>

              {/* 10 Standard Stitching Operations */}
              {operations.map((op, idx) => {
                const stat = metrics.stationBalancing.find((s) => s.station === op.default_station);
                const pcs = stat?.totalPieces || 0;
                const bCount = stat?.bundleCount || 0;
                const isHot = stat?.isBottleneck;

                return (
                  <div
                    key={op.id}
                    className={`p-4 rounded-xl border transition space-y-2 ${
                      isHot
                        ? 'border-amber-400 bg-amber-50/60 shadow-sm'
                        : 'border-[#CFE0D5] bg-white hover:border-[#14532D]/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold text-slate-500 break-all" title={op.name}>
                        {idx + 1}. {op.code}
                      </span>
                      {isHot ? (
                        <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-amber-200 text-amber-800 shrink-0">
                          HOT
                        </span>
                      ) : (
                        <span className="text-[11px] text-gray-400 font-mono shrink-0">{op.standard_smv}m</span>
                      )}
                    </div>

                    <h4 className="text-xs font-bold text-slate-900 leading-snug" title={op.name}>
                      {op.name}
                    </h4>

                    <div className="flex items-baseline justify-between pt-1">
                      <span className="text-lg font-black text-slate-900">
                        {pcs} <span className="text-xs font-normal text-gray-500">pcs</span>
                      </span>
                      <span className="text-[11px] font-semibold text-gray-600">
                        {bCount} {bCount === 1 ? 'bundle' : 'bundles'}
                      </span>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-gray-500">
                      <span>Rate: ₹{op.piece_rate}/pc</span>
                      <span className="truncate max-w-[90px]" title={op.machine_type}>
                        {op.machine_type.split(' ')[0]}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Finishing Complete Station */}
              <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase text-teal-800">Completed Line</span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                </div>
                <div className="text-xl font-black text-teal-900">
                  {metrics.stationBalancing.find((s) => s.station === 'Finishing & Packing Completed')?.totalPieces || 0}
                  <span className="text-xs font-medium text-teal-700 ml-1">pcs</span>
                </div>
                <p className="text-[11px] text-teal-700">
                  {metrics.stationBalancing.find((s) => s.station === 'Finishing & Packing Completed')?.bundleCount || 0}{' '}
                  bundles fully sewn
                </p>
              </div>
            </div>
          </div>

          {/* Line Balancing Recommendations & Machine Allocation */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-3">
              <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-600" />
                Line Efficiency &amp; SMV Target Analysis
              </h4>
              <p className="text-xs text-gray-600 leading-relaxed">
                Total Standard Assembly SMV across all 10 operations is <strong>14.6 minutes</strong> per 5-pocket denim
                pant. At 85% operator efficiency, target capacity is <strong>3.5 pieces / operator / hour</strong>.
              </p>
              <div className="space-y-2 pt-1 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-gray-500">Longest Operation (Pacing Step):</span>
                  <strong className="text-slate-800">Kansai Waistband (2.20 min)</strong>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <span className="text-gray-500">Highest Piece Rate:</span>
                  <strong className="text-[#14532D]">Waistband Attachment (₹4.00/pc)</strong>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-gray-500">Recommended Line Balancing Ratio:</span>
                  <strong className="text-slate-800">2 Single Needle : 1 Kansai : 1 Overlock</strong>
                </div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-3">
              <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#14532D]" />
                Karigar Piece-Rate Wage Auto-Log
              </h4>
              <p className="text-xs text-gray-600 leading-relaxed">
                Jab karigar floor scanner par bundle QR scan karta hai, to uski pass quantity ke hisab se automatic weekly wage
                earnings me pieces count jud jati hai. Manual paper slip likhne ki koi zaroorat nahi rehti.
              </p>
              <div className="pt-2">
                <button
                  onClick={() => setActiveTab('floor_scanner')}
                  className="w-full py-2 px-3 rounded-xl bg-[#F0F7F2] text-[#14532D] text-xs font-bold border border-[#CFE0D5] hover:bg-[#E3EFE7] transition flex items-center justify-center gap-1.5"
                >
                  <ScanLine className="w-3.5 h-3.5" />
                  <span>Launch Floor Scanning Station Now</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 2: BUNDLES INVENTORY & PROGRESS DIRECTORY                         */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'bundles_list' && (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-sm overflow-hidden space-y-4 p-5">
          {/* Filters Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Bundle #, Batch No, Size..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterOrder}
                onChange={(e) => setFilterOrder(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D] bg-white"
              >
                <option value="all">All Batches</option>
                {productionOrders.map((po) => (
                  <option key={po.id} value={po.id}>
                    {po.order_no} ({po.product?.name || 'Batch'})
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D] bg-white"
              >
                <option value="all">All Status</option>
                <option value="cut_ready">Cut Ready</option>
                <option value="in_progress">In Progress</option>
                <option value="hold_defect">Hold / Defect</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          {/* Bundles Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-[#F0F7F2]/50 text-slate-700 font-bold border-y border-[#CFE0D5]">
                <tr>
                  <th className="py-3 px-3">Bundle #</th>
                  <th className="py-3 px-3">Batch / Style</th>
                  <th className="py-3 px-3 text-center">Size</th>
                  <th className="py-3 px-3 text-center">Qty</th>
                  <th className="py-3 px-3">Current Station</th>
                  <th className="py-3 px-3">Ops Progress</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBundles.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-gray-500">
                      No bundles found. Click <strong>"Generate Bundles (Cutting)"</strong> to create lot tickets.
                    </td>
                  </tr>
                ) : (
                  filteredBundles.map((bundle) => {
                    const completedOps = bundle.completed_operations_count || 0;
                    const totalOps = bundle.total_operations_count || 10;
                    const pct = Math.min(100, Math.round((completedOps / totalOps) * 100));

                    return (
                      <tr key={bundle.id} className="hover:bg-slate-50 transition">
                        <td className="py-3 px-3 font-mono font-bold text-[#14532D]">
                          {bundle.bundle_no}
                          <span className="block text-[11px] text-gray-400 font-sans font-normal">
                            Lot: {bundle.lot_no || 'LOT-01'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-semibold text-slate-900 block truncate max-w-[150px]">
                            {bundle.production_order?.product?.name || 'Denim Jeans'}
                          </span>
                          <span className="text-[11px] text-gray-500 font-mono">
                            {bundle.production_order?.order_no}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 font-bold text-slate-800">
                            {bundle.size}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-slate-900">
                          {bundle.piece_qty} pcs
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-semibold text-slate-800 block truncate max-w-[160px]">
                            {bundle.current_station}
                          </span>
                          <span className="text-[11px] text-gray-500">
                            {bundle.operation?.name || 'Pending Next'}
                          </span>
                        </td>
                        <td className="py-3 px-3 min-w-[130px]">
                          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-600 mb-1">
                            <span>
                              {completedOps}/{totalOps} ops
                            </span>
                            <span>{pct}%</span>
                          </div>
                          <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                bundle.status === 'completed'
                                  ? 'bg-teal-600'
                                  : bundle.status === 'hold_defect'
                                  ? 'bg-rose-500'
                                  : 'bg-[#14532D]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              bundle.status === 'completed'
                                ? 'bg-teal-100 text-teal-800'
                                : bundle.status === 'hold_defect'
                                ? 'bg-rose-100 text-rose-800'
                                : bundle.status === 'in_progress'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {bundle.status === 'cut_ready'
                              ? 'Cut Ready'
                              : bundle.status === 'in_progress'
                              ? 'In Sewing'
                              : bundle.status === 'hold_defect'
                              ? 'Defect Hold'
                              : 'Sewn'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedBundleForPrint(bundle);
                                setPrintTicketsModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg border border-[#CFE0D5] bg-white hover:bg-[#F0F7F2] text-[#14532D] transition"
                              title="Print QR Ticket"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setScanCodeInput(bundle.bundle_no);
                                if (bundle.current_operation_id) {
                                  setScanOperationId(bundle.current_operation_id);
                                }
                                setActiveTab('floor_scanner');
                              }}
                              className="px-2 py-1 rounded-lg bg-[#14532D] text-white font-semibold text-[11px] hover:bg-[#0F3F22] transition"
                              title="Scan at Station"
                            >
                              Scan
                            </button>
                          </div>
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

      {/* --------------------------------------------------------------------- */}
      {/* TAB 3: FLOOR STATION FAST SCANNER                                     */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'floor_scanner' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Scanner Form */}
          <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <span className="w-8 h-8 rounded-xl bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5] flex items-center justify-center">
                <ScanLine className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-sm font-black text-slate-900">Floor Station QR / Barcode Scanner</h3>
                <p className="text-xs text-gray-500">Scan cutting bundle ticket to register operation pass &amp; wage</p>
              </div>
            </div>

            <form onSubmit={handleScanSubmit} className="space-y-4">
              {/* Scan Barcode / QR Input Box */}
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Bundle QR / Barcode Number <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={scanCodeInput}
                    onChange={(e) => setScanCodeInput(e.target.value)}
                    placeholder="Scan via barcode gun or type e.g. BND-TLD-PRD-2026-001-S32-001"
                    className="w-full px-4 py-3 text-sm font-mono font-bold rounded-xl border-2 border-[#14532D]/40 bg-[#F0F7F2]/40 focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                    autoFocus
                    required
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400">
                    <ScanLine className="w-5 h-5 text-[#14532D] animate-pulse" />
                  </span>
                </div>
                <span className="text-[11px] text-gray-500 mt-1 block">
                  Barcode gun scan will automatically paste bundle ID and press enter.
                </span>
              </div>

              {/* Station & Operation Selection */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Current Operation</label>
                  <select
                    value={scanOperationId}
                    onChange={(e) => setScanOperationId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D] bg-white font-semibold"
                  >
                    {operations.map((op) => (
                      <option key={op.id} value={op.id}>
                        {op.code}: {op.name} (₹{op.piece_rate}/pc)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Operator / Karigar</label>
                  <select
                    value={scanKarigarId}
                    onChange={(e) => setScanKarigarId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D] bg-white font-semibold"
                  >
                    <option value="">-- Unassigned / Floor Supervisor --</option>
                    {karigars.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({k.skill_level || 'Skilled'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Sewing Machine Selection & Quantities */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Workstation Machine</label>
                  <select
                    value={scanMachineId}
                    onChange={(e) => setScanMachineId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D] bg-white font-semibold"
                  >
                    <option value="">-- General Line Station --</option>
                    {machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.machine_code} ({m.machine_type.split(' ')[0]})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Passed Pieces</label>
                  <input
                    type="number"
                    value={scanPassQty}
                    onChange={(e) => setScanPassQty(e.target.value)}
                    placeholder="Auto (Bundle Qty)"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Defect / Rework Qty</label>
                  <input
                    type="number"
                    value={scanDefectQty}
                    onChange={(e) => setScanDefectQty(e.target.value)}
                    min="0"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                  />
                </div>
              </div>

              {/* Defect Reason if any */}
              {Number(scanDefectQty) > 0 && (
                <div>
                  <label className="block text-xs font-bold text-rose-700 mb-1">
                    Defect / Alteration Reason <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={scanDefectReason}
                    onChange={(e) => setScanDefectReason(e.target.value)}
                    placeholder="e.g. Skipped stitch at fly, uneven waistband margin, needle damage"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-rose-300 bg-rose-50/40 text-rose-900"
                    required
                  />
                </div>
              )}

              {/* Scan Notes */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Station Notes (Optional)</label>
                <input
                  type="text"
                  value={scanNotes}
                  onChange={(e) => setScanNotes(e.target.value)}
                  placeholder="e.g. Line speed normal, thread color match approved"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                />
              </div>

              {/* Submit Scan Button */}
              <button
                type="submit"
                disabled={scanning}
                className="w-full py-3 px-4 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition shadow-sm disabled:opacity-50"
              >
                {scanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanLine className="w-4 h-4" />}
                <span>Record Station Scan &amp; Handover</span>
              </button>
            </form>
          </div>

          {/* Last Scan Live Feedback Card */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white p-6 rounded-2xl border border-[#CFE0D5] shadow-sm space-y-4">
              <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#14532D]" />
                Last Scan Confirmation
              </h4>

              {lastScanResult ? (
                <div className="p-4 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sm text-[#14532D]">
                      {lastScanResult.bundle?.bundle_no}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 text-teal-800">
                      SUCCESS
                    </span>
                  </div>

                  <p className="text-xs text-slate-800">{lastScanResult.message}</p>

                  <div className="pt-2 border-t border-[#CFE0D5] text-[11px] space-y-1">
                    <div className="flex justify-between text-gray-600">
                      <span>Size &amp; Pieces:</span>
                      <strong>
                        Size {lastScanResult.bundle?.size} ({lastScanResult.bundle?.piece_qty} pcs)
                      </strong>
                    </div>
                    <div className="flex justify-between text-gray-600">
                      <span>Next Station:</span>
                      <strong className="text-[#14532D]">{lastScanResult.bundle?.current_station}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-gray-400 border border-dashed border-slate-200 rounded-xl space-y-2">
                  <ScanLine className="w-8 h-8 mx-auto text-gray-300" />
                  <p className="text-xs">No scan recorded yet in this session.</p>
                </div>
              )}

              {/* Fast Operations Quick Reference */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                <span className="text-[11px] font-bold text-slate-700 block">Sequence Check</span>
                <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                  {operations.map((op, i) => (
                    <div
                      key={op.id}
                      onClick={() => setScanOperationId(op.id)}
                      className={`p-2 rounded-lg text-[11px] flex items-center justify-between cursor-pointer transition ${
                        scanOperationId === op.id
                          ? 'bg-[#14532D] text-white font-bold'
                          : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span>
                        {i + 1}. {op.name}
                      </span>
                      <span>₹{op.piece_rate}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* TAB 4: SCAN AUDIT LOG HISTORY                                         */}
      {/* --------------------------------------------------------------------- */}
      {activeTab === 'scan_history' && (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] shadow-sm overflow-hidden p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-slate-900">Floor Station Scan Audit Log</h3>
              <p className="text-xs text-gray-500">Realtime record of bundle progress, operator stamps &amp; defect logs</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-[#F0F7F2]/50 text-slate-700 font-bold border-y border-[#CFE0D5]">
                <tr>
                  <th className="py-3 px-3">Timestamp</th>
                  <th className="py-3 px-3">Bundle #</th>
                  <th className="py-3 px-3">Operation</th>
                  <th className="py-3 px-3">Station</th>
                  <th className="py-3 px-3">Karigar / Operator</th>
                  <th className="py-3 px-3 text-center">Pass / Defect</th>
                  <th className="py-3 px-3 text-right">Earned Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scans.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-gray-500">
                      No scans recorded yet. Use the <strong>"Floor QR Scanner"</strong> to log station activity.
                    </td>
                  </tr>
                ) : (
                  scans.map((scan) => (
                    <tr key={scan.id} className="hover:bg-slate-50 transition">
                      <td className="py-3 px-3 font-mono text-gray-500 text-[11px]">
                        {new Date(scan.scanned_at).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-[#14532D]">
                        {scan.bundle?.bundle_no || 'Bundle'}
                        <span className="block text-[11px] text-gray-400 font-sans">
                          Size {scan.bundle?.size} ({scan.bundle?.piece_qty} pcs)
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-900 block">{scan.operation?.name || 'Assembly'}</span>
                        <span className="text-[11px] text-gray-500 font-mono">{scan.operation?.code}</span>
                      </td>
                      <td className="py-3 px-3 font-medium text-slate-700">{scan.station_name}</td>
                      <td className="py-3 px-3">
                        <span className="font-semibold text-slate-900 block">{scan.karigar_name || 'Floor Operator'}</span>
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="font-bold text-teal-700">{scan.pass_qty} pass</span>
                        {scan.defect_qty > 0 && (
                          <span className="block text-[11px] font-bold text-rose-600">
                            {scan.defect_qty} defect ({scan.defect_reason || 'Alteration'})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                        ₹{((scan.operation?.piece_rate || 2.5) * scan.pass_qty).toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 1: GENERATE BUNDLES FROM CUTTING LAY                             */}
      {/* --------------------------------------------------------------------- */}
      {generateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-4 sm:p-6 shadow-2xl border border-[#CFE0D5] space-y-4 sm:space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#14532D]/10 text-[#14532D] flex items-center justify-center">
                  <Scissors className="w-4 h-4" />
                </span>
                <h3 className="text-base font-black text-slate-900">Generate Cutting Bundle Tickets</h3>
              </div>
              <button
                onClick={() => setGenerateModalOpen(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGenerateBundles} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Production Batch Order</label>
                <select
                  value={genOrderId}
                  onChange={(e) => setGenOrderId(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] focus:outline-none focus:ring-1 focus:ring-[#14532D] bg-white font-semibold"
                  required
                >
                  {productionOrders.map((po) => (
                    <option key={po.id} value={po.id}>
                      {po.order_no} — {po.product?.name || 'Denim'} ({po.planned_qty} pcs)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Cutting Lot / Marker No</label>
                  <input
                    type="text"
                    value={genLotNo}
                    onChange={(e) => setGenLotNo(e.target.value)}
                    placeholder="e.g. LOT-01"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5]"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">Bundle Piece Size</label>
                  <select
                    value={genBundleSize}
                    onChange={(e) => setGenBundleSize(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-[#CFE0D5] bg-white font-semibold"
                  >
                    <option value={20}>20 Pieces / Bundle</option>
                    <option value={25}>25 Pieces / Bundle</option>
                    <option value={30}>30 Pieces / Bundle</option>
                    <option value={50}>50 Pieces / Bundle</option>
                  </select>
                </div>
              </div>

              {/* Estimated bundles calculation preview */}
              {selectedGenOrder && (
                <div className="p-3.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] space-y-1.5 text-xs">
                  <div className="flex justify-between text-gray-700">
                    <span>Batch Total Planned:</span>
                    <strong>{selectedGenOrder.planned_qty} pieces</strong>
                  </div>
                  <div className="flex justify-between text-[#14532D] font-bold">
                    <span>Estimated Bundles Generated:</span>
                    <span>~{Math.ceil(selectedGenOrder.planned_qty / genBundleSize)} tickets</span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGenerateModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-gray-600 hover:bg-slate-100 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#14532D] hover:bg-[#14532D]/90 rounded-xl transition flex items-center gap-1.5 disabled:opacity-50"
                >
                  {generating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Generate Bundle Tickets</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --------------------------------------------------------------------- */}
      {/* MODAL 2: PRINT BUNDLE QR TICKETS / CARDS (PRINT STYLED)               */}
      {/* --------------------------------------------------------------------- */}
      {printTicketsModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:p-0 print:bg-white print:fixed print:inset-0">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 shadow-2xl border border-[#CFE0D5] space-y-6 print:shadow-none print:border-none print:max-w-full print:p-0">
            {/* Header - Hidden in Print */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#14532D]/10 text-[#14532D] flex items-center justify-center">
                  <Printer className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">Print Industrial Bundle QR Tickets</h3>
                  <p className="text-xs text-gray-500">
                    High-contrast scannable bundle router cards with barcode &amp; 10 operations checklist
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-4 py-2 bg-[#14532D] text-white rounded-xl text-xs font-bold hover:bg-[#14532D]/90 transition flex items-center gap-1.5 shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Now</span>
                </button>
                <button
                  onClick={() => setPrintTicketsModalOpen(false)}
                  className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Bundle Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 print:grid-cols-2 print:gap-3 max-h-[70vh] overflow-y-auto print:max-h-none print:overflow-visible p-1">
              {(selectedBundleForPrint ? [selectedBundleForPrint] : filteredBundles.slice(0, 20)).map(
                (b) => (
                  <div
                    key={b.id}
                    className="p-4 rounded-2xl border-2 border-slate-900 bg-white space-y-3 print:break-inside-avoid print:border-2 print:border-black"
                  >
                    {/* Ticket Header */}
                    <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2">
                      <div>
                        <span className="text-[13px] font-black tracking-widest text-slate-900 uppercase">
                          TOLAND
                        </span>
                        <span className="text-[11px] text-gray-500 block">Bundle Route &amp; Pay Ticket</span>
                      </div>
                      <div className="text-right">
                        <span className="text-sm font-black text-slate-900">SIZE {b.size}</span>
                        <span className="text-[11px] font-bold text-[#14532D] block">{b.piece_qty} PCS</span>
                      </div>
                    </div>

                    {/* Barcode & Numbers */}
                    <div className="text-center py-1">
                      <div className="flex justify-center">
                        <BarcodeSvg value={b.bundle_no} height={42} showText={false} />
                      </div>
                      <p className="font-mono font-black text-xs text-slate-900 tracking-wider mt-1">
                        {b.bundle_no}
                      </p>
                    </div>

                    {/* Metadata specs */}
                    <div className="grid grid-cols-3 gap-1 text-[11px] py-1 bg-slate-50 border border-slate-200 rounded-lg p-2 font-semibold">
                      <div>
                        <span className="text-gray-400 block text-[8px] uppercase">Batch No</span>
                        <span className="truncate block">{b.production_order?.order_no || 'TLD-PRD'}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[8px] uppercase">Lot No</span>
                        <span className="truncate block">{b.lot_no || 'LOT-01'}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[8px] uppercase">Style Name</span>
                        <span className="truncate block">{b.production_order?.product?.name || 'Denim Jeans'}</span>
                      </div>
                    </div>

                    {/* 10 Operations Check-Off Table */}
                    <div className="space-y-1">
                      <span className="text-[11px] font-bold uppercase text-slate-500 block">
                        Floor Assembly Routing:
                      </span>
                      <div className="grid grid-cols-2 gap-1 text-[11px]">
                        {operations.map((op, i) => (
                          <div
                            key={op.id}
                            className="flex items-center justify-between border border-slate-300 rounded px-1.5 py-0.5"
                          >
                            <span className="truncate max-w-[95px]">
                              {i + 1}. {op.code}
                            </span>
                            <span className="w-3 h-3 border border-slate-400 rounded-xs inline-block" />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}

      <OperationRatesModal
        isOpen={rateCardOpen}
        onClose={() => setRateCardOpen(false)}
        onImported={() => {
          router.refresh();
          refreshData();
        }}
      />
    </div>
  );
}
