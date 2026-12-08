'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Wrench,
  Plus,
  Users,
  FileText,
  X,
  Loader2,
  Printer,
  CheckCircle2,
  Trash2,
  Sparkles,
  Search,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { WorkSlipImporterModal } from './work-slip-importer-modal';
import { OperationRatesModal } from './operation-rates-modal';
import { ErpOcrScanner } from './erp-ocr-scanner';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import { sortByPriorityAndLatest, JOBWORK_STATUS_PRIORITY } from '@/lib/admin-sort';

interface Karigar {
  id: string;
  name: string;
  phone: string | null;
  department: string;
  rate_per_piece: number;
  address: string | null;
  is_active: boolean;
}

interface JobWorkChallan {
  id: string;
  challan_no: string;
  karigar_id: string;
  production_order_id: string | null;
  process_stage: string;
  qty_issued: number;
  qty_returned: number;
  qty_rejected: number;
  rate_per_piece: number;
  total_wage: number;
  paid_amount: number;
  payment_status: string;
  status: string;
  issued_date: string;
  due_date: string | null;
  notes: string | null;
  karigar?: Karigar;
  production_order?: { id: string; order_no: string; product?: { name: string } };
}

export interface OperationPreset {
  id: string;
  code: string;
  name: string;
  section: string;
  piece_rate: number;
  sequence_order: number;
}

