export type TrackerEntity =
  | 'expense'
  | 'job_work'
  | 'production'
  | 'raw_material'
  | 'marketplace_order'
  | 'attendance';

export const PRODUCTION_TRACKER_TABS: Record<TrackerEntity, string> = {
  expense: 'Expense',
  job_work: 'Daily Work',
  production: 'Lot Master',
  raw_material: 'MRP Register',
  marketplace_order: 'EC Orders',
  attendance: 'Staff Attendance',
};

export interface SheetSyncPayload {
  mode: 'row_sync';
  entity: TrackerEntity;
  tab_name: string;
  action: 'upsert' | 'delete';
  app_record_id: string;
  row_key: string;
  source: 'toland_app';
  fields: Record<string, string | number | boolean | null>;
  synced_at: string;
  secret?: string;
}

export function resolveTrackerEntityFromTab(tabOrEntity: string | null | undefined): TrackerEntity | null {
  const norm = String(tabOrEntity || '').trim().toLowerCase();
  if (!norm) return null;
  if (norm === 'expense' || norm === 'expenses') return 'expense';
  if (norm === 'daily work' || norm === 'daily_work' || norm === 'job_work' || norm === 'karigar work') {
    return 'job_work';
  }
  if (norm === 'lot master' || norm === 'lot_master' || norm === 'production') return 'production';
  if (norm === 'mrp register' || norm === 'mrp_register' || norm === 'raw_material' || norm === 'raw materials') {
    return 'raw_material';
  }
  if (norm === 'ec orders' || norm === 'ec_orders' || norm === 'marketplace_order' || norm === 'ec ads') {
    return 'marketplace_order';
  }
  if (norm === 'staff attendance' || norm === 'attendance' || norm === 'staff master') {
    return 'attendance';
  }
  return null;
}

export function buildSheetSyncPayload(params: {
  entity: TrackerEntity;
  action?: 'upsert' | 'delete';
  recordId: string;
  rowKey?: string | null;
  fields: Record<string, string | number | boolean | null | undefined>;
  secret?: string | null;
}): SheetSyncPayload {
  const cleanFields: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(params.fields || {})) {
    if (v !== undefined) {
      cleanFields[k] = v;
    }
  }
  const appRecordId = String(params.recordId || '').trim();
  const rowKey = String(params.rowKey || appRecordId).trim();

  const payload: SheetSyncPayload = {
    mode: 'row_sync',
    entity: params.entity,
    tab_name: PRODUCTION_TRACKER_TABS[params.entity],
    action: params.action || 'upsert',
    app_record_id: appRecordId,
    row_key: rowKey,
    source: 'toland_app',
    fields: cleanFields,
    synced_at: new Date().toISOString(),
  };

  if (params.secret && String(params.secret).trim()) {
    payload.secret = String(params.secret).trim();
  }
  return payload;
}

export function verifySheetsWebhookSecret(
  providedSecret: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  const expected = String(expectedSecret || '').trim();
  if (!expected) return false;
  const provided = String(providedSecret || '').trim();
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

export function normalizeSheetWebhookRow(body: any): {
  skipLoop: boolean;
  entity: TrackerEntity | null;
  action: 'upsert' | 'delete';
  appRecordId: string | null;
  rowKey: string | null;
  fields: Record<string, any>;
} {
  const source = String(body?.source || '').trim().toLowerCase();
  if (source === 'toland_app') {
    return {
      skipLoop: true,
      entity: null,
      action: 'upsert',
      appRecordId: null,
      rowKey: null,
      fields: {},
    };
  }

  const entity = resolveTrackerEntityFromTab(body?.entity || body?.tab_name || body?.sheetName);
  const action = String(body?.action || 'upsert').toLowerCase() === 'delete' ? 'delete' : 'upsert';
  const appRecordId = body?.app_record_id ? String(body.app_record_id).trim() : null;
  const rowKey = body?.row_key ? String(body.row_key).trim() : null;
  const fields = body?.fields && typeof body.fields === 'object' ? body.fields : {};

  return {
    skipLoop: false,
    entity,
    action,
    appRecordId,
    rowKey,
    fields,
  };
}

/**
 * Non-blocking push from Toland App (Manual or OCR) to Toland_Production_Tracker Google Sheet.
 * Never throws or blocks primary Supabase save.
 */
export async function pushRecordToProductionTrackerSheet(params: {
  entity: TrackerEntity;
  action?: 'upsert' | 'delete';
  recordId: string;
  rowKey?: string | null;
  fields: Record<string, string | number | boolean | null | undefined>;
}): Promise<{ synced: boolean; skipped?: boolean; reason?: string }> {
  const webhookUrl = String(process.env.GOOGLE_SHEETS_WEBHOOK_URL || '').trim();
  if (!webhookUrl || !webhookUrl.startsWith('https://script.google.com/')) {
    return { synced: false, skipped: true, reason: 'NO_WEBHOOK' };
  }

  try {
    const payload = buildSheetSyncPayload({
      ...params,
      secret: process.env.GOOGLE_SHEETS_SYNC_SECRET || null,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      return { synced: false, reason: `HTTP_${res.status}` };
    }
    return { synced: true };
  } catch (err: any) {
    console.warn('[Google Sheets Live Sync Warning]:', err?.message || 'Push failed');
    return { synced: false, reason: err?.message || 'FETCH_ERROR' };
  }
}
