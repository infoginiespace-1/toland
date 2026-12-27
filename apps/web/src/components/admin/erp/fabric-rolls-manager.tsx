'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Disc,
  Plus,
  Search,
  Filter,
  Layers,
  Printer,
  CheckCircle2,
  AlertCircle,
  Scissors,
  QrCode,
  X,
  TrendingDown,
  RefreshCw,
  Box,
  Trash2,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { ErpOcrScanner } from '@/components/admin/erp/erp-ocr-scanner';
import { sortByPriorityAndLatest, FABRIC_ROLL_STATUS_PRIORITY } from '@/lib/admin-sort';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';

interface FabricRoll {
  id: string;
  roll_no: string;
  raw_material_id?: string;
  mill_name: string;
  lot_no: string;
  shade: string;
  initial_meters: number;
  current_meters: number;
  shrinkage_length_percent: number;
  shrinkage_width_percent: number;
  gsm?: number;
  width_inches?: number;
  status: 'in_stock' | 'on_cutting_table' | 'consumed' | 'rejected';
  allocated_cutting_order_id?: string;
  created_at: string;
  raw_material?: {
    id: string;
    name: string;
    code: string;
  };
}

interface RawMaterial {
  id: string;
  name: string;
  code: string;
  category: string;
  stock_qty: number;
}

interface FabricRollsManagerProps {
  initialRolls: FabricRoll[];
  initialRawMaterials: RawMaterial[];
}

