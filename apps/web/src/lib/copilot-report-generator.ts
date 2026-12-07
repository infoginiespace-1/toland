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
  summaryLines: string[];
}

export interface CopilotRawCollections {
  orders: any[];
  b2bInvoices: any[];
  wholesaleOrders: any[];
  products: any[];
  variants: any[];
  rawMaterials: any[];
  productionOrders: any[];
  karigars: any[];
  karigarChallans?: any[];
  employees: any[];
  todayAtt: any[];
  fieldVisits: any[];
  expenses: any[];
  accounts: any[];
  customersCrm: any[];
  leads: any[];
  stockLedger?: any[];
}

function fmtRs(val: any): string {
  const num = Number(val || 0);
  return `Rs. ${Math.round(num).toLocaleString('en-IN')}`;
}

function safeStr(val: any, maxLen = 42): string {
  const s = String(val ?? '-').replace(/[\r\n]+/g, ' ').trim();
  return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s || '-';
}

function normalizeCompact(val: any): string {
  return String(val ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const REPORT_STOP_TOKENS = new Set([
  'pdf', 'excel', 'xlsx', 'xls', 'csv', 'sheet', 'spreadsheet', 'image', 'img', 'png', 'jpg',
  'photo', 'pic', 'chart', 'card', 'report', 'document', 'statement', 'bhejo', 'dikhao', 'batao',
  'invoice', 'invoices', 'bill', 'bills', 'order', 'orders', 'stock', 'inventory', 'wholesale',
  'karigar', 'karigars', 'challan', 'challans', 'employee', 'employees', 'attendance', 'customer',
  'customers', 'expense', 'expenses', 'production', 'raw', 'material', 'materials', 'summary', 'data',
]);

function filterDatasetRows(
  rows: (string | number)[][],
  searchTerms: string[] = []
): { rows: (string | number)[][]; matchedTerms: string[] } {
  const activeTerms = searchTerms
    .map((t) => normalizeCompact(t))
    .filter((t) => t.length >= 2 && !REPORT_STOP_TOKENS.has(t));

  if (activeTerms.length === 0 || rows.length === 0) {
    return { rows, matchedTerms: [] };
  }

  const filtered = rows.filter((row) => {
    const joined = normalizeCompact(row.join(' '));
    return activeTerms.some((term) => joined.includes(term));
  });

  if (filtered.length > 0) {
    return { rows: filtered, matchedTerms: activeTerms };
  }
  return { rows, matchedTerms: [] };
}
function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Detects requested export format(s) and target dataset from the owner's message.
 */
export function detectReportIntent(message: string): {
  formats: ReportFormat[];
  datasetKey: string;
} {
  const q = message.toLowerCase();
  const formats: ReportFormat[] = [];

  if (/\b(pdf|document|statement)\b/i.test(q)) formats.push('pdf');
  if (/\b(excel|xlsx|xls|csv|sheet|spreadsheet)\b/i.test(q)) formats.push('xlsx');
  if (
    /\b(summary\s+image|report\s+image|chart|card|png|snapshot\s+image)\b/i.test(q) ||
    (/\b(image|photo|pic)\b/i.test(q) &&
      /\b(order|stock|inventory|attendance|employee|invoice|expense|karigar|challan|customer|lead|production|wholesale|report|summary|data)\b/i.test(
        q
      ))
  ) {
    formats.push('image');
  }

  let datasetKey = 'overview';
  if (/\b(karigar|challan|job\s*work|stitching)\b/i.test(q)) {
    datasetKey = 'karigars';
  } else if (/\b(employee|staff|attendance|present|absent|payroll|salary|fse|hr)\b/i.test(q)) {
    datasetKey = 'employees_attendance';
  } else if (/\b(raw\s*material|fabric|roll|denim|button|zipper)\b/i.test(q)) {
    datasetKey = 'raw_materials';
  } else if (/\b(stock|inventory|sku|variant|finished|low\s*stock)\b/i.test(q)) {
    datasetKey = 'stock';
  } else if (/\b(invoice|gst|b2b\s*bill|tax\s*invoice)\b/i.test(q)) {
    datasetKey = 'b2b_invoices';
  } else if (/\b(wholesale|b2b|party|vasooli|khata)\b/i.test(q)) {
    datasetKey = 'wholesale';
  } else if (/\b(order|d2c|dispatch|cod|sale)\b/i.test(q)) {
    datasetKey = 'orders_d2c';
  } else if (/\b(production|batch|cutting|qc)\b/i.test(q)) {
    datasetKey = 'production';
  } else if (/\b(expense|kharch|cash|bank|account|balance)\b/i.test(q)) {
    datasetKey = 'expenses';
  } else if (/\b(customer|crm|lead|client|visit)\b/i.test(q)) {
    datasetKey = 'customers';
  }

  return { formats: Array.from(new Set(formats)), datasetKey };
}

/**
 * Builds tabular report data from live database collections.
 */
export function buildReportDataset(
  datasetKey: string,
  collections: CopilotRawCollections,
  todayIso: string
): ReportDataset {
  const MAX_ROWS = 500;
  const prodById = new Map<string, any>();
  for (const p of collections.products || []) {
    prodById.set(p.id, p);
  }
  const empById = new Map<string, any>();
  for (const e of collections.employees || []) {
    empById.set(e.id, e);
  }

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

    case 'orders_d2c': {
      const activeOrders = (collections.orders || []).slice(0, MAX_ROWS);
      const rows = activeOrders.map((o: any) => [
        safeStr(o.order_no, 18),
        safeStr(o.address_snapshot?.name || 'Customer', 22),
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
        summaryLines: [`Orders Shown: ${activeOrders.length}`, `Gross Value: ${fmtRs(rev)}`],
      };
    }

    case 'b2b_invoices': {
      const list = (collections.b2bInvoices || []).slice(0, MAX_ROWS);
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
        title: 'TOLAND DENIM - B2B GST INVOICES',
        subtitle: `Generated on ${todayIso} | Invoices: ${list.length}`,
        filenameSlug: `TOLAND_B2B_Invoices_${todayIso}`,
        columns: ['Invoice #', 'Party Name', 'Status', 'Grand Total', 'Paid', 'Date'],
        rows,
        summaryLines: [`Total Invoices: ${list.length}`, `Total Billed: ${fmtRs(totalAmt)}`],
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
        summaryLines: [`Wholesale Orders: ${list.length}`, `Pending Vasooli: ${fmtRs(pending)}`],
      };
    }

    case 'karigars': {
      const challans = collections.karigarChallans || [];
      if (challans.length > 0) {
        const rows = challans.slice(0, MAX_ROWS).map((c: any) => [
          safeStr(c.challan_no, 18),
          safeStr(c.karigar?.name || '-', 22),
          safeStr(c.process_stage, 14),
          Number(c.qty_issued || 0),
          Number(c.qty_returned || 0),
          safeStr(c.status, 14),
          fmtRs(c.total_wage || 0),
        ]);
        return {
          key: 'karigars',
          title: 'TOLAND DENIM - KARIGAR & JOB WORK CHALLANS',
          subtitle: `Generated on ${todayIso} | Challans: ${challans.length}`,
          filenameSlug: `TOLAND_Karigar_Challans_${todayIso}`,
          columns: ['Challan #', 'Karigar', 'Stage', 'Issued', 'Returned', 'Status', 'Wage'],
          rows,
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
        key: 'karigars',
        title: 'TOLAND DENIM - KARIGAR DIRECTORY',
        subtitle: `Generated on ${todayIso} | Total: ${collections.karigars.length}`,
        filenameSlug: `TOLAND_Karigars_${todayIso}`,
        columns: ['Karigar Name', 'Department', 'Phone', 'Rate/Pc', 'Status'],
        rows,
        summaryLines: [`Total Karigars: ${collections.karigars.length}`],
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

export function generatePdfDocument(dataset: ReportDataset): GeneratedCopilotDocument {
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
  const extraCount = dataset.rows.length > previewRows.length ? ` (+${dataset.rows.length - previewRows.length} more rows — ask for PDF/Excel for full list)` : '';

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

  const baseDataset = buildReportDataset(datasetKey, collections, todayIso);
  const { rows: filteredRows, matchedTerms } = filterDatasetRows(baseDataset.rows, searchTerms);
  const dataset: ReportDataset =
    matchedTerms.length > 0
      ? {
          ...baseDataset,
          rows: filteredRows,
          subtitle: `${baseDataset.subtitle} | Filtered (${matchedTerms.join(', ')}): ${filteredRows.length} match(es)`,
          filenameSlug: `${baseDataset.filenameSlug}_${matchedTerms[0]}`,
          summaryLines: [
            `Filter: ${matchedTerms.join(', ')}`,
            `Matching Records: ${filteredRows.length}`,
          ],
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
