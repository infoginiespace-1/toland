import { NextRequest, NextResponse } from 'next/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

interface EmployeeImportRow {
  emp_code: string;
  name: string;
  department?: string;
  unit?: string;
  type?: string;
  current_rate?: number;
  advance_os?: number;
  status?: string;
  phone?: string;
}

const VALID_DEPARTMENTS = new Set([
  'management',
  'accounts',
  'sales_field',
  'warehouse_dispatch',
  'qc',
  'cutting',
  'stitching',
  'washing',
  'embroidery',
  'finishing',
  'packing',
]);

const KARIGAR_DEPARTMENTS = new Set([
  'cutting',
  'stitching',
  'washing',
  'embroidery',
  'finishing',
  'packing',
]);

function mapDepartment(rawDept?: string): { dbDept: string; designation: string } {
  const clean = String(rawDept || '').trim();
  const lower = clean.toLowerCase();

  if (VALID_DEPARTMENTS.has(lower)) {
    return { dbDept: lower, designation: clean };
  }
  if (lower.includes('market') || lower.includes('sales') || lower.includes('field') || lower.includes('fse')) {
    return { dbDept: 'sales_field', designation: clean || 'Sales & Marketing' };
  }
  if (lower.includes('ecom') || lower.includes('dispatch') || lower.includes('warehouse')) {
    return { dbDept: 'warehouse_dispatch', designation: clean || 'Ecommerce' };
  }
  if (lower.includes('account') || lower.includes('finance')) {
    return { dbDept: 'accounts', designation: clean || 'Accounts' };
  }
  if (lower.includes('manage') || lower.includes('admin')) {
    return { dbDept: 'management', designation: clean || 'Management' };
  }
  if (lower.includes('quality') || lower.includes('qc')) {
    return { dbDept: 'qc', designation: clean || 'QC' };
  }
  if (lower.includes('wash')) return { dbDept: 'washing', designation: clean };
  if (lower.includes('pack')) return { dbDept: 'packing', designation: clean };
  if (lower.includes('cut')) return { dbDept: 'cutting', designation: clean };
  if (lower.includes('finish')) return { dbDept: 'finishing', designation: clean };
  if (lower.includes('embro')) return { dbDept: 'embroidery', designation: clean };

  return { dbDept: 'stitching', designation: clean || 'Factory Staff' };
}

