/**
 * Sequential TOLAND ERP & Manufacturing Workflow Definition (Single Source of Truth)
 * Top-to-bottom operational flow across 5 numbered stages so Super Admin & Factory
 * teams always know what step comes before and after each module.
 */

export const ERP_STAGE_ORDER = [
  '1. Procurement & Inward Stock',
  '2. R&D, Specs & Floor Setup',
  '3. Production, Job Work & QC',
  '4. B2B, Marketplaces & Dispatch',
  '5. Payroll, Finance & GST Filing',
];

export const COMMAND_PERMISSION_ITEMS = [
  { key: 'dashboard', label: 'Main Overview', href: '/admin', description: 'Role-adaptive live workspace overview' },
  { key: 'erp_sales_analytics', label: 'Omnichannel Sales Radar', href: '/admin/erp/sales-analytics', description: 'D2C vs B2B revenue, COD/prepaid ratios, margins & top styles' },
];

export const STOREFRONT_PERMISSION_ITEMS = [
  { key: 'categories', label: 'Categories', href: '/admin/categories', description: 'Define product categories & navigation first' },
  { key: 'products', label: 'Products Catalog', href: '/admin/products', description: 'Create, edit & price catalog SKUs' },
  { key: 'banners', label: 'Banners', href: '/admin/banners', description: 'Hero slides & promotional media' },
  { key: 'coupons', label: 'Coupons', href: '/admin/coupons', description: 'Promo codes & checkout discounts' },
  { key: 'orders', label: 'Orders & Shipments', href: '/admin/orders', description: 'Process orders, AWB & invoices' },
  { key: 'returns', label: 'Returns & Exchanges', href: '/admin/returns', description: 'Handle 7-day exchange tickets' },
  { key: 'reviews', label: 'Customer Reviews', href: '/admin/reviews', description: 'Approve, feature or remove reviews' },
];

