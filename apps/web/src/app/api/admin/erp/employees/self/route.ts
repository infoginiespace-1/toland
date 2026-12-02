import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isPrimarySuperAdmin, isTeamRole, resolveUserRole } from '@/lib/rbac';
import { computeAdvanceBalance, round2 } from '@/lib/payroll-calc';
import { evaluateAttendanceGeofence } from '@/lib/geofence';

export const dynamic = 'force-dynamic';

async function resolveTeamSelfContext() {
  const supabase = createClient() as any;
  const adminDb = createAdminClient() as any;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false as const, status: 401 as const };

  const { data: prof } = await supabase
    .from('profiles')
    .select('id, name, phone, role, permissions')
    .eq('id', user.id)
    .maybeSingle();

  const effectiveAuth = {
    email: user.email,
    phone: user.phone,
    app_metadata: {
      ...(user.app_metadata || {}),
      ...(prof?.role ? { role: prof.role } : {}),
    },
    user_metadata: user.user_metadata,
  };

  const isSuper = isPrimarySuperAdmin(user);
  const role = resolveUserRole(effectiveAuth);
  if (!isSuper && !isTeamRole(role)) {
    return { ok: false as const, status: 403 as const };
  }

  let { data: emp } = await adminDb
    .from('erp_employees')
    .select('*')
    .eq('profile_id', user.id)
    .maybeSingle();

  if (!emp) {
    const rawPhone = prof?.phone || user.phone || user.user_metadata?.phone || '';
    const digits = String(rawPhone).replace(/\D/g, '').slice(-10);
    if (digits.length === 10) {
      const { data: candidates } = await adminDb.from('erp_employees').select('*');
      emp = (candidates || []).find(
        (c: any) => String(c.phone || '').replace(/\D/g, '').slice(-10) === digits
      );
      if (emp?.id && !emp.profile_id) {
        await adminDb.from('erp_employees').update({ profile_id: user.id }).eq('id', emp.id);
      }
    }
  }

  return { ok: true as const, user, isSuper, adminDb, employee: emp || null };
}

