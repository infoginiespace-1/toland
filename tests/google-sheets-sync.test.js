import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRODUCTION_TRACKER_TABS,
  resolveTrackerEntityFromTab,
  buildSheetSyncPayload,
  verifySheetsWebhookSecret,
  normalizeSheetWebhookRow,
} from '../apps/web/src/lib/google-sheets-sync.ts';

test('2-Way Google Sheets Sync Suite', async (t) => {
  await t.test('resolves all Toland Production Tracker tab names and aliases accurately', () => {
    assert.equal(resolveTrackerEntityFromTab('Expense'), 'expense');
    assert.equal(resolveTrackerEntityFromTab('Daily Work'), 'job_work');
    assert.equal(resolveTrackerEntityFromTab('Lot Master'), 'production');
    assert.equal(resolveTrackerEntityFromTab('MRP Register'), 'raw_material');
    assert.equal(resolveTrackerEntityFromTab('EC Orders'), 'marketplace_order');
    assert.equal(resolveTrackerEntityFromTab('Staff Attendance'), 'attendance');
    assert.equal(resolveTrackerEntityFromTab('Unknown Tab'), null);
    assert.equal(PRODUCTION_TRACKER_TABS.expense, 'Expense');
  });

  await t.test('builds normalized row_sync payload and strips undefined fields', () => {
    const payload = buildSheetSyncPayload({
      entity: 'expense',
      recordId: 'exp-123',
      rowKey: 'EXP-202612-1001',
      fields: {
        title: 'Washing Chemical',
        amount: 4500,
        notes: undefined,
        payee_vendor: 'Shree Chem',
      },
      secret: 'my-secret',
    });

    assert.equal(payload.mode, 'row_sync');
    assert.equal(payload.tab_name, 'Expense');
    assert.equal(payload.source, 'toland_app');
    assert.equal(payload.app_record_id, 'exp-123');
    assert.equal(payload.row_key, 'EXP-202612-1001');
    assert.equal(payload.secret, 'my-secret');
    assert.equal('notes' in payload.fields, false);
    assert.equal(payload.fields.amount, 4500);
  });

  await t.test('verifies webhook secret safely and rejects mismatches', () => {
    assert.equal(verifySheetsWebhookSecret('toland-key-1', 'toland-key-1'), true);
    assert.equal(verifySheetsWebhookSecret('wrong-key', 'toland-key-1'), false);
    assert.equal(verifySheetsWebhookSecret('', 'toland-key-1'), false);
    assert.equal(verifySheetsWebhookSecret('toland-key-1', ''), false);
  });

  await t.test('prevents infinite sync loops for toland_app source and normalizes sheet edits', () => {
    const loopRes = normalizeSheetWebhookRow({
      source: 'toland_app',
      tab_name: 'Expense',
      app_record_id: 'exp-1',
    });
    assert.equal(loopRes.skipLoop, true);

    const sheetRes = normalizeSheetWebhookRow({
      source: 'google_sheet',
      tab_name: 'Lot Master',
      app_record_id: 'lot-70',
      row_key: 'LOT-70',
      fields: { completed_qty: 210, status: 'completed' },
    });
    assert.equal(sheetRes.skipLoop, false);
    assert.equal(sheetRes.entity, 'production');
    assert.equal(sheetRes.appRecordId, 'lot-70');
    assert.equal(sheetRes.fields.completed_qty, 210);
  });
});
