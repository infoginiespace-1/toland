'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users,
  CalendarCheck2,
  Banknote,
  Wallet,
  Scissors,
  Plus,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Edit2,
  Printer,
  MessageSquare,
  Radio,
  Clock,
  Navigation,
  Loader2,
  Power,
  Camera,
  MapPin,
  ShieldCheck,
  Trash2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  History,
} from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { LiveSelfieCapture } from '@/components/ui/live-selfie-capture';
import { askAppConfirm, showAppToast } from '@/components/ui/toast-confirm-provider';
import { ModuleExportBar } from '@/components/admin/module-export-bar';
import { PayrollManager } from '@/components/admin/erp/payroll-manager';
import { EmployeeListImportModal } from '@/components/admin/erp/employee-list-import-modal';
import {
  EmployeeAttendanceCalendarModal,
  ATTENDANCE_STATUS_STYLE,
} from '@/components/admin/erp/employee-attendance-calendar-modal';
import { getDefaultAttendanceMode } from '@/lib/geofence';
import {
  sortByLatest,
  sortByPriorityAndLatest,
  LEAVE_STATUS_PRIORITY,
  SALARY_SLIP_PRIORITY,
} from '@/lib/admin-sort';

interface HrPayrollHubProps {
  initialEmployees: any[];
  initialAttendance: any[];
  initialLeaves: any[];
  initialAdvances: any[];
  initialSalarySlips: any[];
  initialHrSettings?: any;
  profiles: any[];
  karigars: any[];
  rates: any[];
  karigarAttendance: any[];
  karigarWages: any[];
}

const DEPARTMENTS = [
  { key: 'management', label: 'Management & Admin' },
  { key: 'sales_field', label: 'Field Sales & Market' },
  { key: 'accounts', label: 'Accounts & Billing' },
  { key: 'warehouse_dispatch', label: 'Warehouse & Dispatch' },
  { key: 'qc', label: 'QC Lab & Inspection' },
  { key: 'cutting', label: 'Cutting Table' },
  { key: 'stitching', label: 'Stitching Line' },
  { key: 'washing', label: 'Stone & Enzyme Washing' },
  { key: 'finishing', label: 'Finishing, Rivets & Iron' },
  { key: 'packing', label: 'Packing & Carton' },
  { key: 'embroidery', label: 'Embroidery / Job Work' },
];