export function JobWorkManager({
  karigars,
  challans,
  productionOrders,
  operations = [],
}: {
  karigars: Karigar[];
  challans: JobWorkChallan[];
  productionOrders: Array<{ id: string; order_no: string; product?: { name: string } }>;
  operations?: OperationPreset[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'challans' | 'karigars'>('challans');

  // Create Challan Modal
  const [challanModal, setChallanModal] = useState(false);
  const [workSlipOpen, setWorkSlipOpen] = useState(false);
  const [rateCardOpen, setRateCardOpen] = useState(false);
  const [selectedOpId, setSelectedOpId] = useState('');
  const [karigarId, setKarigarId] = useState(karigars[0]?.id || '');
  const [productionOrderId, setProductionOrderId] = useState(productionOrders[0]?.id || '');
  const [processStage, setProcessStage] = useState(karigars[0]?.department || 'stitching');
  const [qtyIssued, setQtyIssued] = useState('100');
  const [ratePerPiece, setRatePerPiece] = useState(String(karigars[0]?.rate_per_piece || 45));
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  // Create Karigar Modal
  const [karigarModal, setKarigarModal] = useState(false);
  const [kName, setKName] = useState('');
  const [kPhone, setKPhone] = useState('');
  const [kDept, setKDept] = useState('stitching');
  const [kRate, setKRate] = useState('45');
  const [kAddress, setKAddress] = useState('');

  // Return / Wage Modal
  const [returnChallan, setReturnChallan] = useState<JobWorkChallan | null>(null);
  const [retQty, setRetQty] = useState('');
  const [rejQty, setRejQty] = useState('0');
  const [paidAmt, setPaidAmt] = useState('0');

  const [printChallan, setPrintChallan] = useState<JobWorkChallan | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openChallans = challans.filter(
    (c) => c.status === 'issued' || c.status === 'partial_return'
  );
  const filteredChallans = sortByPriorityAndLatest(
    challans.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (stageFilter !== 'all' && c.process_stage !== stageFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const hay = `${c.challan_no} ${c.karigar?.name || ''} ${c.karigar?.phone || ''} ${c.process_stage} ${c.notes || ''} ${c.production_order?.order_no || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }),
    {
      getStatus: (c) => c.status,
      priorityMap: JOBWORK_STATUS_PRIORITY,
    }
  );
  const filteredKarigars = karigars.filter((k) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return `${k.name} ${k.phone || ''} ${k.department} ${k.address || ''}`.toLowerCase().includes(q);
  });
  const totalWageEarned = challans.reduce((s, c) => s + Number(c.total_wage || 0), 0);
  const totalWagePaid = challans.reduce((s, c) => s + Number(c.paid_amount || 0), 0);

  const getDefaultOpRateForDept = (dept: string): number => {
    const d = String(dept || '').toLowerCase();
    if (d === 'stitching') {
      const fullOp = operations.find(
        (op) => op.section === 'stitching' && op.name.toLowerCase().includes('full')
      );
      if (fullOp) return Number(fullOp.piece_rate || 0);
    }
    const matching = operations.find((op) => String(op.section || '').toLowerCase() === d);
    return matching ? Number(matching.piece_rate || 0) : 0;
  };

  const handleKarigarSelect = (id: string) => {
    setKarigarId(id);
    const k = karigars.find((x) => x.id === id);
    if (k) {
      setProcessStage(k.department);
      const rate = Number(k.rate_per_piece || 0) > 0 ? k.rate_per_piece : getDefaultOpRateForDept(k.department);
      setRatePerPiece(String(rate));
      setSelectedOpId('');
    }
  };

  const handleOperationPresetChange = (opId: string) => {
    setSelectedOpId(opId);
    const op = operations.find((o) => o.id === opId);
    if (op) {
      if (op.section) setProcessStage(op.section);
      setRatePerPiece(String(op.piece_rate || 0));
    }
  };

  const handleCreateKarigar = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/erp/job-work', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entity: 'karigar',
          name: kName,
          phone: kPhone,
          department: kDept,
          rate_per_piece: Number(kRate || 0),
          address: kAddress,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add karigar');
      setKarigarModal(false);
      setKName('');
      setKPhone('');
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Error adding karigar');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateChallan = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/erp/job-work', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          karigar_id: karigarId,
          production_order_id: productionOrderId || null,
          process_stage: processStage,
          qty_issued: Number(qtyIssued),
          rate_per_piece: Number(ratePerPiece || 0),
          due_date: dueDate || null,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to issue challan');
      setChallanModal(false);
      router.refresh();
    } catch (err: any) {
      setError(err?.message || 'Error issuing challan');
    } finally {
      setLoading(false);
    }
  };

  const openReturnModal = (c: JobWorkChallan) => {
    setReturnChallan(c);
    setRetQty(String(c.qty_returned || c.qty_issued));
    setRejQty(String(c.qty_rejected || 0));
    setPaidAmt(String(c.paid_amount || 0));
  };

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnChallan) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/job-work', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: returnChallan.id,
          qty_returned: Number(retQty || 0),
          qty_rejected: Number(rejQty || 0),
          paid_amount: Number(paidAmt || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update challan');
      setReturnChallan(null);
      router.refresh();
    } catch (err: any) {
      showAppToast(err?.message || 'Update failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string, entity?: 'karigar') => {
    if (!(await askAppConfirm({ title: 'Confirm Delete', message: 'Delete this record?', confirmLabel: 'Delete', danger: true }))) return;
    const url = entity
      ? `/api/admin/erp/job-work?id=${encodeURIComponent(id)}&entity=karigar`
      : `/api/admin/erp/job-work?id=${encodeURIComponent(id)}`;
    const res = await fetch(url, { method: 'DELETE' });
    if (res.ok) router.refresh();
    else showAppToast('Cannot delete (may be linked to existing challans)', 'error');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#CFE0D5]">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-primary uppercase tracking-wider">
            <Wrench className="w-4 h-4" />
            <span>Outwork Contractors & Piece-Rate Payroll</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-text tracking-tight mt-1">
            Karigar & Job Work Challans
          </h1>
          <p className="text-xs text-muted">
            Issue cut bundles to master karigars or washing units, receive pieces back, and settle piece-rate wages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'karigars' ? (
            <ModuleExportBar
              moduleTitle="Registered Karigars Directory"
              filePrefix="TOLAND-Karigars"
              columns={[
                { header: 'Name', key: 'name' },
                { header: 'Phone', key: 'phone' },
                { header: 'Department', key: 'department' },
                { header: 'Rate (INR/pc)', key: 'rate_per_piece' },
                { header: 'Address', key: 'address' },
                { header: 'Active', accessor: (k) => (k.is_active ? 'Yes' : 'No') },
              ]}
              rows={filteredKarigars}
              summaryPairs={[{ label: 'Karigars', value: filteredKarigars.length }]}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="Karigar Job Work Challans"
              filePrefix="TOLAND-Job-Work"
              columns={[
                { header: 'Challan #', key: 'challan_no' },
                { header: 'Karigar', accessor: (c) => c.karigar?.name || '' },
                { header: 'Stage', key: 'process_stage' },
                { header: 'Issued', key: 'qty_issued' },
                { header: 'Returned', key: 'qty_returned' },
                { header: 'Rate (INR)', key: 'rate_per_piece' },
                { header: 'Total Wage (INR)', key: 'total_wage' },
                { header: 'Paid (INR)', key: 'paid_amount' },
                { header: 'Status', key: 'status' },
              ]}
              rows={filteredChallans}
              summaryPairs={[
                { label: 'Challans', value: filteredChallans.length },
                { label: 'Wage Earned', value: `₹${totalWageEarned.toLocaleString('en-IN')}` },
                { label: 'Wage Paid', value: `₹${totalWagePaid.toLocaleString('en-IN')}` },
              ]}
            />
          )}
          <button
            type="button"
            onClick={() => setWorkSlipOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-primary/40 bg-primary/10 text-primary text-xs font-black uppercase tracking-wider hover:bg-primary/15"
          >
            <Sparkles className="w-4 h-4" />
            <span>Import Work Slip</span>
          </button>
          <button
            type="button"
            onClick={() => setRateCardOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#CFE0D5] bg-white text-text text-xs font-bold hover:border-primary"
          >
            <FileText className="w-4 h-4 text-primary" />
            <span>Import Rate Card</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setKarigarModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-[#CFE0D5] text-xs font-bold text-text hover:border-primary"
          >
            <Users className="w-4 h-4" />
            <span>Add Karigar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setChallanModal(true);
            }}
            disabled={karigars.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover shadow-sm disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Issue Job Challan</span>
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
          <span className="text-3xs font-bold uppercase text-muted block">Open Challans</span>
          <p className="text-2xl font-black text-primary mt-1">{openChallans.length}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
          <span className="text-3xs font-bold uppercase text-muted block">Registered Karigars</span>
          <p className="text-2xl font-black text-text mt-1">{karigars.length}</p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
          <span className="text-3xs font-bold uppercase text-muted block">Total Wage Earned</span>
          <p className="text-2xl font-black text-text mt-1 font-mono">
            ₹{totalWageEarned.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-[#CFE0D5]">
          <span className="text-3xs font-bold uppercase text-muted block">Pending Wage Balance</span>
          <p className="text-2xl font-black text-amber-700 mt-1 font-mono">
            ₹{Math.max(0, totalWageEarned - totalWagePaid).toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {/* Tabs & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('challans')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${
              tab === 'challans' ? 'bg-primary text-white' : 'bg-white border border-[#CFE0D5] text-muted'
            }`}
          >
            Outwork Challans ({challans.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('karigars')}
            className={`px-4 py-2 rounded-xl text-xs font-bold ${
              tab === 'karigars' ? 'bg-primary text-white' : 'bg-white border border-[#CFE0D5] text-muted'
            }`}
          >
            Karigar Directory ({karigars.length})
          </button>
        </div>

        {tab === 'challans' && (
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {[
              { key: 'all', label: 'All' },
              { key: 'issued', label: 'Issued' },
              { key: 'partial_return', label: 'Partial Return' },
              { key: 'completed', label: 'Completed' },
            ].map((st) => (
              <button
                key={st.key}
                type="button"
                onClick={() => setStatusFilter(st.key)}
                className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                  statusFilter === st.key
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-[#F0F7F2] text-muted hover:text-text'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Search & Stage Filter Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-[#CFE0D5] flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              tab === 'challans'
                ? 'Search Challan #, Karigar Name, Lot, Notes...'
                : 'Search Karigar Name, Phone, Dept, Address...'
            }
            className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-[#CFE0D5] bg-[#F7FAF8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        {tab === 'challans' && (
          <div className="flex items-center gap-2">
            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-xl border border-[#CFE0D5] bg-[#F0F7F2] font-bold text-primary"
            >
              <option value="all">All Stages</option>
              <option value="cutting">Cutting</option>
              <option value="stitching">Stitching</option>
              <option value="washing">Washing</option>
              <option value="embroidery">Embroidery</option>
              <option value="finishing">Finishing</option>
              <option value="packing">Packing</option>
            </select>
            {(searchTerm || stageFilter !== 'all' || statusFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setStageFilter('all');
                  setStatusFilter('all');
                }}
                className="px-2.5 py-1.5 text-xs font-bold text-muted hover:text-text"
              >
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      {tab === 'challans' ? (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#CFE0D5] bg-[#F0F7F2] text-primary font-bold text-3xs uppercase tracking-wider">
                  <th className="py-3 px-4">Challan # & Stage</th>
                  <th className="py-3 px-3">Karigar / Contractor</th>
                  <th className="py-3 px-3">Batch Ref</th>
                  <th className="py-3 px-3">Issued / Ret / Rej</th>
                  <th className="py-3 px-3">Rate & Wage Due</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CFE0D5]">
                {filteredChallans.length > 0 ? (
                  filteredChallans.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F0F7F2]/40">
                      <td className="py-3 px-4">
                        <span className="font-mono font-black text-primary block">{c.challan_no}</span>
                        <span className="text-3xs uppercase font-bold text-muted">{c.process_stage}</span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-text block">{c.karigar?.name}</span>
                        <span className="text-3xs text-muted">{c.karigar?.phone}</span>
                      </td>
                      <td className="py-3 px-3 font-mono text-text">
                        {c.production_order?.order_no || 'General Job'}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <strong>{c.qty_issued}</strong> out ·{' '}
                        <span className="text-emerald-700 font-bold">{c.qty_returned} in</span> ·{' '}
                        <span className="text-rose-600">{c.qty_rejected} rej</span>
                      </td>
                      <td className="py-3 px-3 font-mono">
                        <span className="font-bold block text-text">
                          ₹{Number(c.total_wage).toLocaleString('en-IN')} (@₹{c.rate_per_piece})
                        </span>
                        <span className="text-3xs text-muted">
                          Paid: ₹{Number(c.paid_amount).toLocaleString('en-IN')} ({c.payment_status})
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-3xs font-bold uppercase ${
                            c.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : c.status === 'partial_return'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {c.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintChallan(c)}
                            className="p-1.5 rounded-lg border border-[#CFE0D5] hover:border-primary"
                            title="Print Job Work Challan"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openReturnModal(c)}
                            className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-3xs font-bold"
                          >
                            Return & Wage
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(c.id)}
                            className="p-1.5 rounded-lg text-danger hover:bg-danger/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted text-xs">
                      No job-work challans issued yet. Add a karigar first, then issue a challan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#CFE0D5] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#CFE0D5] bg-[#F0F7F2] text-primary font-bold text-3xs uppercase tracking-wider">
                  <th className="py-3 px-4">Karigar / Contractor</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3">Default Piece Rate</th>
                  <th className="py-3 px-3">Phone & Address</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CFE0D5]">
                {filteredKarigars.map((k) => (
                  <tr key={k.id} className="hover:bg-[#F0F7F2]/40">
                    <td className="py-3 px-4 font-bold text-text">{k.name}</td>
                    <td className="py-3 px-3 uppercase font-bold text-primary">{k.department}</td>
                    <td className="py-3 px-3 font-mono font-bold">₹{Number(k.rate_per_piece).toFixed(2)} / pc</td>
                    <td className="py-3 px-3 text-muted">
                      {k.phone || '-'} {k.address ? `• ${k.address}` : ''}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(k.id, 'karigar')}
                        className="p-1.5 rounded-lg text-danger hover:bg-danger/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Karigar Modal */}
      {karigarModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setKarigarModal(false)} />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#CFE0D5] space-y-4 z-10 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#CFE0D5]">
              <h2 className="text-base font-black text-text">Register Karigar / Contractor</h2>
              <button type="button" onClick={() => setKarigarModal(false)} className="p-1 text-muted">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateKarigar} className="space-y-3 text-xs">
              <input
                type="text"
                required
                placeholder="Karigar / Workshop Name *"
                value={kName}
                onChange={(e) => setKName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  value={kDept}
                  onChange={(e) => setKDept(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#CFE0D5]"
                >
                  <option value="cutting">Cutting</option>
                  <option value="stitching">Stitching</option>
                  <option value="washing">Washing Plant</option>
                  <option value="embroidery">Embroidery</option>
                  <option value="finishing">Finishing</option>
                  <option value="packing">Packing</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Rate / Piece (₹)"
                  value={kRate}
                  onChange={(e) => setKRate(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono font-bold"
                />
              </div>
              <input
                type="text"
                placeholder="Phone Number"
                value={kPhone}
                onChange={(e) => setKPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
              />
              <input
                type="text"
                placeholder="Unit / Village / Town Address"
                value={kAddress}
                onChange={(e) => setKAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
              />
              <div className="flex justify-end gap-2 pt-3 border-t border-[#CFE0D5]">
                <button
                  type="button"
                  onClick={() => setKarigarModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#CFE0D5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-xl bg-primary text-white font-bold"
                >
                  Save Karigar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Issue Challan Modal */}
      {challanModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setChallanModal(false)} />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#CFE0D5] space-y-4 z-10 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#CFE0D5]">
              <h2 className="text-base font-black text-text">Issue Outwork Job-Work Challan</h2>
              <button type="button" onClick={() => setChallanModal(false)} className="p-1 text-muted">
                <X className="w-5 h-5" />
              </button>
            </div>
            {error && <div className="p-2 rounded bg-danger/10 text-danger text-xs">{error}</div>}
            <ErpOcrScanner
              documentType="job_work_bill"
              proofModule="job_work"
              compact
              title="Scan Washing / Job Work Challan"
              description="Upload job work challan or washing bill PDF/photo to auto-fill qty, rate & notes"
              onExtracted={(data) => {
                if (data.operation_type) setProcessStage(data.operation_type);
                if (data.issued_qty) setQtyIssued(String(data.issued_qty));
                if (data.rate_per_piece) setRatePerPiece(String(data.rate_per_piece));
                if (data.notes || data.party_name || data.challan_no) {
                  setNotes(
                    [
                      data.challan_no ? `Ref: ${data.challan_no}` : '',
                      data.party_name,
                      data.notes,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  );
                }
                showAppToast('Job work challan fields auto-filled!', 'success');
              }}
            />
            <form onSubmit={handleCreateChallan} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Karigar *</label>
                <select
                  value={karigarId}
                  onChange={(e) => handleKarigarSelect(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                >
                  {karigars.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} ({k.department} — ₹{k.rate_per_piece}/pc)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Linked Production Batch</label>
                <select
                  value={productionOrderId}
                  onChange={(e) => setProductionOrderId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5]"
                >
                  <option value="">Standalone Lot</option>
                  {productionOrders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.order_no} ({p.product?.name})
                    </option>
                  ))}
                </select>
              </div>
              {operations.length > 0 && (
                <div>
                  <label className="block font-bold mb-1">Operation Rate Preset (Optional)</label>
                  <select
                    value={selectedOpId}
                    onChange={(e) => handleOperationPresetChange(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] bg-[#F7FAF8]"
                  >
                    <option value="">-- Use Karigar Default / Custom Rate --</option>
                    {operations.map((op) => (
                      <option key={op.id} value={op.id}>
                        {op.name} ({op.section}) — ₹{op.piece_rate}/pc
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold mb-1">Process</label>
                  <select
                    value={processStage}
                    onChange={(e) => setProcessStage(e.target.value)}
                    className="w-full px-2 py-2 rounded-xl border border-[#CFE0D5]"
                  >
                    <option value="cutting">Cutting</option>
                    <option value="stitching">Stitching</option>
                    <option value="washing">Washing</option>
                    <option value="embroidery">Embroidery</option>
                    <option value="finishing">Finishing</option>
                    <option value="packing">Packing</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold mb-1">Pieces Issued</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={qtyIssued}
                    onChange={(e) => setQtyIssued(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#CFE0D5] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Rate (₹/pc)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={ratePerPiece}
                    onChange={(e) => setRatePerPiece(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#CFE0D5] font-mono font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold mb-1">Due Date</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Instructions</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Stitching thread spec..."
                    className="w-full px-2.5 py-2 rounded-xl border border-[#CFE0D5]"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#CFE0D5]">
                <button
                  type="button"
                  onClick={() => setChallanModal(false)}
                  className="px-4 py-2 rounded-xl border border-[#CFE0D5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-xl bg-primary text-white font-bold"
                >
                  Issue Challan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Return & Wage Settlement Modal */}
      {returnChallan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setReturnChallan(null)} />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#CFE0D5] space-y-4 z-10 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#CFE0D5]">
              <div>
                <span className="font-mono text-xs font-bold text-primary">
                  {returnChallan.challan_no}
                </span>
                <h2 className="text-base font-black text-text">Return Receipt & Piece-Rate Wage</h2>
              </div>
              <button type="button" onClick={() => setReturnChallan(null)} className="p-1 text-muted">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleReturnSubmit} className="space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F0F7F2] flex justify-between">
                <span>Issued Qty: {returnChallan.qty_issued} pcs</span>
                <span className="font-mono font-bold">
                  Rate: ₹{returnChallan.rate_per_piece}/pc
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Good Returned Qty</label>
                  <input
                    type="number"
                    min="0"
                    max={returnChallan.qty_issued}
                    value={retQty}
                    onChange={(e) => setRetQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Damaged / Shortfall</label>
                  <input
                    type="number"
                    min="0"
                    value={rejQty}
                    onChange={(e) => setRejQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono font-bold"
                  />
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex justify-between font-bold text-emerald-900">
                <span>Earned Piece-Rate Wage:</span>
                <span className="font-mono">
                  ₹{(Number(retQty || 0) * Number(returnChallan.rate_per_piece || 0)).toFixed(2)}
                </span>
              </div>
              <div>
                <label className="block font-bold mb-1">Cumulative Wage Paid (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={paidAmt}
                  onChange={(e) => setPaidAmt(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#CFE0D5] font-mono font-bold"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#CFE0D5]">
                <button
                  type="button"
                  onClick={() => setReturnChallan(null)}
                  className="px-4 py-2 rounded-xl border border-[#CFE0D5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-xl bg-primary text-white font-bold"
                >
                  Save & Settle
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Job-Work Challan */}
      {printChallan && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto print:bg-white print:p-0">
          <div className="bg-white rounded-2xl max-w-xl w-full p-8 shadow-2xl space-y-5 print:shadow-none print:max-w-full">
            <div className="flex justify-between items-center pb-3 border-b print:hidden">
              <span className="text-xs font-bold uppercase text-slate-600">
                Outwork Job-Work Gate Pass
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold"
                >
                  Print Challan
                </button>
                <button type="button" onClick={() => setPrintChallan(null)} className="p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex justify-between border-b-2 border-slate-900 pb-4">
              <div>
                <h2 className="text-xl font-black">TOLAND</h2>
                <p className="text-xs text-slate-600">Job-Work Issue Challan &mdash; Nalanda Unit</p>
              </div>
              <div className="text-right">
                <div className="font-mono font-black text-lg text-[#14532D]">
                  {printChallan.challan_no}
                </div>
                <div className="text-xs text-slate-600">Date: {printChallan.issued_date}</div>
              </div>
            </div>
            <div className="text-xs space-y-1 bg-slate-50 p-4 rounded-xl border">
              <p>
                <strong>Karigar / Contractor:</strong> {printChallan.karigar?.name}
              </p>
              <p>
                <strong>Process:</strong> {printChallan.process_stage.toUpperCase()}
              </p>
              <p>
                <strong>Batch Ref:</strong>{' '}
                {printChallan.production_order?.order_no || 'General Production'}
              </p>
              <p>
                <strong>Qty Issued:</strong> {printChallan.qty_issued} pieces @ ₹
                {printChallan.rate_per_piece}/pc
              </p>
              {printChallan.notes && (
                <p>
                  <strong>Notes:</strong> {printChallan.notes}
                </p>
              )}
            </div>
            <div className="flex justify-between pt-8 text-xs font-bold text-slate-700">
              <span>Storekeeper Sign</span>
              <span>Karigar Receiver Sign</span>
            </div>
          </div>
        </div>
      )}

      <WorkSlipImporterModal
        isOpen={workSlipOpen}
        onClose={() => setWorkSlipOpen(false)}
        onImported={() => router.refresh()}
      />

      <OperationRatesModal
        isOpen={rateCardOpen}
        onClose={() => setRateCardOpen(false)}
        onImported={() => router.refresh()}
      />
    </div>
  );
}
