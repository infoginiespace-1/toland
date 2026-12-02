import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  sortByLatest,
  sortByPriorityAndLatest,
  getOrderPriorityRank,
  ORDER_STATUS_PRIORITY,
  PO_STATUS_PRIORITY,
  MACHINE_STATUS_PRIORITY,
  INVOICE_STATUS_PRIORITY,
  LEAD_STAGE_PRIORITY,
  FIELD_COLLECTION_PRIORITY,
  FIELD_EXPENSE_PRIORITY,
} from '../apps/web/src/lib/admin-sort-core.mjs';

describe('Admin Panel Global Sorting & Priority Engine', () => {
  test('sortByLatest puts newest created_at rows strictly on top', () => {
    const rows = [
      { id: '1', created_at: '2026-11-28T10:00:00Z' },
      { id: '2', created_at: '2026-12-02T14:00:00Z' },
      { id: '3', created_at: '2026-12-01T08:30:00Z' },
    ];
    const sorted = sortByLatest(rows);
    assert.deepEqual(
      sorted.map((r) => r.id),
      ['2', '3', '1']
    );
  });

  test('sortByPriorityAndLatest puts pending/action-required rows above completed/cancelled, newest first inside each tier', () => {
    const pos = [
      { id: 'po-old-received', status: 'received', created_at: '2026-12-02T12:00:00Z' },
      { id: 'po-older-ordered', status: 'ordered', created_at: '2026-11-29T09:00:00Z' },
      { id: 'po-new-ordered', status: 'ordered', created_at: '2026-12-01T15:00:00Z' },
      { id: 'po-partial', status: 'partial', created_at: '2026-11-25T10:00:00Z' },
      { id: 'po-cancelled', status: 'cancelled', created_at: '2026-12-02T14:30:00Z' },
    ];
    const sorted = sortByPriorityAndLatest(pos, {
      getStatus: (p) => p.status,
      priorityMap: PO_STATUS_PRIORITY,
    });
    assert.deepEqual(
      sorted.map((p) => p.id),
      ['po-partial', 'po-new-ordered', 'po-older-ordered', 'po-old-received', 'po-cancelled']
    );
  });

  test('D2C Orders prioritize UPI Pending Verification above pending, confirmed, and delivered', () => {
    const orders = [
      {
        id: 'delivered-new',
        status: 'delivered',
        payment_method: 'cod',
        payment_status: 'paid',
        created_at: '2026-12-02T14:00:00Z',
      },
      {
        id: 'pending-new',
        status: 'pending',
        payment_method: 'cod',
        payment_status: 'pending',
        created_at: '2026-12-02T11:00:00Z',
      },
      {
        id: 'upi-unverified',
        status: 'pending',
        payment_method: 'upi',
        payment_status: 'pending',
        created_at: '2026-11-30T09:00:00Z',
      },
      {
        id: 'upi-cancelled',
        status: 'cancelled',
        payment_method: 'upi',
        payment_status: 'pending',
        created_at: '2026-12-02T15:00:00Z',
      },
    ];

    const sorted = sortByPriorityAndLatest(orders, {
      getStatus: (o) => o.status,
      priorityMap: ORDER_STATUS_PRIORITY,
      getExtraRank: getOrderPriorityRank,
    });

    assert.deepEqual(
      sorted.map((o) => o.id),
      ['upi-unverified', 'pending-new', 'delivered-new', 'upi-cancelled']
    );
  });

  test('Machines sort breakdown > maintenance > idle > running and preserve latest within same status', () => {
    const machines = [
      { id: 'm1', status: 'running', created_at: '2026-12-02T12:00:00Z' },
      { id: 'm2', status: 'breakdown', created_at: '2026-11-20T10:00:00Z' },
      { id: 'm3', status: 'maintenance', created_at: '2026-12-01T10:00:00Z' },
      { id: 'm4', status: 'breakdown', created_at: '2026-12-02T09:00:00Z' },
    ];
    const sorted = sortByPriorityAndLatest(machines, {
      getStatus: (m) => m.status,
      priorityMap: MACHINE_STATUS_PRIORITY,
    });
    assert.deepEqual(
      sorted.map((m) => m.id),
      ['m4', 'm2', 'm3', 'm1']
    );
  });

  test('Invoices and CRM leads follow business action priority cleanly', () => {
    const invs = [
      { id: 'i1', status: 'paid', created_at: '2026-12-02T12:00:00Z' },
      { id: 'i2', status: 'overdue', created_at: '2026-11-15T10:00:00Z' },
      { id: 'i3', status: 'unpaid', created_at: '2026-12-01T10:00:00Z' },
    ];
    const sortedInvs = sortByPriorityAndLatest(invs, {
      getStatus: (i) => i.status,
      priorityMap: INVOICE_STATUS_PRIORITY,
    });
    assert.deepEqual(
      sortedInvs.map((i) => i.id),
      ['i2', 'i3', 'i1']
    );

    const leads = [
      { id: 'l1', stage: 'lost', created_at: '2026-12-02T12:00:00Z' },
      { id: 'l2', stage: 'negotiation', created_at: '2026-12-01T10:00:00Z' },
      { id: 'l3', stage: 'new', created_at: '2026-11-28T10:00:00Z' },
    ];
    const sortedLeads = sortByPriorityAndLatest(leads, {
      getStatus: (l) => l.stage,
      priorityMap: LEAD_STAGE_PRIORITY,
    });
    assert.deepEqual(
      sortedLeads.map((l) => l.id),
      ['l3', 'l2', 'l1']
    );
  });

  test('Field Sales vasooli and TA/DA claims prioritize pending verification/approval above settled', () => {
    const vasooli = [
      { id: 'v1', status: 'verified', created_at: '2026-12-02T14:00:00Z' },
      { id: 'v2', status: 'pending_verification', created_at: '2026-12-01T10:00:00Z' },
      { id: 'v3', status: 'pending_verification', created_at: '2026-12-02T11:00:00Z' },
    ];
    const sortedVasooli = sortByPriorityAndLatest(vasooli, {
      getStatus: (v) => v.status,
      priorityMap: FIELD_COLLECTION_PRIORITY,
    });
    assert.deepEqual(
      sortedVasooli.map((v) => v.id),
      ['v3', 'v2', 'v1']
    );

    const tada = [
      { id: 'e1', status: 'paid', created_at: '2026-12-02T14:00:00Z' },
      { id: 'e2', status: 'pending', created_at: '2026-12-01T10:00:00Z' },
      { id: 'e3', status: 'approved', created_at: '2026-12-02T09:00:00Z' },
    ];
    const sortedTada = sortByPriorityAndLatest(tada, {
      getStatus: (e) => e.status,
      priorityMap: FIELD_EXPENSE_PRIORITY,
    });
    assert.deepEqual(
      sortedTada.map((e) => e.id),
      ['e2', 'e3', 'e1']
    );
  });
});
