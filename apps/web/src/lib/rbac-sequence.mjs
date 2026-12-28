/**
 * Sequential TOLAND ERP & Manufacturing Workflow Definition (Single Source of Truth)
 * Clean, plain-language labels across 5 numbered stages so any team member
 * can navigate effortlessly without truncated text.
 */

export const ERP_STAGE_ORDER = [
  '1. Materials & Stock',
  '2. Design & Specs',
  '3. Production & QC',
  '4. B2B & Dispatch',
  '5. Accounts & Staff',
];

export const COMMAND_PERMISSION_ITEMS = [
  { key: 'dashboard', label: 'Main Dashboard', href: '/admin', description: 'Live workspace overview' },
  { key: 'erp_sales_analytics', label: 'Sales & Profit Reports', href: '/admin/erp/sales-analytics', description: 'D2C vs B2B revenue, margins & top styles' },
];

export const STOREFRONT_PERMISSION_ITEMS = [
  { key: 'categories', label: 'Categories', href: '/admin/categories', description: 'Product categories & navigation' },
  { key: 'products', label: 'Products Catalog', href: '/admin/products', description: 'Catalog styles, variants & pricing' },
  { key: 'banners', label: 'Homepage Banners', href: '/admin/banners', description: 'Homepage hero slides & banners' },
  { key: 'coupons', label: 'Discount Coupons', href: '/admin/coupons', description: 'Discount codes & offers' },
  { key: 'orders', label: 'Online Orders', href: '/admin/orders', description: 'Process D2C orders & shipments' },
  { key: 'returns', label: 'Returns & Exchanges', href: '/admin/returns', description: '7-day return & exchange tickets' },
  { key: 'reviews', label: 'Customer Reviews', href: '/admin/reviews', description: 'Approve or manage customer reviews' },
];

export const ERP_PERMISSION_ITEMS = [
  { key: 'erp_overview', label: 'Factory Overview', href: '/admin/erp', description: '5-stage factory overview & alerts' },

  // Stage 1: Materials & Stock
  { key: 'erp_suppliers', label: 'Suppliers', href: '/admin/erp/suppliers', description: 'Fabric mills & trim vendors', subGroup: '1. Materials & Stock' },
  { key: 'erp_raw_materials', label: 'Raw Materials', href: '/admin/erp/raw-materials', description: 'Fabrics, trims & reorder levels', subGroup: '1. Materials & Stock' },
  { key: 'erp_purchase_orders', label: 'Purchase Orders', href: '/admin/erp/purchase-orders', description: 'Mill POs & GRN inward stock', subGroup: '1. Materials & Stock' },
  { key: 'erp_fabric_rolls', label: 'Fabric Rolls', href: '/admin/erp/fabric-rolls', description: 'Roll barcodes, shade lots & shrinkage', subGroup: '1. Materials & Stock' },
  { key: 'erp_stock_ledger', label: 'Stock Matrix & Ledger', href: '/admin/erp/stock-ledger', description: 'Raw & finished stock movements', subGroup: '1. Materials & Stock' },
  { key: 'erp_warehouse_bins', label: 'Warehouse Racks & Bins', href: '/admin/erp/warehouse-bins', description: 'Zone, rack & bin locations', subGroup: '1. Materials & Stock' },

  // Stage 2: Design & Specs
  { key: 'erp_tech_packs', label: 'Cutting & Size Chart', href: '/admin/erp/tech-packs', description: 'Size 28–38 naap, sikudan % & cutting sheet', subGroup: '2. Design & Specs' },
  { key: 'erp_boms', label: 'Material Formula (BOM)', href: '/admin/erp/boms', description: 'Per-piece fabric & trim recipes', subGroup: '2. Design & Specs' },
  { key: 'erp_washing_recipes', label: 'Washing Recipes', href: '/admin/erp/washing-recipes', description: 'Enzyme, pumice & wash cards', subGroup: '2. Design & Specs' },
  { key: 'erp_machines', label: 'Machines & Maintenance', href: '/admin/erp/machines', description: 'Machine assets & downtime logs', subGroup: '2. Design & Specs' },

  // Stage 3: Production & QC
  { key: 'erp_production', label: 'Production Batches', href: '/admin/erp/production', description: 'Cutting, stitching & finishing batches', subGroup: '3. Production & QC' },
  { key: 'erp_bundles', label: 'Floor Bundle QR', href: '/admin/erp/bundles', description: 'Bundle tickets & floor WIP scans', subGroup: '3. Production & QC' },
  { key: 'erp_job_work', label: 'Karigar Job Work & Wages', href: '/admin/erp/job-work', description: 'Outwork challans & finished pieces', subGroup: '3. Production & QC' },
  { key: 'erp_qc', label: 'Quality Check (QC)', href: '/admin/erp/qc', description: 'Roll, stage & final garment QC', subGroup: '3. Production & QC' },
  { key: 'erp_costing', label: 'Piece Costing', href: '/admin/erp/costing', description: 'Cost-per-piece, scrap & yield', subGroup: '3. Production & QC' },

  // Stage 4: B2B & Dispatch
  { key: 'erp_b2b_tiers', label: 'Wholesale Price Tiers', href: '/admin/erp/b2b-tiers', description: 'Wholesale MOQ slab pricing tiers', subGroup: '4. B2B & Dispatch' },
  { key: 'erp_wholesale', label: 'Wholesale Orders', href: '/admin/erp/wholesale', description: 'Wholesale quotes & buyer credit', subGroup: '4. B2B & Dispatch' },
  { key: 'erp_invoices', label: 'GST Invoices', href: '/admin/erp/invoices', description: 'GST tax invoices, E-Way bills & aging', subGroup: '4. B2B & Dispatch' },
  { key: 'erp_transporters', label: 'Dispatch & Bilty (LR)', href: '/admin/erp/transporters', description: 'Road carrier LR bilties & dispatch', subGroup: '4. B2B & Dispatch' },
  { key: 'erp_marketplaces', label: 'Amazon / Flipkart', href: '/admin/erp/marketplaces', description: 'Amazon & Flipkart orders & audit', subGroup: '4. B2B & Dispatch' },

  // Stage 5: Accounts & Staff
  { key: 'erp_payroll', label: 'Staff, Attendance & Salary', href: '/admin/erp/payroll', description: 'Employees, attendance, leaves & salary', subGroup: '5. Accounts & Staff' },
  { key: 'erp_expenses', label: 'Daily Expenses', href: '/admin/erp/expenses', description: 'Power, rent, spares & OpEx bills', subGroup: '5. Accounts & Staff' },
  { key: 'erp_payables', label: 'Supplier Dues (Payables)', href: '/admin/erp/payables', description: 'Supplier dues, advances & CN/DN', subGroup: '5. Accounts & Staff' },
  { key: 'erp_cash_bank', label: 'Cash, Galla & Bank', href: '/admin/erp/cash-bank', description: 'Galla cash, bank accounts & payouts', subGroup: '5. Accounts & Staff' },
  { key: 'erp_accounting', label: 'Day Book & P&L', href: '/admin/erp/accounting', description: 'Profit & Loss, Day Book & journals', subGroup: '5. Accounts & Staff' },
  { key: 'erp_gst_reports', label: 'GST Reports', href: '/admin/erp/gst-reports', description: 'Monthly GSTR-1, ITC, 3B & TDS/TCS', subGroup: '5. Accounts & Staff' },
];