export function FabricRollsManager({
  initialRolls = [],
  initialRawMaterials = [],
}: FabricRollsManagerProps) {
  const [activeTab, setActiveTab] = useState<'lots' | 'rolls'>('lots');
  const [rolls, setRolls] = useState<FabricRoll[]>(initialRolls);

  useEffect(() => {
    setRolls(initialRolls);
  }, [initialRolls]);
  const [rawMaterials] = useState<RawMaterial[]>(initialRawMaterials);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isShrinkageModalOpen, setIsShrinkageModalOpen] = useState(false);
  const [selectedRollLabel, setSelectedRollLabel] = useState<FabricRoll | null>(null);
  const [targetLotForShrinkage, setTargetLotForShrinkage] = useState<string>('');

  // Form State
  const [addMode, setAddMode] = useState<'single' | 'bulk'>('bulk');
  const [rollForm, setRollForm] = useState({
    mill_name: 'Arvind Mills',
    lot_no: 'LOT-920',
    shade: 'Super Dark Indigo #01',
    gsm: 380,
    width_inches: 58,
    initial_meters: 100,
    rolls_count: 5,
    avg_meters_per_roll: 100,
    shrinkage_length_percent: -4.5,
    shrinkage_width_percent: -2.0,
    raw_material_id: '',
  });

  // Shrinkage Form State
  const [shrinkageForm, setShrinkageForm] = useState({
    lengthBefore: 50,
    lengthAfter: 47.8, // -4.4%
    widthBefore: 50,
    widthAfter: 49.0, // -2.0%
  });

  const [loading, setLoading] = useState(false);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    showAppToast(text, type);
  };

  // Top Metrics
  const metrics = useMemo(() => {
    const totalRolls = rolls.length;
    const inStockRolls = rolls.filter((r) => r.status === 'in_stock' || (r.status as string) === 'available');
    const onCutting = rolls.filter((r) => r.status === 'on_cutting_table');
    const availableMeters = inStockRolls.reduce((sum, r) => sum + (Number(r.current_meters) || 0), 0);

    const lotSet = new Set(rolls.map((r) => `${r.mill_name}_${r.lot_no}_${r.shade}`));

    return {
      totalRolls,
      inStockCount: inStockRolls.length,
      onCuttingCount: onCutting.length,
      availableMeters,
      uniqueLotsCount: lotSet.size,
    };
  }, [rolls]);

  // Group rolls by Shade Lot
  const shadeLots = useMemo(() => {
    const map = new Map<string, {
      mill_name: string;
      lot_no: string;
      shade: string;
      rolls: FabricRoll[];
      totalMeters: number;
      availableMeters: number;
      avgShrinkageL: number;
      avgShrinkageW: number;
      gsm: number;
      width: number;
    }>();

    rolls.forEach((r) => {
      const key = `${r.mill_name}::${r.lot_no}::${r.shade}`;
      if (!map.has(key)) {
        map.set(key, {
          mill_name: r.mill_name,
          lot_no: r.lot_no,
          shade: r.shade,
          rolls: [],
          totalMeters: 0,
          availableMeters: 0,
          avgShrinkageL: r.shrinkage_length_percent || 0,
          avgShrinkageW: r.shrinkage_width_percent || 0,
          gsm: r.gsm || 380,
          width: r.width_inches || 58,
        });
      }
      const item = map.get(key)!;
      item.rolls.push(r);
      item.totalMeters += Number(r.initial_meters) || 0;
      if (r.status === 'in_stock' || (r.status as string) === 'available' || r.status === 'on_cutting_table') {
        item.availableMeters += Number(r.current_meters) || 0;
      }
    });

    return Array.from(map.values());
  }, [rolls]);

  // Submit Inward Rolls
  const handleAddRolls = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const endpoint = '/api/admin/erp/fabric-rolls';
      const action = addMode === 'single' ? 'create_roll' : 'bulk_add_lot';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...rollForm }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add fabric rolls');

      if (addMode === 'single') {
        setRolls([data.roll, ...rolls]);
      } else {
        setRolls([...(data.rolls || []), ...rolls]);
      }

      setIsAddModalOpen(false);
      showToast(`Fabric inward successful!`);
    } catch (err: any) {
      showToast(err.message || 'Error adding rolls', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Update Roll Status
  const handleUpdateStatus = async (rollId: string, newStatus: any) => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/fabric-rolls', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_roll',
          id: rollId,
          status: newStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update roll status');

      setRolls(rolls.map((r) => (r.id === rollId ? data.roll : r)));
      showToast(`Roll status updated to ${newStatus}`);
    } catch (err: any) {
      showToast(err.message || 'Error updating roll', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteRoll = async (roll: FabricRoll) => {
    const confirmed = await askAppConfirm({
      title: 'Delete Fabric Roll',
      message: `Delete roll ${roll.roll_no} (${roll.mill_name} · ${roll.lot_no})?`,
      confirmLabel: 'Delete Roll',
      danger: true,
    });
    if (!confirmed) return;

    setLoading(true);
    try {
      const res = await fetch(`/api/admin/erp/fabric-rolls?id=${encodeURIComponent(roll.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete roll');
      setRolls((prev) => prev.filter((r) => r.id !== roll.id));
      showToast(`Roll ${roll.roll_no} deleted`);
    } catch (err: any) {
      showToast(err.message || 'Error deleting roll', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Submit Wash Test Shrinkage
  const handleSaveWashTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const lShrink = Number(
      (((shrinkageForm.lengthAfter - shrinkageForm.lengthBefore) / shrinkageForm.lengthBefore) * 100).toFixed(2)
    );
    const wShrink = Number(
      (((shrinkageForm.widthAfter - shrinkageForm.widthBefore) / shrinkageForm.widthBefore) * 100).toFixed(2)
    );

    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/fabric-rolls', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_lot_shrinkage',
          lot_no: targetLotForShrinkage,
          shrinkage_length_percent: lShrink,
          shrinkage_width_percent: wShrink,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record wash test');

      setRolls(
        rolls.map((r) =>
          r.lot_no === targetLotForShrinkage
            ? { ...r, shrinkage_length_percent: lShrink, shrinkage_width_percent: wShrink }
            : r
        )
      );
      setIsShrinkageModalOpen(false);
      showToast(`Wash test saved for Lot ${targetLotForShrinkage}: Length ${lShrink}%, Width ${wShrink}%`);
    } catch (err: any) {
      showToast(err.message || 'Error updating shrinkage', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Filtered & Priority-Sorted Rolls (On Cutting Table > In Stock > Consumed > Damaged, latest first inside each)
  const filteredRolls = useMemo(() => {
    return sortByPriorityAndLatest(
      rolls.filter((r) => {
        const matchSearch =
          r.roll_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
          r.mill_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
          r.lot_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
          r.shade.toLowerCase().includes(searchTerm.toLowerCase());
        const matchStatus = statusFilter === 'all' || r.status === statusFilter;
        return matchSearch && matchStatus;
      }),
      {
        getStatus: (r) => r.status,
        priorityMap: FABRIC_ROLL_STATUS_PRIORITY,
      }
    );
  }, [rolls, searchTerm, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2.5">
            <Disc className="w-7 h-7 text-[#14532D]" />
            Fabric Roll Master & Shade Lot Management
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Track individual mill thaan rolls, enforce shade-lot segregation, and measure wash-test shrinkage before cutting.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'lots' ? (
            <ModuleExportBar
              moduleTitle="Fabric Shade Lots Summary"
              filePrefix="TOLAND-Fabric-Lots"
              columns={[
                { header: 'Mill Name', key: 'mill_name' },
                { header: 'Lot #', key: 'lot_no' },
                { header: 'Shade', key: 'shade' },
                { header: 'Rolls', accessor: (l: any) => l.rolls?.length || 0 },
                { header: 'Available (m)', key: 'availableMeters' },
                { header: 'Total (m)', key: 'totalMeters' },
                { header: 'GSM', key: 'gsm' },
                { header: 'Width (in)', key: 'width' },
              ]}
              rows={shadeLots.filter(
                (l) =>
                  !searchTerm.trim() ||
                  `${l.mill_name} ${l.lot_no} ${l.shade}`.toLowerCase().includes(searchTerm.toLowerCase())
              )}
              summaryPairs={[
                { label: 'Lots', value: shadeLots.length },
                { label: 'Available m', value: metrics.availableMeters },
              ]}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="Fabric Roll Master"
              filePrefix="TOLAND-Fabric-Rolls"
              columns={[
                { header: 'Roll #', key: 'roll_no' },
                { header: 'Mill', key: 'mill_name' },
                { header: 'Lot #', key: 'lot_no' },
                { header: 'Shade', key: 'shade' },
                { header: 'Initial (m)', key: 'initial_meters' },
                { header: 'Balance (m)', key: 'current_meters' },
                { header: 'Status', key: 'status' },
                {
                  header: 'Inward Date',
                  accessor: (r: any) =>
                    r.created_at
                      ? new Date(r.created_at).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : '-',
                },
              ]}
              rows={filteredRolls}
              summaryPairs={[
                { label: 'Rolls', value: filteredRolls.length },
                { label: 'Available m', value: metrics.availableMeters },
              ]}
            />
          )}
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-sm font-medium shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Inward Fabric Rolls / Lot
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Rolls In Stock</span>
            <Disc className="w-4 h-4 text-[#14532D]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {metrics.inStockCount} <span className="text-sm font-normal text-gray-400">/ {metrics.totalRolls} total</span>
          </p>
          <p className="text-xs text-gray-500 mt-1">Individually tagged thaans</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Available Denim</span>
            <Layers className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {metrics.availableMeters.toLocaleString()} <span className="text-sm font-normal text-gray-400">meters</span>
          </p>
          <p className="text-xs text-gray-500 mt-1">Ready for cutting spreads</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Active Shade Lots</span>
            <Box className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-purple-600 mt-2">
            {metrics.uniqueLotsCount} Lots
          </p>
          <p className="text-xs text-gray-500 mt-1">Segregated shade bails</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>On Cutting Lay</span>
            <Scissors className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-600 mt-2">
            {metrics.onCuttingCount} Rolls
          </p>
          <p className="text-xs text-gray-500 mt-1">Currently spreading</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('lots')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'lots'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Box className="w-4 h-4" />
          Mill Shade Lots & Wash Shrinkage ({shadeLots.length})
        </button>

        <button
          onClick={() => setActiveTab('rolls')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'rolls'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Disc className="w-4 h-4" />
          All Fabric Rolls ({rolls.length})
        </button>
      </div>

      {/* Tab 1: Shade Lots Cards */}
      {activeTab === 'lots' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {shadeLots.map((lot, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                    {lot.mill_name}
                  </span>
                  <h3 className="font-bold text-base text-gray-900 mt-1">
                    Lot #{lot.lot_no}
                  </h3>
                  <p className="text-xs text-gray-500 font-medium">{lot.shade}</p>
                </div>
                <button
                  onClick={() => {
                    setTargetLotForShrinkage(lot.lot_no);
                    setIsShrinkageModalOpen(true);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded bg-gray-100 hover:bg-gray-200 text-gray-700 flex items-center gap-1 transition"
                  title="Record 50cm wash shrinkage test"
                >
                  <TrendingDown className="w-3.5 h-3.5 text-blue-600" /> Wash Test
                </button>
              </div>

              {/* Specs Grid */}
              <div className="grid grid-cols-3 gap-2 bg-gray-50 p-2.5 rounded-lg text-xs">
                <div>
                  <span className="text-gray-400 block text-[11px]">WEIGHT:</span>
                  <strong className="text-gray-800">{lot.gsm} GSM</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px]">WIDTH:</span>
                  <strong className="text-gray-800">{lot.width}" Inch</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px]">ROLLS:</span>
                  <strong className="text-gray-800">{lot.rolls.length} Thaans</strong>
                </div>
              </div>

              {/* Shrinkage Result Box */}
              <div className="border border-dashed border-gray-200 rounded-lg p-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="text-gray-400 block text-[11px]">WASH SHRINKAGE (L x W):</span>
                  <span className="font-mono font-semibold text-gray-900">
                    {lot.avgShrinkageL !== 0 ? `${lot.avgShrinkageL}%` : 'Pending'} (Len) &times;{' '}
                    {lot.avgShrinkageW !== 0 ? `${lot.avgShrinkageW}%` : 'Pending'} (Width)
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                    lot.avgShrinkageL !== 0
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {lot.avgShrinkageL !== 0 ? 'Calibrated' : 'Untested'}
                </span>
              </div>

              {/* Meter Balance */}
              <div className="pt-1">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-gray-500">Available / Initial:</span>
                  <span className="font-semibold text-gray-900">
                    {lot.availableMeters} / {lot.totalMeters} m
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-[#14532D] h-2 rounded-full transition-all"
                    style={{
                      width: `${lot.totalMeters > 0 ? (lot.availableMeters / lot.totalMeters) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 2: Individual Rolls Table */}
      {activeTab === 'rolls' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search roll no, mill, lot, shade..."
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
                <option value="all">All Roll Statuses</option>
                <option value="in_stock">In Stock</option>
                <option value="on_cutting_table">On Cutting Table</option>
                <option value="consumed">Consumed</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3">Roll Barcode No</th>
                  <th className="px-4 py-3">Mill & Lot</th>
                  <th className="px-4 py-3">Shade Name</th>
                  <th className="px-4 py-3 text-right">Remaining (m)</th>
                  <th className="px-4 py-3 text-right">Initial (m)</th>
                  <th className="px-4 py-3 text-center">Shrinkage %</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredRolls.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                      No fabric rolls found. Click "Inward Fabric Rolls / Lot" to add.
                    </td>
                  </tr>
                ) : (
                  filteredRolls.map((r) => (
                    <tr key={r.id} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3 font-mono font-semibold text-gray-900">
                        {r.roll_no}
                        {r.created_at && (
                          <span className="block text-[10px] font-normal text-gray-400 mt-0.5">
                            {new Date(r.created_at).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-gray-900">{r.mill_name}</span>
                        <span className="block text-xs text-gray-500 font-mono">Lot: {r.lot_no}</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600">
                        {r.shade}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#14532D]">
                        {r.current_meters} m
                      </td>
                      <td className="px-4 py-3 text-right text-gray-500 text-xs">
                        {r.initial_meters} m
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-xs">
                        {r.shrinkage_length_percent}% L / {r.shrinkage_width_percent}% W
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                            r.status === 'in_stock'
                              ? 'bg-emerald-100 text-emerald-800'
                              : r.status === 'on_cutting_table'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {r.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedRollLabel(r)}
                          className="px-2 py-1 text-xs font-medium rounded border border-gray-200 hover:bg-gray-100 transition"
                          title="Print Barcode Tag"
                        >
                          <QrCode className="w-3.5 h-3.5 inline mr-1" /> Label
                        </button>
                        {r.status === 'in_stock' && (
                          <button
                            onClick={() => handleUpdateStatus(r.id, 'on_cutting_table')}
                            disabled={loading}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 transition"
                          >
                            To Cutting
                          </button>
                        )}
                        {r.status === 'on_cutting_table' && (
                          <button
                            onClick={() => handleUpdateStatus(r.id, 'consumed')}
                            disabled={loading}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-gray-600 text-white hover:bg-gray-700 transition"
                          >
                            Mark Consumed
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteRoll(r)}
                          disabled={loading}
                          className="p-1.5 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 transition cursor-pointer disabled:opacity-50"
                          title="Delete Roll"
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

      {/* Inward Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-gray-200 shadow-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 my-4 sm:my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200">
              <h3 className="text-base sm:text-lg font-bold text-gray-900">
                Inward Fabric Rolls &amp; Shade Lot Master
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-gray-400 hover:text-gray-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2 p-1 bg-gray-100 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAddMode('bulk')}
                className={`flex-1 py-1.5 rounded-md transition ${
                  addMode === 'bulk'
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500'
                }`}
              >
                Bulk Bail Lot (e.g. 5-10 Thaans)
              </button>
              <button
                type="button"
                onClick={() => setAddMode('single')}
                className={`flex-1 py-1.5 rounded-md transition ${
                  addMode === 'single'
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-500'
                }`}
              >
                Single Thaan Roll
              </button>
            </div>

            <ErpOcrScanner
              documentType="fabric_packing_list"
              proofModule="fabric_rolls"
              compact
              title="Scan Mill Packing List / Thaan Slip"
              description="Upload mill bill or packing list PDF/photo to auto-fill lot, shade, GSM & meters"
              onExtracted={(data) => {
                setRollForm((prev) => ({
                  ...prev,
                  mill_name: data.mill_name || prev.mill_name,
                  lot_no: data.lot_no || prev.lot_no,
                  shade: data.shade || prev.shade,
                  gsm: Number(data.gsm) > 0 ? Number(data.gsm) : prev.gsm,
                  width_inches: Number(data.width_inches) > 0 ? Number(data.width_inches) : prev.width_inches,
                  rolls_count: Number(data.rolls_count) > 0 ? Number(data.rolls_count) : Array.isArray(data.rolls) && data.rolls.length > 0 ? data.rolls.length : prev.rolls_count,
                  avg_meters_per_roll: Number(data.avg_meters_per_roll) > 0 ? Number(data.avg_meters_per_roll) : prev.avg_meters_per_roll,
                  initial_meters: Number(data.avg_meters_per_roll) > 0 ? Number(data.avg_meters_per_roll) : prev.initial_meters,
                }));
                showToast('Mill packing list fields auto-filled!');
              }}
            />

            <form onSubmit={handleAddRolls} className="space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Mill Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Arvind Mills / Raymond"
                    value={rollForm.mill_name}
                    onChange={(e) => setRollForm({ ...rollForm, mill_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Mill Lot / Bail No *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. LOT-ARV-92"
                    value={rollForm.lot_no}
                    onChange={(e) => setRollForm({ ...rollForm, lot_no: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Shade Name / Code *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Super Dark Indigo (Shade A)"
                  value={rollForm.shade}
                  onChange={(e) => setRollForm({ ...rollForm, shade: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Fabric GSM (Weight)
                  </label>
                  <input
                    type="number"
                    value={rollForm.gsm}
                    onChange={(e) => setRollForm({ ...rollForm, gsm: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Width (Inches)
                  </label>
                  <input
                    type="number"
                    value={rollForm.width_inches}
                    onChange={(e) => setRollForm({ ...rollForm, width_inches: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white"
                  />
                </div>
              </div>

              {addMode === 'bulk' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                      No. of Rolls (Thaans) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      value={rollForm.rolls_count}
                      onChange={(e) => setRollForm({ ...rollForm, rolls_count: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-semibold text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                      Avg Meters / Roll *
                    </label>
                    <input
                      type="number"
                      min="10"
                      value={rollForm.avg_meters_per_roll}
                      onChange={(e) =>
                        setRollForm({ ...rollForm, avg_meters_per_roll: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-semibold text-center"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Initial Meters *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={rollForm.initial_meters}
                    onChange={(e) =>
                      setRollForm({ ...rollForm, initial_meters: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white font-semibold text-center"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold shadow-sm transition"
                >
                  {loading ? 'Inwarding...' : 'Confirm Inward'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Wash Test Shrinkage Modal */}
      {isShrinkageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full border border-gray-200 shadow-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200">
              <h3 className="text-base font-bold text-gray-900">
                50cm Wash Test Calibration (Lot #{targetLotForShrinkage})
              </h3>
              <button
                onClick={() => setIsShrinkageModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveWashTest} className="space-y-4 text-xs">
              <p className="text-gray-500">
                Cut a standard 50.0 cm &times; 50.0 cm test swatch, execute standard enzyme/stone wash, and measure after drying:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 mb-1">
                    Warp (Length) After Wash
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={shrinkageForm.lengthAfter}
                      onChange={(e) =>
                        setShrinkageForm({ ...shrinkageForm, lengthAfter: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-1.5 rounded border border-gray-300 bg-white font-bold"
                    />
                    <span className="text-gray-500">cm</span>
                  </div>
                  <span className="text-[11px] text-rose-500 font-semibold block mt-1">
                    Shrinkage: {(
                      ((shrinkageForm.lengthAfter - shrinkageForm.lengthBefore) /
                        shrinkageForm.lengthBefore) *
                      100
                    ).toFixed(1)}
                    %
                  </span>
                </div>

                <div>
                  <label className="block font-semibold uppercase text-gray-600 mb-1">
                    Weft (Width) After Wash
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step="0.1"
                      required
                      value={shrinkageForm.widthAfter}
                      onChange={(e) =>
                        setShrinkageForm({ ...shrinkageForm, widthAfter: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-1.5 rounded border border-gray-300 bg-white font-bold"
                    />
                    <span className="text-gray-500">cm</span>
                  </div>
                  <span className="text-[11px] text-rose-500 font-semibold block mt-1">
                    Shrinkage: {(
                      ((shrinkageForm.widthAfter - shrinkageForm.widthBefore) /
                        shrinkageForm.widthBefore) *
                      100
                    ).toFixed(1)}
                    %
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsShrinkageModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-gray-300 text-gray-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-[#14532D] text-white font-semibold text-xs transition"
                >
                  Save Lot Shrinkage
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Roll Barcode Label Modal */}
      {selectedRollLabel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-sm w-full border border-gray-200 shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-2 border-gray-200">
              <span className="text-xs font-bold uppercase text-[#14532D]">
                Fabric Thaan Barcode Label
              </span>
              <button onClick={() => setSelectedRollLabel(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border-2 border-dashed border-gray-400 p-4 rounded-xl text-center space-y-2 bg-white font-mono text-xs">
              <p className="font-extrabold text-sm uppercase text-gray-900 font-sans">
                Toland Denim Mill Roll
              </p>
              <div className="py-2 flex flex-col items-center justify-center">
                <div className="h-12 w-48 bg-gray-900 flex items-center justify-center text-[11px] text-white font-mono tracking-widest">
                  |||||||||||||||||||||||||||||||||
                </div>
                <span className="text-sm font-bold mt-1 text-gray-900">
                  {selectedRollLabel.roll_no}
                </span>
              </div>
              <div className="text-left space-y-1 text-gray-700 text-[11px] pt-1 border-t border-gray-200">
                <div className="flex justify-between">
                  <span>Mill:</span>
                  <span className="font-bold">{selectedRollLabel.mill_name}</span>
                </div>
                <div className="flex justify-between">
                  <span>Lot / Bail:</span>
                  <span className="font-bold">{selectedRollLabel.lot_no}</span>
                </div>
                <div className="flex justify-between">
                  <span>Shade:</span>
                  <span className="font-bold">{selectedRollLabel.shade}</span>
                </div>
                <div className="flex justify-between">
                  <span>Meters:</span>
                  <span className="font-bold">{selectedRollLabel.current_meters} m</span>
                </div>
                <div className="flex justify-between">
                  <span>Shrinkage:</span>
                  <span>{selectedRollLabel.shrinkage_length_percent}% L / {selectedRollLabel.shrinkage_width_percent}% W</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => window.print()}
                className="w-full py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print Thaan Label (4"x3")
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
