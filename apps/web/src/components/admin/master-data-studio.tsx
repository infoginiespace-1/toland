'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Database,
  Plus,
  Edit2,
  Trash2,
  Search,
  RefreshCw,
  ShieldAlert,
  CheckCircle2,
  Loader2,
  X,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import {
  MASTER_DATA_TABLES,
  type MasterDataTableMeta,
} from '@/lib/master-data-registry';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import { ModuleExportBar } from '@/components/admin/module-export-bar';

export function MasterDataStudio() {
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [loadingCounts, setLoadingCounts] = useState(true);

  const [selectedTable, setSelectedTable] = useState<string>('erp_marketplace_orders');
  const [rows, setRows] = useState<any[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Editor Modal (Create or Update)
  const [editorMode, setEditorMode] = useState<'create' | 'edit' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState('');
  const [saving, setSaving] = useState(false);

  // Bulk Demo Clear Modal
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [tablesToClear, setTablesToClear] = useState<Set<string>>(new Set());
  const [confirmWord, setConfirmWord] = useState('');
  const [clearing, setClearing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);

  const activeMeta: MasterDataTableMeta = useMemo(
    () =>
      MASTER_DATA_TABLES.find((t) => t.table === selectedTable) || MASTER_DATA_TABLES[0],
    [selectedTable]
  );

  const loadSummary = async () => {
    setLoadingCounts(true);
    try {
      const res = await fetch('/api/admin/master-data?summary=true');
      const data = await res.json();
      if (res.ok && data.counts) {
        setCounts(data.counts);
      }
    } catch {
      // Ignore summary fetch failure
    } finally {
      setLoadingCounts(false);
    }
  };

  const loadTableRows = async (tableName: string) => {
    setLoadingRows(true);
    setSelectedIds(new Set());
    try {
      const res = await fetch(`/api/admin/master-data?table=${encodeURIComponent(tableName)}&limit=150`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load table rows');
      setRows(data.rows || []);
    } catch (err: any) {
      showAppToast(err?.message || 'Error loading table rows', 'error');
      setRows([]);
    } finally {
      setLoadingRows(false);
    }
  };

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    loadTableRows(selectedTable);
  }, [selectedTable]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [rows, search]);

  const openCreateModal = () => {
    setEditorMode('create');
    setEditingId(null);
    setJsonText(JSON.stringify(activeMeta.defaultNewJson, null, 2));
  };

  const openEditModal = (row: any) => {
    setEditorMode('edit');
    setEditingId(row.id);
    const editableCopy = { ...row };
    delete editableCopy.id;
    delete editableCopy.created_at;
    setJsonText(JSON.stringify(editableCopy, null, 2));
  };

  const handleSaveJson = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      showAppToast('Invalid JSON format. Please check syntax/quotes.', 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/master-data', {
        method: editorMode === 'create' ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editorMode === 'create'
            ? { table: selectedTable, record: parsed }
            : { table: selectedTable, id: editingId, updates: parsed }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save record');

      showAppToast(
        editorMode === 'create' ? 'Record created!' : 'Record updated!',
        'success'
      );
      setEditorMode(null);
      await Promise.all([loadTableRows(selectedTable), loadSummary()]);
    } catch (err: any) {
      showAppToast(err?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSingle = async (id: string) => {
    const ok = await askAppConfirm({
      title: 'Delete Record?',
      message: `Permanently delete record #${id.slice(0, 8)} from ${activeMeta.label}?`,
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;

    try {
      const res = await fetch(
        `/api/admin/master-data?table=${encodeURIComponent(selectedTable)}&id=${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      showAppToast('Record deleted', 'success');
      await Promise.all([loadTableRows(selectedTable), loadSummary()]);
    } catch (err: any) {
      showAppToast(err?.message || 'Delete failed', 'error');
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    const ok = await askAppConfirm({
      title: `Delete ${selectedIds.size} Selected Records?`,
      message: `This will permanently remove ${selectedIds.size} selected rows from ${activeMeta.label}.`,
      confirmLabel: 'Delete Selected',
      danger: true,
    });
    if (!ok) return;

    try {
      const idsStr = Array.from(selectedIds).join(',');
      const res = await fetch(
        `/api/admin/master-data?table=${encodeURIComponent(selectedTable)}&ids=${encodeURIComponent(idsStr)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Bulk delete failed');
      showAppToast(`Deleted ${data.deleted_count} record(s)`, 'success');
      await Promise.all([loadTableRows(selectedTable), loadSummary()]);
    } catch (err: any) {
      showAppToast(err?.message || 'Bulk delete failed', 'error');
    }
  };

  const handleSyncMasterCatalog = async (cleanReset = false) => {
    const ok = await askAppConfirm({
      title: cleanReset
        ? 'Erase Old Test Data & Rebuild Full Workflow?'
        : 'Sync 18 Fabrics & 89 Product Lots?',
      message: cleanReset
        ? 'This will cleanly erase old duplicate fabrics, old production/QC/BOM/stock ledger test data, and rebuild Raw Materials (1,189m), BOMs, Costing, Production (with 5 stages & size allocations), QC, Stock Matrix (47 ready pcs), and Storefront cleanly. Customer orders are preserved.'
        : 'This will sync all 18 Fabrics, live Fabric Rolls (1,189m), 89 Product Lots, BOM links, Costing sheets & Production batches without overwriting existing Variant stock.',
      confirmLabel: cleanReset ? 'Clean Reset & Rebuild' : 'Sync Master Catalog',
      danger: cleanReset,
    });
    if (!ok) return;

    setSyncingCatalog(true);
    try {
      const res = await fetch('/api/admin/erp/sync-master-catalog', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cleanReset }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to sync catalog');
      showAppToast(data.message || '18 Fabrics & 89 Lots synced!', 'success');
      await Promise.all([loadSummary(), loadTableRows(selectedTable)]);
    } catch (err: any) {
      showAppToast(err?.message || 'Master catalog sync failed', 'error');
    } finally {
      setSyncingCatalog(false);
    }
  };

  const handleSeedDemoPipeline = async () => {
    const ok = await askAppConfirm({
      title: 'Seed Full End-to-End Demo Pipeline?',
      message:
        'This will create connected demo records from Suppliers & Production Batches all the way to Storefront Products, D2C Orders, B2B Invoices, HR, Accounts & CRM for Owner walkthrough.',
      confirmLabel: 'Seed Full Pipeline',
    });
    if (!ok) return;

    setSeeding(true);
    try {
      const res = await fetch('/api/admin/master-data/seed-demo', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to seed demo data');
      showAppToast(data.message || 'Full demo pipeline seeded!', 'success');
      await Promise.all([loadSummary(), loadTableRows(selectedTable)]);
    } catch (err: any) {
      showAppToast(err?.message || 'Seed failed', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const openDemoCleanupModal = () => {
    const seededWithRows = MASTER_DATA_TABLES.filter(
      (t) => t.isSeededDemoCandidate && Number(counts[t.table] || 0) > 0
    ).map((t) => t.table);
    setTablesToClear(new Set(seededWithRows));
    setConfirmWord('');
    setClearModalOpen(true);
  };

  const handleBulkClearTables = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmWord.trim() !== 'CLEAR') {
      showAppToast('Please type CLEAR in capital letters to confirm.', 'error');
      return;
    }
    if (tablesToClear.size === 0) {
      showAppToast('Select at least one table to clear.', 'error');
      return;
    }

    setClearing(true);
    try {
      const res = await fetch('/api/admin/master-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bulk_clear_tables',
          tables: Array.from(tablesToClear),
          confirm: 'CLEAR',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to clear tables');
      showAppToast(
        data.message || 'Selected tables cleared!',
        data.failed_count > 0 ? 'error' : 'success'
      );
      setClearModalOpen(false);
      await Promise.all([loadTableRows(selectedTable), loadSummary()]);
    } catch (err: any) {
      showAppToast(err?.message || 'Clear failed', 'error');
    } finally {
      setClearing(false);
    }
  };

  const groups = Array.from(new Set(MASTER_DATA_TABLES.map((t) => t.group)));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-[#CFE0D5] p-4 sm:p-6 shadow-sm flex flex-col gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-black text-[#14532D] uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Sole Super Admin · Master Data Control</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-gray-900 mt-1 flex items-center gap-2">
            <Database className="w-6 h-6 text-[#14532D] shrink-0" />
            Master Data Studio
          </h1>
          <p className="text-xs text-gray-600 mt-1">
            Add, edit, delete, or clean up records across every Storefront, ERP, HR, CRM &amp; WhatsApp module in realtime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#CFE0D5]/60">
          <button
            type="button"
            onClick={() => {
              loadSummary();
              loadTableRows(selectedTable);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingCounts || loadingRows ? 'animate-spin' : ''}`} />
            Refresh Counts
          </button>

          <button
            type="button"
            disabled={syncingCatalog}
            onClick={() => handleSyncMasterCatalog(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-xs font-black transition disabled:opacity-50"
          >
            {syncingCatalog ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
            {syncingCatalog ? 'Syncing 89 Lots...' : 'Sync 18 Fabrics & 89 Lots'}
          </button>

          <button
            type="button"
            disabled={syncingCatalog}
            onClick={() => handleSyncMasterCatalog(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-900 border border-rose-200 text-xs font-black transition disabled:opacity-50"
          >
            {syncingCatalog ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Clean Reset &amp; Rebuild All
          </button>

          <button
            type="button"
            disabled={seeding}
            onClick={handleSeedDemoPipeline}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-black transition disabled:opacity-50"
          >
            {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {seeding ? 'Seeding Pipeline...' : 'Seed Full Demo Pipeline'}
          </button>

          <button
            type="button"
            onClick={openDemoCleanupModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-black transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Clean Seeded Demo Data
          </button>

          <ModuleExportBar
            compact
            moduleTitle={`Master Data · ${activeMeta.label}`}
            filePrefix={`TOLAND-${activeMeta.table}`}
            columns={[
              { header: 'ID', key: 'id' },
              ...activeMeta.displayColumns.map((col) => ({
                header: col.toUpperCase(),
                key: col,
              })),
            ]}
            rows={filteredRows}
            summaryPairs={[{ label: 'Records', value: filteredRows.length }]}
          />

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] hover:bg-[#0F3E22] text-white text-xs font-black shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Add Record to {activeMeta.label}
          </button>
        </div>
      </div>

      {/* Main Grid: Module List + Data Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Module Picker */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-[#CFE0D5] p-4 shadow-sm space-y-4 max-h-[75vh] overflow-y-auto">
          {groups.map((grp) => (
            <div key={grp} className="space-y-1">
              <div className="text-[11px] font-black uppercase tracking-wider text-gray-400 px-2 pb-1">
                {grp}
              </div>
              {MASTER_DATA_TABLES.filter((t) => t.group === grp).map((t) => {
                const count = counts[t.table];
                const isSelected = t.table === selectedTable;
                return (
                  <button
                    key={t.table}
                    type="button"
                    onClick={() => setSelectedTable(t.table)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-[#14532D] text-white shadow-sm'
                        : 'text-gray-700 hover:bg-[#F0F7F2]'
                    }`}
                  >
                    <span className="truncate">{t.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold shrink-0 ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : count && count > 0
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {count === undefined ? '...' : count === null ? 'N/A' : count}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Right Table Records Panel */}
        <div className="lg:col-span-9 bg-white rounded-2xl border border-[#CFE0D5] shadow-sm overflow-hidden flex flex-col">
          <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F0F7F2]/40">
            <div>
              <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
                <span>{activeMeta.label}</span>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                  {activeMeta.table}
                </span>
              </h2>
              <p className="text-[11px] text-gray-500">
                Showing {filteredRows.length} of {rows.length} loaded records
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search any field..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs w-52 focus:outline-none focus:border-[#14532D]"
                />
              </div>

              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={handleBulkDeleteSelected}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Selected ({selectedIds.size})
                </button>
              )}

              {rows.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTablesToClear(new Set([selectedTable]));
                    setConfirmWord('');
                    setClearModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
                >
                  Clear Table
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            {loadingRows ? (
              <div className="p-12 text-center text-gray-500 text-xs flex flex-col items-center gap-2">
                <Loader2 className="w-6 h-6 animate-spin text-[#14532D]" />
                <span>Loading {activeMeta.label}...</span>
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="p-12 text-center text-gray-400 text-xs">
                No records in <strong className="text-gray-700">{activeMeta.table}</strong>.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-gray-50 text-[11px] font-bold uppercase text-gray-600 border-b border-gray-200">
                  <tr>
                    <th className="py-2.5 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={
                          filteredRows.length > 0 &&
                          filteredRows.every((r) => selectedIds.has(r.id))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(new Set(filteredRows.map((r) => r.id)));
                          } else {
                            setSelectedIds(new Set());
                          }
                        }}
                      />
                    </th>
                    <th className="py-2.5 px-3">ID</th>
                    {activeMeta.displayColumns.map((col) => (
                      <th key={col} className="py-2.5 px-3">
                        {col}
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-right sticky right-0 bg-gray-50 z-10">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredRows.map((row) => (
                    <tr key={row.id} className="hover:bg-gray-50/80">
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(row.id)}
                          onChange={(e) => {
                            const next = new Set(selectedIds);
                            if (e.target.checked) next.add(row.id);
                            else next.delete(row.id);
                            setSelectedIds(next);
                          }}
                        />
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-gray-500">
                        {String(row.id || '').slice(0, 8)}
                      </td>
                      {activeMeta.displayColumns.map((col) => {
                        const val = row[col];
                        const display =
                          val === null || val === undefined
                            ? '-'
                            : typeof val === 'object'
                            ? JSON.stringify(val)
                            : String(val);
                        return (
                          <td
                            key={col}
                            className="py-2.5 px-3 min-w-[130px] max-w-[260px] break-words text-gray-800 font-medium"
                            title={display}
                          >
                            {display}
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-3 text-right whitespace-nowrap sticky right-0 bg-white z-10">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            className="p-1.5 rounded-lg text-blue-700 hover:bg-blue-50 transition"
                            title="Edit JSON / Fields"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSingle(row.id)}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition"
                            title="Delete Row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Record Modal */}
      {editorMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-2xl p-5 shadow-2xl border border-[#CFE0D5] space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-black text-gray-900">
                {editorMode === 'create' ? `Add Record — ${activeMeta.label}` : `Modify Record — ${activeMeta.label}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditorMode(null)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveJson} className="space-y-4 flex-1 flex flex-col min-h-0">
              <div className="flex-1 flex flex-col min-h-0">
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Record JSON Payload ({activeMeta.table})
                </label>
                <textarea
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  rows={14}
                  className="w-full flex-1 p-3 rounded-xl border border-gray-300 font-mono text-xs bg-slate-950 text-emerald-300 focus:outline-none focus:border-[#14532D]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setEditorMode(null)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#14532D] hover:bg-[#0F3E22] text-white text-xs font-black disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {editorMode === 'create' ? 'Insert Record' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Clear / Demo Data Cleanup Modal */}
      {clearModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-2xl w-full max-w-xl p-5 shadow-2xl border border-rose-200 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h3 className="text-base font-black text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                Clean Seeded Demo / Module Data
              </h3>
              <button
                type="button"
                onClick={() => setClearModalOpen(false)}
                className="text-gray-400 hover:text-gray-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkClearTables} className="space-y-4 flex-1 flex flex-col min-h-0">
              <p className="text-xs text-gray-600">
                Select modules whose rows you want to permanently clear. User accounts, roles, and permissions are protected and will NOT be touched.
              </p>

              <div className="flex-1 overflow-y-auto border border-gray-200 rounded-xl p-2 space-y-1 max-h-60">
                {MASTER_DATA_TABLES.filter((t) => Number(counts[t.table] || 0) > 0).map((t) => (
                  <label
                    key={t.table}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg hover:bg-rose-50/50 cursor-pointer text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={tablesToClear.has(t.table)}
                        onChange={(e) => {
                          const next = new Set(tablesToClear);
                          if (e.target.checked) next.add(t.table);
                          else next.delete(t.table);
                          setTablesToClear(next);
                        }}
                      />
                      <span className="font-bold text-gray-800">{t.label}</span>
                      {t.isSeededDemoCandidate && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          Seeded Candidate
                        </span>
                      )}
                    </div>
                    <span className="font-mono font-bold text-gray-600">
                      {counts[t.table]} rows
                    </span>
                  </label>
                ))}
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Type <span className="font-mono text-rose-700">CLEAR</span> to confirm deletion *
                </label>
                <input
                  type="text"
                  required
                  value={confirmWord}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  placeholder="CLEAR"
                  className="w-full px-3 py-2 rounded-xl border border-rose-300 font-mono text-xs font-bold focus:outline-none focus:border-rose-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setClearModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={clearing || confirmWord.trim() !== 'CLEAR' || tablesToClear.size === 0}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black disabled:opacity-50"
                >
                  {clearing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Clear {tablesToClear.size} Selected Table(s)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
