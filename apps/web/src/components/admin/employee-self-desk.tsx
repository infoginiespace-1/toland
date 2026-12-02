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
  Camera,
  ShieldCheck,
} from 'lucide-react';
import { ModalDialog } from '@/components/ui/modal-dialog';
import { LiveSelfieCapture } from '@/components/ui/live-selfie-capture';
import { showAppToast } from '@/components/ui/toast-confirm-provider';
import { haversineDistanceMeters } from '@/lib/geofence';

export function EmployeeSelfDesk() {
  const [loading, setLoading] = useState(true);
  const [employee, setEmployee] = useState<any>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [todayAtt, setTodayAtt] = useState<any>(null);
  const [myLeaves, setMyLeaves] = useState<any[]>([]);
  const [mySlips, setMySlips] = useState<any[]>([]);
  const [advanceBal, setAdvanceBal] = useState(0);
  const [hrSettings, setHrSettings] = useState<any>(null);

  const [punchModalAction, setPunchModalAction] = useState<'punch_in' | 'punch_out' | null>(null);
  const [selfiePath, setSelfiePath] = useState('');
  const [gpsState, setGpsState] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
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
        setIsSuperAdmin(Boolean(data.isSuperAdmin));
        setTodayAtt(data.todayAttendance || null);
        setMyLeaves(data.myLeaves || []);
        setMySlips(data.mySlips || []);
        setAdvanceBal(Number(data.advanceBalance || 0));
        setHrSettings(data.hrSettings || null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSelf();
  }, [fetchSelf]);

  const acquireGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Location unavailable in this browser.');
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsState({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          acc: Math.round(pos.coords.accuracy),
        });
        setGpsLoading(false);
      },
      (err) => {
        setGpsError(err.message || 'Location permission denied.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  if (loading || !employee) return null;

  const attendanceMode = employee.attendance_mode || 'standard';
  const strictlyNeedsSelfieGps =
    !isSuperAdmin &&
    (attendanceMode === 'gps_selfie_required' || attendanceMode === 'geofence_required');

  const openPunchModal = (action: 'punch_in' | 'punch_out') => {
    setSelfiePath('');
    setPunchModalAction(action);
    acquireGps();
  };

  const handleConfirmPunch = async () => {
    if (!punchModalAction) return;
    if (strictlyNeedsSelfieGps && punchModalAction === 'punch_in') {
      if (!selfiePath) {
        showAppToast('Please capture your live camera selfie first.', 'error');
        return;
      }
      if (!gpsState) {
        showAppToast('Please allow GPS location lock first.', 'error');
        return;
      }
    }

    try {
      setPunching(true);
      const res = await fetch('/api/admin/erp/employees/self', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: punchModalAction,
          gps_lat: gpsState?.lat,
          gps_lng: gpsState?.lng,
          gps_accuracy: gpsState?.acc,
          selfie_path: selfiePath || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to punch attendance');
      showAppToast(
        punchModalAction === 'punch_in' ? 'Checked In with verification!' : 'Checked Out cleanly!',
        'success'
      );
      setPunchModalAction(null);
      await fetchSelf();
    } catch (err: any) {
      showAppToast(err?.message || 'Error punching attendance', 'error');
    } finally {
      setPunching(false);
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

  const distanceToFactory =
    gpsState && hrSettings?.factory_lat && hrSettings?.factory_lng
      ? haversineDistanceMeters(
          hrSettings.factory_lat,
          hrSettings.factory_lng,
          gpsState.lat,
          gpsState.lng
        )
      : null;

  const pendingLeavesCount = myLeaves.filter((l) => l.status === 'pending').length;

  return (
    <div className="bg-white rounded-2xl border border-[#CFE0D5] p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div className="flex items-start sm:items-center gap-3">
        {todayAtt?.check_in_selfie_path ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/admin/erp/employees/selfie?path=${encodeURIComponent(todayAtt.check_in_selfie_path)}`}
            alt="Today Check-in Selfie"
            className="w-11 h-11 rounded-xl object-cover border border-[#CFE0D5] shrink-0"
          />
        ) : (
          <div className="w-10 h-10 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-[#14532D] flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
        )}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold bg-[#E3EFE7] text-[#14532D] px-2 py-0.5 rounded">
              {employee.emp_code}
            </span>
            <span className="text-xs font-bold text-slate-900">{employee.designation}</span>
            {strictlyNeedsSelfieGps && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                <Camera className="w-3 h-3" />
                <span>Selfie + GPS Policy</span>
              </span>
            )}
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
            onClick={() => openPunchModal('punch_in')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#14532D]/90 transition"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Punch In Now</span>
          </button>
        ) : !todayAtt?.check_out_at ? (
          <button
            type="button"
            onClick={() => openPunchModal('punch_out')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition"
          >
            <Clock className="w-3.5 h-3.5" />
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

      {/* LIVE SELFIE + GPS CHECK-IN / CHECK-OUT MODAL */}
      <ModalDialog
        open={Boolean(punchModalAction)}
        onClose={() => setPunchModalAction(null)}
        title={
          punchModalAction === 'punch_in'
            ? 'Live Check-In Verification'
            : 'Shift Check-Out Verification'
        }
        subtitle={`${employee.name} (${employee.emp_code}) · ${
          strictlyNeedsSelfieGps
            ? 'Live Selfie + GPS verification active'
            : 'Optional selfie & GPS location stamp'
        }`}
      >
        <div className="space-y-3 text-xs">
          <div className="p-3 rounded-xl border border-[#CFE0D5] bg-[#F0F7F2]/60 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-slate-900 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5 text-[#14532D]" />
                <span>
                  {gpsLoading
                    ? 'Acquiring high-accuracy GPS...'
                    : gpsState
                    ? `GPS Locked (${gpsState.lat}, ${gpsState.lng} · ±${gpsState.acc}m)`
                    : gpsError || 'Location pending'}
                </span>
              </p>
              {distanceToFactory !== null && (
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {employee.department === 'sales_field'
                    ? `Field Duty Beat (${distanceToFactory}m from factory)`
                    : distanceToFactory <= (hrSettings?.geofence_radius_meters || 300)
                    ? `Inside ${hrSettings?.factory_name || 'Factory'} (${distanceToFactory}m)`
                    : `Outside Factory Gate (${distanceToFactory}m away · limit ${
                        hrSettings?.geofence_radius_meters || 300
                      }m)`}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={acquireGps}
              disabled={gpsLoading}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#CFE0D5] font-bold text-[#14532D] shrink-0"
            >
              {gpsLoading ? 'Locking...' : 'Refresh GPS'}
            </button>
          </div>

          <LiveSelfieCapture
            kind={punchModalAction === 'punch_out' ? 'check_out' : 'check_in'}
            defaultFacing="user"
            gpsCoords={gpsState}
            watermarkLabel={employee.emp_code}
            onCaptured={(path) => setSelfiePath(path)}
            onReset={() => setSelfiePath('')}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-[#CFE0D5]">
            <button
              type="button"
              onClick={() => setPunchModalAction(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={
                punching ||
                (strictlyNeedsSelfieGps &&
                  punchModalAction === 'punch_in' &&
                  (!selfiePath || !gpsState))
              }
              onClick={handleConfirmPunch}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold disabled:opacity-50"
            >
              {punching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              <span>
                {punchModalAction === 'punch_in' ? 'Confirm Check-In' : 'Confirm Check-Out'}
              </span>
            </button>
          </div>
        </div>
      </ModalDialog>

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
