import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Resvg } from '@resvg/resvg-js';

export type ReportFormat = 'pdf' | 'xlsx' | 'image';

export interface GeneratedCopilotDocument {
  fileName: string;
  mimetype: string;
  base64: string;
  caption: string;
  format: ReportFormat;
}

export interface ReportDataset {
  key: string;
  title: string;
  subtitle: string;
  filenameSlug: string;
  columns: string[];
  rows: (string | number)[][];
  rowDates?: string[];
  summaryLines: string[];
  singleInvoice?: any;
}

export interface CopilotRawCollections {
  orders: any[];
  b2bInvoices: any[];
  wholesaleOrders: any[];
  products: any[];
  variants: any[];
  rawMaterials: any[];
  fabricRolls?: any[];
  productionOrders: any[];
  qcInspections?: any[];
  karigars: any[];
  karigarChallans?: any[];
  employees: any[];
  todayAtt: any[];
  salarySlips?: any[];
  fieldVisits: any[];
  collections?: any[];
  expenses: any[];
  accounts: any[];
  purchaseOrders?: any[];
  suppliers?: any[];
  coupons?: any[];
  shipments?: any[];
  customersCrm: any[];
  leads: any[];
  partyLedger?: any[];
  mktOrders?: any[];
  mktSettlements?: any[];
  dynamicModules?: Record<string, any>;
}

function fmtRs(val: any): string {
  const num = Number(val || 0);
  return `Rs. ${Math.round(num).toLocaleString('en-IN')}`;
}

