'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Loader2,
  CalendarDays,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

export const ATTENDANCE_STATUS_STYLE: Record<
  string,
  { label: string; short: string; cellBg: string; pillBg: string; dot: string }
> = {
  present: {
    label: 'Present',
    short: 'P',
    cellBg: 'bg-emerald-100 border-emerald-300 text-emerald-900',
    pillBg: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    dot: 'bg-emerald-500',
  },
  half_day: {
    label: 'Half Day',
    short: 'HD',
    cellBg: 'bg-amber-100 border-amber-300 text-amber-900',
    pillBg: 'bg-amber-100 text-amber-800 border-amber-300',
    dot: 'bg-amber-500',
  },
  paid_leave: {
    label: 'Paid Leave',
    short: 'PL',
    cellBg: 'bg-blue-100 border-blue-300 text-blue-900',
    pillBg: 'bg-blue-100 text-blue-800 border-blue-300',
    dot: 'bg-blue-500',
  },
  week_off: {
    label: 'Week Off',
    short: 'WO',
    cellBg: 'bg-slate-200 border-slate-300 text-slate-800',
    pillBg: 'bg-slate-100 text-slate-700 border-slate-300',
    dot: 'bg-slate-500',
  },
  absent: {
    label: 'Absent',
    short: 'A',
    cellBg: 'bg-rose-100 border-rose-300 text-rose-900',
    pillBg: 'bg-rose-100 text-rose-800 border-rose-300',
    dot: 'bg-rose-500',
  },
};