export const ERP_PERMISSION_ITEMS = [
  { key: 'erp_overview', label: 'ERP Command Overview', href: '/admin/erp', description: 'Live 5-stage factory capacity, alerts & pipeline map' },

  // Stage 1: Procurement & Inward Stock
  { key: 'erp_suppliers', label: 'Suppliers Directory', href: '/admin/erp/suppliers', description: 'Add fabric mills & trim vendors first', subGroup: '1. Procurement & Inward Stock' },
  { key: 'erp_raw_materials', label: 'Raw Materials Catalog', href: '/admin/erp/raw-materials', description: 'Define fabrics, trims, GSM & reorder levels', subGroup: '1. Procurement & Inward Stock' },
  { key: 'erp_purchase_orders', label: 'Purchase Orders (GRN)', href: '/admin/erp/purchase-orders', description: 'Issue POs to mills & receive GRN inward stock', subGroup: '1. Procurement & Inward Stock' },
  { key: 'erp_fabric_rolls', label: 'Fabric Roll Master', href: '/admin/erp/fabric-rolls', description: 'Log thaan barcodes, shade lots & shrinkage wash tests', subGroup: '1. Procurement & Inward Stock' },
  { key: 'erp_stock_ledger', label: 'Stock In/Out Ledger', href: '/admin/erp/stock-ledger', description: 'Audit every raw & finished stock movement', subGroup: '1. Procurement & Inward Stock' },
  { key: 'erp_warehouse_bins', label: 'Warehouse Bins & Racks', href: '/admin/erp/warehouse-bins', description: 'Map zone, rack & bin locations with capacity', subGroup: '1. Procurement & Inward Stock' },

  // Stage 2: R&D, Specs & Floor Setup
  { key: 'erp_tech_packs', label: 'Tech Packs & Specs', href: '/admin/erp/tech-packs', description: 'Garment POM specs & pre-production Gold Seal sign-off', subGroup: '2. R&D, Specs & Floor Setup' },
  { key: 'erp_boms', label: 'Bill of Materials (BOM)', href: '/admin/erp/boms', description: 'Per-piece fabric, thread & trim consumption recipes', subGroup: '2. R&D, Specs & Floor Setup' },
  { key: 'erp_washing_recipes', label: 'Denim Washing Recipes', href: '/admin/erp/washing-recipes', description: 'Standard enzyme, pumice & chemical laundry cards', subGroup: '2. R&D, Specs & Floor Setup' },
  { key: 'erp_machines', label: 'Sewing Machine Assets', href: '/admin/erp/machines', description: 'Line readiness, preventive service & downtime logs', subGroup: '2. R&D, Specs & Floor Setup' },

  // Stage 3: Production, Job Work & QC
  { key: 'erp_production', label: 'Production Runs (Batches)', href: '/admin/erp/production', description: 'Launch cutting, stitching, washing & finishing batches', subGroup: '3. Production, Job Work & QC' },
  { key: 'erp_bundles', label: 'Bundle QR Tracking', href: '/admin/erp/bundles', description: 'Cutting bundle tickets & real-time floor WIP scans', subGroup: '3. Production, Job Work & QC' },
  { key: 'erp_job_work', label: 'Karigar & Job Work', href: '/admin/erp/job-work', description: 'Issue outwork challans & receive finished pieces', subGroup: '3. Production, Job Work & QC' },
  { key: 'erp_qc', label: 'QC & Defect Lab', href: '/admin/erp/qc', description: 'Roll, inline stage & final garment pass/rework checks', subGroup: '3. Production, Job Work & QC' },
  { key: 'erp_costing', label: 'Landed Costing & Yield', href: '/admin/erp/costing', description: 'Verify true cost-per-piece, scrap & stage throughput', subGroup: '3. Production, Job Work & QC' },

  // Stage 4: B2B, Marketplaces & Dispatch
  { key: 'erp_b2b_tiers', label: 'B2B Price Tiers', href: '/admin/erp/b2b-tiers', description: 'Configure wholesale MOQ slab pricing tiers', subGroup: '4. B2B, Marketplaces & Dispatch' },
  { key: 'erp_wholesale', label: 'B2B Quotes & Khata', href: '/admin/erp/wholesale', description: 'Create wholesale proforma quotes & track buyer credit', subGroup: '4. B2B, Marketplaces & Dispatch' },
  { key: 'erp_invoices', label: 'B2B GST Invoices & Aging', href: '/admin/erp/invoices', description: 'Generate HSN 6203 tax invoices, E-Way bills & aging', subGroup: '4. B2B, Marketplaces & Dispatch' },
  { key: 'erp_transporters', label: 'Transporters & Bilty (LR)', href: '/admin/erp/transporters', description: 'Book road carrier LR bilties & track dispatch', subGroup: '4. B2B, Marketplaces & Dispatch' },
  { key: 'erp_marketplaces', label: 'Amazon & Flipkart Radar', href: '/admin/erp/marketplaces', description: 'Channel label OCR sales, MTR & weight audit', subGroup: '4. B2B, Marketplaces & Dispatch' },

  // Stage 5: Payroll, Finance & GST Filing
  { key: 'erp_payroll', label: 'Employees, Attendance & Payroll', href: '/admin/erp/payroll', description: 'Unified employee directory, daily bulk attendance, leaves, monthly salary & karigar wages', subGroup: '5. Payroll, Finance & GST Filing' },
  { key: 'erp_expenses', label: 'Factory Expenses (OpEx)', href: '/admin/erp/expenses', description: 'Power, rent, spares, chemicals & ITC input bills', subGroup: '5. Payroll, Finance & GST Filing' },
  { key: 'erp_payables', label: 'Payables, Advances & CN/DN', href: '/admin/erp/payables', description: 'Supplier dues, karigar advances & credit/debit notes', subGroup: '5. Payroll, Finance & GST Filing' },
  { key: 'erp_cash_bank', label: 'Cash, Bank & Reconciliation', href: '/admin/erp/cash-bank', description: 'Galla cash drawer, bank ledger & payout match', subGroup: '5. Payroll, Finance & GST Filing' },
  { key: 'erp_accounting', label: 'Accounts, P&L & Day Book', href: '/admin/erp/accounting', description: 'Live Profit & Loss statement, Day Book & journals', subGroup: '5. Payroll, Finance & GST Filing' },
  { key: 'erp_gst_reports', label: 'GST Reports (GSTR-1/3B/ITC)', href: '/admin/erp/gst-reports', description: 'Monthly GSTR-1, ITC, Net 3B & TDS/TCS filings', subGroup: '5. Payroll, Finance & GST Filing' },
];

export const CRM_PERMISSION_ITEMS = [
  { key: 'crm_leads', label: 'B2B Leads Pipeline', href: '/admin/crm/leads', description: 'Wholesale inquiries & deal stages' },
  { key: 'crm_field_sales', label: 'Field Sales & Market Beats', href: '/admin/crm/field-sales', description: 'Shop check-ins, sample kits, quick B2B booking, vasooli & TA/DA' },
  { key: 'crm_followups', label: 'Scheduled Follow-ups', href: '/admin/crm/followups', description: 'Call & WhatsApp task reminders' },
  { key: 'crm_customers', label: 'Customer Directory', href: '/admin/crm/customers', description: 'Buyer profiles & tiers' },
  { key: 'crm_activities', label: 'Activity Audit Feed', href: '/admin/crm/activities', description: 'Sales interaction timeline' },
];

export const WHATSAPP_PERMISSION_ITEMS = [
  { key: 'wa_inbox', label: 'Live Inbox & Bridge', href: '/admin/whatsapp', description: 'Two-way chat & connection status' },
  { key: 'wa_templates', label: 'Message Templates', href: '/admin/whatsapp/templates', description: 'Reusable spintax/alert templates' },
  { key: 'wa_campaigns', label: 'Broadcast Campaigns', href: '/admin/whatsapp/campaigns', description: 'Segment outreach campaigns' },
  { key: 'wa_autoreplies', label: 'Auto-Reply Bot', href: '/admin/whatsapp/auto-replies', description: 'Keyword/regex auto-responders' },
  { key: 'wa_settings', label: 'Anti-Ban Engine & Pairing', href: '/admin/whatsapp/settings', description: 'Rate limits, warmup & bridge pairing' },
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
