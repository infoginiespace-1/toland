'use client';

import React, { useState, useMemo } from 'react';
import {
  Wrench,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Clock,
  Calendar,
  AlertTriangle,
  RotateCcw,
  X,
  User,
  Settings,
} from 'lucide-react';

interface Machine {
  id: string;
  machine_code: string;
  machine_type: string;
  brand: string;
  model_no?: string;
  serial_no?: string;
  line_number: string;
  assigned_karigar_id?: string;
  status: 'running' | 'breakdown' | 'maintenance' | 'idle';
  last_serviced_date?: string;
  next_service_due?: string;
  assigned_karigar?: {
    id: string;
    name: string;
  };
}

interface MachineDowntime {
  id: string;
  machine_id: string;
  breakdown_date: string;
  down_start_time: string;
  down_end_time?: string;
  duration_minutes?: number;
  issue_description: string;
  mechanic_name?: string;
  parts_replaced?: string;
  machine?: {
    id: string;
    machine_code: string;
    machine_type: string;
    brand: string;
  };
}

interface Karigar {
  id: string;
  name: string;
  department?: string;
}

interface MachinesManagerProps {
  initialMachines: Machine[];
  initialDowntimes: MachineDowntime[];
  initialKarigars: Karigar[];
}

const MACHINE_TYPE_LABELS: Record<string, string> = {
  single_needle_lockstitch: 'Single Needle Lockstitch (DDL)',
  overlock_5_thread: '5-Thread Overlock Safety Stitch',
  kansai_waistband: 'Kansai Multi-Needle Waistband',
  feed_of_arm: 'Feed-of-the-Arm Inseam Chainstitch',
  bartack: 'Heavy Duty Electronic Bartack (Loops)',
  button_hole: 'Keyhole Buttonholing Machine',
  snap_press: 'Pneumatic Snap Button & Rivet Press',
};

