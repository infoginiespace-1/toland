import {
  toEpochMs as _toEpochMs,
  sortByLatest as _sortByLatest,
  sortByPriorityAndLatest as _sortByPriorityAndLatest,
  getOrderPriorityRank as _getOrderPriorityRank,
  ORDER_STATUS_PRIORITY,
  RETURN_STATUS_PRIORITY,
  REVIEW_STATUS_PRIORITY,
  PRODUCT_ACTIVE_PRIORITY,
  LEAD_STAGE_PRIORITY,
  CUSTOMER_STAGE_PRIORITY,
  FOLLOWUP_STATUS_PRIORITY,
  CAMPAIGN_STATUS_PRIORITY,
  PRODUCTION_STATUS_PRIORITY,
  PO_STATUS_PRIORITY,
  QC_STATUS_PRIORITY,
  WHOLESALE_STATUS_PRIORITY,
  INVOICE_STATUS_PRIORITY,
  PAYROLL_STATUS_PRIORITY,
  JOBWORK_STATUS_PRIORITY,
  MACHINE_STATUS_PRIORITY,
  FABRIC_ROLL_STATUS_PRIORITY,
  BUNDLE_STATUS_PRIORITY,
  TECHPACK_STATUS_PRIORITY,
  BILTY_STATUS_PRIORITY,
  MARKETPLACE_ORDER_PRIORITY,
  FIELD_COLLECTION_PRIORITY,
  FIELD_EXPENSE_PRIORITY,
  FIELD_KIT_PRIORITY,
  LEAVE_STATUS_PRIORITY,
  SALARY_SLIP_PRIORITY,
} from './admin-sort-core.mjs';

export interface PrioritySortOptions<T> {
  getStatus?: (item: T) => string | boolean | null | undefined;
  priorityMap?: Record<string, number>;
  getDate?: (item: T) => string | null | undefined;
  getFallbackDate?: (item: T) => string | null | undefined;
  getExtraRank?: (item: T) => number | undefined;
  defaultPriority?: number;
}

export function toEpochMs(value?: string | number | Date | null): number {
  return _toEpochMs(value);
}

export function sortByLatest<T>(
  items: readonly T[],
  getPrimaryDate?: (item: T) => string | null | undefined,
  getFallbackDate?: (item: T) => string | null | undefined
): T[] {
  return _sortByLatest(items as any, getPrimaryDate as any, getFallbackDate as any) as T[];
}

export function sortByPriorityAndLatest<T>(
  items: readonly T[],
  options: PrioritySortOptions<T>
): T[] {
  return _sortByPriorityAndLatest(items as any, options as any) as T[];
}

export function getOrderPriorityRank(order: any): number {
  return _getOrderPriorityRank(order);
}

export {
  ORDER_STATUS_PRIORITY,
  RETURN_STATUS_PRIORITY,
  REVIEW_STATUS_PRIORITY,
  PRODUCT_ACTIVE_PRIORITY,
  LEAD_STAGE_PRIORITY,
  CUSTOMER_STAGE_PRIORITY,
  FOLLOWUP_STATUS_PRIORITY,
  CAMPAIGN_STATUS_PRIORITY,
  PRODUCTION_STATUS_PRIORITY,
  PO_STATUS_PRIORITY,
  QC_STATUS_PRIORITY,
  WHOLESALE_STATUS_PRIORITY,
  INVOICE_STATUS_PRIORITY,
  PAYROLL_STATUS_PRIORITY,
  JOBWORK_STATUS_PRIORITY,
  MACHINE_STATUS_PRIORITY,
  FABRIC_ROLL_STATUS_PRIORITY,
  BUNDLE_STATUS_PRIORITY,
  TECHPACK_STATUS_PRIORITY,
  BILTY_STATUS_PRIORITY,
  MARKETPLACE_ORDER_PRIORITY,
  FIELD_COLLECTION_PRIORITY,
  FIELD_EXPENSE_PRIORITY,
  FIELD_KIT_PRIORITY,
  LEAVE_STATUS_PRIORITY,
  SALARY_SLIP_PRIORITY,
};
