'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  Filter,
  Plus,
  Printer,
  Search,
  TrendingUp,
  UserCheck,
  Users,
  X,
  Edit2,
  AlertCircle,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  History,
} from 'lucide-react';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { ErpOcrScanner } from '@/components/admin/erp/erp-ocr-scanner';
import { sortByPriorityAndLatest, PAYROLL_STATUS_PRIORITY } from '@/lib/admin-sort';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

interface Karigar {
  id: string;
  name: string;
  phone?: string;
  department?: string;
  rate_per_piece?: number;
}

interface OperationRate {
  id: string;
  operation_name: string;
  operation_code: string;
  category: string;
  rate_per_piece: number;
  unit: string;
}

interface Attendance {
  id: string;
  karigar_id: string;
  date: string;
  status: 'present' | 'absent' | 'half_day' | 'overtime';
  overtime_hours: number;
  notes?: string;
  karigar?: Karigar;
}

interface WageEntry {
  id: string;
  karigar_id: string;
  week_start_date: string;
  week_end_date: string;
  pieces_completed: number;
  operation_code: string;
  gross_amount: number;
  advance_deducted: number;
  net_payable: number;
  payment_status: 'pending' | 'paid' | 'carried_forward';
  payment_date?: string;
  notes?: string;
  karigar?: Karigar;
}

interface PayrollManagerProps {
  initialKarigars: Karigar[];
  initialRates: OperationRate[];
  initialAttendance: Attendance[];
  initialWages: WageEntry[];
}