export async function GET() {
  try {
    const ctx = await resolveTeamSelfContext();
    if (!ctx.ok) {
      return NextResponse.json(
        { error: ctx.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: ctx.status }
      );
    }

    if (!ctx.employee) {
      return NextResponse.json({ success: true, employee: null });
    }

    const today = new Date().toISOString().split('T')[0];
    const [todayAttRes, leavesRes, slipsRes, advRes, hrSettingsRes] = await Promise.all([
      ctx.adminDb
        .from('erp_employee_attendance')
        .select('*')
        .eq('employee_id', ctx.employee.id)
        .eq('date', today)
        .maybeSingle(),
      ctx.adminDb
        .from('erp_leave_requests')
        .select('*')
        .eq('employee_id', ctx.employee.id)
        .order('created_at', { ascending: false })
        .limit(10),
      ctx.adminDb
        .from('erp_salary_slips')
        .select('*')
        .eq('employee_id', ctx.employee.id)
        .order('salary_month', { ascending: false })
        .limit(6),
      ctx.adminDb
        .from('erp_employee_advances')
        .select('entry_type, amount')
        .eq('employee_id', ctx.employee.id),
      ctx.adminDb.from('erp_hr_settings').select('*').eq('id', 'default').maybeSingle(),
    ]);

    return NextResponse.json({
      success: true,
      isSuperAdmin: ctx.isSuper,
      employee: ctx.employee,
      todayAttendance: todayAttRes.data || null,
      myLeaves: leavesRes.data || [],
      mySlips: slipsRes.data || [],
      advanceBalance: computeAdvanceBalance(advRes.data || []),
      hrSettings: hrSettingsRes.data || {
        factory_name: 'TOLAND Nalanda Apparel Unit',
        factory_lat: 25.1982,
        factory_lng: 85.5236,
        geofence_radius_meters: 300,
      },
    });
  } catch (err: any) {
    console.error('[Employee Self GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolveTeamSelfContext();
    if (!ctx.ok) {
      return NextResponse.json(
        { error: ctx.status === 401 ? 'Unauthorized' : 'Forbidden' },
        { status: ctx.status }
      );
    }

    if (!ctx.employee) {
      return NextResponse.json(
        { error: 'Your user profile is not linked to an Employee Directory record yet. Ask Super Admin.' },
        { status: 404 }
      );
    }

    const body = await request.json();
    const { action } = body;
    const today = new Date().toISOString().split('T')[0];
    const nowIso = new Date().toISOString();

    if (action === 'punch_in' || action === 'punch_out') {
      const { gps_lat, gps_lng, gps_accuracy, selfie_path, notes } = body;
      const mode = ctx.employee.attendance_mode || 'standard';
      const requiresPhotoAndGps =
        !ctx.isSuper && (mode === 'gps_selfie_required' || mode === 'geofence_required');

      const hasGps =
        gps_lat !== undefined &&
        gps_lat !== null &&
        gps_lng !== undefined &&
        gps_lng !== null &&
        Number.isFinite(Number(gps_lat)) &&
        Number.isFinite(Number(gps_lng));

      if (requiresPhotoAndGps && action === 'punch_in') {
        if (!selfie_path || !String(selfie_path).startsWith('selfies/')) {
          return NextResponse.json(
            { error: 'Live camera selfie is required before Check-In.' },
            { status: 400 }
          );
        }
        if (!hasGps) {
          return NextResponse.json(
            { error: 'Live GPS location is required for Check-In. Please enable Location access.' },
            { status: 400 }
          );
        }
      }

      const { data: hrSettings } = await ctx.adminDb
        .from('erp_hr_settings')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();

      const geofence = evaluateAttendanceGeofence({
        department: ctx.employee.department,
        factoryLat: hrSettings?.factory_lat,
        factoryLng: hrSettings?.factory_lng,
        radiusMeters: hrSettings?.geofence_radius_meters || 300,
        gpsLat: hasGps ? Number(gps_lat) : null,
        gpsLng: hasGps ? Number(gps_lng) : null,
      });

      if (
        !ctx.isSuper &&
        mode === 'geofence_required' &&
        geofence.geofenceStatus === 'outside_factory'
      ) {
        return NextResponse.json(
          {
            error: `Outside Factory Geofence: You are ${geofence.distanceMeters}m away from ${
              hrSettings?.factory_name || 'factory gate'
            } (max ${hrSettings?.geofence_radius_meters || 300}m allowed).`,
          },
          { status: 400 }
        );
      }

      if (action === 'punch_in') {
        const { data: att, error } = await ctx.adminDb
          .from('erp_employee_attendance')
          .upsert(
            {
              employee_id: ctx.employee.id,
              date: today,
              status: 'present',
              check_in_at: nowIso,
              check_in_selfie_path: selfie_path ? String(selfie_path) : null,
              gps_lat: hasGps ? Number(gps_lat) : null,
              gps_lng: hasGps ? Number(gps_lng) : null,
              gps_accuracy: gps_accuracy ? Number(gps_accuracy) : null,
              distance_meters: geofence.distanceMeters,
              geofence_status: geofence.geofenceStatus,
              source: 'self_punch',
              notes: notes || null,
              updated_at: nowIso,
            },
            { onConflict: 'employee_id, date' }
          )
          .select('*')
          .single();

        if (error) throw error;
        return NextResponse.json({ success: true, attendance: att });
      }

      // punch_out
      const { data: existing } = await ctx.adminDb
        .from('erp_employee_attendance')
        .select('*')
        .eq('employee_id', ctx.employee.id)
        .eq('date', today)
        .maybeSingle();

      let otHours = Number(existing?.overtime_hours || 0);
      if (existing?.check_in_at) {
        const diffHrs = (Date.now() - new Date(existing.check_in_at).getTime()) / 3600000;
        if (diffHrs > 9) otHours = round2(diffHrs - 9);
      }

      const { data: att, error } = await ctx.adminDb
        .from('erp_employee_attendance')
        .upsert(
          {
            employee_id: ctx.employee.id,
            date: today,
            status: existing?.status || 'present',
            check_in_at: existing?.check_in_at || nowIso,
            check_out_at: nowIso,
            check_out_selfie_path: selfie_path ? String(selfie_path) : existing?.check_out_selfie_path || null,
            gps_lat: hasGps ? Number(gps_lat) : existing?.gps_lat ?? null,
            gps_lng: hasGps ? Number(gps_lng) : existing?.gps_lng ?? null,
            gps_accuracy: gps_accuracy ? Number(gps_accuracy) : existing?.gps_accuracy ?? null,
            distance_meters:
              geofence.distanceMeters !== null
                ? geofence.distanceMeters
                : existing?.distance_meters ?? null,
            geofence_status:
              geofence.geofenceStatus !== 'no_gps'
                ? geofence.geofenceStatus
                : existing?.geofence_status || 'no_gps',
            overtime_hours: otHours,
            source: 'self_punch',
            updated_at: nowIso,
          },
          { onConflict: 'employee_id, date' }
        )
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, attendance: att });
    }

    if (action === 'apply_leave') {
      const { leave_type = 'casual', start_date, end_date, reason } = body;
      if (!start_date || !end_date || !reason) {
        return NextResponse.json(
          { error: 'Start date, end date, and reason are required.' },
          { status: 400 }
        );
      }

      const sMs = new Date(`${start_date}T00:00:00Z`).getTime();
      const eMs = new Date(`${end_date}T00:00:00Z`).getTime();
      if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs < sMs) {
        return NextResponse.json({ error: 'Invalid leave date range.' }, { status: 400 });
      }
      const totalDays = Math.max(1, Math.round((eMs - sMs) / 86400000) + 1);

      const yr = new Date().getFullYear();
      const reqNo = `TLD-LV-${yr}-${String(Date.now()).slice(-4)}${Math.floor(10 + Math.random() * 89)}`;

      const { data: leave, error } = await ctx.adminDb
        .from('erp_leave_requests')
        .insert({
          request_no: reqNo,
          employee_id: ctx.employee.id,
          leave_type,
          start_date,
          end_date,
          total_days: totalDays,
          reason: String(reason).trim(),
          status: 'pending',
        })
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, leave });
    }

    return NextResponse.json({ error: 'Invalid self-service action' }, { status: 400 });
  } catch (err: any) {
    console.error('[Employee Self POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
