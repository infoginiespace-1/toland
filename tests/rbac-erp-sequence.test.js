import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  ERP_STAGE_ORDER,
  ERP_PERMISSION_ITEMS,
  COMMAND_PERMISSION_ITEMS,
  STOREFRONT_PERMISSION_ITEMS,
  CRM_PERMISSION_ITEMS,
  WHATSAPP_PERMISSION_ITEMS,
  getSequentialErpSteps,
} from '../apps/web/src/lib/rbac-sequence.mjs';

describe('ERP & Manufacturing Top-to-Bottom Workflow Sequence', () => {
  test('Organizes ERP modules into 5 sequential operational stages', () => {
    assert.equal(ERP_STAGE_ORDER.length, 5);
    assert.deepEqual(ERP_STAGE_ORDER, [
      '1. Procurement & Inward Stock',
      '2. R&D, Specs & Floor Setup',
      '3. Production, Job Work & QC',
      '4. B2B, Marketplaces & Dispatch',
      '5. Payroll, Finance & GST Filing',
    ]);
  });

  test('Orders Procurement before R&D, R&D before Production, Production before Dispatch, and Dispatch before Finance/GST', () => {
    const steps = getSequentialErpSteps();
    const keys = steps.map((s) => s.key);
    const indexOf = (k) => keys.indexOf(k);

    // Stage 1 internal order
    assert.ok(indexOf('erp_suppliers') < indexOf('erp_raw_materials'));
    assert.ok(indexOf('erp_raw_materials') < indexOf('erp_purchase_orders'));
    assert.ok(indexOf('erp_purchase_orders') < indexOf('erp_fabric_rolls'));
    assert.ok(indexOf('erp_fabric_rolls') < indexOf('erp_stock_ledger'));
    assert.ok(indexOf('erp_stock_ledger') < indexOf('erp_warehouse_bins'));

    // Stage 2 internal order
    assert.ok(indexOf('erp_warehouse_bins') < indexOf('erp_tech_packs'));
    assert.ok(indexOf('erp_tech_packs') < indexOf('erp_boms'));
    assert.ok(indexOf('erp_boms') < indexOf('erp_washing_recipes'));
    assert.ok(indexOf('erp_washing_recipes') < indexOf('erp_machines'));

    // Stage 3 internal order (including Landed Costing at end of production/QC)
    assert.ok(indexOf('erp_machines') < indexOf('erp_production'));
    assert.ok(indexOf('erp_production') < indexOf('erp_bundles'));
    assert.ok(indexOf('erp_bundles') < indexOf('erp_job_work'));
    assert.ok(indexOf('erp_job_work') < indexOf('erp_qc'));
    assert.ok(indexOf('erp_qc') < indexOf('erp_costing'));

    // Stage 4 internal order (Quotes -> GST Invoices -> Bilty Dispatch -> Marketplaces)
    assert.ok(indexOf('erp_costing') < indexOf('erp_b2b_tiers'));
    assert.ok(indexOf('erp_b2b_tiers') < indexOf('erp_wholesale'));
    assert.ok(indexOf('erp_wholesale') < indexOf('erp_invoices'));
    assert.ok(indexOf('erp_invoices') < indexOf('erp_transporters'));
    assert.ok(indexOf('erp_transporters') < indexOf('erp_marketplaces'));

    // Stage 5 internal order (Wages & OpEx -> Payables -> Bank Match -> P&L -> GST Reports)
    assert.ok(indexOf('erp_marketplaces') < indexOf('erp_payroll'));
    assert.ok(indexOf('erp_payroll') < indexOf('erp_expenses'));
    assert.ok(indexOf('erp_expenses') < indexOf('erp_payables'));
    assert.ok(indexOf('erp_payables') < indexOf('erp_cash_bank'));
    assert.ok(indexOf('erp_cash_bank') < indexOf('erp_accounting'));
    assert.ok(indexOf('erp_accounting') < indexOf('erp_gst_reports'));
  });

  test('Preserves all 46 granular group permissions cleanly without duplicates or broken stage mapping', () => {
    const allItems = [
      ...COMMAND_PERMISSION_ITEMS,
      ...STOREFRONT_PERMISSION_ITEMS,
      ...ERP_PERMISSION_ITEMS,
      ...CRM_PERMISSION_ITEMS,
      ...WHATSAPP_PERMISSION_ITEMS,
    ];
    const keys = allItems.map((i) => i.key);
    assert.equal(keys.length, 46);
    assert.equal(new Set(keys).size, 46);
    assert.ok(CRM_PERMISSION_ITEMS.some((i) => i.key === 'crm_field_sales'));

    const steps = getSequentialErpSteps();
    assert.equal(steps.length, 26);
    assert.equal(steps[0].stepCode, '1.1');
    assert.equal(steps[steps.length - 1].stepCode, '5.6');
  });
});