export function MachinesManager({
  initialMachines = [],
  initialDowntimes = [],
  initialKarigars = [],
}: MachinesManagerProps) {
  const [activeTab, setActiveTab] = useState<'machines' | 'downtime'>('machines');
  const [machines, setMachines] = useState<Machine[]>(initialMachines);
  const [downtimes, setDowntimes] = useState<MachineDowntime[]>(initialDowntimes);
  const [karigars] = useState<Karigar[]>(initialKarigars);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [breakdownTargetMachine, setBreakdownTargetMachine] = useState<Machine | null>(null);
  const [resolveTargetDowntime, setResolveTargetDowntime] = useState<MachineDowntime | null>(null);

  // Forms
  const [machineForm, setMachineForm] = useState({
    machine_code: 'MC-SN-06',
    machine_type: 'single_needle_lockstitch',
    brand: 'Juki',
    model_no: 'DDL-8700-7',
    serial_no: '',
    line_number: 'Line 1',
    assigned_karigar_id: '',
    next_service_due: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().split('T')[0],
  });

  const [breakdownForm, setBreakdownForm] = useState({
    issue_description: 'Needle thread looping issue / looper timing skip',
    mechanic_name: 'Masterji Rahmat',
    parts_replaced: '',
  });

  const [resolveForm, setResolveForm] = useState({
    parts_replaced: 'Needle 14/90 replaced, looper re-timed',
    mechanic_name: 'Masterji Rahmat',
  });

  const [loading, setLoading] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMsg({ type, text });
    setTimeout(() => setToastMsg(null), 4000);
  };

  // Metrics
  const metrics = useMemo(() => {
    const total = machines.length;
    const running = machines.filter((m) => m.status === 'running').length;
    const breakdowns = machines.filter((m) => m.status === 'breakdown').length;

    const today = new Date().getTime();
    const tenDaysFromNow = today + 10 * 24 * 3600 * 1000;
    const serviceDue = machines.filter((m) => {
      if (!m.next_service_due) return false;
      const due = new Date(m.next_service_due).getTime();
      return due <= tenDaysFromNow;
    }).length;

    return { total, running, breakdowns, serviceDue };
  }, [machines]);

  // Create Machine
  const handleCreateMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/machines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_machine', ...machineForm }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add machine');

      setMachines([data.machine, ...machines]);
      setIsAddModalOpen(false);
      showToast(`Machine ${data.machine.machine_code} added successfully`);
    } catch (err: any) {
      showToast(err.message || 'Error adding machine', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Service Machine
  const handleServiceMachine = async (machineId: string) => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/machines', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'service_machine', machine_id: machineId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to record service');

      setMachines(machines.map((m) => (m.id === machineId ? data.machine : m)));
      showToast(`Machine serviced! Next due in 30 days.`);
    } catch (err: any) {
      showToast(err.message || 'Error recording service', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Log Breakdown
  const handleLogBreakdown = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!breakdownTargetMachine) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/machines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'log_downtime',
          machine_id: breakdownTargetMachine.id,
          ...breakdownForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log breakdown');

      setDowntimes([data.downtime, ...downtimes]);
      setMachines(
        machines.map((m) =>
          m.id === breakdownTargetMachine.id ? { ...m, status: 'breakdown' } : m
        )
      );
      setBreakdownTargetMachine(null);
      showToast(`Breakdown logged for ${breakdownTargetMachine.machine_code}`);
    } catch (err: any) {
      showToast(err.message || 'Error logging breakdown', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Resolve Downtime
  const handleResolveDowntime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTargetDowntime) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/machines', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolve_downtime',
          downtime_id: resolveTargetDowntime.id,
          machine_id: resolveTargetDowntime.machine_id,
          ...resolveForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to resolve breakdown');

      setMachines(
        machines.map((m) =>
          m.id === resolveTargetDowntime.machine_id ? { ...m, status: 'running' } : m
        )
      );
      setDowntimes(
        downtimes.map((d) =>
          d.id === resolveTargetDowntime.id
            ? {
                ...d,
                down_end_time: new Date().toISOString(),
                duration_minutes: data.durationMins,
                parts_replaced: resolveForm.parts_replaced,
              }
            : d
        )
      );
      setResolveTargetDowntime(null);
      showToast(`Breakdown resolved! Machine back in running state.`);
    } catch (err: any) {
      showToast(err.message || 'Error resolving breakdown', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Filtered Machines
  const filteredMachines = useMemo(() => {
    return machines.filter((m) => {
      const matchSearch =
        m.machine_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.brand.toLowerCase().includes(searchTerm.toLowerCase()) ||
        m.line_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (m.assigned_karigar?.name || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchStatus = statusFilter === 'all' || m.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [machines, searchTerm, statusFilter]);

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
            <Wrench className="w-7 h-7 text-[#14532D] dark:text-emerald-500" />
            Sewing Machine Assets & Breakdown Downtime Tracker
          </h1>
          <p className="text-sm text-gray-500 dark:text-neutral-400 mt-1">
            Track heavy sewing machine assets, schedule oil/needle preventive maintenance, and minimize line downtime.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-sm font-medium shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Add Machine Asset
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Machine Assets</span>
            <Settings className="w-4 h-4 text-[#14532D] dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-2">
            {metrics.total}
          </p>
          <p className="text-xs text-gray-500 mt-1">Specialized sewing workstations</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Running on Lines</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-2">
            {metrics.running} <span className="text-sm font-normal text-gray-400">/ {metrics.total} active</span>
          </p>
          <p className="text-xs text-gray-500 mt-1">Operational line balance</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Breakdowns</span>
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-2">
            {metrics.breakdowns}
          </p>
          <p className="text-xs text-gray-500 mt-1">Requiring mechanic repair</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
          <div className="flex items-center justify-between text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase">
            <span>Service Due (10d)</span>
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400 mt-2">
            {metrics.serviceDue}
          </p>
          <p className="text-xs text-gray-500 mt-1">Preventive oil & needle change</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 dark:border-neutral-800">
        <button
          onClick={() => setActiveTab('machines')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'machines'
              ? 'border-[#14532D] text-[#14532D] dark:border-emerald-500 dark:text-emerald-400 font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:text-neutral-400 dark:hover:text-white'
          }`}
        >
          <Settings className="w-4 h-4" />
          Machine Assets Register ({machines.length})
        </button>

        <button
          onClick={() => setActiveTab('downtime')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'downtime'
              ? 'border-[#14532D] text-[#14532D] dark:border-emerald-500 dark:text-emerald-400 font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:text-neutral-400 dark:hover:text-white'
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
          Breakdown Downtime Logs ({downtimes.length})
        </button>
      </div>

      {/* Tab 1: Machine Assets Table */}
      {activeTab === 'machines' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search machine code, brand, line..."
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
                <option value="all">All Operational Statuses</option>
                <option value="running">Running</option>
                <option value="breakdown">Breakdown</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 dark:bg-neutral-800/50 text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase border-b border-gray-200 dark:border-neutral-800">
                <tr>
                  <th className="px-4 py-3">Machine Code</th>
                  <th className="px-4 py-3">Machine Type</th>
                  <th className="px-4 py-3">Make & Model</th>
                  <th className="px-4 py-3">Line & Operator</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-center">Next Service</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                {filteredMachines.map((m) => (
                  <tr key={m.id} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30">
                    <td className="px-4 py-3 font-mono font-bold text-gray-900 dark:text-white">
                      {m.machine_code}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-gray-700 dark:text-neutral-200">
                      {MACHINE_TYPE_LABELS[m.machine_type] || m.machine_type}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-gray-900 dark:text-white">{m.brand}</span>
                      {m.model_no && (
                        <span className="block text-xs text-gray-500 font-mono">{m.model_no}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-semibold text-gray-800 dark:text-neutral-200 block">
                        {m.line_number}
                      </span>
                      <span className="text-gray-500">
                        {m.assigned_karigar?.name || 'Unassigned'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                          m.status === 'running'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                            : m.status === 'breakdown'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-400'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400'
                        }`}
                      >
                        {m.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-gray-500 font-mono">
                      {m.next_service_due || 'N/A'}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        onClick={() => handleServiceMachine(m.id)}
                        disabled={loading}
                        className="px-2 py-1 text-xs font-medium rounded border border-gray-200 dark:border-neutral-700 hover:bg-gray-100 dark:hover:bg-neutral-800 transition"
                        title="Record Preventive Servicing"
                      >
                        <RotateCcw className="w-3.5 h-3.5 inline mr-1" /> Service
                      </button>
                      {m.status === 'running' ? (
                        <button
                          onClick={() => setBreakdownTargetMachine(m)}
                          className="px-2.5 py-1 text-xs font-semibold rounded bg-rose-600 text-white hover:bg-rose-700 transition"
                        >
                          Breakdown
                        </button>
                      ) : (
                        <span className="text-xs text-rose-500 font-semibold">Under Repair</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Breakdown Downtime Logs */}
      {activeTab === 'downtime' && (
        <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50 dark:bg-neutral-800/50 text-gray-500 dark:text-neutral-400 text-xs font-semibold uppercase border-b border-gray-200 dark:border-neutral-800">
              <tr>
                <th className="px-4 py-3">Machine</th>
                <th className="px-4 py-3">Breakdown Date</th>
                <th className="px-4 py-3">Issue Description</th>
                <th className="px-4 py-3 text-center">Downtime (Mins)</th>
                <th className="px-4 py-3">Mechanic & Parts</th>
                <th className="px-4 py-3 text-right">Status / Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
              {downtimes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                    No downtime records logged. Factory sewing line operating smoothly.
                  </td>
                </tr>
              ) : (
                downtimes.map((dt) => (
                  <tr key={dt.id} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30">
                    <td className="px-4 py-3 font-mono font-bold text-gray-900 dark:text-white">
                      {dt.machine?.machine_code || 'Machine'}
                      <span className="block text-xs font-normal text-gray-400 font-sans">
                        {dt.machine?.brand}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                      {dt.breakdown_date}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-800 dark:text-neutral-200 max-w-xs">
                      {dt.issue_description}
                    </td>
                    <td className="px-4 py-3 text-center font-bold text-rose-600 text-xs">
                      {dt.duration_minutes ? `${dt.duration_minutes} mins` : 'Active Down'}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-500">
                      <span>{dt.mechanic_name || 'Assigned Mechanic'}</span>
                      {dt.parts_replaced && (
                        <span className="block text-[11px] text-gray-400 italic">
                          Parts: {dt.parts_replaced}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {dt.down_end_time ? (
                        <span className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400">
                          Resolved
                        </span>
                      ) : (
                        <button
                          onClick={() => setResolveTargetDowntime(dt)}
                          className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 transition"
                        >
                          Resolve & Resume
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Machine Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-md w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200 dark:border-neutral-800">
              <h3 className="text-base font-bold text-gray-900 dark:text-white">
                Add Heavy Sewing Machine Asset
              </h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateMachine} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Machine Code *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. MC-OL-07"
                    value={machineForm.machine_code}
                    onChange={(e) => setMachineForm({ ...machineForm, machine_code: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Brand Make *
                  </label>
                  <input
                    type="text"
                    required
                    value={machineForm.brand}
                    onChange={(e) => setMachineForm({ ...machineForm, brand: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-semibold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Machine Operation Type *
                </label>
                <select
                  value={machineForm.machine_type}
                  onChange={(e) => setMachineForm({ ...machineForm, machine_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs font-semibold"
                >
                  {Object.entries(MACHINE_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Model No
                  </label>
                  <input
                    type="text"
                    placeholder="DDL-8700"
                    value={machineForm.model_no}
                    onChange={(e) => setMachineForm({ ...machineForm, model_no: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                    Factory Line
                  </label>
                  <input
                    type="text"
                    value={machineForm.line_number}
                    onChange={(e) => setMachineForm({ ...machineForm, line_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Assigned Karigar / Operator
                </label>
                <select
                  value={machineForm.assigned_karigar_id}
                  onChange={(e) => setMachineForm({ ...machineForm, assigned_karigar_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-xs"
                >
                  <option value="">-- Choose Operator (Optional) --</option>
                  {karigars.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} ({k.department || 'Stitching'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-1.5 rounded border border-gray-300 dark:border-neutral-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-[#14532D] text-white font-semibold text-xs transition"
                >
                  Save Machine
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log Breakdown Modal */}
      {breakdownTargetMachine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-sm w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-2 border-gray-200 dark:border-neutral-800">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                Log Machine Breakdown ({breakdownTargetMachine.machine_code})
              </h3>
              <button
                onClick={() => setBreakdownTargetMachine(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleLogBreakdown} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Issue Description *
                </label>
                <textarea
                  required
                  rows={3}
                  value={breakdownForm.issue_description}
                  onChange={(e) =>
                    setBreakdownForm({ ...breakdownForm, issue_description: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                />
              </div>

              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Mechanic In-Charge
                </label>
                <input
                  type="text"
                  value={breakdownForm.mechanic_name}
                  onChange={(e) =>
                    setBreakdownForm({ ...breakdownForm, mechanic_name: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBreakdownTargetMachine(null)}
                  className="px-3 py-1.5 rounded border border-gray-300 dark:border-neutral-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-rose-600 text-white font-semibold text-xs transition"
                >
                  Log Breakdown
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolve Downtime Modal */}
      {resolveTargetDowntime && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl max-w-sm w-full border border-gray-200 dark:border-neutral-800 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-2 border-gray-200 dark:border-neutral-800">
              <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                Resolve Breakdown & Resume Machine
              </h3>
              <button
                onClick={() => setResolveTargetDowntime(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleResolveDowntime} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold uppercase text-gray-600 dark:text-neutral-400 mb-1">
                  Parts Replaced / Repair Action
                </label>
                <textarea
                  rows={2}
                  value={resolveForm.parts_replaced}
                  onChange={(e) =>
                    setResolveForm({ ...resolveForm, parts_replaced: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 rounded border border-gray-300 dark:border-neutral-700 bg-white dark:bg-neutral-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResolveTargetDowntime(null)}
                  className="px-3 py-1.5 rounded border border-gray-300 dark:border-neutral-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-emerald-600 text-white font-semibold text-xs transition"
                >
                  Confirm & Resume Line
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