function safeStr(val: any, maxLen = 42): string {
  const s = String(val ?? '-').replace(/[\r\n]+/g, ' ').trim();
  return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s || '-';
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeCompact(val: any): string {
  return String(val ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const REPORT_STOP_TOKENS = new Set([
  'pdf', 'excel', 'xlsx', 'xls', 'csv', 'sheet', 'spreadsheet', 'image', 'img', 'png', 'jpg',
  'photo', 'pic', 'chart', 'card', 'report', 'document', 'statement', 'bhejo', 'dikhao', 'batao',
  'invoice', 'invoices', 'bill', 'bills', 'order', 'orders', 'stock', 'inventory', 'wholesale',
  'karigar', 'karigars', 'challan', 'challans', 'employee', 'employees', 'attendance', 'customer',
  'customers', 'expense', 'expenses', 'production', 'raw', 'material', 'materials', 'summary', 'data',
  'payroll', 'salary', 'slip', 'slips', 'ledger', 'khata', 'voucher', 'vouchers', 'bilty', 'shipment',
  'shipments', 'transporter', 'transporters', 'warehouse', 'bin', 'bins', 'fabric', 'roll', 'rolls',
  'machine', 'machines', 'bundle', 'bundles', 'bom', 'boms', 'costing', 'supplier', 'suppliers',
  'purchase', 'marketplace', 'amazon', 'flipkart', 'meesho', 'lead', 'leads', 'followup', 'followups',
  'field', 'visit', 'visits', 'vasooli', 'collection', 'collections', 'return', 'returns', 'coupon',
  'coupons', 'campaign', 'campaigns', 'today', 'yesterday', 'month', 'aaj', 'kal', 'mahine', 'mahina',
  'qc', 'inspection', 'inspections', 'advance', 'advances', 'leave', 'leaves', 'wage', 'wages',
]);

/**
 * Detects requested export format(s) and target ERP/CRM dataset from the owner's message.
 */
export function detectReportIntent(message: string): {
  formats: ReportFormat[];
  datasetKey: string;
} {
  const q = message.toLowerCase();
  const formats: ReportFormat[] = [];

  if (/\b(pdf|document|statement|doc|docs)\b/i.test(q)) formats.push('pdf');
  if (/\b(excel|xlsx|xls|csv|sheet|spreadsheet)\b/i.test(q)) formats.push('xlsx');
  if (
    /\b(summary\s+image|report\s+image|chart|card|png|snapshot\s+image)\b/i.test(q) ||
    (/\b(image|photo|pic)\b/i.test(q) &&
      /\b(order|stock|inventory|attendance|employee|invoice|expense|karigar|challan|customer|lead|production|wholesale|report|summary|data|payroll|salary|ledger|khata|bilty|qc|marketplace|return|supplier|purchase)\b/i.test(
        q
      ))
  ) {
    formats.push('image');
  }
  if (
    formats.length === 0 &&
    /\b(report|hisab|file|export|download)\b/i.test(q) &&
    /\b(bhejo|dikhao|do|dena|chahiye|send|generate|export|download)\b/i.test(q)
  ) {
    formats.push('pdf');
  }

  let datasetKey = 'overview';
  if (/\b(karigar\s*wage|karigar\s*hisab|karigar\s*advance|majdoor\s*wage)\b/i.test(q)) {
    datasetKey = 'karigar_wages';
  } else if (/\b(karigar|challan|job\s*work|stitching)\b/i.test(q)) {
    datasetKey = 'karigar_challans';
  } else if (/\b(salary|payroll|payslip|slip|employee\s*advance|leave|chutti)\b/i.test(q)) {
    datasetKey = 'payroll';
  } else if (/\b(employee|staff|attendance|present|absent|hajri|fse|hr)\b/i.test(q)) {
    datasetKey = 'employees_attendance';
  } else if (/\b(fabric\s*roll|roll\s*no|shrinkage|gsm)\b/i.test(q)) {
    datasetKey = 'fabric_rolls';
  } else if (/\b(raw\s*material|fabric|denim|button|zipper)\b/i.test(q)) {
    datasetKey = 'raw_materials';
  } else if (/\b(stock\s*ledger|stock\s*movement|ledger\s*movement)\b/i.test(q)) {
    datasetKey = 'stock_ledger';
  } else if (/\b(stock|inventory|sku|variant|finished|low\s*stock)\b/i.test(q)) {
    datasetKey = 'stock';
  } else if (/\b(party\s*ledger|khata|supplier\s*ledger)\b/i.test(q)) {
    datasetKey = 'party_ledger';
  } else if (/\b(voucher|day\s*book|accounting|credit\s*note|debit\s*note|gst\s*report)\b/i.test(q)) {
    datasetKey = 'accounting';
  } else if (/\b(invoice|gst|b2b\s*bill|tax\s*invoice)\b/i.test(q)) {
    datasetKey = 'b2b_invoices';
  } else if (/\b(wholesale|b2b|party|vasooli\s*pending)\b/i.test(q)) {
    datasetKey = 'wholesale';
  } else if (/\b(purchase\s*order|po\b|grn)\b/i.test(q)) {
    datasetKey = 'purchase_orders';
  } else if (/\b(supplier|vendor)\b/i.test(q)) {
    datasetKey = 'suppliers';
  } else if (/\b(qc|quality|inspection|defect)\b/i.test(q)) {
    datasetKey = 'qc_inspections';
  } else if (/\b(machine|downtime)\b/i.test(q)) {
    datasetKey = 'machines';
  } else if (/\b(bundle|scan|wip)\b/i.test(q)) {
    datasetKey = 'bundles';
  } else if (/\b(bom|costing|washing\s*recipe|tech\s*pack)\b/i.test(q)) {
    datasetKey = 'boms';
  } else if (/\b(production|batch|cutting)\b/i.test(q)) {
    datasetKey = 'production';
  } else if (/\b(bilty|transporter|shipment|warehouse|bin|rack|courier|awb)\b/i.test(q)) {
    datasetKey = 'shipments';
  } else if (/\b(marketplace|amazon|flipkart|meesho|settlement|discrepancy)\b/i.test(q)) {
    datasetKey = 'marketplaces';
  } else if (/\b(return|refund|exchange)\b/i.test(q)) {
    datasetKey = 'returns';
  } else if (/\b(coupon|discount|review|rating)\b/i.test(q)) {
    datasetKey = 'coupons';
  } else if (/\b(whatsapp\s*campaign|campaign|broadcast)\b/i.test(q)) {
    datasetKey = 'wa_campaigns';
  } else if (/\b(field\s*visit|field\s*collection|fse\s*visit|vasooli|collection|receipt)\b/i.test(q)) {
    datasetKey = 'field_sales';
  } else if (/\b(activity|activities|audit|kisne|entry\s*log|user\s*log)\b/i.test(q)) {
    datasetKey = 'activities';
  } else if (/\b(lead|followup|follow\s*up)\b/i.test(q)) {
    datasetKey = 'leads';
  } else if (/\b(customer|crm|client)\b/i.test(q)) {
    datasetKey = 'customers';
  } else if (/\b(expense|kharch|cash|bank|account|balance)\b/i.test(q)) {
    datasetKey = 'expenses';
  } else if (/\b(order|d2c|dispatch|cod|sale)\b/i.test(q)) {
    datasetKey = 'orders_d2c';
  }

  return { formats: Array.from(new Set(formats)), datasetKey };
}

function detectDateFilter(message: string, todayIso: string): { prefix: string; label: string } | null {
  const q = message.toLowerCase();
  if (/\b(aaj|today)\b/.test(q)) {
    return { prefix: todayIso, label: `Today (${todayIso})` };
  }
  if (/\b(kal|yesterday)\b/.test(q)) {
    const d = new Date(`${todayIso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    const yest = d.toISOString().split('T')[0];
    return { prefix: yest, label: `Yesterday (${yest})` };
  }
  if (/\b(this\s*month|is\s*mahine|mahina|monthly)\b/.test(q)) {
    const monthPrefix = todayIso.slice(0, 7);
    return { prefix: monthPrefix, label: `Month (${monthPrefix})` };
  }
  return null;
}

function filterDatasetRows(
  rows: (string | number)[][],
  rowDates: string[] | undefined,
  searchTerms: string[] = [],
  dateFilter: { prefix: string; label: string } | null = null
): { rows: (string | number)[][]; matchedTerms: string[]; dateLabel: string | null } {
  let workingRows = rows;
  let workingDates = rowDates;
  let appliedDateLabel: string | null = null;

  if (dateFilter && workingDates && workingDates.length === workingRows.length) {
    const dateIndices: number[] = [];
    workingDates.forEach((d, idx) => {
      if (String(d || '').startsWith(dateFilter.prefix)) dateIndices.push(idx);
    });
    if (dateIndices.length > 0) {
      workingRows = dateIndices.map((i) => workingRows[i]);
      appliedDateLabel = dateFilter.label;
    }
  }

  const activeTerms = searchTerms
    .map((t) => normalizeCompact(t))
    .filter((t) => t.length >= 2 && !REPORT_STOP_TOKENS.has(t));

  if (activeTerms.length === 0 || workingRows.length === 0) {
    return { rows: workingRows, matchedTerms: [], dateLabel: appliedDateLabel };
  }

  const filtered = workingRows.filter((row) => {
    const joined = normalizeCompact(row.join(' '));
    return activeTerms.some((term) => joined.includes(term));
  });

  if (filtered.length > 0) {
    return { rows: filtered, matchedTerms: activeTerms, dateLabel: appliedDateLabel };
  }
  return { rows: workingRows, matchedTerms: [], dateLabel: appliedDateLabel };
}

/**
 * Builds tabular report data from live database collections across all ERP/CRM/Storefront modules.
 */
export function buildReportDataset(
  datasetKey: string,
  collections: CopilotRawCollections,
  todayIso: string,
  searchTerms: string[] = []
): ReportDataset {
  const MAX_ROWS = 5000;
  const prodById = new Map<string, any>();
  for (const p of collections.products || []) {
    prodById.set(p.id, p);
  }
  const empById = new Map<string, any>();
  for (const e of collections.employees || []) {
    empById.set(e.id, e);
  }
  const dyn = collections.dynamicModules || {};

  switch (datasetKey) {
    case 'stock': {
      const rows = (collections.variants || []).slice(0, MAX_ROWS).map((v: any) => {
        const prod = prodById.get(v.product_id);
        return [
          safeStr(prod?.name || 'Product', 28),
          safeStr(v.sku, 20),
          safeStr(v.size, 8),
          safeStr(v.color, 12),
          Number(v.stock_qty || 0),
          fmtRs(v.price),
        ];
      });
      const totalPcs = (collections.variants || []).reduce(
        (s: number, v: any) => s + Number(v.stock_qty || 0),
        0
      );
      const lowCount = (collections.variants || []).filter((v: any) => Number(v.stock_qty || 0) <= 5).length;
      return {
        key: 'stock',
        title: 'TOLAND DENIM - FINISHED STOCK REPORT',
        subtitle: `Generated on ${todayIso} | Total SKUs: ${collections.variants.length}`,
        filenameSlug: `TOLAND_Stock_Report_${todayIso}`,
        columns: ['Product', 'SKU', 'Size', 'Color', 'Stock Qty', 'Price'],
        rows,
        summaryLines: [
          `Total SKUs: ${collections.variants.length}`,
          `Total Finished Pcs: ${totalPcs.toLocaleString('en-IN')}`,
          `Low Stock (<=5): ${lowCount}`,
        ],
      };
    }

    case 'stock_ledger': {
      const list = (dyn?.logistics_ops?.stock_ledger || []).slice(0, MAX_ROWS);
      const rows = list.map((l: any) => [
        safeStr(String(l.created_at || '').slice(0, 10), 12),
        safeStr(l.item_type, 16),
        safeStr(l.reason, 24),
        Number(l.change || 0),
        safeStr(l.ref_id || '-', 18),
      ]);
      return {
        key: 'stock_ledger',
        title: 'TOLAND DENIM - STOCK MOVEMENT LEDGER',
        subtitle: `Generated on ${todayIso} | Entries: ${list.length}`,
        filenameSlug: `TOLAND_Stock_Ledger_${todayIso}`,
        columns: ['Date', 'Item Type', 'Reason', 'Change', 'Ref ID'],
        rows,
        rowDates: list.map((l: any) => String(l.created_at || '').slice(0, 10)),
        summaryLines: [`Ledger Movements: ${list.length}`],
      };
    }

    case 'raw_materials': {
      const rows = (collections.rawMaterials || []).slice(0, MAX_ROWS).map((rm: any) => [
        safeStr(rm.name, 28),
        safeStr(rm.type, 14),
        safeStr(rm.unit || 'm', 8),
        Number(rm.stock_qty || 0),
        Number(rm.reorder_level || 0),
        Number(rm.stock_qty || 0) <= Number(rm.reorder_level || 10) ? 'LOW' : 'OK',
      ]);
      return {
        key: 'raw_materials',
        title: 'TOLAND DENIM - RAW MATERIALS REPORT',
        subtitle: `Generated on ${todayIso} | Items: ${collections.rawMaterials.length}`,
        filenameSlug: `TOLAND_Raw_Materials_${todayIso}`,
        columns: ['Material Name', 'Type', 'Unit', 'Stock Qty', 'Reorder Lvl', 'Status'],
        rows,
        summaryLines: [`Total Raw Materials: ${collections.rawMaterials.length}`],
      };
    }

    case 'fabric_rolls': {
      const list = (collections.fabricRolls || []).slice(0, MAX_ROWS);
      const rows = list.map((r: any) => [
        safeStr(r.roll_no, 18),
        safeStr(r.mill_name, 20),
        safeStr(r.lot_no, 12),
        safeStr(r.shade, 12),
        Number(r.current_meters ?? r.initial_meters ?? 0),
        safeStr(r.status, 12),
      ]);
      return {
        key: 'fabric_rolls',
        title: 'TOLAND DENIM - FABRIC ROLLS REPORT',
        subtitle: `Generated on ${todayIso} | Rolls: ${list.length}`,
        filenameSlug: `TOLAND_Fabric_Rolls_${todayIso}`,
        columns: ['Roll No', 'Mill', 'Lot', 'Shade', 'Meters', 'Status'],
        rows,
        summaryLines: [`Total Fabric Rolls: ${list.length}`],
      };
    }

    case 'orders_d2c': {
      const activeOrders = (collections.orders || []).slice(0, MAX_ROWS);
      const rows = activeOrders.map((o: any) => [
        safeStr(o.order_no, 18),
        safeStr(o.address_snapshot?.name || 'D2C Customer', 22),
        safeStr(o.address_snapshot?.phone || '-', 14),
        safeStr(o.status, 12),
        safeStr(o.payment_method, 10),
        fmtRs(o.total),
        safeStr(String(o.created_at || '').slice(0, 10), 12),
      ]);
      const rev = activeOrders
        .filter((o: any) => o.status !== 'cancelled')
        .reduce((s: number, o: any) => s + Number(o.total || 0), 0);
      return {
        key: 'orders_d2c',
        title: 'TOLAND DENIM - D2C ORDERS REPORT',
        subtitle: `Generated on ${todayIso} | Orders: ${activeOrders.length}`,
        filenameSlug: `TOLAND_D2C_Orders_${todayIso}`,
        columns: ['Order #', 'Customer', 'Phone', 'Status', 'Payment', 'Total', 'Date'],
        rows,
        rowDates: activeOrders.map((o: any) => String(o.created_at || '').slice(0, 10)),
        summaryLines: [`Orders Shown: ${activeOrders.length}`, `Gross Value: ${fmtRs(rev)}`],
      };
    }

    case 'b2b_invoices': {
      const list = (collections.b2bInvoices || []).slice(0, MAX_ROWS);
      const compactTerms = searchTerms
        .map((t) => normalizeCompact(t))
        .filter((t) => t.length >= 2 && !REPORT_STOP_TOKENS.has(t));
      const matchedInvs =
        compactTerms.length > 0
          ? list.filter((inv: any) => {
              const hay = normalizeCompact(`${inv.invoice_no || ''} ${inv.party_name || ''} ${inv.party_gstin || ''}`);
              return compactTerms.some((t) => hay.includes(t));
            })
          : [];
      const singleInvoice = matchedInvs.length === 1 ? matchedInvs[0] : undefined;

      const rows = list.map((inv: any) => [
        safeStr(inv.invoice_no, 18),
        safeStr(inv.party_name, 26),
        safeStr(inv.status, 12),
        fmtRs(inv.grand_total),
        fmtRs(inv.paid_amount || 0),
        safeStr(inv.invoice_date || String(inv.created_at || '').slice(0, 10), 12),
      ]);
      const totalAmt = list.reduce((s: number, i: any) => s + Number(i.grand_total || 0), 0);
      return {
        key: 'b2b_invoices',
        title: singleInvoice
          ? `TAX INVOICE - ${safeStr(singleInvoice.invoice_no, 24)}`
          : 'TOLAND DENIM - B2B GST INVOICES',
        subtitle: singleInvoice
          ? `Party: ${safeStr(singleInvoice.party_name, 30)} | Date: ${singleInvoice.invoice_date || todayIso}`
          : `Generated on ${todayIso} | Invoices: ${list.length}`,
        filenameSlug: singleInvoice
          ? `TOLAND_Invoice_${normalizeCompact(singleInvoice.invoice_no).toUpperCase()}`
          : `TOLAND_B2B_Invoices_${todayIso}`,
        columns: ['Invoice #', 'Party Name', 'Status', 'Grand Total', 'Paid', 'Date'],
        rows,
        rowDates: list.map((inv: any) => String(inv.invoice_date || inv.created_at || '').slice(0, 10)),
        summaryLines: singleInvoice
          ? [
              `Party: ${safeStr(singleInvoice.party_name, 26)}`,
              `Grand Total: ${fmtRs(singleInvoice.grand_total)}`,
              `Status: ${String(singleInvoice.status || 'unpaid').toUpperCase()}`,
            ]
          : [`Total Invoices: ${list.length}`, `Total Billed: ${fmtRs(totalAmt)}`],
        singleInvoice,
      };
    }

    case 'wholesale': {
      const list = (collections.wholesaleOrders || []).slice(0, MAX_ROWS);
      const rows = list.map((w: any) => [
        safeStr(w.quote_no || w.order_no, 18),
        safeStr(w.buyer_company || w.buyer_name, 24),
        safeStr(w.buyer_phone || '-', 14),
        safeStr(w.status, 12),
        fmtRs(w.total_amount),
        fmtRs(Math.max(0, Number(w.total_amount || 0) - Number(w.paid_amount || 0))),
      ]);
      const pending = list.reduce(
        (s: number, w: any) => s + Math.max(0, Number(w.total_amount || 0) - Number(w.paid_amount || 0)),
        0
      );
      return {
        key: 'wholesale',
        title: 'TOLAND DENIM - WHOLESALE & VASOOLI REPORT',
        subtitle: `Generated on ${todayIso} | Orders: ${list.length}`,
        filenameSlug: `TOLAND_Wholesale_Report_${todayIso}`,
        columns: ['Quote #', 'Buyer / Party', 'Phone', 'Status', 'Total', 'Pending'],
        rows,
        rowDates: list.map((w: any) => String(w.created_at || '').slice(0, 10)),
        summaryLines: [`Wholesale Orders: ${list.length}`, `Pending Vasooli: ${fmtRs(pending)}`],
      };
    }

    case 'karigar_challans': {
      const challans = collections.karigarChallans || dyn?.manufacturing_ops?.job_work_challans || [];
      if (challans.length > 0) {
        const rows = challans.slice(0, MAX_ROWS).map((c: any) => [
          safeStr(c.challan_no, 18),
          safeStr(c.karigar?.name || c.karigar_name || '-', 22),
          safeStr(c.process_stage, 14),
          Number(c.qty_issued || 0),
          Number(c.qty_returned || 0),
          safeStr(c.status, 14),
          fmtRs(c.total_wage || 0),
        ]);
        return {
          key: 'karigar_challans',
          title: 'TOLAND DENIM - KARIGAR & JOB WORK CHALLANS',
          subtitle: `Generated on ${todayIso} | Challans: ${challans.length}`,
          filenameSlug: `TOLAND_Karigar_Challans_${todayIso}`,
          columns: ['Challan #', 'Karigar', 'Stage', 'Issued', 'Returned', 'Status', 'Wage'],
          rows,
          rowDates: challans.map((c: any) => String(c.created_at || '').slice(0, 10)),
          summaryLines: [`Total Challans: ${challans.length}`, `Karigars: ${collections.karigars.length}`],
        };
      }
      const rows = (collections.karigars || []).slice(0, MAX_ROWS).map((k: any) => [
        safeStr(k.name, 26),
        safeStr(k.department, 16),
        safeStr(k.phone, 14),
        fmtRs(k.rate_per_piece || 0),
        k.is_active ? 'Active' : 'Inactive',
      ]);
      return {
        key: 'karigar_challans',
        title: 'TOLAND DENIM - KARIGAR DIRECTORY',
        subtitle: `Generated on ${todayIso} | Total: ${collections.karigars.length}`,
        filenameSlug: `TOLAND_Karigars_${todayIso}`,
        columns: ['Karigar Name', 'Department', 'Phone', 'Rate/Pc', 'Status'],
        rows,
        summaryLines: [`Total Karigars: ${collections.karigars.length}`],
      };
    }

    case 'karigar_wages': {
      const wages = (dyn?.karigar_ops?.wages || []).slice(0, MAX_ROWS);
      const rows = wages.map((w: any) => [
        safeStr(w.karigar_name || w.karigar_id, 24),
        safeStr(w.period_start || String(w.created_at || '').slice(0, 10), 12),
        Number(w.total_pieces || 0),
        fmtRs(w.gross_amount || w.net_payable || 0),
        safeStr(w.status, 12),
      ]);
      return {
        key: 'karigar_wages',
        title: 'TOLAND DENIM - KARIGAR WAGES & HISAB',
        subtitle: `Generated on ${todayIso} | Wage Entries: ${wages.length}`,
        filenameSlug: `TOLAND_Karigar_Wages_${todayIso}`,
        columns: ['Karigar', 'Date', 'Pieces', 'Amount', 'Status'],
        rows,
        rowDates: wages.map((w: any) => String(w.created_at || '').slice(0, 10)),
        summaryLines: [`Wage Entries: ${wages.length}`],
      };
    }

    case 'employees_attendance': {
      const attByEmp = new Map<string, any>();
      for (const a of collections.todayAtt || []) {
        attByEmp.set(a.employee_id, a);
      }
      const rows = (collections.employees || []).slice(0, MAX_ROWS).map((e: any) => {
        const att = attByEmp.get(e.id);
        return [
          safeStr(e.emp_code || '-', 12),
          safeStr(e.name, 24),
          safeStr(e.designation || e.department, 18),
          safeStr(e.phone, 14),
          safeStr(att?.status || 'unmarked', 12),
          Number(att?.overtime_hours || 0),
        ];
      });
      const presentCnt = (collections.todayAtt || []).filter(
        (a: any) => a.status === 'present' || a.status === 'half_day'
      ).length;
      return {
        key: 'employees_attendance',
        title: 'TOLAND DENIM - STAFF & TODAY ATTENDANCE',
        subtitle: `Date: ${todayIso} | Staff: ${collections.employees.length}`,
        filenameSlug: `TOLAND_Attendance_${todayIso}`,
        columns: ['Code', 'Name', 'Role/Dept', 'Phone', 'Today Status', 'OT Hrs'],
        rows,
        summaryLines: [`Total Staff: ${collections.employees.length}`, `Present Today: ${presentCnt}`],
      };
    }

    case 'payroll': {
      const slips = (collections.salarySlips || []).slice(0, MAX_ROWS);
      const rows = slips.map((s: any) => [
        safeStr(s.slip_no || s.id, 18),
        safeStr(s.salary_month || '-', 12),
        fmtRs(s.net_payable || 0),
        safeStr(s.status || 'generated', 12),
      ]);
      const totalPayroll = slips.reduce((sum: number, s: any) => sum + Number(s.net_payable || 0), 0);
      return {
        key: 'payroll',
        title: 'TOLAND DENIM - PAYROLL & SALARY SLIPS',
        subtitle: `Generated on ${todayIso} | Slips: ${slips.length}`,
        filenameSlug: `TOLAND_Payroll_Slips_${todayIso}`,
        columns: ['Slip #', 'Month', 'Net Payable', 'Status'],
        rows,
        summaryLines: [`Total Slips: ${slips.length}`, `Total Payable: ${fmtRs(totalPayroll)}`],
      };
    }

    case 'party_ledger': {
      const ledger = (collections.partyLedger || []).slice(0, MAX_ROWS);
      const rows = ledger.map((l: any) => [
        safeStr(l.entry_date || String(l.created_at || '').slice(0, 10), 12),
        safeStr(l.party_name, 26),
        safeStr(l.doc_type, 12),
        safeStr(l.doc_no, 16),
        fmtRs(l.debit_amount || 0),
        fmtRs(l.credit_amount || 0),
        fmtRs(l.balance || 0),
      ]);
      return {
        key: 'party_ledger',
        title: 'TOLAND DENIM - PARTY KHATA / LEDGER',
        subtitle: `Generated on ${todayIso} | Entries: ${ledger.length}`,
        filenameSlug: `TOLAND_Party_Ledger_${todayIso}`,
        columns: ['Date', 'Party Name', 'Type', 'Doc #', 'Debit', 'Credit', 'Balance'],
        rows,
        rowDates: ledger.map((l: any) => String(l.entry_date || l.created_at || '').slice(0, 10)),
        summaryLines: [`Ledger Entries: ${ledger.length}`],
      };
    }

    case 'accounting': {
      const vouchers = (dyn?.accounting_ops?.vouchers || []).slice(0, MAX_ROWS);
      const rows = vouchers.map((v: any) => [
        safeStr(v.voucher_no || v.id, 16),
        safeStr(v.voucher_date || String(v.created_at || '').slice(0, 10), 12),
        safeStr(v.voucher_type, 12),
        safeStr(v.party_name || '-', 22),
        safeStr(v.payment_mode || '-', 12),
        fmtRs(v.total_amount || 0),
      ]);
      return {
        key: 'accounting',
        title: 'TOLAND DENIM - ACCOUNTING DAY BOOK',
        subtitle: `Generated on ${todayIso} | Vouchers: ${vouchers.length}`,
        filenameSlug: `TOLAND_Accounting_DayBook_${todayIso}`,
        columns: ['Voucher #', 'Date', 'Type', 'Party', 'Mode', 'Amount'],
        rows,
        rowDates: vouchers.map((v: any) => String(v.voucher_date || v.created_at || '').slice(0, 10)),
        summaryLines: [`Vouchers Shown: ${vouchers.length}`],
      };
    }

    case 'purchase_orders': {
      const pos = (collections.purchaseOrders || []).slice(0, MAX_ROWS);
      const rows = pos.map((p: any) => [
        safeStr(p.po_number || p.id, 18),
        safeStr(p.status, 14),
        fmtRs(p.total_amount || 0),
        safeStr(p.expected_date || String(p.created_at || '').slice(0, 10), 12),
      ]);
      return {
        key: 'purchase_orders',
        title: 'TOLAND DENIM - PURCHASE ORDERS (PO)',
        subtitle: `Generated on ${todayIso} | POs: ${pos.length}`,
        filenameSlug: `TOLAND_Purchase_Orders_${todayIso}`,
        columns: ['PO #', 'Status', 'Total Amount', 'Date'],
        rows,
        rowDates: pos.map((p: any) => String(p.created_at || '').slice(0, 10)),
        summaryLines: [`Total POs: ${pos.length}`],
      };
    }

    case 'suppliers': {
      const list = (collections.suppliers || []).slice(0, MAX_ROWS);
      const rows = list.map((s: any) => [
        safeStr(s.name, 28),
        safeStr(s.phone || '-', 16),
      ]);
      return {
        key: 'suppliers',
        title: 'TOLAND DENIM - SUPPLIERS DIRECTORY',
        subtitle: `Generated on ${todayIso} | Suppliers: ${list.length}`,
        filenameSlug: `TOLAND_Suppliers_${todayIso}`,
        columns: ['Supplier Name', 'Phone'],
        rows,
        summaryLines: [`Total Suppliers: ${list.length}`],
      };
    }

    case 'qc_inspections': {
      const list = (collections.qcInspections || []).slice(0, MAX_ROWS);
      const rows = list.map((q: any) => [
        safeStr(q.qc_no, 18),
        safeStr(q.inspection_type, 16),
        safeStr(q.status, 16),
        safeStr(String(q.created_at || '').slice(0, 10), 12),
      ]);
      return {
        key: 'qc_inspections',
        title: 'TOLAND DENIM - QC INSPECTIONS REPORT',
        subtitle: `Generated on ${todayIso} | Inspections: ${list.length}`,
        filenameSlug: `TOLAND_QC_Inspections_${todayIso}`,
        columns: ['QC #', 'Type', 'Status', 'Date'],
        rows,
        rowDates: list.map((q: any) => String(q.created_at || '').slice(0, 10)),
        summaryLines: [`Total QC Records: ${list.length}`],
      };
    }

    case 'machines': {
      const list = (dyn?.manufacturing_ops?.machines || []).slice(0, MAX_ROWS);
      const rows = list.map((m: any) => [
        safeStr(m.machine_code, 16),
        safeStr(m.name, 24),
        safeStr(m.machine_type, 16),
        safeStr(m.floor_location || '-', 16),
        safeStr(m.status, 12),
      ]);
      return {
        key: 'machines',
        title: 'TOLAND DENIM - MACHINES & FLOOR STATUS',
        subtitle: `Generated on ${todayIso} | Machines: ${list.length}`,
        filenameSlug: `TOLAND_Machines_${todayIso}`,
        columns: ['Code', 'Machine Name', 'Type', 'Location', 'Status'],
        rows,
        summaryLines: [`Total Machines: ${list.length}`],
      };
    }

    case 'bundles': {
      const list = (dyn?.manufacturing_ops?.bundles || []).slice(0, MAX_ROWS);
      const rows = list.map((b: any) => [
        safeStr(b.bundle_no, 18),
        safeStr(b.size, 10),
        Number(b.piece_qty || 0),
        safeStr(b.current_station || '-', 22),
        safeStr(b.status, 14),
      ]);
      return {
        key: 'bundles',
        title: 'TOLAND DENIM - PRODUCTION BUNDLES (WIP)',
        subtitle: `Generated on ${todayIso} | Bundles: ${list.length}`,
        filenameSlug: `TOLAND_Production_Bundles_${todayIso}`,
        columns: ['Bundle #', 'Size', 'Pieces', 'Station', 'Status'],
        rows,
        summaryLines: [`Total Bundles: ${list.length}`],
      };
    }

    case 'boms': {
      const list = (dyn?.manufacturing_ops?.costings || dyn?.manufacturing_ops?.boms || []).slice(0, MAX_ROWS);
      const rows = list.map((item: any) => [
        safeStr(item.style_name || item.name || item.id, 26),
        safeStr(item.fabric_name || item.category || '-', 20),
        fmtRs(item.total_cost || item.target_cost || 0),
        safeStr(String(item.created_at || '').slice(0, 10), 12),
      ]);
      return {
        key: 'boms',
        title: 'TOLAND DENIM - BOMS & COSTINGS REPORT',
        subtitle: `Generated on ${todayIso} | Records: ${list.length}`,
        filenameSlug: `TOLAND_BOM_Costing_${todayIso}`,
        columns: ['Style / Item', 'Category', 'Cost', 'Date'],
        rows,
        summaryLines: [`Total Records: ${list.length}`],
      };
    }

    case 'production': {
      const rows = (collections.productionOrders || []).slice(0, MAX_ROWS).map((b: any) => [
        safeStr(b.batch_no || b.order_no, 18),
        safeStr(b.product?.name || '-', 26),
        safeStr(b.status, 14),
        Number(b.planned_qty || 0),
        Number(b.completed_qty || 0),
        safeStr(String(b.created_at || '').slice(0, 10), 12),
      ]);
      return {
        key: 'production',
        title: 'TOLAND DENIM - PRODUCTION BATCHES',
        subtitle: `Generated on ${todayIso} | Batches: ${collections.productionOrders.length}`,
        filenameSlug: `TOLAND_Production_Batches_${todayIso}`,
        columns: ['Batch #', 'Product', 'Status', 'Planned', 'Completed', 'Date'],
        rows,
        summaryLines: [`Total Batches: ${collections.productionOrders.length}`],
      };
    }

    case 'shipments': {
      const biltyList = dyn?.logistics_ops?.bilty || [];
      const shipList = collections.shipments || [];
      const list = biltyList.length > 0 ? biltyList : shipList;
      const rows = list.slice(0, MAX_ROWS).map((s: any) => [
        safeStr(s.bilty_no || s.awb || s.id, 18),
        safeStr(s.transporter_name || s.courier || '-', 22),
        safeStr(s.destination || s.party_name || '-', 22),
        safeStr(s.status || '-', 14),
        safeStr(String(s.created_at || '').slice(0, 10), 12),
      ]);
      return {
        key: 'shipments',
        title: 'TOLAND DENIM - SHIPMENTS & BILTY REPORT',
        subtitle: `Generated on ${todayIso} | Records: ${list.length}`,
        filenameSlug: `TOLAND_Shipments_Bilty_${todayIso}`,
        columns: ['Bilty / AWB #', 'Transporter / Courier', 'Destination', 'Status', 'Date'],
        rows,
        rowDates: list.map((s: any) => String(s.created_at || '').slice(0, 10)),
        summaryLines: [`Total Shipments/Bilty: ${list.length}`],
      };
    }

    case 'marketplaces': {
      const list = (collections.mktOrders || []).slice(0, MAX_ROWS);
      const rows = list.map((m: any) => [
        safeStr(m.channel, 14),
        safeStr(m.external_order_id || m.id, 18),
        safeStr(m.sku || '-', 18),
        Number(m.qty || 1),
        fmtRs(m.selling_price || 0),
        safeStr(m.status, 14),
      ]);
      return {
        key: 'marketplaces',
        title: 'TOLAND DENIM - MARKETPLACE ORDERS REPORT',
        subtitle: `Generated on ${todayIso} | Orders: ${list.length}`,
        filenameSlug: `TOLAND_Marketplace_Orders_${todayIso}`,
        columns: ['Channel', 'Order ID', 'SKU', 'Qty', 'Price', 'Status'],
        rows,
        rowDates: list.map((m: any) => String(m.order_date || m.created_at || '').slice(0, 10)),
        summaryLines: [`Marketplace Orders: ${list.length}`],
      };
    }

    case 'returns': {
      const list = (dyn?.order_and_catalog_ops?.returns || []).slice(0, MAX_ROWS);
      const rows = list.map((r: any) => [
        safeStr(r.order_id || r.id, 18),
        safeStr(r.reason || '-', 26),
        safeStr(r.status || 'pending', 14),
        fmtRs(r.refund_amount || 0),
        safeStr(String(r.created_at || '').slice(0, 10), 12),
      ]);
      return {
        key: 'returns',
        title: 'TOLAND DENIM - RETURNS & REFUNDS REPORT',
        subtitle: `Generated on ${todayIso} | Requests: ${list.length}`,
        filenameSlug: `TOLAND_Returns_${todayIso}`,
        columns: ['Order Ref', 'Reason', 'Status', 'Refund Amt', 'Date'],
        rows,
        rowDates: list.map((r: any) => String(r.created_at || '').slice(0, 10)),
        summaryLines: [`Return Requests: ${list.length}`],
      };
    }

    case 'coupons': {
      const list = (collections.coupons || []).slice(0, MAX_ROWS);
      const rows = list.map((c: any) => [
        safeStr(c.code, 18),
        safeStr(c.type, 12),
        Number(c.value || 0),
        Number(c.used_count || 0),
        c.is_active ? 'Active' : 'Inactive',
      ]);
      return {
        key: 'coupons',
        title: 'TOLAND DENIM - COUPONS & OFFERS',
        subtitle: `Generated on ${todayIso} | Coupons: ${list.length}`,
        filenameSlug: `TOLAND_Coupons_${todayIso}`,
        columns: ['Code', 'Type', 'Value', 'Used', 'Status'],
        rows,
        summaryLines: [`Total Coupons: ${list.length}`],
      };
    }

    case 'wa_campaigns': {
      const list = (dyn?.marketplace_and_whatsapp_ops?.wa_campaigns || []).slice(0, MAX_ROWS);
      const rows = list.map((c: any) => [
        safeStr(c.name, 26),
        safeStr(c.status, 14),
        Number(c.sent_count || 0),
        safeStr(String(c.created_at || '').slice(0, 10), 12),
      ]);
      return {
        key: 'wa_campaigns',
        title: 'TOLAND DENIM - WHATSAPP CAMPAIGNS',
        subtitle: `Generated on ${todayIso} | Campaigns: ${list.length}`,
        filenameSlug: `TOLAND_WA_Campaigns_${todayIso}`,
        columns: ['Campaign Name', 'Status', 'Sent Count', 'Date'],
        rows,
        summaryLines: [`Total Campaigns: ${list.length}`],
      };
    }

    case 'field_sales': {
      const cols = collections.collections || [];
      const visits = collections.fieldVisits || [];
      if (cols.length > 0 && cols.length >= visits.length) {
        const rows = cols.slice(0, MAX_ROWS).map((c: any) => [
          safeStr(c.receipt_no, 16),
          safeStr(c.rep_name, 20),
          safeStr(c.shop_name, 22),
          fmtRs(c.amount),
          safeStr(c.payment_mode, 12),
          safeStr(c.status, 12),
        ]);
        return {
          key: 'field_sales',
          title: 'TOLAND DENIM - FIELD VASOOLI COLLECTIONS',
          subtitle: `Generated on ${todayIso} | Receipts: ${cols.length}`,
          filenameSlug: `TOLAND_Field_Collections_${todayIso}`,
          columns: ['Receipt #', 'FSE Rep', 'Shop / Party', 'Amount', 'Mode', 'Status'],
          rows,
          rowDates: cols.map((c: any) => String(c.created_at || '').slice(0, 10)),
          summaryLines: [`Total Collections: ${cols.length}`],
        };
      }
      const rows = visits.slice(0, MAX_ROWS).map((v: any) => [
        safeStr(v.visit_no, 16),
        safeStr(v.rep_name, 18),
        safeStr(v.beat_city, 16),
        safeStr(v.shop_name, 22),
        safeStr(v.outcome, 16),
        safeStr(String(v.created_at || '').slice(0, 10), 12),
      ]);
      return {
        key: 'field_sales',
        title: 'TOLAND DENIM - FIELD SALES VISITS',
        subtitle: `Generated on ${todayIso} | Visits: ${visits.length}`,
        filenameSlug: `TOLAND_Field_Visits_${todayIso}`,
        columns: ['Visit #', 'FSE Rep', 'City', 'Shop Name', 'Outcome', 'Date'],
        rows,
        rowDates: visits.map((v: any) => String(v.created_at || '').slice(0, 10)),
        summaryLines: [`Total Visits: ${visits.length}`],
      };
    }

    case 'activities': {
      const list = (dyn?.crm_and_field_ops?.activities || []).slice(0, MAX_ROWS);
      const rows = list.map((a: any) => [
        safeStr(String(a.created_at || '').slice(0, 16).replace('T', ' '), 16),
        safeStr(a.actor_name || 'System', 22),
        safeStr(a.entity_type || a.activity_type || '-', 18),
        safeStr(a.action || '-', 16),
        safeStr(a.description, 40),
      ]);
      return {
        key: 'activities',
        title: 'TOLAND DENIM - USER ACTIVITY & AUDIT LOG',
        subtitle: `Generated on ${todayIso} | Entries: ${list.length}`,
        filenameSlug: `TOLAND_User_Activity_Log_${todayIso}`,
        columns: ['Date/Time', 'User / Employee', 'Module', 'Action', 'Description'],
        rows,
        rowDates: list.map((a: any) => String(a.created_at || '').slice(0, 10)),
        summaryLines: [`Logged Activities: ${list.length}`],
      };
    }

    case 'leads': {
      const list = (collections.leads || []).slice(0, MAX_ROWS);
      const rows = list.map((l: any) => [
        safeStr(l.name, 26),
        safeStr(l.phone, 15),
        safeStr(l.stage, 14),
        safeStr(l.source, 16),
      ]);
      return {
        key: 'leads',
        title: 'TOLAND DENIM - CRM LEADS REPORT',
        subtitle: `Generated on ${todayIso} | Leads: ${list.length}`,
        filenameSlug: `TOLAND_CRM_Leads_${todayIso}`,
        columns: ['Lead Name', 'Phone', 'Stage', 'Source'],
        rows,
        summaryLines: [`Total Leads: ${list.length}`],
      };
    }

    case 'expenses': {
      const rows = (collections.expenses || []).slice(0, MAX_ROWS).map((ex: any) => [
        safeStr(ex.expense_date || String(ex.created_at || '').slice(0, 10), 12),
        safeStr(ex.category, 18),
        safeStr(ex.title || ex.notes, 28),
        safeStr(ex.payment_mode || 'cash', 12),
        fmtRs(ex.amount),
      ]);
      const totalExp = (collections.expenses || []).reduce((s: number, x: any) => s + Number(x.amount || 0), 0);
      const totalCash = (collections.accounts || []).reduce(
        (s: number, a: any) => s + Number(a.current_balance || 0),
        0
      );
      return {
        key: 'expenses',
        title: 'TOLAND DENIM - EXPENSES & CASH REPORT',
        subtitle: `Generated on ${todayIso} | Entries: ${collections.expenses.length}`,
        filenameSlug: `TOLAND_Expenses_Cash_${todayIso}`,
        columns: ['Date', 'Category', 'Description', 'Mode', 'Amount'],
        rows,
        rowDates: (collections.expenses || []).map((ex: any) =>
          String(ex.expense_date || ex.created_at || '').slice(0, 10)
        ),
        summaryLines: [`Recent Expenses: ${fmtRs(totalExp)}`, `Cash & Bank Balance: ${fmtRs(totalCash)}`],
      };
    }

    case 'customers': {
      const rows = (collections.customersCrm || []).slice(0, MAX_ROWS).map((c: any) => [
        safeStr(c.name, 26),
        safeStr(c.phone, 15),
        safeStr(c.stage, 14),
        safeStr(c.source, 16),
      ]);
      return {
        key: 'customers',
        title: 'TOLAND DENIM - CRM CUSTOMERS DIRECTORY',
        subtitle: `Generated on ${todayIso} | Customers: ${collections.customersCrm.length}`,
        filenameSlug: `TOLAND_Customers_${todayIso}`,
        columns: ['Customer Name', 'Phone', 'Stage', 'Source'],
        rows,
        summaryLines: [
          `Total CRM Customers: ${collections.customersCrm.length}`,
          `Total Leads: ${(collections.leads || []).length}`,
        ],
      };
    }

    default: {
      const totalStock = (collections.variants || []).reduce(
        (s: number, v: any) => s + Number(v.stock_qty || 0),
        0
      );
      const d2cRev = (collections.orders || [])
        .filter((o: any) => o.status !== 'cancelled')
        .reduce((s: number, o: any) => s + Number(o.total || 0), 0);
      const cashBal = (collections.accounts || []).reduce(
        (s: number, a: any) => s + Number(a.current_balance || 0),
        0
      );
      const presentCnt = (collections.todayAtt || []).filter(
        (a: any) => a.status === 'present' || a.status === 'half_day'
      ).length;
      const rows: (string | number)[][] = [
        ['D2C Orders (Recent)', collections.orders.length, fmtRs(d2cRev)],
        ['B2B Invoices', collections.b2bInvoices.length, fmtRs(collections.b2bInvoices.reduce((s, i) => s + Number(i.grand_total || 0), 0))],
        ['Wholesale Orders', collections.wholesaleOrders.length, fmtRs(collections.wholesaleOrders.reduce((s, w) => s + Number(w.total_amount || 0), 0))],
        ['Finished Stock SKUs', collections.variants.length, `${totalStock.toLocaleString('en-IN')} pcs`],
        ['Raw Materials', collections.rawMaterials.length, 'Active Inventory'],
        ['Production Batches', collections.productionOrders.length, 'Factory Floor'],
        ['Staff Present Today', `${presentCnt} / ${collections.employees.length}`, 'HR & Attendance'],
        ['Cash & Bank Balance', collections.accounts.length, fmtRs(cashBal)],
        ['CRM Customers', collections.customersCrm.length, `${collections.leads.length} Leads`],
      ];
      return {
        key: 'overview',
        title: 'TOLAND DENIM - EXECUTIVE BUSINESS REPORT',
        subtitle: `Live Snapshot Date: ${todayIso}`,
        filenameSlug: `TOLAND_Business_Report_${todayIso}`,
        columns: ['Module', 'Count', 'Key Metric'],
        rows,
        summaryLines: [`Snapshot Date: ${todayIso}`, `Cash & Bank: ${fmtRs(cashBal)}`, `Stock: ${totalStock} pcs`],
      };
    }
  }
}

export function generateExcelDocument(dataset: ReportDataset): GeneratedCopilotDocument {
  const wb = XLSX.utils.book_new();
  const sheetData: (string | number)[][] = [
    [dataset.title],
    [dataset.subtitle],
    dataset.summaryLines.length ? [dataset.summaryLines.join('  |  ')] : [],
    [],
    dataset.columns,
    ...dataset.rows,
  ];
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  ws['!cols'] = dataset.columns.map((col, idx) => {
    const maxDataLen = dataset.rows.reduce(
      (max, r) => Math.max(max, String(r[idx] ?? '').length),
      col.length
    );
    return { wch: Math.min(40, Math.max(12, maxDataLen + 3)) };
  });

  XLSX.utils.book_append_sheet(wb, ws, 'TOLAND Report');
  const base64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });

  return {
    fileName: `${dataset.filenameSlug}.xlsx`,
    mimetype: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    base64,
    caption: `📊 *${dataset.title}*\n${dataset.summaryLines.join(' | ')}`,
    format: 'xlsx',
  };
}

function generateSingleTaxInvoicePdf(inv: any, dataset: ReportDataset): GeneratedCopilotDocument {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Branded Header
  doc.setFillColor(20, 83, 45);
  doc.rect(0, 0, pageWidth, 74, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('TOLAND DENIM - TAX INVOICE', 36, 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text('Nalanda Denim Manufacturing Unit, Bihar | GSTIN: Factory B2B Desk', 36, 52);

  // Invoice Meta Box
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(`Invoice No: ${inv.invoice_no || '-'}`, 36, 102);
  doc.text(`Bill To: ${inv.party_name || '-'}`, 36, 120);
  doc.setFont('helvetica', 'normal');
  doc.text(`Party GSTIN: ${inv.party_gstin || 'Unregistered'} | State: ${inv.party_state || 'Bihar'}`, 36, 136);
  doc.text(`Invoice Date: ${inv.invoice_date || '-'}   |   Due Date: ${inv.due_date || '-'}`, 36, 152);
  doc.text(
    `Status: ${String(inv.status || 'unpaid').toUpperCase()}   |   E-Way Bill: ${inv.eway_bill_no || '-'}`,
    36,
    168
  );

  const items: any[] = Array.isArray(inv.items) && inv.items.length > 0 ? inv.items : [];
  const itemRows =
    items.length > 0
      ? items.map((it: any, idx: number) => [
          idx + 1,
          safeStr(it.description || "Men's Denim Jeans", 34),
          safeStr(it.hsn_code || inv.hsn_code || '62034200', 12),
          Number(it.qty || 0),
          fmtRs(it.rate || 0),
          `${Number(it.gst_rate || 5)}%`,
          fmtRs(it.taxable_value ?? Number(it.qty || 0) * Number(it.rate || 0)),
        ])
      : [
          [
            1,
            "TOLAND Men's Denim Jeans (B2B Supply)",
            safeStr(inv.hsn_code || '62034200', 12),
            Number(inv.total_qty || 1),
            fmtRs(Number(inv.taxable_value || inv.grand_total || 0) / Math.max(1, Number(inv.total_qty || 1))),
            '5%',
            fmtRs(inv.taxable_value || inv.grand_total || 0),
          ],
        ];

  autoTable(doc, {
    startY: 186,
    head: [['#', 'Item Description', 'HSN', 'Qty', 'Rate', 'GST%', 'Taxable Value']],
    body: itemRows,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 6, textColor: [30, 41, 59] },
    headStyles: { fillColor: [20, 83, 45], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [240, 247, 242] },
    margin: { left: 36, right: 36 },
  });

  const finalY = ((doc as any).lastAutoTable?.finalY || 300) + 22;
  const grandTotal = Number(inv.grand_total || 0);
  const paidAmt = Number(inv.paid_amount || 0);
  const balanceDue = Math.max(0, grandTotal - paidAmt);

  autoTable(doc, {
    startY: finalY,
    body: [
      ['Taxable Amount', fmtRs(inv.taxable_value || 0)],
      ['CGST', fmtRs(inv.cgst_amount || 0)],
      ['SGST', fmtRs(inv.sgst_amount || 0)],
      ['IGST', fmtRs(inv.igst_amount || 0)],
      ['Grand Total', fmtRs(grandTotal)],
      ['Paid Amount', fmtRs(paidAmt)],
      ['Balance Due', fmtRs(balanceDue)],
    ],
    theme: 'plain',
    styles: { fontSize: 9.5, cellPadding: 4 },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 140 },
      1: { halign: 'right', cellWidth: 110 },
    },
    margin: { left: pageWidth - 286, right: 36 },
  });

  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';

  return {
    fileName: `${dataset.filenameSlug}.pdf`,
    mimetype: 'application/pdf',
    base64,
    caption: `🧾 *${dataset.title}*\nParty: ${inv.party_name} | Total: ₹${Math.round(grandTotal).toLocaleString('en-IN')} | Due: ₹${Math.round(balanceDue).toLocaleString('en-IN')}`,
    format: 'pdf',
  };
}

export function generatePdfDocument(dataset: ReportDataset): GeneratedCopilotDocument {
  if (dataset.singleInvoice) {
    return generateSingleTaxInvoicePdf(dataset.singleInvoice, dataset);
  }

  const orientation = dataset.columns.length > 5 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(20, 83, 45);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(dataset.title, 32, 30);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(dataset.subtitle, 32, 48);

  // Summary strip
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  if (dataset.summaryLines.length > 0) {
    doc.text(dataset.summaryLines.join('   •   '), 32, 84);
  }

  autoTable(doc, {
    startY: dataset.summaryLines.length > 0 ? 96 : 78,
    head: [dataset.columns],
    body: dataset.rows.length > 0 ? dataset.rows : [['No records found']],
    theme: 'grid',
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [30, 41, 59],
    },
    headStyles: {
      fillColor: [20, 83, 45],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [240, 247, 242],
    },
    margin: { left: 32, right: 32 },
  });

  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';

  return {
    fileName: `${dataset.filenameSlug}.pdf`,
    mimetype: 'application/pdf',
    base64,
    caption: `📄 *${dataset.title}*\n${dataset.summaryLines.join(' | ')}`,
    format: 'pdf',
  };
}

export function generateImageDocument(dataset: ReportDataset): GeneratedCopilotDocument {
  const previewRows = dataset.rows.slice(0, 14);
  const width = 1080;
  const rowHeight = 38;
  const headerHeight = 136;
  const tableHeaderY = headerHeight + 16;
  const rowsStartY = tableHeaderY + 40;
  const footerHeight = 44;
  const totalHeight = rowsStartY + Math.max(1, previewRows.length) * rowHeight + footerHeight;

  const colCount = Math.max(1, dataset.columns.length);
  const usableW = width - 64;
  const colW = Math.floor(usableW / colCount);

  const headerCells = dataset.columns
    .map((col, idx) => {
      const x = 32 + idx * colW + 10;
      return `<text x="${x}" y="${tableHeaderY + 25}" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="14" font-weight="bold">${escapeXml(
        safeStr(col, 18)
      )}</text>`;
    })
    .join('\n');

  const bodyRowsSvg =
    previewRows.length > 0
      ? previewRows
          .map((row, rIdx) => {
            const y = rowsStartY + rIdx * rowHeight;
            const bg = rIdx % 2 === 0 ? '#FFFFFF' : '#F3F8F5';
            const cells = row
              .map((cell, cIdx) => {
                const x = 32 + cIdx * colW + 10;
                return `<text x="${x}" y="${y + 24}" fill="#1E293B" font-family="Arial, sans-serif" font-size="13">${escapeXml(
                  safeStr(cell, 22)
                )}</text>`;
              })
              .join('');
            return `<rect x="32" y="${y}" width="${usableW}" height="${rowHeight}" fill="${bg}" stroke="#E2E8F0" stroke-width="1"/>${cells}`;
          })
          .join('\n')
      : `<rect x="32" y="${rowsStartY}" width="${usableW}" height="${rowHeight}" fill="#FFFFFF" stroke="#E2E8F0"/><text x="48" y="${rowsStartY + 24}" fill="#64748B" font-family="Arial, sans-serif" font-size="14">No records found</text>`;

  const summaryText = dataset.summaryLines.join('   |   ') || dataset.subtitle;
  const extraCount =
    dataset.rows.length > previewRows.length
      ? ` (+${dataset.rows.length - previewRows.length} more rows — ask for PDF/Excel for full list)`
      : '';

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}" viewBox="0 0 ${width} ${totalHeight}">
  <rect width="${width}" height="${totalHeight}" fill="#F8FAFC"/>
  <rect x="0" y="0" width="${width}" height="104" fill="#14532D"/>
  <text x="32" y="44" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="24" font-weight="bold">${escapeXml(dataset.title)}</text>
  <text x="32" y="74" fill="#DCFCE7" font-family="Arial, sans-serif" font-size="14">${escapeXml(dataset.subtitle)}</text>
  <rect x="32" y="112" width="${usableW}" height="32" rx="6" fill="#ECFDF5" stroke="#A7F3D0"/>
  <text x="44" y="133" fill="#065F46" font-family="Arial, sans-serif" font-size="13" font-weight="bold">${escapeXml(summaryText)}</text>
  <rect x="32" y="${tableHeaderY}" width="${usableW}" height="40" rx="6" fill="#166534"/>
  ${headerCells}
  ${bodyRowsSvg}
  <text x="32" y="${totalHeight - 16}" fill="#64748B" font-family="Arial, sans-serif" font-size="12">TOLAND Admin Copilot • Live ERP Snapshot${escapeXml(extraCount)}</text>
</svg>`;

  const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 1080 } });
  const pngBuffer = resvg.render().asPng();
  const base64 = Buffer.from(pngBuffer).toString('base64');

  return {
    fileName: `${dataset.filenameSlug}.png`,
    mimetype: 'image/png',
    base64,
    caption: `🖼️ *${dataset.title}*\n${dataset.summaryLines.join(' | ')}`,
    format: 'image',
  };
}

export function generateRequestedDocuments(
  message: string,
  collections: CopilotRawCollections,
  todayIso: string,
  searchTerms: string[] = []
): GeneratedCopilotDocument[] {
  const { formats, datasetKey } = detectReportIntent(message);
  if (formats.length === 0) return [];

  const baseDataset = buildReportDataset(datasetKey, collections, todayIso, searchTerms);
  const dateFilter = detectDateFilter(message, todayIso);
  const { rows: filteredRows, matchedTerms, dateLabel } = filterDatasetRows(
    baseDataset.rows,
    baseDataset.rowDates,
    searchTerms,
    dateFilter
  );

  const filterBadges = [
    ...(dateLabel ? [dateLabel] : []),
    ...(matchedTerms.length > 0 ? [`Filter: ${matchedTerms.join(', ')}`] : []),
  ];

  const dataset: ReportDataset =
    filterBadges.length > 0 && !baseDataset.singleInvoice
      ? {
          ...baseDataset,
          rows: filteredRows,
          subtitle: `${baseDataset.subtitle} | ${filterBadges.join(' | ')} (${filteredRows.length} rows)`,
          filenameSlug: `${baseDataset.filenameSlug}${matchedTerms[0] ? `_${matchedTerms[0]}` : ''}`,
          summaryLines: [...filterBadges, `Matching Records: ${filteredRows.length}`],
        }
      : baseDataset;

  const docs: GeneratedCopilotDocument[] = [];

  for (const fmt of formats) {
    if (fmt === 'xlsx') docs.push(generateExcelDocument(dataset));
    if (fmt === 'pdf') docs.push(generatePdfDocument(dataset));
    if (fmt === 'image') docs.push(generateImageDocument(dataset));
  }

  return docs;
}
