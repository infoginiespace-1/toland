/**
 * Pure runtime sorting helpers and domain priority maps for TOLAND Admin Panel.
 * Shared across Next.js client/server modules (via admin-sort.ts) and Node unit tests.
 */

export function toEpochMs(value) {
  if (value === null || value === undefined || value === '') return 0;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  const t = new Date(String(value)).getTime();
  return Number.isFinite(t) ? t : 0;
}

function defaultGetDate(item) {
  return item?.created_at ?? item?.createdAt ?? item?.updated_at ?? null;
}

function defaultGetFallbackDate(item) {
  return item?.updated_at ?? item?.created_at ?? item?.createdAt ?? null;
}

export function sortByLatest(
  items,
  getPrimaryDate = defaultGetDate,
  getFallbackDate = defaultGetFallbackDate
) {
  if (!Array.isArray(items) || items.length <= 1) {
    return Array.isArray(items) ? [...items] : [];
  }
  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const aTime =
        toEpochMs(getPrimaryDate(a.item)) || toEpochMs(getFallbackDate(a.item));
      const bTime =
        toEpochMs(getPrimaryDate(b.item)) || toEpochMs(getFallbackDate(b.item));
      if (bTime !== aTime) return bTime - aTime;
      return a.idx - b.idx;
    })
    .map((x) => x.item);
}

export function sortByPriorityAndLatest(items, options = {}) {
  if (!Array.isArray(items) || items.length <= 1) {
    return Array.isArray(items) ? [...items] : [];
  }

  const {
    getStatus,
    priorityMap = {},
    getDate = defaultGetDate,
    getFallbackDate = defaultGetFallbackDate,
    getExtraRank,
    defaultPriority = 50,
  } = options;

  const getRank = (item) => {
    if (typeof getExtraRank === 'function') {
      const customRank = getExtraRank(item);
      if (typeof customRank === 'number' && Number.isFinite(customRank)) {
        return customRank;
      }
    }
    if (typeof getStatus !== 'function') return defaultPriority;
    const raw = getStatus(item);
    if (raw === null || raw === undefined) return defaultPriority;
    const key = String(raw).trim().toLowerCase();
    return Object.prototype.hasOwnProperty.call(priorityMap, key)
      ? priorityMap[key]
      : defaultPriority;
  };

  return items
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const rankDiff = getRank(a.item) - getRank(b.item);
      if (rankDiff !== 0) return rankDiff;

      const aTime =
        toEpochMs(getDate(a.item)) || toEpochMs(getFallbackDate(a.item));
      const bTime =
        toEpochMs(getDate(b.item)) || toEpochMs(getFallbackDate(b.item));
      if (bTime !== aTime) return bTime - aTime;

      return a.idx - b.idx;
    })
    .map((x) => x.item);
}

export const ORDER_STATUS_PRIORITY = {
  pending: 1,
  confirmed: 2,
  packed: 3,
  shipped: 4,
  delivered: 5,
  returned: 6,
  cancelled: 7,
};

export function getOrderPriorityRank(order) {
  if (!order) return 50;
  if (
    order.payment_method === 'upi' &&
    order.payment_status === 'pending' &&
    order.status !== 'cancelled' &&
    order.status !== 'returned'
  ) {
    return 0;
  }
  const key = String(order.status || '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(ORDER_STATUS_PRIORITY, key)
    ? ORDER_STATUS_PRIORITY[key]
    : 50;
}

export const RETURN_STATUS_PRIORITY = {
  return_requested: 0,
  exchange_requested: 0,
  exchange_approved: 1,
  exchange_dispatched: 2,
  return_refunded: 3,
  return_rejected: 4,
};

export const REVIEW_STATUS_PRIORITY = {
  pending: 0,
  approved: 1,
  rejected: 2,
};

export const PRODUCT_ACTIVE_PRIORITY = {
  true: 0,
  active: 0,
  false: 1,
  inactive: 1,
};

export const LEAD_STAGE_PRIORITY = {
  new: 0,
  negotiation: 1,
  sample_sent: 2,
  contacted: 3,
  converted: 4,
  lost: 5,
};

export const CUSTOMER_STAGE_PRIORITY = {
  vip: 0,
  wholesale: 1,
  active_buyer: 2,
  prospect: 3,
  lead: 4,
  dormant: 5,
  inactive: 5,
};

export const FOLLOWUP_STATUS_PRIORITY = {
  pending: 0,
  false: 0,
  completed: 1,
  done: 1,
  true: 1,
};

export const CAMPAIGN_STATUS_PRIORITY = {
  running: 0,
  scheduled: 1,
  paused: 2,
  draft: 3,
  completed: 4,
  cancelled: 5,
};

export const PRODUCTION_STATUS_PRIORITY = {
  in_progress: 0,
  planned: 1,
  completed: 2,
  cancelled: 3,
};

export const PO_STATUS_PRIORITY = {
  partial: 0,
  ordered: 1,
  received: 2,
  cancelled: 3,
};

export const QC_STATUS_PRIORITY = {
  pending: 0,
  failed: 1,
  rework_required: 2,
  rework: 2,
  passed: 3,
};

export const WHOLESALE_STATUS_PRIORITY = {
  pending: 0,
  quote: 0,
  confirmed: 1,
  packed: 2,
  dispatched: 3,
  delivered: 4,
  cancelled: 5,
};

export const INVOICE_STATUS_PRIORITY = {
  overdue: 0,
  unpaid: 1,
  partial: 2,
  paid: 3,
  cancelled: 4,
};

export const PAYROLL_STATUS_PRIORITY = {
  pending: 0,
  partial: 1,
  carried_forward: 1,
  paid: 2,
};

export const JOBWORK_STATUS_PRIORITY = {
  issued: 0,
  partial_return: 1,
  completed: 2,
  settled: 2,
  cancelled: 3,
};

export const MACHINE_STATUS_PRIORITY = {
  breakdown: 0,
  maintenance: 1,
  idle: 2,
  running: 3,
};

export const FABRIC_ROLL_STATUS_PRIORITY = {
  on_cutting_table: 0,
  in_stock: 1,
  consumed: 2,
  damaged: 3,
};

export const BUNDLE_STATUS_PRIORITY = {
  qc_hold: 0,
  cutting: 1,
  in_progress: 1,
  stitched: 2,
  completed: 3,
};

export const TECHPACK_STATUS_PRIORITY = {
  pending_review: 0,
  revision_needed: 1,
  draft: 2,
  approved: 3,
  archived: 4,
};

export const BILTY_STATUS_PRIORITY = {
  booked: 0,
  in_transit: 1,
  delivered: 2,
  cancelled: 3,
};

export const MARKETPLACE_ORDER_PRIORITY = {
  pending: 0,
  rto_initiated: 1,
  rto: 1,
  returned: 1,
  return: 1,
  shipped: 2,
  delivered: 3,
  settled: 4,
  cancelled: 5,
};

export const FIELD_COLLECTION_PRIORITY = {
  pending_verification: 0,
  verified: 1,
  rejected: 2,
};

export const FIELD_EXPENSE_PRIORITY = {
  pending: 0,
  approved: 1,
  paid: 2,
  rejected: 3,
};

export const FIELD_KIT_PRIORITY = {
  issued: 0,
  partial_returned: 1,
  returned: 2,
  closed: 3,
};

export const LEAVE_STATUS_PRIORITY = {
  pending: 0,
  approved: 1,
  rejected: 2,
};

export const SALARY_SLIP_PRIORITY = {
  pending: 0,
  paid: 1,
};
