import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { triggerBridgeEndpoint, verifyApiPermission } from '@/lib/admin-auth';
import { postAccountingVoucher } from '@/lib/accounting';
import {
  calculateMonthlySalarySlip,
  computeAdvanceBalance,
  getDaysInMonth,
  round2,
} from '@/lib/payroll-calc';
import { evaluateAttendanceGeofence, getDefaultAttendanceMode } from '@/lib/geofence';

export const dynamic = 'force-dynamic';

function makeDocNo(prefix: string): string {
  const yr = new Date().getFullYear();
  const tail = String(Date.now()).slice(-4) + String(Math.floor(10 + Math.random() * 89));
  return `TLD-${prefix}-${yr}-${tail}`;
}

const KARIGAR_DEPTS = new Set([
  'cutting',
  'stitching',
  'washing',
  'embroidery',
  'finishing',
  'packing',
]);

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month') || new Date().toISOString().slice(0, 7);
    const attDateParam = searchParams.get('att_date');
    const employeeIdParam = searchParams.get('employee_id');

    let attQuery = supabase
      .from('erp_employee_attendance')
      .select('*, employee:erp_employees(id, emp_code, name, department, designation)')
      .order('date', { ascending: false });

    if (employeeIdParam) {
      attQuery = attQuery.eq('employee_id', employeeIdParam);
    }
    if (attDateParam && /^\d{4}-\d{2}-\d{2}$/.test(attDateParam)) {
      attQuery = attQuery.eq('date', attDateParam).limit(500);
    } else if (searchParams.get('month') && /^\d{4}-\d{2}$/.test(month)) {
      const [y, m] = month.split('-').map(Number);
      const lastDay = new Date(y, m, 0).getDate();
      attQuery = attQuery
        .gte('date', `${month}-01`)
        .lte('date', `${month}-${String(lastDay).padStart(2, '0')}`)
        .limit(1500);
    } else {
      attQuery = attQuery.limit(2000);
    }

    const [
      employeesRes,
      attendanceRes,
      leavesRes,
      advancesRes,
      slipsRes,
      profilesRes,
      hrSettingsRes,
    ] = await Promise.all([
      supabase.from('erp_employees').select('*').order('name', { ascending: true }),
      attQuery,
      supabase
        .from('erp_leave_requests')
        .select('*, employee:erp_employees(id, emp_code, name, department, designation, phone)')
        .order('created_at', { ascending: false })
        .limit(150),
      supabase
        .from('erp_employee_advances')
        .select('*, employee:erp_employees(id, emp_code, name, department)')
        .order('entry_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('erp_salary_slips')
        .select('*, employee:erp_employees(id, emp_code, name, department, designation, phone, upi_id, bank_account_no, ifsc_code)')
        .order('salary_month', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(300),
      supabase
        .from('profiles')
        .select('id, name, phone, role')
        .neq('role', 'customer')
        .order('name', { ascending: true }),
      supabase.from('erp_hr_settings').select('*').eq('id', 'default').maybeSingle(),
    ]);

    const advances = advancesRes.data || [];
    const empAdvancesMap = new Map<string, any[]>();
    for (const a of advances) {
      const list = empAdvancesMap.get(a.employee_id) || [];
      list.push(a);
      empAdvancesMap.set(a.employee_id, list);
    }

    const employees = (employeesRes.data || []).map((emp: any) => ({
      ...emp,
      advance_balance: computeAdvanceBalance(empAdvancesMap.get(emp.id) || []),
    }));

    return NextResponse.json({
      success: true,
      month,
      employees,
      attendance: attendanceRes.data || [],
      leaves: leavesRes.data || [],
      advances,
      salarySlips: slipsRes.data || [],
      profiles: profilesRes.data || [],
      hrSettings: hrSettingsRes?.data || {
        factory_name: 'TOLAND Nalanda Apparel Unit',
        factory_lat: 25.1982,
        factory_lng: 85.5236,
        geofence_radius_meters: 300,
      },
    });
  } catch (err: any) {
    console.error('[ERP Employees GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_job_work']);
    if (!auth.allowed || !auth.user) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const adminDb = createAdminClient() as any;
    const body = await request.json();
    const { action } = body;

    // -------------------------------------------------------------
    // 1. CREATE / UPDATE UNIFIED EMPLOYEE OR KARIGAR
    // -------------------------------------------------------------
    if (action === 'upsert_employee') {
      const {
        id,
        name,
        phone,
        designation = 'Factory Staff',
        department = 'stitching',
        employment_type = 'monthly_salary',
        monthly_salary = 0,
        daily_wage = 0,
        rate_per_piece = 0,
        overtime_rate_hr = 0,
        commission_pct = 0,
        bank_account_no,
        ifsc_code,
        upi_id,
        aadhaar_last4,
        pan_no,
        emergency_contact,
        joining_date,
        shift_name = 'Day Shift (9 AM - 6 PM)',
        attendance_mode,
        profile_id,
        notes,
      } = body;

      if (!name || !String(name).trim()) {
        return NextResponse.json({ error: 'Employee name is required.' }, { status: 400 });
      }

      const cleanPhone = phone ? String(phone).trim() : null;
      const digits = cleanPhone ? cleanPhone.replace(/\D/g, '').slice(-10) : '';

      // Auto-link matching team profile if profile_id not passed manually
      let resolvedProfileId = profile_id || null;
      if (!resolvedProfileId && digits.length === 10) {
        const { data: prof } = await adminDb
          .from('profiles')
          .select('id')
          .or(`phone.eq.+91${digits},phone.eq.${digits},phone.eq.91${digits}`)
          .limit(1)
          .maybeSingle();
        if (prof?.id) resolvedProfileId = prof.id;
      }

      const payload: any = {
        name: String(name).trim(),
        phone: cleanPhone,
        designation: String(designation || 'Factory Staff').trim(),
        department,
        employment_type,
        monthly_salary: Math.max(0, round2(monthly_salary)),
        daily_wage: Math.max(0, round2(daily_wage)),
        rate_per_piece: Math.max(0, round2(rate_per_piece)),
        overtime_rate_hr: Math.max(0, round2(overtime_rate_hr)),
        commission_pct: Math.max(0, round2(commission_pct)),
        bank_account_no: bank_account_no ? String(bank_account_no).trim() : null,
        ifsc_code: ifsc_code ? String(ifsc_code).trim().toUpperCase() : null,
        upi_id: upi_id ? String(upi_id).trim() : null,
        aadhaar_last4: aadhaar_last4 ? String(aadhaar_last4).replace(/\D/g, '').slice(-4) : null,
        pan_no: pan_no ? String(pan_no).trim().toUpperCase() : null,
        emergency_contact: emergency_contact ? String(emergency_contact).trim() : null,
        joining_date: joining_date || new Date().toISOString().split('T')[0],
        shift_name: String(shift_name || 'Day Shift (9 AM - 6 PM)').trim(),
        attendance_mode:
          attendance_mode || getDefaultAttendanceMode({ department, employmentType: employment_type }),
        profile_id: resolvedProfileId,
        notes: notes ? String(notes).trim() : null,
        updated_at: new Date().toISOString(),
      };

      if (id) {
        const { data: updated, error } = await supabase
          .from('erp_employees')
          .update(payload)
          .eq('id', id)
          .select('*')
          .single();
        if (error) throw error;

        if (updated?.karigar_id) {
          await supabase
            .from('erp_karigars')
            .update({
              name: updated.name,
              phone: updated.phone,
              ...(KARIGAR_DEPTS.has(updated.department) ? { department: updated.department } : {}),
              rate_per_piece: updated.rate_per_piece,
              updated_at: new Date().toISOString(),
            })
            .eq('id', updated.karigar_id);
        }

        return NextResponse.json({ success: true, employee: updated });
      }

      // Generate employee code & sync erp_karigars if piece_rate production worker
      let linkedKarigarId: string | null = null;
      if (employment_type === 'piece_rate' && KARIGAR_DEPTS.has(department)) {
        const { data: newKarigar } = await supabase
          .from('erp_karigars')
          .insert({
            name: payload.name,
            phone: payload.phone,
            department,
            rate_per_piece: payload.rate_per_piece,
            is_active: true,
          })
          .select('id')
          .single();
        linkedKarigarId = newKarigar?.id || null;
      }

      const { count } = await supabase
        .from('erp_employees')
        .select('id', { count: 'exact', head: true });
      const empCode = `TLD-EMP-${String((count || 0) + 1).padStart(3, '0')}`;

      const { data: inserted, error } = await supabase
        .from('erp_employees')
        .insert({
          ...payload,
          emp_code: empCode,
          karigar_id: linkedKarigarId,
          is_active: true,
        })
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, employee: inserted });
    }

    // -------------------------------------------------------------
    // 2. BULK DAILY ATTENDANCE SHEET SAVE
    // -------------------------------------------------------------
    if (action === 'bulk_attendance') {
      const { date, entries } = body;
      if (!date || !Array.isArray(entries) || entries.length === 0) {
        return NextResponse.json(
          { error: 'Attendance date and at least one employee entry are required.' },
          { status: 400 }
        );
      }

      const todayIso = new Date().toISOString().split('T')[0];
      if (String(date) > todayIso) {
        return NextResponse.json(
          { error: `Cannot mark attendance for future date (${date}).` },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const isBackDate = String(date) < todayIso;
      const rows = entries
        .filter((e: any) => e?.employee_id)
        .map((e: any) => {
          const rawNote = e.notes ? String(e.notes).trim() : '';
          const taggedNote = isBackDate
            ? rawNote.startsWith('[Back-date]')
              ? rawNote
              : rawNote
              ? `[Back-date] ${rawNote}`
              : '[Back-date]'
            : rawNote || null;
          return {
            employee_id: e.employee_id,
            date,
            status: e.status || 'present',
            overtime_hours: Math.max(0, round2(e.overtime_hours || 0)),
            source: 'admin_bulk',
            notes: taggedNote,
            updated_at: nowIso,
          };
        });

      const { data, error } = await supabase
        .from('erp_employee_attendance')
        .upsert(rows, { onConflict: 'employee_id, date' })
        .select('*, employee:erp_employees(id, emp_code, name, department, designation)');

      if (error) throw error;
      return NextResponse.json({ success: true, count: rows.length, attendance: data || [] });
    }

    // -------------------------------------------------------------
    // 2B. BACK-DATE MULTI-DAY RANGE ATTENDANCE
    // -------------------------------------------------------------
    if (action === 'backdate_range_attendance') {
      const {
        employee_ids,
        from_date,
        to_date,
        status = 'present',
        overtime_hours = 0,
        skip_sundays = true,
        reason,
      } = body;

      if (
        !Array.isArray(employee_ids) ||
        employee_ids.length === 0 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(String(from_date || '')) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(String(to_date || ''))
      ) {
        return NextResponse.json(
          { error: 'Valid employees, from_date, and to_date (YYYY-MM-DD) are required.' },
          { status: 400 }
        );
      }

      const todayIso = new Date().toISOString().split('T')[0];
      const fromStr = String(from_date);
      const toStr = String(to_date);
      if (fromStr > toStr) {
        return NextResponse.json(
          { error: 'From Date cannot be after To Date.' },
          { status: 400 }
        );
      }
      if (toStr > todayIso) {
        return NextResponse.json(
          { error: `Cannot mark back-date attendance for future date (${toStr}).` },
          { status: 400 }
        );
      }

      const dates: string[] = [];
      const cur = new Date(`${fromStr}T00:00:00Z`);
      const end = new Date(`${toStr}T00:00:00Z`);
      while (cur <= end && dates.length < 62) {
        if (!skip_sundays || cur.getUTCDay() !== 0) {
          dates.push(cur.toISOString().split('T')[0]);
        }
        cur.setUTCDate(cur.getUTCDate() + 1);
      }

      if (dates.length === 0) {
        return NextResponse.json(
          { error: 'No eligible dates found in the selected range (all days skipped).' },
          { status: 400 }
        );
      }

      const nowIso = new Date().toISOString();
      const cleanNote = reason ? `[Back-date] ${String(reason).trim()}` : '[Back-date entry]';
      const ot = Math.max(0, round2(overtime_hours || 0));

      const rows: any[] = [];
      for (const empId of employee_ids) {
        if (!empId) continue;
        for (const d of dates) {
          rows.push({
            employee_id: empId,
            date: d,
            status,
            overtime_hours: ot,
            source: 'admin_bulk',
            notes: cleanNote,
            updated_at: nowIso,
          });
        }
      }

      const { data, error } = await supabase
        .from('erp_employee_attendance')
        .upsert(rows, { onConflict: 'employee_id, date' })
        .select('*, employee:erp_employees(id, emp_code, name, department, designation)');

      if (error) throw error;
      return NextResponse.json({
        success: true,
        count: rows.length,
        dates_count: dates.length,
        attendance: data || [],
      });
    }

    // -------------------------------------------------------------
    // 3. LOG ADVANCE OR CASH RETURN
    // -------------------------------------------------------------
    if (action === 'log_advance') {
      const {
        employee_id,
        entry_date,
        entry_type = 'advance_given',
        amount,
        payment_mode = 'cash',
        notes,
      } = body;

      if (!employee_id || !amount || Number(amount) <= 0) {
        return NextResponse.json(
          { error: 'Employee and positive advance amount are required.' },
          { status: 400 }
        );
      }

      const { data: adv, error } = await supabase
        .from('erp_employee_advances')
        .insert({
          entry_no: makeDocNo('EADV'),
          employee_id,
          entry_date: entry_date || new Date().toISOString().split('T')[0],
          entry_type,
          amount: round2(amount),
          payment_mode,
          notes: notes ? String(notes).trim() : null,
        })
        .select('*, employee:erp_employees(id, emp_code, name, department)')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, advance: adv });
    }

    // -------------------------------------------------------------
    // 4. MONTHLY SALARY GENERATOR (ATTENDANCE + OT + FIELD COMM - ADVANCE)
    // -------------------------------------------------------------
    if (action === 'generate_monthly_payroll') {
      const salaryMonth = String(body.salary_month || '').trim();
      if (!/^\d{4}-\d{2}$/.test(salaryMonth)) {
        return NextResponse.json(
          { error: 'Valid salary month (YYYY-MM) is required.' },
          { status: 400 }
        );
      }

      const daysInMonth = getDaysInMonth(salaryMonth);
      const monthStart = `${salaryMonth}-01`;
      const monthEnd = `${salaryMonth}-${String(daysInMonth).padStart(2, '0')}`;

      const [empsRes, attRes, advRes, existingSlipsRes, fieldVasooliRes] = await Promise.all([
        supabase.from('erp_employees').select('*').eq('is_active', true),
        supabase
          .from('erp_employee_attendance')
          .select('*')
          .gte('date', monthStart)
          .lte('date', monthEnd),
        supabase.from('erp_employee_advances').select('*'),
        supabase.from('erp_salary_slips').select('*').eq('salary_month', salaryMonth),
        supabase
          .from('field_collections')
          .select('rep_id, amount, status, collected_at')
          .eq('status', 'verified')
          .gte('collected_at', `${monthStart}T00:00:00.000Z`)
          .lte('collected_at', `${monthEnd}T23:59:59.999Z`),
      ]);

      const activeEmps = (empsRes.data || []) as any[];
      const allAtt = (attRes.data || []) as any[];
      const allAdv = (advRes.data || []) as any[];
      const existingByEmp = new Map<string, any>();
      for (const s of existingSlipsRes.data || []) existingByEmp.set(s.employee_id, s);

      const vasooliByRep = new Map<string, number>();
      for (const fc of fieldVasooliRes.data || []) {
        if (!fc.rep_id) continue;
        vasooliByRep.set(
          fc.rep_id,
          (vasooliByRep.get(fc.rep_id) || 0) + Number(fc.amount || 0)
        );
      }

      let generatedCount = 0;
      let skippedPaidCount = 0;

      for (const emp of activeEmps) {
        const prevSlip = existingByEmp.get(emp.id);
        if (prevSlip?.payment_status === 'paid') {
          skippedPaidCount++;
          continue;
        }

        const empAtt = allAtt.filter((a) => a.employee_id === emp.id);
        const presentDays = empAtt.filter((a) => a.status === 'present').length;
        const halfDays = empAtt.filter((a) => a.status === 'half_day').length;
        const paidLeaveDays = empAtt.filter((a) => a.status === 'paid_leave').length;
        const weekOffDays = empAtt.filter((a) => a.status === 'week_off').length;
        const absentDays = empAtt.filter((a) => a.status === 'absent').length;
        const overtimeHours = round2(
          empAtt.reduce((s, a) => s + Number(a.overtime_hours || 0), 0)
        );

        const empAdv = allAdv.filter((a) => a.employee_id === emp.id);
        const advanceBalance = computeAdvanceBalance(empAdv);

        const repCollected = emp.profile_id ? vasooliByRep.get(emp.profile_id) || 0 : 0;
        const commissionAmt =
          Number(emp.commission_pct || 0) > 0 && repCollected > 0
            ? round2((repCollected * Number(emp.commission_pct)) / 100)
            : 0;

        const calc = calculateMonthlySalarySlip({
          employmentType: emp.employment_type,
          daysInMonth,
          monthlySalary: Number(emp.monthly_salary || 0),
          dailyWage: Number(emp.daily_wage || 0),
          ratePerPiece: Number(emp.rate_per_piece || 0),
          presentDays,
          halfDays,
          paidLeaveDays,
          weekOffDays,
          overtimeHours,
          overtimeRatePerHour: Number(emp.overtime_rate_hr || 0),
          commissionAmount: commissionAmt,
          bonusAmount: Number(prevSlip?.bonus_amount || 0),
          otherDeductions: Number(prevSlip?.other_deductions || 0),
          pendingAdvanceBalance: advanceBalance,
        });

        const slipPayload = {
          slip_no: prevSlip?.slip_no || makeDocNo('SAL'),
          employee_id: emp.id,
          salary_month: salaryMonth,
          days_in_month: daysInMonth,
          present_days: presentDays,
          half_days: halfDays,
          paid_leave_days: paidLeaveDays,
          absent_days: absentDays,
          overtime_hours: overtimeHours,
          base_salary_rate: calc.baseRate,
          earned_base: calc.earnedBase,
          overtime_pay: calc.overtimePay,
          commission_amount: calc.commissionAmount,
          bonus_amount: calc.bonusAmount,
          gross_salary: calc.grossSalary,
          advance_deducted: calc.advanceDeducted,
          other_deductions: calc.otherDeductions,
          net_payable: calc.netPayable,
          payment_status: 'pending',
          updated_at: new Date().toISOString(),
        };

        await supabase
          .from('erp_salary_slips')
          .upsert(slipPayload, { onConflict: 'employee_id, salary_month' });

        generatedCount++;
      }

      return NextResponse.json({
        success: true,
        generatedCount,
        skippedPaidCount,
        salaryMonth,
      });
    }

    // -------------------------------------------------------------
    // 5. SEND WHATSAPP MONTHLY SALARY SLIP
    // -------------------------------------------------------------
    if (action === 'send_whatsapp_payslip') {
      const { slip_id, override_phone } = body;
      if (!slip_id) {
        return NextResponse.json({ error: 'Salary slip ID required' }, { status: 400 });
      }

      const { data: slip, error: sErr } = await supabase
        .from('erp_salary_slips')
        .select('*, employee:erp_employees(id, emp_code, name, phone, designation, department)')
        .eq('id', slip_id)
        .single();

      if (sErr || !slip) {
        return NextResponse.json({ error: 'Salary slip not found' }, { status: 404 });
      }

      const targetPhone = override_phone || slip.employee?.phone;
      if (!targetPhone) {
        return NextResponse.json(
          { error: 'Employee has no registered WhatsApp phone number.' },
          { status: 400 }
        );
      }

      const digits = String(targetPhone).replace(/\D/g, '').slice(-10);
      if (digits.length < 10) {
        return NextResponse.json({ error: 'Invalid 10-digit WhatsApp phone.' }, { status: 400 });
      }

      const normalizedPhone = `91${digits}`;
      const slipMsg =
        `*TOLAND - MONTHLY PAYSLIP* 🧾\n\n` +
        `Namaste *${slip.employee?.name || 'Team Member'}* (${slip.employee?.emp_code || ''}),\n` +
        `Month *${slip.salary_month}* ki salary details:\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📅 Present: ${slip.present_days}d · Half: ${slip.half_days}d · Leave: ${slip.paid_leave_days}d\n` +
        `💰 Earned Base: ₹${Number(slip.earned_base).toFixed(2)}\n` +
        `⏱ Overtime (${slip.overtime_hours}h): ₹${Number(slip.overtime_pay).toFixed(2)}\n` +
        `🎯 Commission/Bonus: ₹${(Number(slip.commission_amount) + Number(slip.bonus_amount)).toFixed(2)}\n` +
        `🔻 Advance/Deductions: -₹${(Number(slip.advance_deducted) + Number(slip.other_deductions)).toFixed(2)}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `✅ *NET SALARY: ₹${Number(slip.net_payable).toFixed(2)}*\n` +
        `📌 Status: *${String(slip.payment_status).toUpperCase()}*\n` +
        `TOLAND Apparel Unit, Nalanda, Bihar 🙏`;

      await adminDb.from('wa_messages').insert({
        direction: 'outbound',
        phone: normalizedPhone,
        body: slipMsg,
        priority: 1,
        template_key: 'employee_monthly_payslip',
        status: 'queued',
        metadata: { slip_id: slip.id, salary_month: slip.salary_month },
      });

      await triggerBridgeEndpoint('/trigger-queue');
      return NextResponse.json({ success: true, phone: normalizedPhone });
    }

    // -------------------------------------------------------------
    // 6. SAVE FACTORY GEOFENCE SETTINGS
    // -------------------------------------------------------------
    if (action === 'save_hr_settings') {
      const {
        factory_name = 'TOLAND Nalanda Apparel Unit',
        factory_lat,
        factory_lng,
        geofence_radius_meters = 300,
      } = body;

      const { data: settings, error } = await supabase
        .from('erp_hr_settings')
        .upsert(
          {
            id: 'default',
            factory_name: String(factory_name || 'TOLAND Nalanda Apparel Unit').trim(),
            factory_lat:
              factory_lat !== undefined && factory_lat !== null && factory_lat !== ''
                ? Number(factory_lat)
                : null,
            factory_lng:
              factory_lng !== undefined && factory_lng !== null && factory_lng !== ''
                ? Number(factory_lng)
                : null,
            geofence_radius_meters: Math.max(50, Math.round(Number(geofence_radius_meters || 300))),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, hrSettings: settings });
    }

    // -------------------------------------------------------------
    // 7. FACTORY GATE KIOSK PUNCH-IN / OUT BY SUPERVISOR
    // -------------------------------------------------------------
    if (action === 'kiosk_punch') {
      const {
        employee_id,
        punch_type = 'check_in',
        selfie_path,
        gps_lat,
        gps_lng,
        gps_accuracy,
        notes,
      } = body;

      if (!employee_id) {
        return NextResponse.json({ error: 'Employee is required for Kiosk punch.' }, { status: 400 });
      }

      const { data: targetEmp } = await supabase
        .from('erp_employees')
        .select('id, name, department')
        .eq('id', employee_id)
        .single();
      if (!targetEmp) {
        return NextResponse.json({ error: 'Employee not found.' }, { status: 404 });
      }

      const today = new Date().toISOString().split('T')[0];
      const nowIso = new Date().toISOString();

      const { data: hrSettings } = await supabase
        .from('erp_hr_settings')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();

      const hasGps =
        gps_lat !== undefined &&
        gps_lat !== null &&
        gps_lng !== undefined &&
        gps_lng !== null &&
        Number.isFinite(Number(gps_lat)) &&
        Number.isFinite(Number(gps_lng));

      const geofence = evaluateAttendanceGeofence({
        department: targetEmp.department,
        factoryLat: hrSettings?.factory_lat,
        factoryLng: hrSettings?.factory_lng,
        radiusMeters: hrSettings?.geofence_radius_meters || 300,
        gpsLat: hasGps ? Number(gps_lat) : null,
        gpsLng: hasGps ? Number(gps_lng) : null,
      });

      const { data: existing } = await supabase
        .from('erp_employee_attendance')
        .select('*')
        .eq('employee_id', employee_id)
        .eq('date', today)
        .maybeSingle();

      const isOut = punch_type === 'check_out';
      let otHours = Number(existing?.overtime_hours || 0);
      if (isOut && existing?.check_in_at) {
        const diffHrs = (Date.now() - new Date(existing.check_in_at).getTime()) / 3600000;
        if (diffHrs > 9) otHours = round2(diffHrs - 9);
      }

      const { data: att, error } = await supabase
        .from('erp_employee_attendance')
        .upsert(
          {
            employee_id,
            date: today,
            status: existing?.status || 'present',
            check_in_at: isOut ? existing?.check_in_at || nowIso : nowIso,
            check_out_at: isOut ? nowIso : existing?.check_out_at || null,
            check_in_selfie_path: !isOut
              ? selfie_path || existing?.check_in_selfie_path || null
              : existing?.check_in_selfie_path || null,
            check_out_selfie_path: isOut
              ? selfie_path || existing?.check_out_selfie_path || null
              : existing?.check_out_selfie_path || null,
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
            source: 'kiosk_supervisor',
            kiosk_by_profile_id: auth.user.id,
            notes: notes || existing?.notes || null,
            updated_at: nowIso,
          },
          { onConflict: 'employee_id, date' }
        )
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, attendance: att });
    }

    return NextResponse.json({ error: 'Invalid employee action' }, { status: 400 });
  } catch (err: any) {
    console.error('[ERP Employees POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_job_work']);
    if (!auth.allowed || !auth.user) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();
    const { action, id } = body;

    if (!id) {
      return NextResponse.json({ error: 'Record ID is required' }, { status: 400 });
    }

    if (action === 'toggle_employee_active') {
      const nextActive = Boolean(body.is_active);
      const { data: emp, error } = await supabase
        .from('erp_employees')
        .update({ is_active: nextActive, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('*')
        .single();
      if (error) throw error;

      if (emp?.karigar_id) {
        await supabase
          .from('erp_karigars')
          .update({ is_active: nextActive, updated_at: new Date().toISOString() })
          .eq('id', emp.karigar_id);
      }
      return NextResponse.json({ success: true, employee: emp });
    }

    if (action === 'update_salary_slip') {
      const { data: cur } = await supabase
        .from('erp_salary_slips')
        .select('*')
        .eq('id', id)
        .single();
      if (!cur) return NextResponse.json({ error: 'Slip not found' }, { status: 404 });
      if (cur.payment_status === 'paid') {
        return NextResponse.json({ error: 'Cannot edit a paid salary slip.' }, { status: 400 });
      }

      const bonus = round2(body.bonus_amount ?? cur.bonus_amount ?? 0);
      const commission = round2(body.commission_amount ?? cur.commission_amount ?? 0);
      const otherDed = round2(body.other_deductions ?? cur.other_deductions ?? 0);
      const advDed = round2(body.advance_deducted ?? cur.advance_deducted ?? 0);
      const gross = round2(
        Number(cur.earned_base || 0) + Number(cur.overtime_pay || 0) + commission + bonus
      );
      const net = round2(Math.max(0, gross - advDed - otherDed));

      const { data: updated, error } = await supabase
        .from('erp_salary_slips')
        .update({
          bonus_amount: bonus,
          commission_amount: commission,
          other_deductions: otherDed,
          advance_deducted: advDed,
          gross_salary: gross,
          net_payable: net,
          notes: body.notes !== undefined ? body.notes : cur.notes,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, slip: updated });
    }

    if (action === 'pay_salary_slip') {
      const { payment_mode = 'bank_transfer', account_id, utr_ref } = body;
      const { data: slip } = await supabase
        .from('erp_salary_slips')
        .select('*, employee:erp_employees(id, name, karigar_id)')
        .eq('id', id)
        .single();

      if (!slip) return NextResponse.json({ error: 'Salary slip not found' }, { status: 404 });
      if (slip.payment_status === 'paid') {
        return NextResponse.json({ error: 'Salary slip already paid.' }, { status: 400 });
      }

      const nowIso = new Date().toISOString();
      const { data: updated, error } = await supabase
        .from('erp_salary_slips')
        .update({
          payment_status: 'paid',
          payment_mode,
          paid_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;

      if (Number(slip.advance_deducted || 0) > 0) {
        await supabase.from('erp_employee_advances').insert({
          entry_no: makeDocNo('SADV'),
          employee_id: slip.employee_id,
          entry_date: nowIso.split('T')[0],
          entry_type: 'salary_deduction',
          amount: round2(slip.advance_deducted),
          payment_mode: 'payroll_deduction',
          salary_slip_id: slip.id,
          notes: `Recovered from ${slip.salary_month} salary (${slip.slip_no})`,
        });
      }

      if (Number(slip.net_payable || 0) > 0) {
        await postAccountingVoucher(supabase, {
          voucher_type: 'payroll',
          account_id: account_id || null,
          party_type: slip.employee?.karigar_id ? 'karigar' : 'internal',
          party_id: slip.employee?.karigar_id || slip.employee_id,
          party_name: slip.employee?.name || 'Staff Member',
          taxable_amount: Number(slip.net_payable),
          total_amount: Number(slip.net_payable),
          payment_mode,
          utr_ref: utr_ref || slip.slip_no,
          source_module: 'erp_payroll',
          source_id: slip.id,
          notes: `Monthly Salary Payout (${slip.salary_month} · ${slip.slip_no})`,
        });
      }

      return NextResponse.json({ success: true, slip: updated });
    }

    if (action === 'approve_leave' || action === 'reject_leave') {
      const nextStatus = action === 'approve_leave' ? 'approved' : 'rejected';
      const { data: leave } = await supabase
        .from('erp_leave_requests')
        .select('*')
        .eq('id', id)
        .single();

      if (!leave) return NextResponse.json({ error: 'Leave request not found' }, { status: 404 });

      const { data: updated, error } = await supabase
        .from('erp_leave_requests')
        .update({
          status: nextStatus,
          reviewed_by: auth.user.id,
          reviewed_at: new Date().toISOString(),
          review_note: body.review_note || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) throw error;

      // Auto-mark attendance calendar days on leave approval
      if (nextStatus === 'approved') {
        const start = new Date(`${leave.start_date}T00:00:00Z`);
        const end = new Date(`${leave.end_date}T00:00:00Z`);
        const attStatus = leave.leave_type === 'unpaid' ? 'absent' : 'paid_leave';
        const rows: any[] = [];
        for (let d = new Date(start); d <= end && rows.length < 31; d.setUTCDate(d.getUTCDate() + 1)) {
          rows.push({
            employee_id: leave.employee_id,
            date: d.toISOString().split('T')[0],
            status: attStatus,
            source: 'admin_bulk',
            notes: `Leave ${leave.request_no} (${leave.leave_type})`,
            updated_at: new Date().toISOString(),
          });
        }
        if (rows.length > 0) {
          await supabase
            .from('erp_employee_attendance')
            .upsert(rows, { onConflict: 'employee_id, date' });
        }
      }

      return NextResponse.json({ success: true, leave: updated });
    }

    return NextResponse.json({ error: 'Invalid update action' }, { status: 400 });
  } catch (err: any) {
    console.error('[ERP Employees PUT Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_job_work']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const target = searchParams.get('target') || 'employee';
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Record ID required' }, { status: 400 });

    const tableMap: Record<string, string> = {
      employee: 'erp_employees',
      attendance: 'erp_employee_attendance',
      leave: 'erp_leave_requests',
      salary: 'erp_salary_slips',
    };
    const table = tableMap[target];
    if (!table) return NextResponse.json({ error: 'Invalid target' }, { status: 400 });

    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) {
      if (target === 'employee') {
        const { error: deactErr } = await supabase
          .from('erp_employees')
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .eq('id', id);
        if (!deactErr) {
          return NextResponse.json({
            success: true,
            softDeactivated: true,
            message: 'Employee has linked attendance/salary history — marked Inactive safely.',
          });
        }
      }
      throw error;
    }
    return NextResponse.json({ success: true, message: 'HR record deleted' });
  } catch (err: any) {
    console.error('[Admin Employees DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
