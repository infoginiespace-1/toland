'use client';

import React, { useState, useMemo } from 'react';
import {
  Grid,
  Plus,
  Search,
  Filter,
  ArrowRightLeft,
  CheckCircle2,
  AlertCircle,
  Package,
  Layers,
  MapPin,
  Box,
  Edit2,
  X,
  TrendingUp,
} from 'lucide-react';

interface WarehouseBin {
  id: string;
  zone: string;
  rack: string;
  shelf: string;
  bin_code: string;
  item_type: 'raw_material' | 'finished_goods' | 'trims' | 'packaging';
  sku?: string;
  product_id?: string;
  variant_id?: string;
  capacity_qty: number;
  current_qty: number;
  notes?: string;
  product?: { id: string; name: string };
  variant?: { id: string; size: string; color: string; sku: string };
}

interface Product {
  id: string;
  name: string;
}

interface ProductVariant {
  id: string;
  product_id: string;
  size: string;
  color: string;
  sku: string;
  stock_qty: number;
}

interface WarehouseBinsManagerProps {
  initialBins: WarehouseBin[];
  initialProducts: Product[];
  initialVariants: ProductVariant[];
}

const DEFAULT_ZONES = [
  'Zone A - Raw Fabric Storage',
  'Zone B - Trims & Accessories',
  'Zone C - WIP / Assembly Trolleys',
  'Zone D - Finished Goods Racks',
  'Zone E - B2C Dispatch & Packing',
];