export function PayrollManager({
  initialKarigars = [],
  initialRates = [],
  initialAttendance = [],
  initialWages = [],
}: PayrollManagerProps) {
  const [activeTab, setActiveTab] = useState<'wages' | 'attendance' | 'rates'>('wages');
  const [karigars] = useState<Karigar[]>(initialKarigars);
  const [rates, setRates] = useState<OperationRate[]>(initialRates);
  const [attendance, setAttendance] = useState<Attendance[]>(initialAttendance);
  const [wages, setWages] = useState<WageEntry[]>(initialWages);

  useEffect(() => {
    setRates(initialRates);
  }, [initialRates]);

  useEffect(() => {
    setAttendance(initialAttendance);
  }, [initialAttendance]);

  useEffect(() => {
    setWages(initialWages);
  }, [initialWages]);

  // Filters & State
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedWageSlip, setSelectedWageSlip] = useState<WageEntry | null>(null);

  // Log Wage Modal State
  const [isWageModalOpen, setIsWageModalOpen] = useState(false);
  const [wageForm, setWageForm] = useState({
    karigar_id: '',
    week_start_date: new Date(Date.now() - 6 * 24 * 3600 * 1000).toISOString().split('T')[0],
    week_end_date: new Date().toISOString().split('T')[0],
    operation_code: 'STITCH_ASSEMBLY',
    pieces_completed: '',
    rate_per_piece: 14,
    advance_deducted: '0',
    notes: '',
  });

  // Attendance Form State
  const todayIso = new Date().toISOString().split('T')[0];
  const shiftDateIso = (iso: string, delta: number) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().split('T')[0];
  };
  const [attendanceDate, setAttendanceDate] = useState(todayIso);
  const [attendanceRecords, setAttendanceRecords] = useState<
    Record<string, { status: 'present' | 'absent' | 'half_day' | 'overtime'; overtime_hours: number }>
  >({});

  // Rate Edit Modal
  const [editingRate, setEditingRate] = useState<OperationRate | null>(null);
  const [editRateVal, setEditRateVal] = useState<number>(0);

  const [loading, setLoading] = useState(false);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    showAppToast(text, type);
  };

  // Top Metrics
  const metrics = useMemo(() => {
    const totalKarigars = karigars.length;
    const totalPieces = wages.reduce((sum, w) => sum + (Number(w.pieces_completed) || 0), 0);
    const totalGross = wages.reduce((sum, w) => sum + (Number(w.gross_amount) || 0), 0);
    const pendingPayout = wages
      .filter((w) => w.payment_status === 'pending')
      .reduce((sum, w) => sum + (Number(w.net_payable) || 0), 0);

    const todayStr = new Date().toISOString().split('T')[0];
    const todayAtt = attendance.filter((a) => a.date === todayStr);
    const presentToday = todayAtt.filter((a) => a.status === 'present' || a.status === 'overtime').length;

    return {
      totalKarigars,
      totalPieces,
      totalGross,
      pendingPayout,
      presentToday,
    };
  }, [karigars, wages, attendance]);

  // Handle operation change in wage form to auto-update rate
  const handleOperationSelect = (code: string) => {
    const r = rates.find((item) => item.operation_code === code);
    setWageForm((prev) => ({
      ...prev,
      operation_code: code,
      rate_per_piece: r ? Number(r.rate_per_piece) : prev.rate_per_piece,
    }));
  };

  // Submit Log Wage
  const handleLogWage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wageForm.karigar_id || !wageForm.pieces_completed) {
      showToast('Please select a karigar and enter pieces completed', 'error');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'log_wages',
          ...wageForm,
          pieces_completed: Number(wageForm.pieces_completed),
          rate_per_piece: Number(wageForm.rate_per_piece),
          advance_deducted: Number(wageForm.advance_deducted),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log wages');

      setWages([data.wage, ...wages]);
      setIsWageModalOpen(false);
      setWageForm((prev) => ({
        ...prev,
        pieces_completed: '',
        advance_deducted: '0',
        notes: '',
      }));
      showToast('Piece-rate wages recorded successfully');
    } catch (err: any) {
      showToast(err.message || 'Error logging wages', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Mark Wage as Paid
  const handleUpdateStatus = async (wageId: string, status: 'paid' | 'carried_forward') => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/payroll', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_wage_status',
          id: wageId,
          payment_status: status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update wage status');

      setWages(wages.map((w) => (w.id === wageId ? data.wage : w)));
      showToast(`Wages marked as ${status}`);
    } catch (err: any) {
      showToast(err.message || 'Error updating wage', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Send WhatsApp Slip to Karigar
  const handleSendWhatsAppSlip = async (wage: WageEntry) => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_whatsapp_slip',
          wage_id: wage.id,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send WhatsApp slip');
      showToast(`Wage slip sent on WhatsApp to ${data.phone}!`);
    } catch (err: any) {
      showToast(err.message || 'Error sending WhatsApp slip', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Submit Daily Attendance
  const handleSaveAttendance = async (karigarId: string, status: any, overtime_hours: number) => {
    try {
      const res = await fetch('/api/admin/erp/payroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'log_attendance',
          karigar_id: karigarId,
          date: attendanceDate,
          status,
          overtime_hours,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log attendance');

      // Update state
      const existingIdx = attendance.findIndex(
        (a) => a.karigar_id === karigarId && a.date === attendanceDate
      );
      if (existingIdx >= 0) {
        const next = [...attendance];
        next[existingIdx] = data.attendance;
        setAttendance(next);
      } else {
        setAttendance([data.attendance, ...attendance]);
      }
      showToast('Attendance logged');
    } catch (err: any) {
      showToast(err.message || 'Failed to save attendance', 'error');
    }
  };

  // Save Rate Update
  const handleSaveRate = async () => {
    if (!editingRate) return;
    setLoading(true);
    try {
      const res = await fetch('/api/admin/erp/payroll', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_rate',
          id: editingRate.id,
          rate_per_piece: editRateVal,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update rate');

      setRates(rates.map((r) => (r.id === editingRate.id ? data.rate : r)));
      setEditingRate(null);
      showToast('Operation rate updated');
    } catch (err: any) {
      showToast(err.message || 'Error updating rate', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Filtered & Priority-Sorted Wages (Pending > Carried Forward > Paid, latest first inside each)
  const filteredWages = useMemo(() => {
    return sortByPriorityAndLatest(
      wages.filter((w) => {
        const matchesSearch =
          (w.karigar?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
          w.operation_code.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesStatus = statusFilter === 'all' || w.payment_status === statusFilter;
        return matchesSearch && matchesStatus;
      }),
      {
        getStatus: (w) => w.payment_status,
        priorityMap: PAYROLL_STATUS_PRIORITY,
        getDate: (w) => (w as any).created_at || w.week_end_date,
      }
    );
  }, [wages, searchTerm, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-200 pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 flex items-center gap-2.5">
            <Banknote className="w-7 h-7 text-[#14532D]" />
            Karigar Attendance & Piece-Rate Payroll
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Track daily workshop attendance, stitch operation piece rates, advance deductions & weekly pay settlements.
          </p>
        </div>
        <div className="flex flex-wrap md:flex-nowrap items-center gap-2.5 shrink-0">
          <ModuleExportBar
            moduleTitle="Karigar Piece-Rate Payroll"
            filePrefix="TOLAND-Karigar-Payroll"
            columns={[
              { header: 'Karigar', accessor: (w) => w.karigar?.name || '' },
              { header: 'Op Code', key: 'operation_code' },
              { header: 'Week Start', key: 'week_start_date' },
              { header: 'Week End', key: 'week_end_date' },
              { header: 'Qty Pcs', key: 'pieces_completed' },
              { header: 'Gross (INR)', key: 'gross_amount' },
              { header: 'Advance (INR)', key: 'advance_deducted' },
              { header: 'Net Payable (INR)', key: 'net_payable' },
              { header: 'Status', key: 'payment_status' },
            ]}
            rows={filteredWages}
            summaryPairs={[
              { label: 'Logs', value: filteredWages.length },
              {
                label: 'Net Payroll',
                value: `₹${filteredWages.reduce((s, w) => s + Number(w.net_payable || 0), 0).toLocaleString('en-IN')}`,
              },
            ]}
          />
          <button
            onClick={() => setIsWageModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-sm font-medium shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Log Piece-Rate Wages
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Active Karigars</span>
            <Users className="w-4 h-4 text-[#14532D]" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {metrics.totalKarigars}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {metrics.presentToday} present today in workshop
          </p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Pieces Logged</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            {metrics.totalPieces.toLocaleString()} pcs
          </p>
          <p className="text-xs text-gray-500 mt-1">Across all operations logged</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Gross Earned</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">
            ₹{metrics.totalGross.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="text-xs text-gray-500 mt-1">Total value produced</p>
        </div>

        <div className="p-4 rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="flex items-center justify-between text-gray-500 text-xs font-semibold uppercase">
            <span>Pending Payout</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-amber-600 mt-2">
            ₹{metrics.pendingPayout.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </p>
          <p className="text-xs text-gray-500 mt-1">Net payable to karigars</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('wages')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'wages'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <Banknote className="w-4 h-4" />
          Weekly Payouts & Wages ({wages.length})
        </button>

        <button
          onClick={() => setActiveTab('attendance')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'attendance'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          Daily Attendance Register
        </button>

        <button
          onClick={() => setActiveTab('rates')}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition -mb-px flex items-center gap-2 ${
            activeTab === 'rates'
              ? 'border-[#14532D] text-[#14532D] font-semibold'
              : 'border-transparent text-gray-500 hover:text-gray-900'
          }`}
        >
          <FileText className="w-4 h-4" />
          Operation Piece Rates Master ({rates.length})
        </button>
      </div>

      {/* Tab 1: Weekly Wages */}
      {activeTab === 'wages' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between items-center">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search by karigar or operation..."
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
                className="px-3 py-2 rounded-lg border border-gray-200 bg-white text-sm focus:outline-none focus:ring-1 focus:ring-emerald-500"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending Settlement</option>
                <option value="paid">Paid</option>
                <option value="carried_forward">Carried Forward</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white overflow-x-auto shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3">Karigar</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Operation</th>
                  <th className="px-4 py-3 text-right">Pcs Done</th>
                  <th className="px-4 py-3 text-right">Gross (₹)</th>
                  <th className="px-4 py-3 text-right">Adv. Deducted</th>
                  <th className="px-4 py-3 text-right font-bold text-gray-900">Net Payable</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredWages.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-gray-400">
                      No wage entries recorded yet. Click "Log Piece-Rate Wages" to add.
                    </td>
                  </tr>
                ) : (
                  filteredWages.map((w) => (
                    <tr key={w.id} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {w.karigar?.name || 'Unknown Karigar'}
                        {w.karigar?.phone && (
                          <span className="block text-xs text-gray-400 font-normal">
                            {w.karigar.phone}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-500">
                        {w.week_start_date} to {w.week_end_date}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-block px-2 py-0.5 rounded text-xs bg-gray-100 text-gray-700 font-mono">
                          {w.operation_code}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {w.pieces_completed} pcs
                      </td>
                      <td className="px-4 py-3 text-right">
                        ₹{Number(w.gross_amount).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right text-rose-500">
                        {Number(w.advance_deducted) > 0 ? `-₹${Number(w.advance_deducted).toFixed(2)}` : '₹0'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-[#14532D]">
                        ₹{Number(w.net_payable).toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium capitalize ${
                            w.payment_status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : w.payment_status === 'carried_forward'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {w.payment_status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right space-x-2">
                        <button
                          onClick={() => handleSendWhatsAppSlip(w)}
                          title="Send Wage Slip on WhatsApp"
                          className="px-2 py-1 text-xs font-medium rounded border border-emerald-300 text-emerald-700 hover:bg-emerald-50 transition"
                        >
                          <MessageSquare className="w-3.5 h-3.5 inline mr-1" /> WA
                        </button>
                        <button
                          onClick={() => setSelectedWageSlip(w)}
                          title="View Wage Slip"
                          className="px-2 py-1 text-xs font-medium rounded border border-gray-200 hover:bg-gray-100 transition"
                        >
                          <Printer className="w-3.5 h-3.5 inline mr-1" /> Slip
                        </button>
                        {w.payment_status === 'pending' && (
                          <button
                            onClick={() => handleUpdateStatus(w.id, 'paid')}
                            disabled={loading}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 transition"
                          >
                            Mark Paid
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

      {/* Tab 2: Attendance Register */}
      {activeTab === 'attendance' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
            <div className="flex items-center gap-3">
              <Calendar className="w-5 h-5 text-[#14532D]" />
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase block">
                  Select Workshop Attendance Date
                </label>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-gray-300 bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setAttendanceDate(shiftDateIso(attendanceDate, -1))}
                      title="Previous Day (Back-Date)"
                      className="px-2 py-1.5 text-gray-600 hover:bg-gray-100 border-r border-gray-300"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <input
                      type="date"
                      max={todayIso}
                      value={attendanceDate}
                      onChange={(e) => setAttendanceDate(e.target.value || todayIso)}
                      className="px-3 py-1.5 bg-white text-sm font-semibold focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={attendanceDate >= todayIso}
                      onClick={() => setAttendanceDate(shiftDateIso(attendanceDate, 1))}
                      title="Next Day"
                      className="px-2 py-1.5 text-gray-600 hover:bg-gray-100 border-l border-gray-300 disabled:opacity-40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttendanceDate(shiftDateIso(todayIso, -1))}
                    className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Yesterday
                  </button>
                  {attendanceDate !== todayIso && (
                    <>
                      <button
                        type="button"
                        onClick={() => setAttendanceDate(todayIso)}
                        className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        Today
                      </button>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                        <History className="w-3.5 h-3.5" />
                        Back-Date Mode
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="text-sm text-gray-500">
              Total Workshop Karigars: <strong className="text-gray-900">{karigars.length}</strong>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3">Karigar Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Current Status</th>
                  <th className="px-4 py-3 text-center">Overtime (Hrs)</th>
                  <th className="px-4 py-3 text-right">Quick Mark</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {karigars.map((k) => {
                  const record = attendance.find(
                    (a) => a.karigar_id === k.id && a.date === attendanceDate
                  );
                  const currentStatus = record?.status || 'absent';
                  const otHours = record?.overtime_hours || 0;

                  return (
                    <tr key={k.id} className="hover:bg-gray-50/50">
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {k.name}
                        {k.phone && <span className="block text-xs text-gray-400">{k.phone}</span>}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-gray-500">
                        {k.department || 'Stitching'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium uppercase ${
                            currentStatus === 'present'
                              ? 'bg-emerald-100 text-emerald-800'
                              : currentStatus === 'overtime'
                              ? 'bg-purple-100 text-purple-800'
                              : currentStatus === 'half_day'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {currentStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="8"
                          defaultValue={otHours}
                          onBlur={(e) =>
                            handleSaveAttendance(k.id, currentStatus, Number(e.target.value) || 0)
                          }
                          className="w-16 px-2 py-1 text-center text-xs rounded border border-gray-300 bg-white"
                        />
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5">
                        <button
                          onClick={() => handleSaveAttendance(k.id, 'present', otHours)}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition ${
                            currentStatus === 'present'
                              ? 'bg-emerald-700 text-white'
                              : 'bg-gray-100 text-gray-700 hover:bg-emerald-50'
                          }`}
                        >
                          Present
                        </button>
                        <button
                          onClick={() => handleSaveAttendance(k.id, 'half_day', otHours)}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition ${
                            currentStatus === 'half_day'
                              ? 'bg-amber-600 text-white'
                              : 'bg-gray-100 text-gray-700 hover:bg-amber-50'
                          }`}
                        >
                          Half Day
                        </button>
                        <button
                          onClick={() => handleSaveAttendance(k.id, 'absent', 0)}
                          className={`px-2.5 py-1 text-xs font-medium rounded transition ${
                            currentStatus === 'absent'
                              ? 'bg-rose-600 text-white'
                              : 'bg-gray-100 text-gray-700 hover:bg-rose-50'
                          }`}
                        >
                          Absent
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Operation Rates Master */}
      {activeTab === 'rates' && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-gray-500 text-xs font-semibold uppercase border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Operation Name</th>
                  <th className="px-4 py-3">Operation Code</th>
                  <th className="px-4 py-3 text-right">Standard Rate (₹)</th>
                  <th className="px-4 py-3 text-center">Unit</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {rates.map((r) => (
                  <tr key={r.id} className="hover:bg-gray-50/50">
                    <td className="px-4 py-3 capitalize text-xs font-semibold text-gray-500">
                      {r.category}
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-900">
                      {r.operation_name}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-xs bg-gray-100 font-mono text-gray-700">
                        {r.operation_code}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-[#14532D]">
                      ₹{Number(r.rate_per_piece).toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-center text-xs text-gray-500">
                      {r.unit}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => {
                          setEditingRate(r);
                          setEditRateVal(Number(r.rate_per_piece));
                        }}
                        className="p-1 text-gray-400 hover:text-gray-900"
                        title="Edit Rate"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Log Wage Modal */}
      {isWageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-lg w-full border border-gray-200 shadow-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3 border-gray-200">
              <h3 className="text-base sm:text-lg font-bold text-gray-900">
                Log Piece-Rate Wage Entry
              </h3>
              <button
                onClick={() => setIsWageModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <ErpOcrScanner
              documentType="karigar_tally_sheet"
              compact
              title="AI Karigar Tally Sheet / Slip OCR"
              description="Upload tailor piece-rate slip photo — auto-fills karigar, pieces & advance."
              onExtracted={(ext) => {
                const rawKar = String(ext.karigar_name || ext.vendor || '').toLowerCase();
                const matchedKar = karigars.find(
                  (k) =>
                    rawKar &&
                    (k.name.toLowerCase().includes(rawKar) || rawKar.includes(k.name.toLowerCase()))
                );
                const rawOp = String(ext.operation_name || '').toLowerCase();
                const matchedRate = rates.find(
                  (r) =>
                    rawOp &&
                    (r.operation_name.toLowerCase().includes(rawOp) ||
                      rawOp.includes(r.operation_name.toLowerCase()))
                );
                setWageForm((prev) => ({
                  ...prev,
                  karigar_id: matchedKar?.id || prev.karigar_id,
                  operation_code: matchedRate?.operation_code || prev.operation_code,
                  pieces_completed: ext.pieces_completed ? String(ext.pieces_completed) : prev.pieces_completed,
                  rate_per_piece:
                    ext.rate_per_piece && Number(ext.rate_per_piece) > 0
                      ? Number(ext.rate_per_piece)
                      : matchedRate
                      ? Number(matchedRate.rate_per_piece)
                      : prev.rate_per_piece,
                  advance_deducted:
                    ext.advance_deducted !== undefined
                      ? String(ext.advance_deducted)
                      : prev.advance_deducted,
                  week_start_date: ext.week_start_date || prev.week_start_date,
                  week_end_date: ext.week_end_date || ext.date || prev.week_end_date,
                  notes: ext.notes || prev.notes,
                }));
              }}
            />

            <form onSubmit={handleLogWage} className="space-y-3.5 sm:space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Select Karigar *
                </label>
                <select
                  required
                  value={wageForm.karigar_id}
                  onChange={(e) => setWageForm({ ...wageForm, karigar_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="">-- Choose Karigar --</option>
                  {karigars.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name} ({k.department || 'Stitching'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Week Start *
                  </label>
                  <input
                    type="date"
                    required
                    value={wageForm.week_start_date}
                    onChange={(e) => setWageForm({ ...wageForm, week_start_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Week End *
                  </label>
                  <input
                    type="date"
                    required
                    value={wageForm.week_end_date}
                    onChange={(e) => setWageForm({ ...wageForm, week_end_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Operation Performed *
                </label>
                <select
                  value={wageForm.operation_code}
                  onChange={(e) => handleOperationSelect(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-xs"
                >
                  {rates.map((r) => (
                    <option key={r.operation_code} value={r.operation_code}>
                      {r.operation_name} (₹{Number(r.rate_per_piece).toFixed(2)}/pc)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Pieces Completed *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    placeholder="e.g. 150"
                    value={wageForm.pieces_completed}
                    onChange={(e) => setWageForm({ ...wageForm, pieces_completed: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                    Rate Per Piece (₹)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    value={wageForm.rate_per_piece}
                    onChange={(e) => setWageForm({ ...wageForm, rate_per_piece: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Advance Deductions (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={wageForm.advance_deducted}
                  onChange={(e) => setWageForm({ ...wageForm, advance_deducted: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-rose-600 font-semibold"
                />
              </div>

              {/* Live Preview Box */}
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 space-y-1">
                <div className="flex justify-between text-xs text-gray-600">
                  <span>Gross Earnings:</span>
                  <span>
                    ₹
                    {(
                      (Number(wageForm.pieces_completed) || 0) *
                      (Number(wageForm.rate_per_piece) || 0)
                    ).toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-rose-600">
                  <span>Advance Deducted:</span>
                  <span>-₹{Number(wageForm.advance_deducted || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-emerald-900 border-t border-emerald-200 pt-1">
                  <span>Net Weekly Payout:</span>
                  <span>
                    ₹
                    {Math.max(
                      0,
                      (Number(wageForm.pieces_completed) || 0) *
                        (Number(wageForm.rate_per_piece) || 0) -
                        (Number(wageForm.advance_deducted) || 0)
                    ).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsWageModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold shadow-sm transition"
                >
                  {loading ? 'Recording...' : 'Save & Record Wages'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Wage Slip Printable Modal */}
      {selectedWageSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full border border-gray-200 shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b pb-3 border-gray-200">
              <span className="text-xs font-bold uppercase tracking-wider text-[#14532D]">
                Official Karigar Wage Slip
              </span>
              <button
                onClick={() => setSelectedWageSlip(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="border border-dashed border-gray-300 p-4 rounded-xl space-y-3 bg-neutral-50 font-mono text-xs">
              <div className="text-center pb-2 border-b border-gray-200">
                <h4 className="font-bold text-sm text-gray-900 uppercase font-sans">
                  TOLAND
                </h4>
                <p className="text-gray-500 text-[11px] font-sans">
                  Nalanda, Bihar | Karigar Piece-Rate Receipt
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-gray-700">
                <div>
                  <span className="text-gray-400 block text-[11px]">KARIGAR:</span>
                  <strong>{selectedWageSlip.karigar?.name}</strong>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px]">PHONE:</span>
                  <span>{selectedWageSlip.karigar?.phone || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px]">PAYROLL PERIOD:</span>
                  <span>{selectedWageSlip.week_start_date} to {selectedWageSlip.week_end_date}</span>
                </div>
                <div>
                  <span className="text-gray-400 block text-[11px]">OPERATION:</span>
                  <span>{selectedWageSlip.operation_code}</span>
                </div>
              </div>

              <div className="border-t border-b border-gray-200 py-2 space-y-1">
                <div className="flex justify-between">
                  <span>Pieces Completed:</span>
                  <span>{selectedWageSlip.pieces_completed} pcs</span>
                </div>
                <div className="flex justify-between">
                  <span>Gross Wage Amount:</span>
                  <span>₹{Number(selectedWageSlip.gross_amount).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-rose-500">
                  <span>Advance Deductions:</span>
                  <span>-₹{Number(selectedWageSlip.advance_deducted).toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold text-emerald-600 text-sm pt-1 border-t border-gray-200">
                  <span>NET PAYABLE:</span>
                  <span>₹{Number(selectedWageSlip.net_payable).toFixed(2)}</span>
                </div>
              </div>

              <div className="flex justify-between pt-4 text-[11px] text-gray-400">
                <div>Workshop Supervisor: ________________</div>
                <div>Karigar Signature: ________________</div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => handleSendWhatsAppSlip(selectedWageSlip)}
                disabled={loading}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <MessageSquare className="w-4 h-4" /> Send on WhatsApp
              </button>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#0f3e22] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" /> Print Slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Rate Modal */}
      {editingRate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-sm w-full border border-gray-200 shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto">
            <h3 className="text-sm font-bold text-gray-900">
              Edit Standard Piece Rate
            </h3>
            <p className="text-xs text-gray-500">
              Update rate for operation: <strong>{editingRate.operation_name}</strong>
            </p>

            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                Rate Per Piece (₹)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={editRateVal}
                onChange={(e) => setEditRateVal(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm font-semibold"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setEditingRate(null)}
                className="px-3 py-1.5 text-xs rounded border border-gray-300"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveRate}
                disabled={loading}
                className="px-4 py-1.5 text-xs font-semibold rounded bg-[#14532D] text-white"
              >
                Save Rate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
