import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { ALL_GRANULAR_PERMISSIONS } from '@/lib/rbac';
import { logUserActivity } from '@/lib/activity-logger';
import {
  PRODUCTION_TRACKER_TABS,
  normalizeSheetWebhookRow,
  verifySheetsWebhookSecret,
} from '@/lib/google-sheets-sync';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await verifyApiPermission(ALL_GRANULAR_PERMISSIONS);
  if (!auth.allowed) {
    return NextResponse.json(
      { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden' },
      { status: auth.status }
    );
  }

  const webhookConfigured = Boolean(
    process.env.GOOGLE_SHEETS_WEBHOOK_URL &&
      process.env.GOOGLE_SHEETS_WEBHOOK_URL.startsWith('https://script.google.com/')
  );
  const secretConfigured = Boolean(process.env.GOOGLE_SHEETS_SYNC_SECRET);

  return NextResponse.json({
    success: true,
    webhookConfigured,
    secretConfigured,
    supportedTabs: PRODUCTION_TRACKER_TABS,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const expectedSecret = process.env.GOOGLE_SHEETS_SYNC_SECRET;
    const providedSecret =
      request.headers.get('x-toland-sheets-secret') || body?.secret || '';

    let isAuthorized = verifySheetsWebhookSecret(providedSecret, expectedSecret);
    let authUser: any = null;

    if (!isAuthorized) {
      const auth = await verifyApiPermission(ALL_GRANULAR_PERMISSIONS);
      if (auth.allowed) {
        isAuthorized = true;
        authUser = auth.user;
      }
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { error: 'Unauthorized: Invalid or missing Google Sheets sync secret' },
        { status: 401 }
      );
    }

    const normalized = normalizeSheetWebhookRow(body);
    if (normalized.skipLoop) {
      return NextResponse.json({
        success: true,
        skipped: true,
        reason: 'loop_prevention',
      });
    }

    if (!normalized.entity) {
      return NextResponse.json(
        {
          error: 'Unsupported or missing sheet tab/entity',
          supportedTabs: PRODUCTION_TRACKER_TABS,
        },
        { status: 400 }
      );
    }

    const supabase = createAdminClient() as any;
    const { entity, appRecordId, rowKey, fields } = normalized;
    let updatedId: string | null = appRecordId;

    if (entity === 'expense') {
      const amountNum = fields.amount !== undefined ? Number(fields.amount) : undefined;
      const updatePayload: Record<string, any> = {};
      if (fields.title) updatePayload.title = String(fields.title).trim();
      if (amountNum !== undefined && Number.isFinite(amountNum) && amountNum > 0) {
        updatePayload.amount = amountNum;
      }
      if (fields.expense_date) updatePayload.expense_date = String(fields.expense_date).slice(0, 10);
      if (fields.payment_mode) updatePayload.payment_mode = String(fields.payment_mode).trim();
      if (fields.payee_vendor !== undefined) updatePayload.payee_vendor = fields.payee_vendor || null;
      if (fields.category_name) updatePayload.category_name = String(fields.category_name).trim();
      if (fields.notes !== undefined) updatePayload.notes = fields.notes || null;

      if (appRecordId) {
        const { data, error } = await supabase
          .from('erp_expenses')
          .update(updatePayload)
          .eq('id', appRecordId)
          .select('id')
          .maybeSingle();
        if (error) throw error;
        updatedId = data?.id || appRecordId;
      } else if (rowKey) {
        const { data: existing } = await supabase
          .from('erp_expenses')
          .select('id')
          .eq('voucher_no', rowKey)
          .maybeSingle();

        if (existing?.id) {
          await supabase.from('erp_expenses').update(updatePayload).eq('id', existing.id);
          updatedId = existing.id;
        } else if (updatePayload.title && updatePayload.amount) {
          const { data: inserted, error } = await supabase
            .from('erp_expenses')
            .insert({
              voucher_no: rowKey,
              ...updatePayload,
              expense_date: updatePayload.expense_date || new Date().toISOString().slice(0, 10),
              payment_mode: updatePayload.payment_mode || 'cash',
              category_name: updatePayload.category_name || 'General Factory Overhead',
            })
            .select('id')
            .single();
          if (error) throw error;
          updatedId = inserted?.id || null;
        }
      }
    } else if (entity === 'job_work') {
      const updatePayload: Record<string, any> = {};
      if (fields.qty_returned !== undefined) updatePayload.qty_returned = Number(fields.qty_returned || 0);
      if (fields.qty_rejected !== undefined) updatePayload.qty_rejected = Number(fields.qty_rejected || 0);
      if (fields.rate_per_piece !== undefined) updatePayload.rate_per_piece = Number(fields.rate_per_piece || 0);
      if (fields.total_wage !== undefined) updatePayload.total_wage = Number(fields.total_wage || 0);
      if (fields.status) updatePayload.status = String(fields.status).trim();
      if (fields.notes !== undefined) updatePayload.notes = fields.notes || null;

      if (appRecordId) {
        await supabase.from('erp_job_work_challans').update(updatePayload).eq('id', appRecordId);
      } else if (rowKey) {
        const { data: existing } = await supabase
          .from('erp_job_work_challans')
          .select('id')
          .eq('challan_no', rowKey)
          .maybeSingle();
        if (existing?.id) {
          await supabase.from('erp_job_work_challans').update(updatePayload).eq('id', existing.id);
          updatedId = existing.id;
        }
      }
    } else if (entity === 'production') {
      const updatePayload: Record<string, any> = {};
      if (fields.planned_qty !== undefined) updatePayload.planned_qty = Number(fields.planned_qty || 0);
      if (fields.completed_qty !== undefined) updatePayload.completed_qty = Number(fields.completed_qty || 0);
      if (fields.status) updatePayload.status = String(fields.status).trim();
      if (fields.notes !== undefined) updatePayload.notes = fields.notes || null;

      if (appRecordId) {
        await supabase.from('production_orders').update(updatePayload).eq('id', appRecordId);
      } else if (rowKey) {
        const { data: existing } = await supabase
          .from('production_orders')
          .select('id')
          .eq('order_no', rowKey)
          .maybeSingle();
        if (existing?.id) {
          await supabase.from('production_orders').update(updatePayload).eq('id', existing.id);
          updatedId = existing.id;
        }
      }
    } else if (entity === 'raw_material') {
      const updatePayload: Record<string, any> = {};
      if (fields.stock_qty !== undefined) updatePayload.stock_qty = Number(fields.stock_qty || 0);
      if (fields.unit_price !== undefined) updatePayload.unit_price = Number(fields.unit_price || 0);
      if (fields.reorder_level !== undefined) updatePayload.reorder_level = Number(fields.reorder_level || 0);
      if (fields.shade !== undefined) updatePayload.shade = fields.shade || null;
      if (fields.batch_lot_no !== undefined) updatePayload.batch_lot_no = fields.batch_lot_no || null;

      if (appRecordId) {
        await supabase.from('raw_materials').update(updatePayload).eq('id', appRecordId);
      } else if (rowKey) {
        const { data: existing } = await supabase
          .from('raw_materials')
          .select('id')
          .eq('name', rowKey)
          .maybeSingle();
        if (existing?.id) {
          await supabase.from('raw_materials').update(updatePayload).eq('id', existing.id);
          updatedId = existing.id;
        }
      }
    } else if (entity === 'marketplace_order') {
      const updatePayload: Record<string, any> = {};
      if (fields.status) updatePayload.status = String(fields.status).trim();
      if (fields.selling_price !== undefined) updatePayload.selling_price = Number(fields.selling_price || 0);
      if (fields.tracking_no !== undefined) updatePayload.tracking_no = fields.tracking_no || null;
      if (fields.notes !== undefined) updatePayload.notes = fields.notes || null;

      if (appRecordId) {
        await supabase.from('erp_marketplace_orders').update(updatePayload).eq('id', appRecordId);
      } else if (rowKey) {
        const { data: existing } = await supabase
          .from('erp_marketplace_orders')
          .select('id')
          .eq('marketplace_order_id', rowKey)
          .maybeSingle();
        if (existing?.id) {
          await supabase.from('erp_marketplace_orders').update(updatePayload).eq('id', existing.id);
          updatedId = existing.id;
        }
      }
    } else if (entity === 'attendance') {
      const employeeId = fields.employee_id ? String(fields.employee_id).trim() : null;
      const attendanceDate = fields.attendance_date ? String(fields.attendance_date).slice(0, 10) : null;
      if (employeeId && attendanceDate) {
        const { data: attData, error } = await supabase
          .from('erp_employee_attendance')
          .upsert(
            {
              employee_id: employeeId,
              attendance_date: attendanceDate,
              status: String(fields.status || 'present').trim(),
              overtime_hours: Number(fields.overtime_hours || 0),
              notes: fields.notes ? String(fields.notes) : 'Synced from Google Sheet',
              source: 'manual',
            },
            { onConflict: 'employee_id,attendance_date' }
          )
          .select('id')
          .single();
        if (error) throw error;
        updatedId = attData?.id || null;
      }
    }

    await logUserActivity({
      user: authUser,
      entityType: `sheet_sync_${entity}`,
      entityId: updatedId || rowKey || 'sheet',
      action: 'sheet_webhook_sync',
      description: `Synced ${PRODUCTION_TRACKER_TABS[entity]} (${rowKey || updatedId || 'row'}) from Google Sheets`,
    });

    return NextResponse.json({
      success: true,
      entity,
      tab: PRODUCTION_TRACKER_TABS[entity],
      recordId: updatedId,
    });
  } catch (err: any) {
    console.error('[Google Sheets Webhook Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to process Google Sheets webhook' },
      { status: 500 }
    );
  }
}
