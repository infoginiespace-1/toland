const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

/**
 * Dependency graph of child tables referencing a parent table via foreign keys.
 * Used by both Master Data Studio and individual module DELETE routes so
 * deleting a parent record never fails with a foreign key constraint error.
 */
export const CHILD_DEPS: Record<string, Array<{ table: string; fk: string }>> = {
  erp_karigars: [
    { table: 'erp_bundle_scans', fk: 'karigar_id' },
    { table: 'erp_job_work_challans', fk: 'karigar_id' },
    { table: 'erp_karigar_wages', fk: 'karigar_id' },
    { table: 'erp_karigar_advances', fk: 'karigar_id' },
    { table: 'erp_karigar_attendance', fk: 'karigar_id' },
  ],
  erp_employees: [
    { table: 'erp_employee_attendance', fk: 'employee_id' },
    { table: 'erp_employee_leaves', fk: 'employee_id' },
    { table: 'erp_employee_advances', fk: 'employee_id' },
    { table: 'erp_salary_slips', fk: 'employee_id' },
  ],
  erp_production_bundles: [{ table: 'erp_bundle_scans', fk: 'bundle_id' }],
  production_orders: [
    { table: 'erp_bundle_scans', fk: 'production_order_id' },
    { table: 'erp_production_bundles', fk: 'production_order_id' },
    { table: 'erp_qc_inspections', fk: 'production_order_id' },
    { table: 'erp_job_work_challans', fk: 'production_order_id' },
    { table: 'production_stages', fk: 'production_order_id' },
  ],
  product_variants: [
    { table: 'order_items', fk: 'variant_id' },
    { table: 'production_orders', fk: 'variant_id' },
  ],
  products: [
    { table: 'boms', fk: 'product_id' },
    { table: 'production_orders', fk: 'product_id' },
    { table: 'reviews', fk: 'product_id' },
    { table: 'erp_tech_packs', fk: 'product_id' },
    { table: 'erp_costings', fk: 'product_id' },
    { table: 'product_variants', fk: 'product_id' },
  ],
  raw_materials: [
    { table: 'boms', fk: 'raw_material_id' },
    { table: 'erp_fabric_rolls', fk: 'raw_material_id' },
    { table: 'erp_qc_inspections', fk: 'raw_material_id' },
    { table: 'purchase_order_items', fk: 'raw_material_id' },
  ],
  purchase_orders: [
    { table: 'purchase_order_items', fk: 'purchase_order_id' },
    { table: 'erp_supplier_ledger', fk: 'po_id' },
    { table: 'erp_accounting_vouchers', fk: 'ref_po_id' },
  ],
  suppliers: [
    { table: 'purchase_orders', fk: 'supplier_id' },
    { table: 'erp_supplier_ledger', fk: 'supplier_id' },
  ],
  orders: [
    { table: 'order_items', fk: 'order_id' },
    { table: 'order_status_history', fk: 'order_id' },
    { table: 'payments', fk: 'order_id' },
    { table: 'invoices', fk: 'order_id' },
    { table: 'shipments', fk: 'order_id' },
    { table: 'returns', fk: 'order_id' },
  ],
  erp_transporters: [{ table: 'erp_shipment_bilty', fk: 'transporter_id' }],
  erp_wholesale_orders: [
    { table: 'erp_b2b_invoices', fk: 'wholesale_order_id' },
    { table: 'field_visits', fk: 'wholesale_order_id' },
    { table: 'field_collections', fk: 'wholesale_order_id' },
  ],
  erp_b2b_invoices: [
    { table: 'erp_shipment_bilty', fk: 'invoice_id' },
    { table: 'erp_accounting_vouchers', fk: 'ref_invoice_id' },
  ],
  erp_financial_accounts: [
    { table: 'erp_accounting_vouchers', fk: 'account_id' },
    { table: 'erp_accounting_vouchers', fk: 'contra_account_id' },
  ],
  customers_crm: [
    { table: 'activities', fk: 'customer_id' },
    { table: 'followups', fk: 'customer_id' },
  ],
  leads: [
    { table: 'activities', fk: 'lead_id' },
    { table: 'followups', fk: 'lead_id' },
    { table: 'field_visits', fk: 'lead_id' },
  ],
};

/**
 * Recursively deletes child dependencies first, then deletes the target rows.
 * Pass `ids = null` to clear the entire table.
 */
export async function deleteRowsWithCascade(
  adminDb: any,
  table: string,
  ids: string[] | null,
  visited = new Set<string>()
): Promise<void> {
  const visitKey = `${table}:${ids ? ids.join(',') : 'ALL'}`;
  if (visited.has(visitKey)) return;
  visited.add(visitKey);

  const deps = CHILD_DEPS[table] || [];
  if (deps.length > 0) {
    let targetIds = ids;
    if (!targetIds) {
      const { data: rows } = await adminDb.from(table).select('id').limit(2000);
      targetIds = Array.isArray(rows) ? rows.map((r: any) => r.id).filter(Boolean) : [];
    }

    if (targetIds && targetIds.length > 0) {
      for (const dep of deps) {
        try {
          const { data: childRows } = await adminDb
            .from(dep.table)
            .select('id')
            .in(dep.fk, targetIds)
            .limit(2000);
          const childIds = Array.isArray(childRows)
            ? childRows.map((r: any) => r.id).filter(Boolean)
            : [];
          if (childIds.length > 0) {
            await deleteRowsWithCascade(adminDb, dep.table, childIds, visited);
          }
        } catch {
          // Best-effort child cleanup (table may not exist in all environments)
        }
      }
    }
  }

  if (ids && ids.length > 0) {
    const { error } = await adminDb.from(table).delete().in('id', ids);
    if (error) throw error;
  } else if (ids === null) {
    const { error } = await adminDb.from(table).delete().neq('id', ZERO_UUID);
    if (error) throw error;
  }
}