function mapEmploymentType(rawType?: string): 'monthly_salary' | 'daily_wage' | 'piece_rate' {
  const lower = String(rawType || '').toLowerCase();
  if (lower.includes('piece')) return 'piece_rate';
  if (lower.includes('daily')) return 'daily_wage';
  return 'monthly_salary';
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_payroll', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawEmployees: EmployeeImportRow[] = Array.isArray(body.employees) ? body.employees : [];
    const reportDate =
      typeof body.report_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.report_date)
        ? body.report_date
        : new Date().toISOString().split('T')[0];

    const includeInactive = body.include_inactive !== false;
    const syncToKarigars = Boolean(body.sync_to_karigars);
    const importAdvances = body.import_advances !== false;

    if (rawEmployees.length === 0) {
      return NextResponse.json({ error: 'No employee rows provided to import' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;

    const eligible = rawEmployees.filter((e) => {
      const name = String(e.name || '').trim();
      const code = String(e.emp_code || '').trim();
      if (!name || !code) return false;
      const isInactive = String(e.status || '').trim().toLowerCase() === 'inactive';
      if (!includeInactive && isInactive) return false;
      return true;
    });

    if (eligible.length === 0) {
      return NextResponse.json({ error: 'No valid employee rows after filters' }, { status: 400 });
    }

    // Optional Karigar sync for factory production departments
    const karigarIdByName = new Map<string, string>();
    let karigarsSynced = 0;

    if (syncToKarigars) {
      const { data: existingKarigars } = await adminDb
        .from('erp_karigars')
        .select('id, name');
      for (const k of existingKarigars || []) {
        karigarIdByName.set(String(k.name || '').trim().toLowerCase(), k.id);
      }

      const karigarsToInsert: any[] = [];
      for (const e of eligible) {
        const { dbDept } = mapDepartment(e.department);
        const empType = mapEmploymentType(e.type);
        if (!KARIGAR_DEPARTMENTS.has(dbDept)) continue;
        // Sync piece_rate workers or factory workers when requested
        const key = String(e.name).trim().toLowerCase();
        if (!karigarIdByName.has(key)) {
          karigarsToInsert.push({
            name: String(e.name).trim(),
            phone: e.phone ? String(e.phone).trim() : null,
            department: dbDept,
            rate_per_piece: empType === 'piece_rate' ? Math.max(0, Number(e.current_rate || 0)) : 0,
            address: e.unit ? `Unit: ${String(e.unit).trim()}` : null,
            is_active: String(e.status || '').trim().toLowerCase() !== 'inactive',
          });
        }
      }

      if (karigarsToInsert.length > 0) {
        const { data: insertedKarigars, error: kErr } = await adminDb
          .from('erp_karigars')
          .insert(karigarsToInsert)
          .select('id, name');
        if (!kErr && Array.isArray(insertedKarigars)) {
          karigarsSynced = insertedKarigars.length;
          for (const k of insertedKarigars) {
            karigarIdByName.set(String(k.name || '').trim().toLowerCase(), k.id);
          }
        }
      }
    }

    // Upsert into erp_employees by emp_code
    const empRows = eligible.map((e) => {
      const code = String(e.emp_code).trim().toUpperCase();
      const name = String(e.name).trim();
      const { dbDept, designation } = mapDepartment(e.department);
      const empType = mapEmploymentType(e.type);
      const rate = Math.max(0, Number(e.current_rate || 0));
      const isActive = String(e.status || '').trim().toLowerCase() !== 'inactive';
      const unit = String(e.unit || '').trim();
      const karigarId = syncToKarigars ? karigarIdByName.get(name.toLowerCase()) || null : null;

      return {
        emp_code: code,
        name,
        phone: e.phone ? String(e.phone).trim() : null,
        designation: designation || 'Factory Staff',
        department: dbDept,
        employment_type: empType,
        monthly_salary: empType === 'monthly_salary' ? rate : 0,
        daily_wage: empType === 'daily_wage' ? rate : 0,
        rate_per_piece: empType === 'piece_rate' ? rate : 0,
        is_active: isActive,
        ...(karigarId ? { karigar_id: karigarId } : {}),
        notes: [
          unit ? `Unit: ${unit}` : '',
          e.department ? `Source Dept: ${String(e.department).trim()}` : '',
          'Imported from Employees & Workers PDF/Image',
        ]
          .filter(Boolean)
          .join(' | '),
      };
    });

    const { data: upsertedEmps, error: empErr } = await adminDb
      .from('erp_employees')
      .upsert(empRows, { onConflict: 'emp_code' })
      .select('id, emp_code');

    if (empErr) {
      throw new Error(`Employees upsert failed: ${empErr.message}`);
    }

    // Import opening advances (> 0) into erp_employee_advances idempotently
    let advancesInserted = 0;
    if (importAdvances) {
      const empIdByCode = new Map<string, string>();
      for (const row of upsertedEmps || []) {
        empIdByCode.set(String(row.emp_code).toUpperCase(), row.id);
      }

      const advCandidates = eligible.filter((e) => Number(e.advance_os || 0) > 0);
      if (advCandidates.length > 0) {
        const entryNos = advCandidates.map(
          (e) => `OPENING-ADV-${String(e.emp_code).trim().toUpperCase()}`
        );
        const { data: existingAdv } = await adminDb
          .from('erp_employee_advances')
          .select('entry_no')
          .in('entry_no', entryNos);
        const existingSet = new Set((existingAdv || []).map((a: any) => String(a.entry_no)));

        const advToInsert: any[] = [];
        for (const e of advCandidates) {
          const code = String(e.emp_code).trim().toUpperCase();
          const entryNo = `OPENING-ADV-${code}`;
          if (existingSet.has(entryNo)) continue;
          const empId = empIdByCode.get(code);
          if (!empId) continue;

          advToInsert.push({
            entry_no: entryNo,
            employee_id: empId,
            entry_date: reportDate,
            entry_type: 'advance_given',
            amount: Number(e.advance_os),
            payment_mode: 'cash',
            notes: 'Opening advance imported from Employees & Workers PDF/Image',
          });
        }

        if (advToInsert.length > 0) {
          const { error: advErr } = await adminDb
            .from('erp_employee_advances')
            .insert(advToInsert);
          if (advErr) {
            throw new Error(`Employee advances insert failed: ${advErr.message}`);
          }
          advancesInserted = advToInsert.length;
        }
      }
    }

    return NextResponse.json({
      success: true,
      employees_upserted: upsertedEmps?.length || empRows.length,
      karigars_synced: karigarsSynced,
      advances_inserted: advancesInserted,
    });
  } catch (err: any) {
    console.error('[Employees Import Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to import employees' },
      { status: 500 }
    );
  }
}