export function WarehouseBinsManager({
  initialBins = [],
  initialProducts = [],
  initialVariants = [],
}: WarehouseBinsManagerProps) {
  const [activeTab, setActiveTab] = useState<'visual' | 'table'>('visual');
  const [bins, setBins] = useState<WarehouseBin[]>(initialBins);
  const [products] = useState<Product[]>(initialProducts);
  const [variants] = useState<ProductVariant[]>(initialVariants);

  // Filters
  const [selectedZone, setSelectedZone] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [occupancyFilter, setOccupancyFilter] = useState('all');

  // Modals
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [editingBin, setEditingBin] = useState<WarehouseBin | null>(null);

  // Generate Rack Form
  const [generateForm, setGenerateForm] = useState({
    zone: 'Zone D - Finished Goods Racks',
    rack: 'R01',
    shelves_count: 4,
    bins_per_shelf: 4,
    capacity_per_bin: 100,
    item_type: 'finished_goods',
  });

  // Transfer Form
  const [transferForm, setTransferForm] = useState({
    source_bin_id: '',
    target_bin_id: '',
    transfer_qty: '',
  });

  // Edit Bin Form
  const [editBinForm, setEditBinForm] = useState({
    current_qty: 0,
    capacity_qty: 100,
    sku: '',
    product_id: '',
  });

  const [loading, setLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  // Metrics
  const metrics = useMemo(() => {
    const totalBins = bins.length;
    const totalStored = bins.reduce((sum, b) => sum + (Number(b.current_qty) || 0), 0);
    const totalCapacity = bins.reduce((sum, b) => sum + (Number(b.capacity_qty) || 0), 0);
    const emptyBins = bins.filter((b) => (Number(b.current_qty) || 0) === 0).length;
    const utilizationPct = totalCapacity > 0 ? Math.round((totalStored / totalCapacity) * 100) : 0;

    return { totalBins, totalStored, totalCapacity, emptyBins, utilizationPct };
  }, [bins]);

  // Unique Zones
  const zonesList = useMemo(() => {
    const set = new Set(bins.map((b) => b.zone));
    DEFAULT_ZONES.forEach((z) => set.add(z));
    return Array.from(set);
  }, [bins]);

  // Visual Map Grouping: Zone -> Rack -> Shelf -> Bins
  const visualHierarchy = useMemo(() => {
    const filtered = bins.filter((b) => {
      const matchZone = selectedZone === 'all' || b.zone === selectedZone;
      const matchSearch =
        b.bin_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (b.sku || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (b.product?.name || '').toLowerCase().includes(searchTerm.toLowerCase());
      return matchZone && matchSearch;
    });

    const hierarchy: Record<string, Record<string, WarehouseBin[]>> = {};

    filtered.forEach((b) => {
      if (!hierarchy[b.zone]) hierarchy[b.zone] = {};
      if (!hierarchy[b.zone][b.rack]) hierarchy[b.zone][b.rack] = [];
      hierarchy[b.zone][b.rack].push(b);
    });

    return hierarchy;
  }, [bins, selectedZone, searchTerm]);

  // Bulk Generate Rack
  const handleBulkGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/warehouse-bins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_generate_rack',
          ...generateForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate rack');

      // Refresh list
      const getRes = await fetch('/api/admin/erp/warehouse-bins');
      const getData = await getRes.json();
      if (getData.bins) setBins(getData.bins);

      setIsGenerateModalOpen(false);
      showToast(`Generated bins for ${generateForm.zone} - Rack ${generateForm.rack}`);
    } catch (err: any) {
      showToast(err.message || 'Error generating rack', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Submit Transfer
  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferForm.source_bin_id || !transferForm.target_bin_id || !transferForm.transfer_qty) {
      showToast('Please fill all transfer fields', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/warehouse-bins', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'transfer_stock',
          ...transferForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to transfer stock');

      const getRes = await fetch('/api/admin/erp/warehouse-bins');
      const getData = await getRes.json();
      if (getData.bins) setBins(getData.bins);

      setIsTransferModalOpen(false);
      setTransferForm({ source_bin_id: '', target_bin_id: '', transfer_qty: '' });
      showToast(`Transferred ${data.transferred} pcs successfully`);
    } catch (err: any) {
      showToast(err.message || 'Error transferring stock', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Save Bin Edit
  const handleSaveBinEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBin) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/warehouse-bins', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_bin',
          id: editingBin.id,
          ...editBinForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update bin');

      setBins(bins.map((b) => (b.id === editingBin.id ? data.bin : b)));
      setEditingBin(null);
      showToast(`Bin ${data.bin.bin_code} updated`);
    } catch (err: any) {
      showToast(err.message || 'Error updating bin', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Open Edit Modal
  const openEdit = (b: WarehouseBin) => {
    setEditingBin(b);
    setEditBinForm({
      current_qty: b.current_qty,
      capacity_qty: b.capacity_qty,
      sku: b.sku || '',
      product_id: b.product_id || '',
    });
  };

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
            <Grid className="w-7 h-7 text-[#14532D] dark:text-emerald-500" />
            Warehouse Bins & Rack Location Mapping
          </h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
            Visual rack layouts, pick-and-place bin allocations, and warehouse storage capacity tracking.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsTransferModalOpen(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-gray-50 text-gray-800 dark:text-neutral-200 text-sm font-medium transition"
          >
            <ArrowRightLeft className="w-4 h-4 text-blue-600" />
            Transfer Stock
          </button>
          <button
            onClick={() => setIsGenerateModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-sm font-medium shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Generate Rack Grid
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Total Bins</span>
            <Grid className="w-4 h-4 text-[#14532D] dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2">
            {metrics.totalBins}
          </p>
          <p className="text-xs text-gray-500 mt-1">Mapped warehouse slots</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Capacity Utilized</span>
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2">
            {metrics.utilizationPct}%
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {metrics.totalStored.toLocaleString()} / {metrics.totalCapacity.toLocaleString()} pcs
          </p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Stored Inventory</span>
            <Package className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2">
            {metrics.totalStored.toLocaleString()} pcs
          </p>
          <p className="text-xs text-gray-500 mt-1">Across all zones</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Empty Bins</span>
            <Box className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2">
            {metrics.emptyBins}
          </p>
          <p className="text-xs text-gray-500 mt-1">Available for allocation</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3 justify-between items-center bg-white dark:bg-neutral-900 p-4 rounded-xl border border-gray-200 dark:border-neutral-800 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <div className="flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#14532D] dark:text-emerald-400" />
            <select
              value={selectedZone}
              onChange={(e) => setSelectedZone(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold"
            >
              <option value="all">-- All Warehouse Zones --</option>
              {zonesList.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Search bin, SKU or product..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('visual')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              activeTab === 'visual'
                ? 'bg-[#14532D] text-white'
                : 'bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-neutral-400'
            }`}
          >
            Visual Rack Grid
          </button>
          <button
            onClick={() => setActiveTab('table')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
              activeTab === 'table'
                ? 'bg-[#14532D] text-white'
                : 'bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-neutral-400'
            }`}
          >
            List Directory
          </button>
        </div>
      </div>

      {/* Visual Rack Grid View */}
      {activeTab === 'visual' && (
        <div className="space-y-6">
          {Object.keys(visualHierarchy).length === 0 ? (
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-12 text-center text-gray-400">
              No bins found matching current filters. Click "Generate Rack Grid" to create storage slots.
            </div>
          ) : (
            Object.entries(visualHierarchy).map(([zoneName, racks]) => (
              <div
                key={zoneName}
                className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-5 shadow-sm space-y-4"
              >
                <div className="flex items-center justify-between border-b pb-3 border-gray-200 dark:border-neutral-800">
                  <h3 className="font-bold text-base text-gray-900 dark:text-white flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-emerald-600" />
                    {zoneName}
                  </h3>
                  <span className="text-xs text-gray-400">
                    {Object.keys(racks).length} Racks Active
                  </span>
                </div>

                <div className="space-y-5">
                  {Object.entries(racks).map(([rackName, rackBins]) => (
                    <div
                      key={rackName}
                      className="border border-gray-200 dark:border-neutral-800 rounded-xl p-4 bg-gray-50/50 dark:bg-neutral-950/40 space-y-3"
                    >
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-bold text-gray-700 dark:text-neutral-300 uppercase tracking-wider">
                          Rack {rackName}
                        </span>
                        <span className="text-[11px] text-gray-400">{rackBins.length} Bins</span>
                      </div>

                      {/* Bins Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
                        {rackBins.map((b) => {
                          const occPct =
                            b.capacity_qty > 0 ? Math.round((b.current_qty / b.capacity_qty) * 100) : 0;
                          const isFull = occPct >= 90;
                          const isEmpty = b.current_qty === 0;

                          return (
                            <div
                              key={b.id}
                              onClick={() => openEdit(b)}
                              className={`p-2.5 rounded-lg border text-xs cursor-pointer transition transform hover:-translate-y-0.5 hover:shadow-md flex flex-col justify-between ${
                                isEmpty
                                  ? 'bg-white dark:bg-neutral-900 border-dashed border-gray-300 dark:border-neutral-700 hover:border-emerald-500'
                                  : isFull
                                  ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 hover:border-rose-400'
                                  : 'bg-white dark:bg-neutral-900 border-gray-200 dark:border-neutral-700 hover:border-emerald-500'
                              }`}
                            >
                              <div>
                                <div className="flex justify-between items-center text-[10px] font-mono text-gray-500">
                                  <span>{b.shelf}</span>
                                  <span className="font-bold text-gray-900 dark:text-white">
                                    {b.bin_code.split('-').slice(-1)[0]}
                                  </span>
                                </div>
                                <p className="font-bold text-xs text-gray-900 dark:text-white truncate mt-1">
                                  {b.sku || b.product?.name || (isEmpty ? 'Empty Slot' : 'General')}
                                </p>
                              </div>

                              <div className="mt-2 pt-1 border-t border-gray-100 dark:border-neutral-800">
                                <div className="flex justify-between text-[10px] mb-0.5">
                                  <span className="text-gray-400">Qty:</span>
                                  <span
                                    className={`font-semibold ${
                                      isEmpty
                                        ? 'text-gray-400'
                                        : isFull
                                        ? 'text-rose-600'
                                        : 'text-emerald-600'
                                    }`}
                                  >
                                    {b.current_qty}/{b.capacity_qty}
                                  </span>
                                </div>
                                <div className="w-full bg-gray-200 dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                                  <div
                                    className={`h-1.5 rounded-full ${
                                      isFull
                                        ? 'bg-rose-500'
                                        : occPct > 50
                                        ? 'bg-emerald-600'
                                        : 'bg-blue-500'
                                    }`}
                                    style={{ width: `${Math.min(100, occPct)}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Table Directory View */}
      {activeTab === 'table' && (
        <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 dark:bg-neutral-800/50 text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase border-b border-gray-200 dark:border-neutral-800">
              <tr>
                <th className="px-4 py-3">Bin Code</th>
                <th className="px-4 py-3">Zone / Location</th>
                <th className="px-4 py-3">Rack & Shelf</th>
                <th className="px-4 py-3">Assigned SKU / Item</th>
                <th className="px-4 py-3 text-right">Current Qty</th>
                <th className="px-4 py-3 text-right">Capacity</th>
                <th className="px-4 py-3 text-center">Occupancy</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
              {bins.map((b) => {
                const occ =
                  b.capacity_qty > 0 ? Math.round((b.current_qty / b.capacity_qty) * 100) : 0;
                return (
                  <tr key={b.id} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30">
                    <td className="px-4 py-3 font-mono font-semibold text-gray-900 dark:text-white">
                      {b.bin_code}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600 dark:text-neutral-300">
                      {b.zone}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 font-mono">
                      {b.rack} / {b.shelf}
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">
                      {b.sku || b.product?.name || (
                        <span className="text-gray-400 italic">Unassigned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#14532D] dark:text-emerald-400">
                      {b.current_qty}
                    </td>
                    <td className="px-4 py-3 text-right text-gray-500 text-xs">
                      {b.capacity_qty}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          occ >= 90
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-400'
                            : occ > 0
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : 'bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-gray-400'
                        }`}
                      >
                        {occ}%
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => openEdit(b)}
                        className="px-2 py-1 text-xs font-medium rounded border border-gray-200 dark:border-neutral-700 hover:bg-gray-100 dark:hover:bg-neutral-800 transition"
                      >
                        <Edit2 className="w-3.5 h-3.5 inline mr-1" /> Edit
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bulk Generate Rack Modal */}
      {isGenerateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200 dark:border-neutral-800">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                Generate Warehouse Rack Grid
              </h3>
              <button
                onClick={() => setIsGenerateModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkGenerate} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Warehouse Zone *
                </label>
                <select
                  value={generateForm.zone}
                  onChange={(e) => setGenerateForm({ ...generateForm, zone: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold"
                >
                  {DEFAULT_ZONES.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Rack Identifier *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. R01 / R02"
                    value={generateForm.rack}
                    onChange={(e) => setGenerateForm({ ...generateForm, rack: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Capacity Per Bin
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={generateForm.capacity_per_bin}
                    onChange={(e) =>
                      setGenerateForm({ ...generateForm, capacity_per_bin: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    No. of Shelves (Vertical)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={generateForm.shelves_count}
                    onChange={(e) =>
                      setGenerateForm({ ...generateForm, shelves_count: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-semibold text-center"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Bins Per Shelf (Horizontal)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={generateForm.bins_per_shelf}
                    onChange={(e) =>
                      setGenerateForm({ ...generateForm, bins_per_shelf: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-semibold text-center"
                  />
                </div>
              </div>

              <div className="bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800 text-gray-700 dark:text-emerald-300">
                This will automatically generate{' '}
                <strong>{generateForm.shelves_count * generateForm.bins_per_shelf} storage slots</strong>{' '}
                for Rack {generateForm.rack}.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsGenerateModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-gray-300 dark:border-neutral-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-[#14532D] text-white font-semibold transition"
                >
                  {loading ? 'Creating...' : 'Generate Rack Bins'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Transfer Modal */}
      {isTransferModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200 dark:border-neutral-800">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                Transfer Stock Between Warehouse Bins
              </h3>
              <button
                onClick={() => setIsTransferModalOpen(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTransfer} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Source Bin (Pick From) *
                </label>
                <select
                  required
                  value={transferForm.source_bin_id}
                  onChange={(e) => setTransferForm({ ...transferForm, source_bin_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                >
                  <option value="">-- Choose Source Bin --</option>
                  {bins
                    .filter((b) => b.current_qty > 0)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bin_code} ({b.current_qty} pcs - {b.sku || 'Unassigned'})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Target Bin (Place Into) *
                </label>
                <select
                  required
                  value={transferForm.target_bin_id}
                  onChange={(e) => setTransferForm({ ...transferForm, target_bin_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                >
                  <option value="">-- Choose Target Bin --</option>
                  {bins
                    .filter((b) => b.id !== transferForm.source_bin_id)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.bin_code} (Cap: {b.capacity_qty}, Cur: {b.current_qty})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Transfer Quantity (Pieces) *
                </label>
                <input
                  type="number"
                  min="1"
                  required
                  placeholder="e.g. 50"
                  value={transferForm.transfer_qty}
                  onChange={(e) => setTransferForm({ ...transferForm, transfer_qty: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsTransferModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-gray-300 dark:border-neutral-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-semibold transition"
                >
                  {loading ? 'Transferring...' : 'Execute Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Bin Modal */}
      {editingBin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-sm w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-2 border-gray-200 dark:border-neutral-800">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                Edit Bin {editingBin.bin_code}
              </h3>
              <button onClick={() => setEditingBin(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBinEdit} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Assigned SKU
                </label>
                <input
                  type="text"
                  placeholder="e.g. TLD-DNM-32-DK"
                  value={editBinForm.sku}
                  onChange={(e) => setEditBinForm({ ...editBinForm, sku: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Current Qty
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editBinForm.current_qty}
                    onChange={(e) =>
                      setEditBinForm({ ...editBinForm, current_qty: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Capacity Qty
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editBinForm.capacity_qty}
                    onChange={(e) =>
                      setEditBinForm({ ...editBinForm, capacity_qty: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-bold"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingBin(null)}
                  className="px-3 py-1.5 rounded border border-gray-300 dark:border-neutral-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-[#14532D] text-white font-semibold transition"
                >
                  Save Bin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