export const CRM_PERMISSION_ITEMS = [
  { key: 'crm_leads', label: 'Leads & Inquiries', href: '/admin/crm/leads', description: 'Wholesale inquiries & deal stages' },
  { key: 'crm_field_sales', label: 'Field Sales & Vasooli', href: '/admin/crm/field-sales', description: 'Shop visits, sample kits & vasooli' },
  { key: 'crm_followups', label: 'Follow-up Reminders', href: '/admin/crm/followups', description: 'Call & WhatsApp reminders' },
  { key: 'crm_customers', label: 'Customer Directory', href: '/admin/crm/customers', description: 'Buyer directory & segments' },
  { key: 'crm_activities', label: 'Activity Timeline', href: '/admin/crm/activities', description: 'Sales interaction timeline' },
];

export const WHATSAPP_PERMISSION_ITEMS = [
  { key: 'wa_inbox', label: 'Live Chat Inbox', href: '/admin/whatsapp', description: 'Two-way chat & bridge status' },
  { key: 'wa_templates', label: 'Message Templates', href: '/admin/whatsapp/templates', description: 'Reusable message templates' },
  { key: 'wa_campaigns', label: 'Broadcast Campaigns', href: '/admin/whatsapp/campaigns', description: 'Broadcast campaigns' },
  { key: 'wa_autoreplies', label: 'Auto-Reply Bot', href: '/admin/whatsapp/auto-replies', description: 'Keyword & AI auto-replies' },
  { key: 'wa_settings', label: 'WhatsApp & Toland AI Setup', href: '/admin/whatsapp/settings', description: 'Pairing & rate limits' },
];

export function getSequentialErpSteps() {
  const stepCounts = {};
  return ERP_PERMISSION_ITEMS.filter((item) => item.key !== 'erp_overview' && item.subGroup).map(
    (item) => {
      const stageIdx = Math.max(0, ERP_STAGE_ORDER.indexOf(item.subGroup)) + 1;
      stepCounts[stageIdx] = (stepCounts[stageIdx] || 0) + 1;
      return {
        ...item,
        stageNumber: stageIdx,
        stageTitle: item.subGroup,
        stepNumberInStage: stepCounts[stageIdx],
        stepCode: `${stageIdx}.${stepCounts[stageIdx]}`,
      };
    }
  );
}
