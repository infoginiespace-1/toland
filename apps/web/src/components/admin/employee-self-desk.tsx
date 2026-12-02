'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  CheckCircle2,
  CalendarPlus,
  IndianRupee,
  Navigation,
  Loader2,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

export function EmployeeSelfDesk() {
  const [loading, setLoading] = useState(true);
  const [employee, setEmployee] = useState<any>(null);
  const [todayAtt, setTodayAtt] = useState<any>(null);
  const [myLeaves, setMyLeaves] = useState<any[]>([]);
  const [mySlips, setMySlips] = useState<any[]>([]);
  const [advanceBal, setAdvanceBal] = useState(0);
  const [punching, setPunching] = useState(false);

  const [leaveOpen, setLeaveOpen] = useState(false);
  const [slipsOpen, setSlipsOpen] = useState(false);
  const [leaveType, setLeaveType] = useState('casual');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [reason, setReason] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);

  const fetchSelf = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/erp/employees/self', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setEmployee(data.employee || null);
        setTodayAtt(data.todayAttendance || null);
        setMyLeaves(data.myLeaves || []);
        setMySlips(data.mySlips || []);
        setAdvanceBal(Number(data.advanceBalance || 0));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSelf();
  }, [fetchSelf]);

  if (loading || !employee) return null;

  const handlePunch = async (action: 'punch_in' | 'punch_out') => {
    setPunching(true);
    const sendPunch = async (lat?: number, lng?: number) => {
      try {
        const res = await fetch('/api/admin/erp/employees/self', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, gps_lat: lat, gps_lng: lng }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to punch attendance');
        showAppToast(
          action === 'punch_in' ? 'Checked In for today!' : 'Checked Out cleanly!',
          'success'
        );
        await fetchSelf();
      } catch (err: any) {
        showAppToast(err?.message || 'Error punching attendance', 'error');
      } finally {
        setPunching(false);
      }
    };

    if (action === 'punch_in' && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendPunch(pos.coords.latitude, pos.coords.longitude),
        () => sendPunch(),
        { timeout: 3500 }
      );
    } else {
      await sendPunch();
    }
  };

  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmittingLeave(true);
      const res = await fetch('/api/admin/erp/employees/self', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply_leave',
          leave_type: leaveType,
          start_date: startDate,
          end_date: endDate,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit leave');
      showAppToast('Leave request submitted for Admin review!', 'success');
      setLeaveOpen(false);
      setReason('');
      await fetchSelf();
    } catch (err: any) {
      showAppToast(err?.message || 'Leave submission error', 'error');
    } finally {
      setSubmittingLeave(false);
    }
  };

  const pendingLeavesCount = myLeaves.filter((l) => l.status === 'pending').length;

  return (
    <div className="bg-white rounded-2xl border border-[#CFE0D5] p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="flex items-start sm:items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-[#14532D] flex items-center justify-center shrink-0">
          <UserCheck className="w-5 h-5" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold bg-[#E3EFE7] text-[#14532D] px-2 py-0.5 rounded">
              {employee.emp_code}
            </span>
            <span className="text-xs font-bold text-slate-900">{employee.designation}</span>
            <span className="text-[11px] text-slate-500">· {employee.shift_name}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-1">
            {todayAtt?.check_in_at ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                In:{' '}
                {new Date(todayAtt.check_in_at).toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {todayAtt.check_out_at
                  ? ` · Out: ${new Date(todayAtt.check_out_at).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : ' (On Duty)'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                <Clock className="w-3.5 h-3.5" />
                Not punched in today
              </span>
            )}
            <span>•</span>
            <span className="inline-flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5 text-slate-400" />
              Advance Due: <strong className="font-mono">₹{advanceBal.toLocaleString('en-IN')}</strong>
            </span>
            {pendingLeavesCount > 0 && (
              <>
                <span>•</span>
                <span className="text-amber-700 font-semibold">
                  {pendingLeavesCount} Leave Pending
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!todayAtt?.check_in_at ? (
          <button
            type="button"
            disabled={punching}
            onClick={() => handlePunch('punch_in')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition disabled:opacity-50"
          >
            {punching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
            <span>Punch In Now</span>
          </button>
        ) : !todayAtt?.check_out_at ? (
          <button
            type="button"
            disabled={punching}
            onClick={() => handlePunch('punch_out')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition disabled:opacity-50"
          >
            {punching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clock className="w-3.5 h-3.5" />}
            <span>Punch Out</span>
          </button>
        ) : (
          <span className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            Shift Done
          </span>
        )}

        <button
          type="button"
          onClick={() => setLeaveOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#CFE0D5] text-xs font-bold text-[#14532D] hover:bg-[#F0F7F2] transition"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
          <span>Apply Leave</span>
        </button>

        <button
          type="button"
          onClick={() => setSlipsOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-[#CFE0D5] text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
        >
          <IndianRupee className="w-3.5 h-3.5" />
          <span>My Payslips ({mySlips.length})</span>
        </button>
      </div>

      {/* APPLY LEAVE MODAL */}
      <ModalDialog
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title="Apply for Chhutti / Leave"
        subtitle="Sent directly to Admin / HR for instant approval."
      >
        <form onSubmit={handleApplyLeave} className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Leave Type</label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            >
              <option value="casual">Casual Leave</option>
              <option value="sick">Sick / Medical Leave</option>
              <option value="earned">Earned Leave</option>
              <option value="emergency">Emergency Leave</option>
              <option value="unpaid">Leave Without Pay</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">From Date *</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">To Date *</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Reason *</label>
            <textarea
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Family function in hometown"
              className="w-full px-3 py-2 rounded-lg border border-[#CFE0D5]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setLeaveOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingLeave}
              className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold"
            >
              {submittingLeave ? 'Submitting...' : 'Submit Leave'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MY PAYSLIPS & LEAVES MODAL */}
      <ModalDialog
        open={slipsOpen}
        onClose={() => setSlipsOpen(false)}
        title={`My Payslips & Leave Status — ${employee.name}`}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          <div>
            <h4 className="font-bold text-slate-900 mb-2">Recent Salary Slips</h4>
            {mySlips.length === 0 ? (
              <p className="text-slate-500 p-3 bg-slate-50 rounded-lg">No monthly salary slips generated yet.</p>
            ) : (
              <div className="space-y-2">
                {mySlips.map((s) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/50 flex items-center justify-between"
                  >
                    <div>
                      <span className="font-mono font-bold text-[#14532D]">{s.salary_month}</span>
                      <span className="text-[11px] text-slate-500 ml-2">({s.slip_no})</span>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        Present: {s.present_days}d · OT: {s.overtime_hours}h · Adv Ded: ₹{Number(s.advance_deducted || 0)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono font-black text-slate-900 text-sm">
                        ₹{Number(s.net_payable || 0).toLocaleString('en-IN')}
                      </p>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          s.payment_status === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {s.payment_status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h4 className="font-bold text-slate-900 mb-2">My Leave Requests</h4>
            {myLeaves.length === 0 ? (
              <p className="text-slate-500 p-3 bg-slate-50 rounded-lg">No leave applications submitted.</p>
            ) : (
              <div className="space-y-1.5">
                {myLeaves.slice(0, 5).map((l) => (
                  <div
                    key={l.id}
                    className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between"
                  >
                    <div>
                      <span className="font-bold text-slate-800 capitalize">{l.leave_type}</span>{' '}
                      <span className="text-slate-500">
                        ({l.start_date} to {l.end_date} · {l.total_days}d)
                      </span>
                    </div>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        l.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : l.status === 'rejected'
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {l.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