export function HrPayrollHub({
  initialEmployees,
  initialAttendance,
  initialLeaves,
  initialAdvances,
  initialSalarySlips,
  initialHrSettings,
  profiles,
  karigars,
  rates,
  karigarAttendance,
  karigarWages,
}: HrPayrollHubProps) {
  const [tab, setTab] = useState<
    'directory' | 'attendance' | 'salary' | 'advances' | 'piece_rate'
  >('directory');

  const [employees, setEmployees] = useState<any[]>(initialEmployees);
  const [attendance, setAttendance] = useState<any[]>(initialAttendance);
  const [leaves, setLeaves] = useState<any[]>(initialLeaves);
  const [advances, setAdvances] = useState<any[]>(initialAdvances);
  const [salarySlips, setSalarySlips] = useState<any[]>(initialSalarySlips);
  const [empImportOpen, setEmpImportOpen] = useState(false);
  const [hrSettings, setHrSettings] = useState<any>(
    initialHrSettings || {
      factory_name: 'TOLAND Nalanda Apparel Unit',
      factory_lat: 25.1982,
      factory_lng: 85.5236,
      geofence_radius_meters: 300,
    }
  );

  const [realtimeLive, setRealtimeLive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('all');

  const todayIso = new Date().toISOString().split('T')[0];
  const shiftDateIso = (iso: string, delta: number) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().split('T')[0];
  };

  const [attDate, setAttDate] = useState(todayIso);
  const [loadingBackDate, setLoadingBackDate] = useState(false);
  const [bulkDraft, setBulkDraft] = useState<
    Record<string, { status: string; overtime_hours: string; notes: string }>
  >({});
  const [savingBulkAtt, setSavingBulkAtt] = useState(false);
  const [attSearch, setAttSearch] = useState('');
  const [attDeptFilter, setAttDeptFilter] = useState('all');
  const [attStatusFilter, setAttStatusFilter] = useState('all');
  const [selectedAttEmpIds, setSelectedAttEmpIds] = useState<string[]>([]);
  const [calendarEmp, setCalendarEmp] = useState<any | null>(null);
  const [backDateModalOpen, setBackDateModalOpen] = useState(false);
  const [savingBackDateRange, setSavingBackDateRange] = useState(false);
  const [backDateForm, setBackDateForm] = useState({
    from_date: shiftDateIso(todayIso, -3),
    to_date: shiftDateIso(todayIso, -1),
    status: 'present',
    overtime_hours: '0',
    skip_sundays: true,
    reason: '',
    employee_ids: [] as string[],
  });

  const [salaryMonth, setSalaryMonth] = useState(new Date().toISOString().slice(0, 7));
  const [generatingSlips, setGeneratingSlips] = useState(false);

  // Modals
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);
  const [empForm, setEmpForm] = useState({
    name: '',
    phone: '',
    designation: 'Factory Staff',
    department: 'stitching',
    employment_type: 'monthly_salary',
    monthly_salary: '12000',
    daily_wage: '0',
    rate_per_piece: '0',
    overtime_rate_hr: '80',
    commission_pct: '0',
    bank_account_no: '',
    ifsc_code: '',
    upi_id: '',
    aadhaar_last4: '',
    pan_no: '',
    emergency_contact: '',
    joining_date: new Date().toISOString().split('T')[0],
    shift_name: 'Day Shift (9 AM - 6 PM)',
    attendance_mode: 'gps_selfie_required',
    profile_id: '',
    notes: '',
  });
  const [savingEmp, setSavingEmp] = useState(false);

  const [zoomSelfieUrl, setZoomSelfieUrl] = useState<string | null>(null);
  const [kioskModalOpen, setKioskModalOpen] = useState(false);
  const [kioskEmpId, setKioskEmpId] = useState(initialEmployees[0]?.id || '');
  const [kioskType, setKioskType] = useState<'check_in' | 'check_out'>('check_in');
  const [kioskSelfiePath, setKioskSelfiePath] = useState('');
  const [kioskGps, setKioskGps] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [kioskSubmitting, setKioskSubmitting] = useState(false);

  const [geofenceModalOpen, setGeofenceModalOpen] = useState(false);
  const [geoForm, setGeoForm] = useState({
    factory_name: initialHrSettings?.factory_name || 'TOLAND Nalanda Apparel Unit',
    factory_lat: String(initialHrSettings?.factory_lat ?? '25.1982'),
    factory_lng: String(initialHrSettings?.factory_lng ?? '85.5236'),
    geofence_radius_meters: String(initialHrSettings?.geofence_radius_meters ?? '300'),
  });
  const [savingGeo, setSavingGeo] = useState(false);

  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [advForm, setAdvForm] = useState({
    employee_id: initialEmployees[0]?.id || '',
    entry_date: new Date().toISOString().split('T')[0],
    entry_type: 'advance_given',
    amount: '',
    payment_mode: 'cash',
    notes: '',
  });
  const [savingAdv, setSavingAdv] = useState(false);

  const [editSlip, setEditSlip] = useState<any | null>(null);
  const [slipForm, setSlipForm] = useState({
    bonus_amount: '0',
    commission_amount: '0',
    advance_deducted: '0',
    other_deductions: '0',
    notes: '',
  });
  const [paySlipTarget, setPaySlipTarget] = useState<any | null>(null);
  const [payMode, setPayMode] = useState<'bank_transfer' | 'upi' | 'cash'>('bank_transfer');
  const [payRef, setPayRef] = useState('');
  const [printSlip, setPrintSlip] = useState<any | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      setSyncing(true);
      const res = await fetch(
        `/api/admin/erp/employees?month=${encodeURIComponent(salaryMonth)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setEmployees(data.employees || []);
        setAttendance(data.attendance || []);
        setLeaves(data.leaves || []);
        setAdvances(data.advances || []);
        setSalarySlips(data.salarySlips || []);
        if (data.hrSettings) setHrSettings(data.hrSettings);
      }
    } finally {
      setSyncing(false);
    }
  }, [salaryMonth]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('toland-hr-payroll-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'erp_employees' }, () => refreshAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'erp_employee_attendance' }, () => refreshAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'erp_leave_requests' }, () => refreshAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'erp_employee_advances' }, () => refreshAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'erp_salary_slips' }, () => refreshAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'erp_hr_settings' }, () => refreshAll())
      .subscribe((status) => {
        setRealtimeLive(status === 'SUBSCRIBED');
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [refreshAll]);

  // On-demand fetch for older back-dates not in initial 2000 rows
  useEffect(() => {
    const hasLocal = attendance.some((a) => a.date === attDate);
    if (hasLocal || !attDate) return;
    let cancelled = false;
    setLoadingBackDate(true);
    fetch(`/api/admin/erp/employees?att_date=${encodeURIComponent(attDate)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !Array.isArray(data?.attendance) || data.attendance.length === 0) return;
        setAttendance((prev) => {
          const seen = new Set(prev.map((x) => `${x.employee_id}__${x.date}`));
          const additions = data.attendance.filter(
            (x: any) => !seen.has(`${x.employee_id}__${x.date}`)
          );
          return additions.length > 0 ? [...prev, ...additions] : prev;
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingBackDate(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attDate, attendance]);

  // Seed Bulk Attendance draft whenever date or attendance/employees changes
  useEffect(() => {
    const byEmp = new Map<string, any>();
    for (const a of attendance) {
      if (a.date === attDate) byEmp.set(a.employee_id, a);
    }
    const nextDraft: Record<string, { status: string; overtime_hours: string; notes: string }> = {};
    for (const e of employees) {
      if (!e.is_active) continue;
      const existing = byEmp.get(e.id);
      nextDraft[e.id] = {
        status: existing?.status || 'present',
        overtime_hours: String(existing?.overtime_hours || 0),
        notes: existing?.notes || '',
      };
    }
    setBulkDraft(nextDraft);
  }, [attDate, attendance, employees]);

  const activeEmployees = useMemo(() => employees.filter((e) => e.is_active), [employees]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByLatest(
      employees.filter((e) => {
        const matchQ =
          !q ||
          (e.name || '').toLowerCase().includes(q) ||
          (e.emp_code || '').toLowerCase().includes(q) ||
          (e.designation || '').toLowerCase().includes(q) ||
          (e.phone || '').toLowerCase().includes(q);
        const matchDept = deptFilter === 'all' || e.department === deptFilter;
        return matchQ && matchDept;
      }),
      (e) => e.created_at
    );
  }, [employees, search, deptFilter]);

  const sortedLeaves = useMemo(
    () =>
      sortByPriorityAndLatest(leaves, {
        getStatus: (l) => l.status,
        priorityMap: LEAVE_STATUS_PRIORITY,
      }),
    [leaves]
  );

  const sortedSlips = useMemo(
    () =>
      sortByPriorityAndLatest(
        salarySlips.filter((s) => !salaryMonth || s.salary_month === salaryMonth),
        {
          getStatus: (s) => s.payment_status,
          priorityMap: SALARY_SLIP_PRIORITY,
        }
      ),
    [salarySlips, salaryMonth]
  );

  const sortedAdvances = useMemo(
    () => sortByLatest(advances, (a) => a.entry_date || a.created_at),
    [advances]
  );

  const monthlyPayrollEstimate = activeEmployees
    .filter((e) => e.employment_type === 'monthly_salary')
    .reduce((s, e) => s + Number(e.monthly_salary || 0), 0);
  const totalAdvanceOutstanding = employees.reduce(
    (s, e) => s + Number(e.advance_balance || 0),
    0
  );
  const pendingLeavesCount = leaves.filter((l) => l.status === 'pending').length;
  const pendingSlipsCount = sortedSlips.filter((s) => s.payment_status === 'pending').length;

  const openNewEmpModal = () => {
    setEditingEmpId(null);
    setEmpForm({
      name: '',
      phone: '',
      designation: 'Factory Staff',
      department: 'stitching',
      employment_type: 'monthly_salary',
      monthly_salary: '12000',
      daily_wage: '0',
      rate_per_piece: '0',
      overtime_rate_hr: '80',
      commission_pct: '0',
      bank_account_no: '',
      ifsc_code: '',
      upi_id: '',
      aadhaar_last4: '',
      pan_no: '',
      emergency_contact: '',
      joining_date: new Date().toISOString().split('T')[0],
      shift_name: 'Day Shift (9 AM - 6 PM)',
      attendance_mode: 'gps_selfie_required',
      profile_id: '',
      notes: '',
    });
    setEmpModalOpen(true);
  };

  const openEditEmpModal = (emp: any) => {
    setEditingEmpId(emp.id);
    setEmpForm({
      name: emp.name || '',
      phone: emp.phone || '',
      designation: emp.designation || 'Factory Staff',
      department: emp.department || 'stitching',
      employment_type: emp.employment_type || 'monthly_salary',
      monthly_salary: String(emp.monthly_salary ?? 0),
      daily_wage: String(emp.daily_wage ?? 0),
      rate_per_piece: String(emp.rate_per_piece ?? 0),
      overtime_rate_hr: String(emp.overtime_rate_hr ?? 0),
      commission_pct: String(emp.commission_pct ?? 0),
      bank_account_no: emp.bank_account_no || '',
      ifsc_code: emp.ifsc_code || '',
      upi_id: emp.upi_id || '',
      aadhaar_last4: emp.aadhaar_last4 || '',
      pan_no: emp.pan_no || '',
      emergency_contact: emp.emergency_contact || '',
      joining_date: emp.joining_date || new Date().toISOString().split('T')[0],
      shift_name: emp.shift_name || 'Day Shift (9 AM - 6 PM)',
      attendance_mode:
        emp.attendance_mode ||
        getDefaultAttendanceMode({ department: emp.department, employmentType: emp.employment_type }),
      profile_id: emp.profile_id || '',
      notes: emp.notes || '',
    });
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingEmp(true);
      const res = await fetch('/api/admin/erp/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert_employee',
          id: editingEmpId || undefined,
          ...empForm,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save employee');
      showAppToast(editingEmpId ? 'Employee updated!' : 'New employee added!', 'success');
      setEmpModalOpen(false);
      await refreshAll();
    } catch (err: any) {
      showAppToast(err?.message || 'Error saving employee', 'error');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleSaveBulkAttendance = async () => {
    const entries = Object.entries(bulkDraft).map(([employee_id, val]) => ({
      employee_id,
      status: val.status,
      overtime_hours: Number(val.overtime_hours || 0),
      notes: val.notes,
    }));
    if (entries.length === 0) return;

    try {
      setSavingBulkAtt(true);
      const res = await fetch('/api/admin/erp/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'bulk_attendance', date: attDate, entries }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save attendance');
      showAppToast(`Saved attendance for ${entries.length} team member(s)!`, 'success');
      await refreshAll();
    } catch (err: any) {
      showAppToast(err?.message || 'Error saving attendance', 'error');
    } finally {
      setSavingBulkAtt(false);
    }
  };

  const handleSaveBackDateRange = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetIds =
      backDateForm.employee_ids.length > 0
        ? backDateForm.employee_ids
        : activeEmployees.map((emp) => emp.id);
    if (targetIds.length === 0) {
      showAppToast('No active employees selected.', 'error');
      return;
    }
    try {
      setSavingBackDateRange(true);
      const res = await fetch('/api/admin/erp/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'backdate_range_attendance',
          employee_ids: targetIds,
          from_date: backDateForm.from_date,
          to_date: backDateForm.to_date,
          status: backDateForm.status,
          overtime_hours: Number(backDateForm.overtime_hours || 0),
          skip_sundays: backDateForm.skip_sundays,
          reason: backDateForm.reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save back-date range attendance');
      showAppToast(
        `Saved ${data.count} back-date attendance entries across ${data.dates_count} day(s)!`,
        'success'
      );
      setBackDateModalOpen(false);
      setAttDate(backDateForm.to_date);
      await refreshAll();
    } catch (err: any) {
      showAppToast(err?.message || 'Error saving back-date range', 'error');
    } finally {
      setSavingBackDateRange(false);
    }
  };

  const handleGenerateMonthlyPayroll = async () => {
    try {
      setGeneratingSlips(true);
      const res = await fetch('/api/admin/erp/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate_monthly_payroll', salary_month: salaryMonth }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate salary slips');
      showAppToast(
        `Generated ${data.generatedCount} salary slip(s) for ${salaryMonth}${
          data.skippedPaidCount ? ` (${data.skippedPaidCount} paid untouched)` : ''
        }.`,
        'success'
      );
      await refreshAll();
    } catch (err: any) {
      showAppToast(err?.message || 'Error generating payroll', 'error');
    } finally {
      setGeneratingSlips(false);
    }
  };

  const handleLogAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingAdv(true);
      const res = await fetch('/api/admin/erp/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'log_advance', ...advForm }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log advance');
      showAppToast('Advance ledger entry saved!', 'success');
      setAdvModalOpen(false);
      setAdvForm((p) => ({ ...p, amount: '', notes: '' }));
      await refreshAll();
    } catch (err: any) {
      showAppToast(err?.message || 'Error saving advance', 'error');
    } finally {
      setSavingAdv(false);
    }
  };

  const handlePut = async (payload: any, msg: string) => {
    try {
      setBusyId(payload.id);
      const res = await fetch('/api/admin/erp/employees', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Update failed');
      showAppToast(msg, 'success');
      await refreshAll();
      return true;
    } catch (err: any) {
      showAppToast(err?.message || 'Error updating record', 'error');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleSendWhatsAppSlip = async (slip: any) => {
    try {
      setBusyId(slip.id);
      const res = await fetch('/api/admin/erp/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_whatsapp_payslip', slip_id: slip.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send WhatsApp slip');
      showAppToast(`Salary slip queued on WhatsApp (${data.phone})!`, 'success');
    } catch (err: any) {
      showAppToast(err?.message || 'WhatsApp error', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#F0F7F2] text-[#14532D] border border-[#CFE0D5]">
              Stage 5.1 · Human Resources &amp; Payroll
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                realtimeLive
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
            >
              <Radio className={`w-3 h-3 ${realtimeLive ? 'animate-pulse text-emerald-600' : ''}`} />
              <span>{realtimeLive ? 'Realtime Live' : 'Syncing...'}</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Employees, Attendance &amp; Payroll Hub
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Unified master directory for Monthly Salaried Staff, Field Sales Reps, Daily Wage Workers &amp; Piece-Rate Karigars.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'attendance' ? (
            <ModuleExportBar
              moduleTitle={`Daily Attendance Register (${attDate})`}
              filePrefix={`toland-attendance-${attDate}`}
              columns={[
                { header: 'Date', accessor: () => attDate },
                { header: 'Code', key: 'emp_code' },
                { header: 'Name', key: 'name' },
                { header: 'Department', key: 'department' },
                { header: 'Designation', key: 'designation' },
                { header: 'Status', key: 'att_status' },
                { header: 'OT Hrs', key: 'att_ot' },
                { header: 'Check-In', key: 'att_checkin' },
                { header: 'Notes', key: 'att_notes' },
              ]}
              rows={activeEmployees
                .filter((emp) => {
                  if (attDeptFilter !== 'all' && emp.department !== attDeptFilter) return false;
                  const rowSt = bulkDraft[emp.id]?.status || 'present';
                  if (attStatusFilter !== 'all' && rowSt !== attStatusFilter) return false;
                  if (attSearch.trim()) {
                    const q = attSearch.toLowerCase();
                    if (!`${emp.name} ${emp.emp_code} ${emp.designation}`.toLowerCase().includes(q)) {
                      return false;
                    }
                  }
                  return true;
                })
                .map((emp) => {
                  const rowDraft = bulkDraft[emp.id] || {
                    status: 'present',
                    overtime_hours: '0',
                    notes: '',
                  };
                  const liveRec = attendance.find(
                    (a) => a.employee_id === emp.id && a.date === attDate
                  );
                  return {
                    ...emp,
                    att_status: rowDraft.status.replace('_', ' '),
                    att_ot: rowDraft.overtime_hours || '0',
                    att_checkin: liveRec?.check_in_at
                      ? new Date(liveRec.check_in_at).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : liveRec
                      ? 'Marked'
                      : 'Unsaved',
                    att_notes: rowDraft.notes || liveRec?.notes || '',
                  };
                })}
            />
          ) : tab === 'salary' ? (
            <ModuleExportBar
              moduleTitle={`Monthly Salary Slips (${salaryMonth})`}
              filePrefix={`toland-salary-slips-${salaryMonth}`}
              columns={[
                { header: 'Slip #', key: 'slip_no' },
                { header: 'Month', key: 'salary_month' },
                { header: 'Employee', accessor: (s) => s.employee?.name || '' },
                { header: 'Present Days', key: 'present_days' },
                { header: 'Gross (INR)', key: 'gross_salary' },
                { header: 'Adv Deduct (INR)', key: 'advance_deducted' },
                { header: 'Net Payable (INR)', key: 'net_payable' },
                { header: 'Status', key: 'payment_status' },
              ]}
              rows={salarySlips}
            />
          ) : tab === 'advances' ? (
            <ModuleExportBar
              moduleTitle="Employee Advances & Khata"
              filePrefix="toland-employee-advances"
              columns={[
                { header: 'Date', key: 'entry_date' },
                { header: 'Employee', accessor: (a) => a.employee?.name || '' },
                { header: 'Type', key: 'entry_type' },
                { header: 'Amount (INR)', key: 'amount' },
                { header: 'Notes', key: 'notes' },
              ]}
              rows={advances}
            />
          ) : tab === 'piece_rate' ? (
            <ModuleExportBar
              moduleTitle="Piece-Rate Karigar Wages"
              filePrefix="toland-karigar-wages"
              columns={[
                { header: 'Karigar', accessor: (w) => w.karigar?.name || '' },
                { header: 'Operation', key: 'operation_code' },
                { header: 'Pieces', key: 'pieces_completed' },
                { header: 'Gross (INR)', key: 'gross_amount' },
                { header: 'Net Payable (INR)', key: 'net_payable' },
                { header: 'Status', key: 'payment_status' },
              ]}
              rows={karigarWages}
            />
          ) : (
            <ModuleExportBar
              moduleTitle="Employees & Salary Register"
              filePrefix="toland-employees"
              columns={[
                { header: 'Code', key: 'emp_code' },
                { header: 'Name', key: 'name' },
                { header: 'Designation', key: 'designation' },
                { header: 'Department', key: 'department' },
                { header: 'Type', key: 'employment_type' },
                { header: 'Monthly Salary', key: 'monthly_salary' },
                { header: 'Advance Balance', key: 'advance_balance' },
                { header: 'Phone', key: 'phone' },
              ]}
              rows={filteredEmployees}
            />
          )}
          <button
            type="button"
            onClick={() => refreshAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#CFE0D5] text-xs font-semibold text-[#14532D] hover:bg-[#F0F7F2]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
          <button
            type="button"
            onClick={() => setEmpImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#14532D] text-xs font-semibold text-[#14532D] hover:bg-[#F0F7F2]"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Import PDF / Image</span>
          </button>
          <button
            type="button"
            onClick={openNewEmpModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Active Team Strength
          </span>
          <p className="text-2xl font-black text-[#14532D] mt-1">{activeEmployees.length}</p>
          <span className="text-[11px] text-slate-500">
            {employees.filter((e) => e.employment_type === 'monthly_salary').length} Salaried ·{' '}
            {employees.filter((e) => e.employment_type === 'piece_rate').length} Piece-Rate
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Fixed Monthly Base
          </span>
          <p className="text-2xl font-black text-slate-900 mt-1">
            ₹{monthlyPayrollEstimate.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-slate-500">{pendingSlipsCount} slip(s) pending in {salaryMonth}</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/30 shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Leave Requests
          </span>
          <p className="text-2xl font-black text-amber-700 mt-1">{pendingLeavesCount}</p>
          <span className="text-[11px] text-amber-800">Awaiting review</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#CFE0D5] shadow-sm">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Advances Recoverable
          </span>
          <p className="text-2xl font-black text-rose-700 mt-1">
            ₹{totalAdvanceOutstanding.toLocaleString('en-IN')}
          </p>
          <span className="text-[11px] text-slate-500">Auto-deducted in payroll</span>
        </div>
      </div>

      {/* Main 5 Tabs */}
      <div className="bg-white p-2 rounded-xl border border-[#CFE0D5] flex items-center gap-2 overflow-x-auto">
        {[
          { key: 'directory', label: `1. Directory (${employees.length})`, icon: Users },
          {
            key: 'attendance',
            label: `2. Bulk Attendance & Leaves${pendingLeavesCount > 0 ? ` (${pendingLeavesCount})` : ''}`,
            icon: CalendarCheck2,
          },
          { key: 'salary', label: `3. Monthly Salary Engine`, icon: Banknote },
          { key: 'advances', label: `4. Advances & Kharch`, icon: Wallet },
          { key: 'piece_rate', label: `5. Piece-Rate Karigars`, icon: Scissors },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key as any)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                active
                  ? 'bg-[#14532D] text-white shadow-sm'
                  : 'bg-[#F0F7F2] text-slate-700 hover:bg-[#E3EFE7]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DIRECTORY */}
      {tab === 'directory' && (
        <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#CFE0D5] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F0F7F2]/40">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, name, designation, phone..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white"
            >
              <option value="all">All Departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Dept &amp; Role</th>
                  <th className="px-4 py-3">Pay Structure</th>
                  <th className="px-4 py-3">Bank / UPI / Login</th>
                  <th className="px-4 py-3 text-right">Advance Bal</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id} className={!emp.is_active ? 'opacity-50 bg-slate-50' : 'hover:bg-[#F0F7F2]/40'}>
                    <td className="px-4 py-3">
                      <span className="font-mono text-[10px] font-bold bg-[#E3EFE7] text-[#14532D] px-1.5 py-0.5 rounded">
                        {emp.emp_code}
                      </span>
                      <p className="font-bold text-slate-900 mt-1">{emp.name}</p>
                      {emp.phone && <p className="font-mono text-[11px] text-slate-500">{emp.phone}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{emp.designation}</p>
                      <span className="text-[11px] capitalize text-slate-500">
                        {String(emp.department).replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-50 text-blue-800 border border-blue-200">
                        {String(emp.employment_type).replace('_', ' ')}
                      </span>
                      <p className="font-mono font-bold text-slate-900 mt-1">
                        {emp.employment_type === 'monthly_salary'
                          ? `₹${Number(emp.monthly_salary).toLocaleString('en-IN')}/mo`
                          : emp.employment_type === 'daily_wage'
                          ? `₹${Number(emp.daily_wage).toLocaleString('en-IN')}/day`
                          : `₹${Number(emp.rate_per_piece).toLocaleString('en-IN')}/pc`}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-slate-600">
                      {emp.upi_id && <p>UPI: <strong className="font-mono">{emp.upi_id}</strong></p>}
                      {emp.bank_account_no && (
                        <p>A/C: ···{emp.bank_account_no.slice(-4)} ({emp.ifsc_code || ''})</p>
                      )}
                      {emp.profile_id ? (
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px]">
                          App Login Linked
                        </span>
                      ) : (
                        <span className="text-slate-400">No login linked</span>
                      )}
                      <span className="block mt-1 text-[10px] font-semibold text-blue-700">
                        {emp.attendance_mode === 'geofence_required'
                          ? 'Policy: Factory Geofence'
                          : emp.attendance_mode === 'gps_selfie_required'
                          ? 'Policy: Selfie + GPS'
                          : 'Policy: Standard / Kiosk'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-rose-700">
                      ₹{Number(emp.advance_balance || 0).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => setCalendarEmp(emp)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#CFE0D5] bg-[#F0F7F2] text-[#14532D] font-semibold hover:bg-[#E3EFE7]"
                        title="View Monthly Attendance Calendar"
                      >
                        <CalendarDays className="w-3 h-3" />
                        <span>Calendar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditEmpModal(emp)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CFE0D5] bg-white text-[#14532D] font-semibold hover:bg-[#F0F7F2]"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === emp.id}
                        onClick={() =>
                          handlePut(
                            {
                              action: 'toggle_employee_active',
                              id: emp.id,
                              is_active: !emp.is_active,
                            },
                            emp.is_active ? 'Employee marked inactive.' : 'Employee reactivated.'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                        title={emp.is_active ? 'Deactivate' : 'Activate'}
                      >
                        <Power className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === emp.id}
                        onClick={async () => {
                          const ok = await askAppConfirm({
                            title: 'Delete Employee?',
                            message: `${emp.name} (${emp.emp_code}) ko delete karna hai? (Agar salary/attendance linked hoga to safely Inactive ho jayega.)`,
                            confirmLabel: 'Delete',
                            cancelLabel: 'Cancel',
                          });
                          if (!ok) return;
                          setBusyId(emp.id);
                          try {
                            const res = await fetch(
                              `/api/admin/erp/employees?target=employee&id=${encodeURIComponent(emp.id)}`,
                              { method: 'DELETE' }
                            );
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.error || 'Failed to delete employee');
                            showAppToast(data.message || 'Employee deleted.', 'success');
                            await refreshAll();
                          } catch (err: any) {
                            showAppToast(err?.message || 'Delete failed', 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                        title="Delete Employee"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: BULK ATTENDANCE & LEAVE REQUESTS */}
      {tab === 'attendance' && (
        <div className="space-y-6">
          {/* 1-Click Bulk Daily Sheet */}
          <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[#CFE0D5] bg-[#F0F7F2]/60 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">1-Click Daily Bulk Attendance Register</h3>
                <p className="text-xs text-slate-500">Mark Present / Half-Day / Paid Leave / Absent + Overtime for all active staff together.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-[#CFE0D5] bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAttDate(shiftDateIso(attDate, -1))}
                    title="Previous Day (Back-Date)"
                    className="px-2 py-1.5 text-slate-600 hover:bg-[#F0F7F2] border-r border-[#CFE0D5]"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="date"
                    max={todayIso}
                    value={attDate}
                    onChange={(e) => setAttDate(e.target.value || todayIso)}
                    className="px-2.5 py-1.5 text-xs bg-white font-semibold focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={attDate >= todayIso}
                    onClick={() => setAttDate(shiftDateIso(attDate, 1))}
                    title="Next Day"
                    className="px-2 py-1.5 text-slate-600 hover:bg-[#F0F7F2] border-l border-[#CFE0D5] disabled:opacity-40"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setAttDate(shiftDateIso(todayIso, -1))}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold transition ${
                    attDate === shiftDateIso(todayIso, -1)
                      ? 'bg-amber-100 border-amber-300 text-amber-900'
                      : 'border-[#CFE0D5] bg-white text-slate-700 hover:bg-[#F0F7F2]'
                  }`}
                >
                  Yesterday
                </button>
                {attDate !== todayIso && (
                  <button
                    type="button"
                    onClick={() => setAttDate(todayIso)}
                    className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                  >
                    Today
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setBackDateForm((prev) => ({
                      ...prev,
                      employee_ids:
                        selectedAttEmpIds.length > 0
                          ? selectedAttEmpIds
                          : activeEmployees.map((emp) => emp.id),
                    }));
                    setBackDateModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-bold text-amber-900 hover:bg-amber-100"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Back-Date Range</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setBulkDraft((prev) => {
                      const next = { ...prev };
                      for (const id of Object.keys(next)) {
                        next[id] = { ...next[id], status: 'present' };
                      }
                      return next;
                    })
                  }
                  className="px-3 py-1.5 rounded-lg border border-[#CFE0D5] bg-white text-xs font-bold text-[#14532D] hover:bg-[#E3EFE7]"
                >
                  Mark All Present
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGeoForm({
                      factory_name: hrSettings?.factory_name || 'TOLAND Nalanda Apparel Unit',
                      factory_lat: String(hrSettings?.factory_lat ?? '25.1982'),
                      factory_lng: String(hrSettings?.factory_lng ?? '85.5236'),
                      geofence_radius_meters: String(hrSettings?.geofence_radius_meters ?? '300'),
                    });
                    setGeofenceModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#CFE0D5] bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#14532D]" />
                  <span>Geofence ({hrSettings?.geofence_radius_meters || 300}m)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKioskEmpId(activeEmployees[0]?.id || '');
                    setKioskSelfiePath('');
                    setKioskModalOpen(true);
                    if (typeof navigator !== 'undefined' && navigator.geolocation) {
                      navigator.geolocation.getCurrentPosition(
                        (p) =>
                          setKioskGps({
                            lat: Number(p.coords.latitude.toFixed(6)),
                            lng: Number(p.coords.longitude.toFixed(6)),
                            acc: Math.round(p.coords.accuracy),
                          }),
                        () => {},
                        { timeout: 6000 }
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Gate Kiosk Check-In</span>
                </button>
                <button
                  type="button"
                  disabled={savingBulkAtt || activeEmployees.length === 0}
                  onClick={handleSaveBulkAttendance}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 disabled:opacity-50"
                >
                  {savingBulkAtt && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Day Attendance</span>
                </button>
              </div>
            </div>

            {attDate < todayIso && (
              <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                <div className="flex items-center gap-2 font-semibold">
                  <History className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Back-Date Attendance Mode: Viewing / editing <strong>{attDate}</strong>
                    {loadingBackDate ? ' (Loading records...)' : ''}
                  </span>
                </div>
                <span className="text-[11px] text-amber-700">
                  Changes saved here will be tagged as Back-Date Entry and reflected in monthly payroll.
                </span>
              </div>
            )}

            <div className="px-4 py-3 border-b border-[#CFE0D5] bg-white flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative min-w-[180px] flex-1 max-w-xs">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={attSearch}
                    onChange={(e) => setAttSearch(e.target.value)}
                    placeholder="Search employee name, code..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white"
                  />
                </div>
                <select
                  value={attDeptFilter}
                  onChange={(e) => setAttDeptFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-[#F0F7F2] font-semibold"
                >
                  <option value="all">All Departments</option>
                  {DEPARTMENTS.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <select
                  value={attStatusFilter}
                  onChange={(e) => setAttStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-[#F0F7F2] font-semibold"
                >
                  <option value="all">All Statuses</option>
                  <option value="present">Present (Green)</option>
                  <option value="half_day">Half Day (Amber)</option>
                  <option value="paid_leave">Paid Leave (Blue)</option>
                  <option value="week_off">Week Off (Slate)</option>
                  <option value="absent">Absent (Red)</option>
                </select>
              </div>

              {selectedAttEmpIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] bg-[#F0F7F2] px-3 py-1.5 rounded-lg border border-[#CFE0D5]">
                  <span className="font-bold text-[#14532D] mr-1">
                    {selectedAttEmpIds.length} Selected →
                  </span>
                  {(['present', 'half_day', 'paid_leave', 'week_off', 'absent'] as const).map((stKey) => (
                    <button
                      key={stKey}
                      type="button"
                      onClick={() => {
                        setBulkDraft((prev) => {
                          const next = { ...prev };
                          for (const eid of selectedAttEmpIds) {
                            next[eid] = {
                              status: stKey,
                              overtime_hours: prev[eid]?.overtime_hours || '0',
                              notes: prev[eid]?.notes || '',
                            };
                          }
                          return next;
                        });
                        showAppToast(
                          `Marked ${selectedAttEmpIds.length} selected as ${stKey.replace('_', ' ')} (click Save Day Attendance to commit)`,
                          'success'
                        );
                      }}
                      className={`px-2 py-0.5 rounded-full border font-bold ${ATTENDANCE_STATUS_STYLE[stKey].pillBg}`}
                    >
                      {ATTENDANCE_STATUS_STYLE[stKey].short}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-3 w-8">
                      <input
                        type="checkbox"
                        checked={
                          activeEmployees.length > 0 &&
                          selectedAttEmpIds.length === activeEmployees.length
                        }
                        onChange={(e) =>
                          setSelectedAttEmpIds(
                            e.target.checked ? activeEmployees.map((emp) => emp.id) : []
                          )
                        }
                      />
                    </th>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Status (Color)</th>
                    <th className="px-4 py-3">Overtime (Hrs)</th>
                    <th className="px-4 py-3">Self Punch / Notes</th>
                    <th className="px-4 py-3 text-right">Month View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeEmployees
                    .filter((emp) => {
                      if (attDeptFilter !== 'all' && emp.department !== attDeptFilter) return false;
                      const rowSt = bulkDraft[emp.id]?.status || 'present';
                      if (attStatusFilter !== 'all' && rowSt !== attStatusFilter) return false;
                      if (attSearch.trim()) {
                        const q = attSearch.toLowerCase();
                        const hay = `${emp.name} ${emp.emp_code} ${emp.designation}`.toLowerCase();
                        if (!hay.includes(q)) return false;
                      }
                      return true;
                    })
                    .map((emp) => {
                    const rowDraft = bulkDraft[emp.id] || {
                      status: 'present',
                      overtime_hours: '0',
                      notes: '',
                    };
                    const liveRec = attendance.find(
                      (a) => a.employee_id === emp.id && a.date === attDate
                    );
                    const stStyle =
                      ATTENDANCE_STATUS_STYLE[rowDraft.status] || ATTENDANCE_STATUS_STYLE.present;
                    const isChecked = selectedAttEmpIds.includes(emp.id);
                    return (
                      <tr key={emp.id} className={isChecked ? 'bg-[#F0F7F2]/60' : 'hover:bg-slate-50/70'}>
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) =>
                              setSelectedAttEmpIds((prev) =>
                                e.target.checked
                                  ? [...prev, emp.id]
                                  : prev.filter((id) => id !== emp.id)
                              )
                            }
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${stStyle.dot}`} />
                            <div>
                              <span className="font-bold text-slate-900">{emp.name}</span>
                              <span className="block text-[11px] text-slate-500">
                                {emp.emp_code} · {emp.designation}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <select
                              value={rowDraft.status}
                              onChange={(e) =>
                                setBulkDraft((p) => ({
                                  ...p,
                                  [emp.id]: { ...rowDraft, status: e.target.value },
                                }))
                              }
                              className={`px-2.5 py-1.5 rounded-lg border font-bold ${stStyle.pillBg}`}
                            >
                              <option value="present">Present (Full)</option>
                              <option value="half_day">Half Day (0.5)</option>
                              <option value="paid_leave">Paid Leave</option>
                              <option value="week_off">Week Off</option>
                              <option value="absent">Absent (0)</option>
                            </select>
                            {liveRec ? (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                Saved ✓
                              </span>
                            ) : (
                              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                                Unsaved
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={rowDraft.overtime_hours}
                            onChange={(e) =>
                              setBulkDraft((p) => ({
                                ...p,
                                [emp.id]: { ...rowDraft, overtime_hours: e.target.value },
                              }))
                            }
                            className="w-20 px-2 py-1.5 rounded-lg border border-[#CFE0D5] font-mono text-right"
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {liveRec?.check_in_at && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                                <Clock className="w-3 h-3" />
                                In {new Date(liveRec.check_in_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                                {liveRec.check_out_at
                                  ? ` · Out ${new Date(liveRec.check_out_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
                                  : ''}
                              </span>
                            )}
                            {liveRec?.geofence_status && liveRec.geofence_status !== 'no_gps' && (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  liveRec.geofence_status === 'inside_factory'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : liveRec.geofence_status === 'field_duty'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-rose-100 text-rose-700'
                                }`}
                              >
                                {liveRec.geofence_status === 'inside_factory'
                                  ? `Inside (${liveRec.distance_meters ?? 0}m)`
                                  : liveRec.geofence_status === 'field_duty'
                                  ? 'Field Duty'
                                  : `Outside (${liveRec.distance_meters ?? '?'}m)`}
                              </span>
                            )}
                            {liveRec?.check_in_selfie_path && (
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomSelfieUrl(
                                    `/api/admin/erp/employees/selfie?path=${encodeURIComponent(
                                      liveRec.check_in_selfie_path
                                    )}`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#CFE0D5] bg-white hover:bg-[#F0F7F2] text-[10px] font-bold text-[#14532D]"
                                title="View Check-In Selfie"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={`/api/admin/erp/employees/selfie?path=${encodeURIComponent(
                                    liveRec.check_in_selfie_path
                                  )}`}
                                  alt="Check-in Selfie"
                                  className="w-5 h-5 rounded object-cover"
                                />
                                <span>In Photo</span>
                              </button>
                            )}
                            {liveRec?.check_out_selfie_path && (
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomSelfieUrl(
                                    `/api/admin/erp/employees/selfie?path=${encodeURIComponent(
                                      liveRec.check_out_selfie_path
                                    )}`
                                  )
                                }
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[10px] font-bold text-amber-800"
                                title="View Check-Out Selfie"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={`/api/admin/erp/employees/selfie?path=${encodeURIComponent(
                                    liveRec.check_out_selfie_path
                                  )}`}
                                  alt="Check-out Selfie"
                                  className="w-5 h-5 rounded object-cover"
                                />
                                <span>Out Photo</span>
                              </button>
                            )}
                            {liveRec?.gps_lat && liveRec?.gps_lng && (
                              <a
                                href={`https://maps.google.com/?q=${liveRec.gps_lat},${liveRec.gps_lng}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 underline"
                              >
                                <Navigation className="w-3 h-3" />
                                GPS
                              </a>
                            )}
                            <input
                              type="text"
                              value={rowDraft.notes}
                              onChange={(e) =>
                                setBulkDraft((p) => ({
                                  ...p,
                                  [emp.id]: { ...rowDraft, notes: e.target.value },
                                }))
                              }
                              placeholder="Optional remark"
                              className="px-2.5 py-1 rounded border border-slate-200 text-xs flex-1 min-w-[140px]"
                            />
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setCalendarEmp(emp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CFE0D5] bg-[#F0F7F2] text-[#14532D] font-bold hover:bg-[#E3EFE7]"
                            title="View Monthly Calendar"
                          >
                            <CalendarDays className="w-3.5 h-3.5" />
                            <span>Calendar</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Leave Requests Approval Queue */}
          <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
            <div className="p-4 border-b border-[#CFE0D5] bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">Employee Leave / Chhutti Requests</h3>
              <p className="text-xs text-slate-500">Approving automatically marks Paid Leave (or Absent if Unpaid) on the attendance calendar.</p>
            </div>
            {sortedLeaves.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No leave applications submitted yet.</div>
            ) : (
              <div className="divide-y divide-slate-100">
                {sortedLeaves.map((lv) => (
                  <div key={lv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-[#14532D]">{lv.request_no}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            lv.status === 'pending'
                              ? 'bg-amber-100 text-amber-800'
                              : lv.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-700'
                          }`}
                        >
                          {lv.status}
                        </span>
                        <span className="capitalize font-semibold text-slate-700">{lv.leave_type} Leave</span>
                      </div>
                      <p className="font-bold text-slate-900 mt-1">
                        {lv.employee?.name} ({lv.employee?.emp_code}) · {lv.start_date} to {lv.end_date} ({lv.total_days} day{lv.total_days > 1 ? 's' : ''})
                      </p>
                      <p className="text-slate-600 mt-0.5">Reason: {lv.reason}</p>
                    </div>
                    {lv.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyId === lv.id}
                          onClick={() =>
                            handlePut(
                              { action: 'approve_leave', id: lv.id },
                              `Leave ${lv.request_no} approved & attendance updated!`
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#14532D] text-white font-bold"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === lv.id}
                          onClick={() =>
                            handlePut(
                              { action: 'reject_leave', id: lv.id },
                              `Leave ${lv.request_no} rejected.`
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-600 font-bold"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MONTHLY SALARY ENGINE */}
      {tab === 'salary' && (
        <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#CFE0D5] bg-[#F0F7F2]/60 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Monthly Salary &amp; Commission Register</h3>
              <p className="text-xs text-slate-500">
                Auto-calculates Attendance + Overtime + Verified Field Sales Vasooli Commission − Pending Advances.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={salaryMonth}
                onChange={(e) => setSalaryMonth(e.target.value)}
                className="px-3 py-1.5 text-xs rounded-lg border border-[#CFE0D5] bg-white font-semibold"
              />
              <button
                type="button"
                disabled={generatingSlips}
                onClick={handleGenerateMonthlyPayroll}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 disabled:opacity-50"
              >
                {generatingSlips && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Generate / Recalculate {salaryMonth} Slips</span>
              </button>
            </div>
          </div>

          {sortedSlips.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500 space-y-2">
              <Banknote className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-bold text-slate-700">No salary slips generated for {salaryMonth}</p>
              <p>Click &ldquo;Generate / Recalculate&rdquo; above after marking attendance in Tab 2.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Slip &amp; Employee</th>
                    <th className="px-4 py-3">Attendance</th>
                    <th className="px-4 py-3 text-right">Earned + OT</th>
                    <th className="px-4 py-3 text-right">Comm / Bonus</th>
                    <th className="px-4 py-3 text-right">Adv Deduct</th>
                    <th className="px-4 py-3 text-right">Net Payable</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedSlips.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F0F7F2]/40">
                      <td className="px-4 py-3">
                        <span className="font-mono text-[10px] font-bold text-[#14532D]">{s.slip_no}</span>
                        <p className="font-bold text-slate-900">{s.employee?.name}</p>
                        <span className="text-[11px] text-slate-500">{s.employee?.designation}</span>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        <p>P: <strong>{s.present_days}d</strong> · H: {s.half_days}d · L: {s.paid_leave_days}d</p>
                        <p>OT: {s.overtime_hours} hrs</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        ₹{(Number(s.earned_base) + Number(s.overtime_pay)).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-700">
                        +₹{(Number(s.commission_amount) + Number(s.bonus_amount)).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-rose-600">
                        -₹{(Number(s.advance_deducted) + Number(s.other_deductions)).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-slate-900 text-sm">
                        ₹{Number(s.net_payable || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            s.payment_status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {s.payment_status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {s.payment_status !== 'paid' && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditSlip(s);
                                  setSlipForm({
                                    bonus_amount: String(s.bonus_amount || 0),
                                    commission_amount: String(s.commission_amount || 0),
                                    advance_deducted: String(s.advance_deducted || 0),
                                    other_deductions: String(s.other_deductions || 0),
                                    notes: s.notes || '',
                                  });
                                }}
                                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50"
                                title="Adjust Bonus / Deductions"
                              >
                                <Edit2 className="w-3.5 h-3.5 text-slate-600" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPaySlipTarget(s);
                                  setPayMode(s.employee?.upi_id ? 'upi' : 'bank_transfer');
                                  setPayRef('');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#14532D]/90"
                              >
                                Pay
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setPrintSlip(s)}
                            className="p-1.5 rounded-lg border border-[#CFE0D5] bg-white text-[#14532D] hover:bg-[#F0F7F2]"
                            title="Print Payslip"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === s.id}
                            onClick={() => handleSendWhatsAppSlip(s)}
                            className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            title="Send on WhatsApp"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ADVANCES & KHARCH */}
      {tab === 'advances' && (
        <div className="bg-white rounded-xl border border-[#CFE0D5] shadow-sm overflow-hidden">
          <div className="p-4 border-b border-[#CFE0D5] bg-[#F0F7F2]/60 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Employee Advances &amp; Kharch Khata</h3>
              <p className="text-xs text-slate-500">Outstanding balance is automatically suggested for recovery in monthly salary slips.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAdvForm((p) => ({ ...p, employee_id: employees[0]?.id || '' }));
                setAdvModalOpen(true);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold"
            >
              + Give Advance / Return
            </button>
          </div>
          {sortedAdvances.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">No advance transactions recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Entry #</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3">Mode / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedAdvances.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-mono font-bold text-[#14532D]">{a.entry_no}</td>
                      <td className="px-4 py-3">{a.entry_date}</td>
                      <td className="px-4 py-3 font-bold text-slate-900">{a.employee?.name}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            a.entry_type === 'advance_given'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {String(a.entry_type).replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold">
                        ₹{Number(a.amount || 0).toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <span className="uppercase font-semibold">{a.payment_mode}</span>
                        {a.notes ? ` · ${a.notes}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: LEGACY PIECE-RATE KARIGARS */}
      {tab === 'piece_rate' && (
        <PayrollManager
          initialKarigars={karigars}
          initialRates={rates}
          initialAttendance={karigarAttendance}
          initialWages={karigarWages}
        />
      )}

      {/* MODAL: ADD / EDIT EMPLOYEE */}
      <ModalDialog
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmpId ? 'Edit Employee Profile' : 'Add Employee / Worker'}
        subtitle="Supports Monthly Salaried Staff, Daily Wage Helpers, Field Reps & Piece-Rate Karigars."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveEmployee} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={empForm.name}
                onChange={(e) => setEmpForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">WhatsApp Phone</label>
              <input
                type="tel"
                value={empForm.phone}
                onChange={(e) => setEmpForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="10-digit mobile"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Designation *</label>
              <input
                type="text"
                required
                value={empForm.designation}
                onChange={(e) => setEmpForm((p) => ({ ...p, designation: e.target.value }))}
                placeholder="e.g. Masterji / Field Rep / QC"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Department</label>
              <select
                value={empForm.department}
                onChange={(e) => setEmpForm((p) => ({ ...p, department: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Employment Type</label>
              <select
                value={empForm.employment_type}
                onChange={(e) => setEmpForm((p) => ({ ...p, employment_type: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="monthly_salary">Monthly Salary</option>
                <option value="daily_wage">Daily Wage (Dihadi)</option>
                <option value="piece_rate">Piece-Rate Karigar</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Attendance Policy</label>
              <select
                value={empForm.attendance_mode}
                onChange={(e) => setEmpForm((p) => ({ ...p, attendance_mode: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="gps_selfie_required">GPS + Live Selfie Required</option>
                <option value="geofence_required">Strict Factory Geofence + Selfie</option>
                <option value="standard">Standard / Kiosk Optional</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Link App Login (Optional)</label>
              <select
                value={empForm.profile_id}
                onChange={(e) => setEmpForm((p) => ({ ...p, profile_id: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="">-- Auto-match by Phone --</option>
                {profiles.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.name || pr.phone} ({pr.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F0F7F2]/60 p-3 rounded-xl border border-[#CFE0D5]">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Monthly Salary (₹)</label>
              <input
                type="number"
                min="0"
                value={empForm.monthly_salary}
                onChange={(e) => setEmpForm((p) => ({ ...p, monthly_salary: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Daily Wage (₹)</label>
              <input
                type="number"
                min="0"
                value={empForm.daily_wage}
                onChange={(e) => setEmpForm((p) => ({ ...p, daily_wage: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Overtime ₹ / Hr</label>
              <input
                type="number"
                min="0"
                value={empForm.overtime_rate_hr}
                onChange={(e) => setEmpForm((p) => ({ ...p, overtime_rate_hr: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Field Comm %</label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={empForm.commission_pct}
                onChange={(e) => setEmpForm((p) => ({ ...p, commission_pct: e.target.value }))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">UPI ID (Payout)</label>
              <input
                type="text"
                value={empForm.upi_id}
                onChange={(e) => setEmpForm((p) => ({ ...p, upi_id: e.target.value }))}
                placeholder="name@upi"
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Bank Account #</label>
              <input
                type="text"
                value={empForm.bank_account_no}
                onChange={(e) => setEmpForm((p) => ({ ...p, bank_account_no: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">IFSC Code</label>
              <input
                type="text"
                value={empForm.ifsc_code}
                onChange={(e) => setEmpForm((p) => ({ ...p, ifsc_code: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] uppercase font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Aadhaar Last 4 Digits</label>
              <input
                type="text"
                maxLength={4}
                value={empForm.aadhaar_last4}
                onChange={(e) => setEmpForm((p) => ({ ...p, aadhaar_last4: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Joining Date</label>
              <input
                type="date"
                value={empForm.joining_date}
                onChange={(e) => setEmpForm((p) => ({ ...p, joining_date: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Emergency Contact</label>
              <input
                type="text"
                value={empForm.emergency_contact}
                onChange={(e) => setEmpForm((p) => ({ ...p, emergency_contact: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setEmpModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEmp}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold"
            >
              {savingEmp ? 'Saving...' : editingEmpId ? 'Update Employee' : 'Save Employee'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL: GIVE ADVANCE */}
      <ModalDialog
        open={advModalOpen}
        onClose={() => setAdvModalOpen(false)}
        title="Log Employee Advance / Cash Return"
      >
        <form onSubmit={handleLogAdvance} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Employee *</label>
            <select
              required
              value={advForm.employee_id}
              onChange={(e) => setAdvForm((p) => ({ ...p, employee_id: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.emp_code}) — Due ₹{e.advance_balance || 0}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Type</label>
              <select
                value={advForm.entry_type}
                onChange={(e) => setAdvForm((p) => ({ ...p, entry_type: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="advance_given">Advance Given</option>
                <option value="cash_returned">Cash Returned by Staff</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Amount (₹) *</label>
              <input
                type="number"
                required
                min="1"
                value={advForm.amount}
                onChange={(e) => setAdvForm((p) => ({ ...p, amount: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mode</label>
              <select
                value={advForm.payment_mode}
                onChange={(e) => setAdvForm((p) => ({ ...p, payment_mode: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Date</label>
              <input
                type="date"
                value={advForm.entry_date}
                onChange={(e) => setAdvForm((p) => ({ ...p, entry_date: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Notes</label>
            <input
              type="text"
              value={advForm.notes}
              onChange={(e) => setAdvForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="e.g. Emergency medical / market advance"
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button type="button" onClick={() => setAdvModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-200">
              Cancel
            </button>
            <button type="submit" disabled={savingAdv} className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold">
              {savingAdv ? 'Saving...' : 'Save Entry'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL: ADJUST SALARY SLIP */}
      <ModalDialog
        open={Boolean(editSlip)}
        onClose={() => setEditSlip(null)}
        title={`Adjust Slip ${editSlip?.slip_no || ''}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editSlip) return;
            const ok = await handlePut(
              { action: 'update_salary_slip', id: editSlip.id, ...slipForm },
              'Salary slip adjusted!'
            );
            if (ok) setEditSlip(null);
          }}
          className="space-y-3 text-xs"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Bonus (₹)</label>
              <input
                type="number"
                min="0"
                value={slipForm.bonus_amount}
                onChange={(e) => setSlipForm((p) => ({ ...p, bonus_amount: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Commission (₹)</label>
              <input
                type="number"
                min="0"
                value={slipForm.commission_amount}
                onChange={(e) => setSlipForm((p) => ({ ...p, commission_amount: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Advance Deduct (₹)</label>
              <input
                type="number"
                min="0"
                value={slipForm.advance_deducted}
                onChange={(e) => setSlipForm((p) => ({ ...p, advance_deducted: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Other Deduct (₹)</label>
              <input
                type="number"
                min="0"
                value={slipForm.other_deductions}
                onChange={(e) => setSlipForm((p) => ({ ...p, other_deductions: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button type="button" onClick={() => setEditSlip(null)} className="px-4 py-2 rounded-lg border border-slate-200">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold">
              Recalculate &amp; Save
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL: PAY SALARY SLIP */}
      <ModalDialog
        open={Boolean(paySlipTarget)}
        onClose={() => setPaySlipTarget(null)}
        title={`Pay Salary — ${paySlipTarget?.employee?.name || ''}`}
        subtitle={`Net Payable: ₹${Number(paySlipTarget?.net_payable || 0).toLocaleString('en-IN')} · Auto-posts Payroll Accounting Voucher & recovers advance.`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!paySlipTarget) return;
            const ok = await handlePut(
              {
                action: 'pay_salary_slip',
                id: paySlipTarget.id,
                payment_mode: payMode,
                utr_ref: payRef,
              },
              `Paid ${paySlipTarget.slip_no} & posted payroll voucher!`
            );
            if (ok) setPaySlipTarget(null);
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Payment Mode</label>
            <select
              value={payMode}
              onChange={(e) => setPayMode(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            >
              <option value="bank_transfer">Bank Transfer (NEFT/IMPS)</option>
              <option value="upi">UPI Payout</option>
              <option value="cash">Cash Galla</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">UTR / Transaction Reference</label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Optional UTR or cash voucher ref"
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button type="button" onClick={() => setPaySlipTarget(null)} className="px-4 py-2 rounded-lg border border-slate-200">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold">
              Confirm &amp; Mark Paid
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL: PRINT SALARY SLIP */}
      <ModalDialog
        open={Boolean(printSlip)}
        onClose={() => setPrintSlip(null)}
        title={`TOLAND Payslip — ${printSlip?.slip_no || ''}`}
      >
        {printSlip && (
          <div className="space-y-3 text-xs">
            <div className="p-4 border border-[#CFE0D5] rounded-xl bg-[#F0F7F2]/40 space-y-2">
              <div className="flex justify-between border-b border-[#CFE0D5] pb-2">
                <div>
                  <p className="font-black text-[#14532D] text-sm">TOLAND APPAREL UNIT</p>
                  <p className="text-[11px] text-slate-500">Bihar Sharif, Nalanda · info@toland.co.in</p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold">{printSlip.salary_month}</p>
                  <p className="font-mono text-[11px] text-slate-500">{printSlip.slip_no}</p>
                </div>
              </div>
              <p>
                <strong>Employee:</strong> {printSlip.employee?.name} ({printSlip.employee?.emp_code}) ·{' '}
                {printSlip.employee?.designation}
              </p>
              <p>
                <strong>Attendance:</strong> Present {printSlip.present_days}d · Half {printSlip.half_days}d · Paid Leave{' '}
                {printSlip.paid_leave_days}d · OT {printSlip.overtime_hours} hrs
              </p>
              <div className="border-t border-[#CFE0D5] pt-2 space-y-1">
                <div className="flex justify-between"><span>Earned Base Salary:</span><span className="font-mono">₹{Number(printSlip.earned_base).toLocaleString('en-IN')}</span></div>
                <div className="flex justify-between"><span>Overtime Pay:</span><span className="font-mono">₹{Number(printSlip.overtime_pay).toLocaleString('en-IN')}</span></div>
                <div className="flex justify-between"><span>Commission &amp; Bonus:</span><span className="font-mono">₹{(Number(printSlip.commission_amount) + Number(printSlip.bonus_amount)).toLocaleString('en-IN')}</span></div>
                <div className="flex justify-between text-rose-600"><span>Advance &amp; Deductions:</span><span className="font-mono">-₹{(Number(printSlip.advance_deducted) + Number(printSlip.other_deductions)).toLocaleString('en-IN')}</span></div>
                <div className="flex justify-between border-t border-[#CFE0D5] pt-1.5 text-sm font-black text-[#14532D]">
                  <span>NET PAYABLE:</span>
                  <span className="font-mono">₹{Number(printSlip.net_payable).toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Slip</span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>

      {/* MODAL: FACTORY GATE KIOSK CHECK-IN */}
      <ModalDialog
        open={kioskModalOpen}
        onClose={() => setKioskModalOpen(false)}
        title="Supervisor Factory Gate Kiosk"
        subtitle="Capture live photo & check-in time for workers without individual phones/logins."
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Select Employee / Karigar</label>
              <select
                value={kioskEmpId}
                onChange={(e) => setKioskEmpId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.emp_code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Punch Type</label>
              <select
                value={kioskType}
                onChange={(e) => setKioskType(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              >
                <option value="check_in">Check-In (Arrival)</option>
                <option value="check_out">Check-Out (Departure)</option>
              </select>
            </div>
          </div>

          <LiveSelfieCapture
            kind="kiosk"
            defaultFacing="environment"
            allowCameraSwitch={true}
            gpsCoords={kioskGps}
            watermarkLabel="TOLAND Gate Kiosk"
            onCaptured={(path) => setKioskSelfiePath(path)}
            onReset={() => setKioskSelfiePath('')}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setKioskModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={kioskSubmitting || !kioskEmpId || !kioskSelfiePath}
              onClick={async () => {
                try {
                  setKioskSubmitting(true);
                  const res = await fetch('/api/admin/erp/employees', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      action: 'kiosk_punch',
                      employee_id: kioskEmpId,
                      punch_type: kioskType,
                      selfie_path: kioskSelfiePath,
                      gps_lat: kioskGps?.lat,
                      gps_lng: kioskGps?.lng,
                      gps_accuracy: kioskGps?.acc,
                    }),
                  });
                  const data = await res.json();
                  if (!res.ok) throw new Error(data.error || 'Kiosk check-in failed');
                  showAppToast('Kiosk attendance logged with live photo!', 'success');
                  setKioskModalOpen(false);
                  await refreshAll();
                } catch (err: any) {
                  showAppToast(err?.message || 'Error logging kiosk attendance', 'error');
                } finally {
                  setKioskSubmitting(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold disabled:opacity-50"
            >
              {kioskSubmitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>Save Gate Kiosk Punch</span>
            </button>
          </div>
        </div>
      </ModalDialog>

      {/* MODAL: FACTORY GEOFENCE SETTINGS */}
      <ModalDialog
        open={geofenceModalOpen}
        onClose={() => setGeofenceModalOpen(false)}
        title="Factory Gate Geofence Settings"
        subtitle="Define the factory center pin & allowed check-in radius in meters."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              setSavingGeo(true);
              const res = await fetch('/api/admin/erp/employees', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'save_hr_settings', ...geoForm }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Failed to save geofence');
              showAppToast('Factory Geofence settings updated!', 'success');
              setGeofenceModalOpen(false);
              await refreshAll();
            } catch (err: any) {
              showAppToast(err?.message || 'Geofence save error', 'error');
            } finally {
              setSavingGeo(false);
            }
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Unit Name</label>
            <input
              type="text"
              value={geoForm.factory_name}
              onChange={(e) => setGeoForm((p) => ({ ...p, factory_name: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Latitude</label>
              <input
                type="number"
                step="any"
                value={geoForm.factory_lat}
                onChange={(e) => setGeoForm((p) => ({ ...p, factory_lat: e.target.value }))}
                className="w-full px-2.5 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Longitude</label>
              <input
                type="number"
                step="any"
                value={geoForm.factory_lng}
                onChange={(e) => setGeoForm((p) => ({ ...p, factory_lng: e.target.value }))}
                className="w-full px-2.5 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Radius (m)</label>
              <input
                type="number"
                min="50"
                value={geoForm.geofence_radius_meters}
                onChange={(e) =>
                  setGeoForm((p) => ({ ...p, geofence_radius_meters: e.target.value }))
                }
                className="w-full px-2.5 py-2 rounded-lg border border-[#CFE0D5] font-mono"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!navigator.geolocation) return;
              navigator.geolocation.getCurrentPosition(
                (p) => {
                  setGeoForm((f) => ({
                    ...f,
                    factory_lat: String(Number(p.coords.latitude.toFixed(6))),
                    factory_lng: String(Number(p.coords.longitude.toFixed(6))),
                  }));
                  showAppToast('Current location filled as Factory Gate Pin!', 'success');
                },
                (err) => showAppToast(err.message || 'Location denied', 'error'),
                { enableHighAccuracy: true, timeout: 8000 }
              );
            }}
            className="w-full py-2 px-3 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 font-bold flex items-center justify-center gap-1.5"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Use My Current GPS as Factory Gate Pin</span>
          </button>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setGeofenceModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingGeo}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold"
            >
              {savingGeo ? 'Saving...' : 'Save Geofence'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODAL: ZOOM SELFIE LIGHTBOX */}
      <ModalDialog
        open={Boolean(zoomSelfieUrl)}
        onClose={() => setZoomSelfieUrl(null)}
        title="Verified Attendance Photo"
      >
        {zoomSelfieUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={zoomSelfieUrl}
            alt="Verified Attendance Selfie"
            className="w-full rounded-xl border border-[#CFE0D5] object-contain max-h-[70vh]"
          />
        )}
      </ModalDialog>

      <EmployeeListImportModal
        open={empImportOpen}
        onClose={() => setEmpImportOpen(false)}
        onImported={() => refreshAll()}
      />

      <EmployeeAttendanceCalendarModal
        employee={calendarEmp}
        initialMonth={attDate.slice(0, 7)}
        onClose={() => setCalendarEmp(null)}
        onAttendanceUpdated={() => refreshAll()}
      />

      {/* MODAL: BACK-DATE MULTI-DAY RANGE ATTENDANCE */}
      <ModalDialog
        open={backDateModalOpen}
        onClose={() => setBackDateModalOpen(false)}
        title="Mark Back-Date Attendance (Multi-Day Range)"
      >
        <form onSubmit={handleSaveBackDateRange} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">From Date</label>
              <input
                type="date"
                required
                max={todayIso}
                value={backDateForm.from_date}
                onChange={(e) =>
                  setBackDateForm((f) => ({ ...f, from_date: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-white font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">To Date</label>
              <input
                type="date"
                required
                max={todayIso}
                value={backDateForm.to_date}
                onChange={(e) =>
                  setBackDateForm((f) => ({ ...f, to_date: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-white font-semibold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Status</label>
              <select
                value={backDateForm.status}
                onChange={(e) => setBackDateForm((f) => ({ ...f, status: e.target.value }))}
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-white font-semibold"
              >
                <option value="present">Present</option>
                <option value="half_day">Half Day</option>
                <option value="paid_leave">Paid Leave</option>
                <option value="week_off">Week Off</option>
                <option value="absent">Absent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Overtime (Hrs / Day)
              </label>
              <input
                type="number"
                min="0"
                step="0.5"
                value={backDateForm.overtime_hours}
                onChange={(e) =>
                  setBackDateForm((f) => ({ ...f, overtime_hours: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-white font-semibold"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-700">
                Staff Members ({backDateForm.employee_ids.length} selected)
              </label>
              <div className="flex gap-2 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() =>
                    setBackDateForm((f) => ({
                      ...f,
                      employee_ids: activeEmployees.map((emp) => emp.id),
                    }))
                  }
                  className="text-[#14532D] hover:underline"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setBackDateForm((f) => ({ ...f, employee_ids: [] }))}
                  className="text-slate-500 hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>
            <div className="max-h-36 overflow-y-auto rounded-lg border border-[#CFE0D5] p-2 space-y-1 bg-[#F8FAFC]">
              {activeEmployees.map((emp) => {
                const checked = backDateForm.employee_ids.includes(emp.id);
                return (
                  <label
                    key={emp.id}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:bg-white px-1.5 py-1 rounded"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setBackDateForm((f) => ({
                          ...f,
                          employee_ids: e.target.checked
                            ? [...f.employee_ids, emp.id]
                            : f.employee_ids.filter((id) => id !== emp.id),
                        }));
                      }}
                    />
                    <span className="font-semibold">{emp.name}</span>
                    <span className="text-[11px] text-slate-400">({emp.department})</span>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={backDateForm.skip_sundays}
              onChange={(e) =>
                setBackDateForm((f) => ({ ...f, skip_sundays: e.target.checked }))
              }
            />
            <span>Skip Sundays automatically</span>
          </label>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Back-Date Reason / Note (Optional)
            </label>
            <input
              type="text"
              value={backDateForm.reason}
              onChange={(e) => setBackDateForm((f) => ({ ...f, reason: e.target.value }))}
              placeholder="e.g. Missed biometric punch / Register entry sync"
              className="w-full px-3 py-2 text-xs rounded-lg border border-[#CFE0D5] bg-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBackDateModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingBackDateRange}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 disabled:opacity-50"
            >
              {savingBackDateRange && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Back-Date Range</span>
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
