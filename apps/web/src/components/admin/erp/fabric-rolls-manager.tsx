'use client';

import React, { useState, useMemo } from 'react';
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
} from 'lucide-react';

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
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  // Top Metrics
  const metrics = useMemo(() => {
    const totalRolls = rolls.length;
    const inStockRolls = rolls.filter((r) => r.status === 'in_stock');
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
      if (r.status === 'in_stock' || r.status === 'on_cutting_table') {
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

  // Filtered Rolls
  const filteredRolls = useMemo(() => {
    return rolls.filter((r) => {
      const matchSearch =
        r.roll_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.mill_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.lot_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.shade.toLowerCase().includes(searchTerm.toLowerCase());
      const matchStatus = statusFilter === 'all' || r.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [rolls, searchTerm, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMsg && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-lg shadow-xl border flex items-center gap-2 text-sm font-medium ${
            toastMsg.type === 'success'
              ? 'bg-emerald-900/90 border-emerald-600 text-emerald-100'
              : 'bg-rose-900/90 border-rose-600 text-rose-100'
          }`}
        >
          {toastMsg.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-400" />
          )}
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white flex items-center gap-2.5">
            <Disc className="w-7 h-7 text-[#14532D] dark:text-emerald-500" />
            Fabric Roll Master & Shade Lot Management
          </h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
            Track individual mill thaan rolls, enforce shade-lot segregation, and measure wash-test shrinkage before cutting.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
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
        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Rolls In Stock</span>
            <Disc className="w-4 h-4 text-[#14532D] dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2">
            {metrics.inStockCount} <span className="text-sm font-normal text-gray-400">/ {metrics.totalRolls} total</span>
          </p>
          <p className="text-xs text-gray-500 mt-1">Individually tagged thaans</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Available Denim</span>
            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2">
            {metrics.availableMeters.toLocaleString()} <span className="text-sm font-normal text-gray-400">meters</span>
          </p>
          <p className="text-xs text-gray-500 mt-1">Ready for cutting spreads</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Active Shade Lots</span>
            <Box className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          </div>
          <p className="text-2xl font-bold text-purple-600 dark:text-purple-400 mt-2">
            {metrics.uniqueLotsCount} Lots
          </p>
          <p className="text-xs text-gray-500 mt-1">Segregated shade bails</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>On Cutting Lay</span>
            <Scissors className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2">
            {metrics.onCuttingCount} Rolls
          </p>
          <p className="text-xs text-gray-500 mt-1">Currently spreading</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 dark:border-neutral-800">
        <button
          onClick={() => setActiveTab('lots')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'lots'
              ? 'border-[#14532D] text-[#14532D] dark:border-emerald-500 dark:text-emerald-400 font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:text-neutral-400 dark:hover:text-white'
          }`}
        >
          <Box className="w-4 h-4" />
          Mill Shade Lots & Wash Shrinkage ({shadeLots.length})
        </button>

        <button
          onClick={() => setActiveTab('rolls')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'rolls'
              ? 'border-[#14532D] text-[#14532D] dark:border-emerald-500 dark:text-emerald-400 font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:text-neutral-400 dark:hover:text-white'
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
              className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 shadow-sm space-y-3"
            >
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded">
                    {lot.mill_name}
                  </span>
                  <h3 className="font-bold text-base text-gray-900 dark:text-white mt-1">
                    Lot #{lot.lot_no}
                  </h3>
                  <p className="text-xs text-gray-500 font-medium">{lot.shade}</p>
                </div>
                <button
                  onClick={() => {
                    setTargetLotForShrinkage(lot.lot_no);
                    setIsShrinkageModalOpen(true);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-gray-700 dark:text-neutral-200 flex items-center gap-1 transition"
                  title="Record 50cm wash shrinkage test"
                >
                  <TrendingDown className="w-3.5 h-3.5 text-blue-600" /> Wash Test
                </button>
              </div>

              {/* Specs Grid */}
              <div className="grid grid-cols-3 gap-2 bg-gray-50 dark:bg-neutral-800/40 p-2.5 rounded-lg text-xs">
                <div>
                  <span className="text-gray-400 block text-[10px]">WEIGHT:</span>
                  <strong className="text-gray-800 dark:text-neutral-200">{lot.gsm} GSM</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px]">WIDTH:</span>
                  <strong className="text-gray-800 dark:text-neutral-200">{lot.width}" Inch</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[10px]">ROLLS:</span>
                  <strong className="text-gray-800 dark:text-neutral-200">{lot.rolls.length} Thaans</strong>
                </div>
              </div>

              {/* Shrinkage Result Box */}
              <div className="border border-dashed border-gray-200 dark:border-neutral-700 rounded-lg p-2.5 flex items-center justify-between text-xs">
                <div>
                  <span className="text-gray-400 block text-[10px]">WASH SHRINKAGE (L x W):</span>
                  <span className="font-mono font-semibold text-gray-900 dark:text-white">
                    {lot.avgShrinkageL !== 0 ? `${lot.avgShrinkageL}%` : 'Pending'} (Len) &times;{' '}
                    {lot.avgShrinkageW !== 0 ? `${lot.avgShrinkageW}%` : 'Pending'} (Width)
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                    lot.avgShrinkageL !== 0
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400'
                  }`}
                >
                  {lot.avgShrinkageL !== 0 ? 'Calibrated' : 'Untested'}
                </span>
              </div>

              {/* Meter Balance */}
              <div className="pt-1">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-gray-500">Available / Initial:</span>
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {lot.availableMeters} / {lot.totalMeters} m
                  </span>
                </div>
                <div className="w-full bg-gray-200 dark:bg-neutral-800 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-[#14532D] dark:bg-emerald-500 h-2 rounded-full transition-all"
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
                className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Filter className="w-4 h-4 text-gray-400" />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm"
              >
                <option value="all">All Roll Statuses</option>
                <option value="in_stock">In Stock</option>
                <option value="on_cutting_table">On Cutting Table</option>
                <option value="consumed">Consumed</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 dark:bg-neutral-800/50 text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase border-b border-gray-200 dark:border-neutral-800">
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
              <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                {filteredRolls.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                      No fabric rolls found. Click "Inward Fabric Rolls / Lot" to add.
                    </td>
                  </tr>
                ) : (
                  filteredRolls.map((r) => (
                    <tr key={r.id} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30">
                      <td className="px-4 py-3 font-mono font-semibold text-gray-900 dark:text-white">
                        {r.roll_no}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-gray-900 dark:text-white">{r.mill_name}</span>
                        <span className="block text-xs text-gray-500 font-mono">Lot: {r.lot_no}</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 dark:text-neutral-300">
                        {r.shade}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#14532D] dark:text-emerald-400">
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
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                              : r.status === 'on_cutting_table'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-400'
                              : 'bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-gray-400'
                          }`}
                        >
                          {r.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => setSelectedRollLabel(r)}
                          className="px-2 py-1 text-xs font-medium rounded border border-gray-200 dark:border-neutral-700 hover:bg-gray-100 dark:hover:bg-neutral-800 transition"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-lg w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200 dark:border-neutral-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">
                Inward Fabric Rolls & Shade Lot Master
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2 p-1 bg-gray-100 dark:bg-neutral-800 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAddMode('bulk')}
                className={`flex-1 py-1.5 rounded-md transition ${
                  addMode === 'bulk'
                    ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm'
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
                    ? 'bg-white dark:bg-neutral-900 text-gray-900 dark:text-white shadow-sm'
                    : 'text-gray-500'
                }`}
              >
                Single Thaan Roll
              </button>
            </div>

            <form onSubmit={handleAddRolls} className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                    Mill Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Arvind Mills / Raymond"
                    value={rollForm.mill_name}
                    onChange={(e) => setRollForm({ ...rollForm, mill_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                    Mill Lot / Bail No *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. LOT-ARV-92"
                    value={rollForm.lot_no}
                    onChange={(e) => setRollForm({ ...rollForm, lot_no: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                  Shade Name / Code *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Super Dark Indigo (Shade A)"
                  value={rollForm.shade}
                  onChange={(e) => setRollForm({ ...rollForm, shade: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                    Fabric GSM (Weight)
                  </label>
                  <input
                    type="number"
                    value={rollForm.gsm}
                    onChange={(e) => setRollForm({ ...rollForm, gsm: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                    Width (Inches)
                  </label>
                  <input
                    type="number"
                    value={rollForm.width_inches}
                    onChange={(e) => setRollForm({ ...rollForm, width_inches: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                  />
                </div>
              </div>

              {addMode === 'bulk' ? (
                <div className="grid grid-cols-2 gap-3 bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl border border-gray-200 dark:border-neutral-700">
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                      No. of Rolls (Thaans) *
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="20"
                      value={rollForm.rolls_count}
                      onChange={(e) => setRollForm({ ...rollForm, rolls_count: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-semibold text-center"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
                      Avg Meters / Roll *
                    </label>
                    <input
                      type="number"
                      min="10"
                      value={rollForm.avg_meters_per_roll}
                      onChange={(e) =>
                        setRollForm({ ...rollForm, avg_meters_per_roll: Number(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-semibold text-center"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-gray-600 dark:text-neutral-400 uppercase mb-1">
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
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-semibold text-center"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 text-gray-700 dark:text-neutral-300 text-xs"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200 dark:border-neutral-800">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                50cm Wash Test Calibration (Lot #{targetLotForShrinkage})
              </h3>
              <button
                onClick={() => setIsShrinkageModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveWashTest} className="space-y-4 text-xs">
              <p className="text-gray-500">
                Cut a standard 50.0 cm &times; 50.0 cm test swatch, execute standard enzyme/stone wash, and measure after drying:
              </p>

              <div className="grid grid-cols-2 gap-3 bg-gray-50 dark:bg-neutral-800/40 p-3 rounded-xl border border-gray-200 dark:border-neutral-700">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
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
                      className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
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
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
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
                      className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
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
                  className="px-3 py-1.5 rounded border border-gray-300 dark:border-neutral-700 text-gray-700 dark:text-neutral-300 text-xs"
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
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-sm w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex justify-between items-center border-b pb-2 border-gray-200 dark:border-neutral-800">
              <span className="text-xs font-bold uppercase text-[#14532D] dark:text-emerald-400">
                Fabric Thaan Barcode Label
              </span>
              <button onClick={() => setSelectedRollLabel(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border-2 border-dashed border-gray-400 dark:border-neutral-600 p-4 rounded-xl text-center space-y-2 bg-white dark:bg-neutral-950 font-mono text-xs">
              <p className="font-extrabold text-sm uppercase text-gray-900 dark:text-white font-sans">
                Toland Denim Mill Roll
              </p>
              <div className="py-2 flex flex-col items-center justify-center">
                <div className="h-12 w-48 bg-gray-900 dark:bg-neutral-200 flex items-center justify-center text-[10px] text-white dark:text-black font-mono tracking-widest">
                  |||||||||||||||||||||||||||||||||
                </div>
                <span className="text-sm font-bold mt-1 text-gray-900 dark:text-white">
                  {selectedRollLabel.roll_no}
                </span>
              </div>
              <div className="text-left space-y-1 text-gray-700 dark:text-neutral-300 text-[11px] pt-1 border-t border-gray-200 dark:border-neutral-800">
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