export function EmployeeAttendanceCalendarModal({
  employee,
  initialMonth,
  onClose,
  onAttendanceUpdated,
}: {
  employee: any | null;
  initialMonth?: string;
  onClose: () => void;
  onAttendanceUpdated?: () => void;
}) {
  const [month, setMonth] = useState(
    initialMonth || new Date().toISOString().slice(0, 7)
  );
  const [loading, setLoading] = useState(false);
  const [records, setRecords] = useState<any[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState('present');
  const [editOt, setEditOt] = useState('0');
  const [editNotes, setEditNotes] = useState('');
  const [savingDay, setSavingDay] = useState(false);

  const loadMonthData = async (empId: string, mStr: string) => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/admin/erp/employees?month=${encodeURIComponent(mStr)}&employee_id=${encodeURIComponent(empId)}`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load attendance');
      setRecords(Array.isArray(data.attendance) ? data.attendance : []);
    } catch (err: any) {
      showAppToast(err?.message || 'Error loading calendar', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!employee?.id) return;
    setSelectedDate(null);
    loadMonthData(employee.id, month);
  }, [employee?.id, month]);

  const calendarMeta = useMemo(() => {
    const [y, m] = month.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    // Monday = 0 ... Sunday = 6
    const firstDayJs = new Date(y, m - 1, 1).getDay();
    const leadingBlanks = (firstDayJs + 6) % 7;

    const byDate = new Map<string, any>();
    for (const r of records) {
      if (r?.date) byDate.set(String(r.date).slice(0, 10), r);
    }

    let present = 0;
    let halfDay = 0;
    let paidLeave = 0;
    let weekOff = 0;
    let absent = 0;
    let otHours = 0;

    for (const r of Array.from(byDate.values())) {
      otHours += Number(r.overtime_hours || 0);
      if (r.status === 'present') present++;
      else if (r.status === 'half_day') halfDay++;
      else if (r.status === 'paid_leave') paidLeave++;
      else if (r.status === 'week_off') weekOff++;
      else if (r.status === 'absent') absent++;
    }

    const markedDays = present + halfDay + paidLeave + absent;
    const paidEquiv = present + halfDay * 0.5 + paidLeave;
    const pct = markedDays > 0 ? Math.round((paidEquiv / markedDays) * 100) : 0;

    return {
      daysInMonth,
      leadingBlanks,
      byDate,
      present,
      halfDay,
      paidLeave,
      weekOff,
      absent,
      otHours: Math.round(otHours * 10) / 10,
      pct,
    };
  }, [month, records]);

  if (!employee) return null;

  const shiftMonth = (delta: number) => {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleSelectDay = (dateStr: string) => {
    const existing = calendarMeta.byDate.get(dateStr);
    setSelectedDate(dateStr);
    setEditStatus(existing?.status || 'present');
    setEditOt(String(existing?.overtime_hours ?? 0));
    setEditNotes(existing?.notes || '');
  };

  const handleSaveDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) return;
    setSavingDay(true);
    try {
      const res = await fetch('/api/admin/erp/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'mark_attendance',
          employee_id: employee.id,
          date: selectedDate,
          status: editStatus,
          overtime_hours: Number(editOt || 0),
          notes: editNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update day attendance');
      showAppToast(`Saved ${selectedDate} (${editStatus.replace('_', ' ')})`, 'success');
      await loadMonthData(employee.id, month);
      onAttendanceUpdated?.();
    } catch (err: any) {
      showAppToast(err?.message || 'Save failed', 'error');
    } finally {
      setSavingDay(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-3xl shadow-2xl border border-[#CFE0D5] overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#CFE0D5] bg-[#F0F7F2]/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#14532D] text-white flex items-center justify-center">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-slate-900">
                {employee.name}{' '}
                <span className="font-mono text-xs text-[#14532D] bg-white px-2 py-0.5 rounded border border-[#CFE0D5] ml-1">
                  {employee.emp_code}
                </span>
              </h2>
              <p className="text-xs text-slate-600">
                {employee.designation} · {String(employee.department || '').replace('_', ' ')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-1.5 rounded-lg border border-[#CFE0D5] bg-white hover:bg-slate-50"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="px-2.5 py-1 text-xs font-bold rounded-lg border border-[#CFE0D5] bg-white"
            />
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-1.5 rounded-lg border border-[#CFE0D5] bg-white hover:bg-slate-50"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Monthly Summary KPIs */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="text-[10px] font-bold uppercase text-emerald-700 block">Present</span>
              <span className="text-lg font-black text-emerald-900">{calendarMeta.present}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
              <span className="text-[10px] font-bold uppercase text-amber-700 block">Half Day</span>
              <span className="text-lg font-black text-amber-900">{calendarMeta.halfDay}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-blue-50 border border-blue-200">
              <span className="text-[10px] font-bold uppercase text-blue-700 block">Paid Leave</span>
              <span className="text-lg font-black text-blue-900">{calendarMeta.paidLeave}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-100 border border-slate-200">
              <span className="text-[10px] font-bold uppercase text-slate-600 block">Week Off</span>
              <span className="text-lg font-black text-slate-800">{calendarMeta.weekOff}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
              <span className="text-[10px] font-bold uppercase text-rose-700 block">Absent</span>
              <span className="text-lg font-black text-rose-900">{calendarMeta.absent}</span>
            </div>
            <div className="p-2.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5]">
              <span className="text-[10px] font-bold uppercase text-[#14532D] block">OT / Score</span>
              <span className="text-sm font-black text-[#14532D]">
                {calendarMeta.otHours}h · {calendarMeta.pct}%
              </span>
            </div>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              {Object.entries(ATTENDANCE_STATUS_STYLE).map(([k, st]) => (
                <span key={k} className="inline-flex items-center gap-1 font-semibold text-slate-700">
                  <span className={`w-2.5 h-2.5 rounded-full ${st.dot}`} />
                  {st.label} ({st.short})
                </span>
              ))}
            </div>
            <span className="text-slate-500">Click any date to mark or edit attendance</span>
          </div>

          {/* Calendar Grid */}
          {loading ? (
            <div className="py-12 flex items-center justify-center text-xs text-slate-500 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading monthly calendar...
            </div>
          ) : (
            <div className="border border-[#CFE0D5] rounded-2xl p-3 bg-slate-50/40">
              <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold uppercase text-slate-500 mb-2">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: calendarMeta.leadingBlanks }).map((_, i) => (
                  <div key={`blank-${i}`} className="h-14 rounded-xl bg-transparent" />
                ))}
                {Array.from({ length: calendarMeta.daysInMonth }).map((_, idx) => {
                  const day = idx + 1;
                  const dateStr = `${month}-${String(day).padStart(2, '0')}`;
                  const rec = calendarMeta.byDate.get(dateStr);
                  const st = rec ? ATTENDANCE_STATUS_STYLE[rec.status] : null;
                  const isSel = selectedDate === dateStr;
                  return (
                    <button
                      key={dateStr}
                      type="button"
                      onClick={() => handleSelectDay(dateStr)}
                      className={`h-14 rounded-xl border p-1.5 flex flex-col items-center justify-between transition text-left ${
                        st
                          ? st.cellBg
                          : 'bg-white border-slate-200 text-slate-500 hover:border-[#14532D]'
                      } ${isSel ? 'ring-2 ring-[#14532D] scale-[1.02]' : ''}`}
                    >
                      <div className="w-full flex items-center justify-between text-[11px] font-bold">
                        <span>{day}</span>
                        {Number(rec?.overtime_hours || 0) > 0 && (
                          <span className="text-[9px] font-mono bg-white/80 px-1 rounded">
                            +{rec.overtime_hours}h
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-black tracking-wide">
                        {st ? st.short : '—'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Inline Day Editor */}
          {selectedDate && (
            <form
              onSubmit={handleSaveDay}
              className="p-4 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] flex flex-wrap items-end gap-3 text-xs"
            >
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Selected Date</span>
                <span className="font-mono font-black text-sm text-[#14532D]">{selectedDate}</span>
              </div>
              <div>
                <label className="block font-bold mb-1">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-semibold"
                >
                  <option value="present">Present (Full)</option>
                  <option value="half_day">Half Day (0.5)</option>
                  <option value="paid_leave">Paid Leave</option>
                  <option value="week_off">Week Off</option>
                  <option value="absent">Absent</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">OT (Hrs)</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={editOt}
                  onChange={(e) => setEditOt(e.target.value)}
                  className="w-20 px-2 py-1.5 rounded-lg border border-[#CFE0D5] bg-white font-mono"
                />
              </div>
              <div className="flex-1 min-w-[140px]">
                <label className="block font-bold mb-1">Notes</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Optional remark..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#CFE0D5] bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={savingDay}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold hover:bg-[#14532D]/90 disabled:opacity-50"
              >
                {savingDay ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                <span>Update Day</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
