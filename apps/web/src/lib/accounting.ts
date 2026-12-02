/**
 * TOLAND ERP: Core Accounting, GST, Cash/Bank & True P&L Engine
 * Shared pure calculations + fault-tolerant DB voucher auto-posting helpers.
 */

export function round2(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

/**
 * Indian GST Apparel Slab Rule:
 * - Sale price <= ₹1,000 per piece -> 5% GST
 * - Sale price >  ₹1,000 per piece -> 12% GST
 */
export function getApparelGstRate(unitPrice: number): 5 | 12 {
  return Number(unitPrice) > 1000 ? 12 : 5;
}

export interface GstSplitResult {
  isInterstate: boolean;
  taxableAmount: number;
  gstRate: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  roundOff: number;
  grandTotal: number;
}

export function calculateGstSplit(params: {
  taxableAmount: number;
  gstRate: number;
  partyState?: string | null;
  homeState?: string;
}): GstSplitResult {
  const taxableAmount = round2(Math.max(0, Number(params.taxableAmount) || 0));
  const gstRate = Math.max(0, Number(params.gstRate) || 0);
  const home = (params.homeState || 'Bihar').trim().toLowerCase();
  const supply = (params.partyState || 'Bihar').trim().toLowerCase();
  const isInterstate = Boolean(supply && supply !== home);

  let cgst = 0;
  let sgst = 0;
  let igst = 0;

  if (gstRate > 0 && taxableAmount > 0) {
    if (isInterstate) {
      igst = round2(taxableAmount * (gstRate / 100));
    } else {
      const halfRate = gstRate / 2;
      cgst = round2(taxableAmount * (halfRate / 100));
      sgst = round2(taxableAmount * (halfRate / 100));
    }
  }

  const totalTax = round2(isInterstate ? igst : cgst + sgst);
  const rawTotal = taxableAmount + totalTax;
  const grandTotal = Math.round(rawTotal);
  const roundOff = round2(grandTotal - rawTotal);

  return {
    isInterstate,
    taxableAmount,
    gstRate,
    cgst,
    sgst,
    igst,
    totalTax,
    roundOff,
    grandTotal,
  };
}

export interface AgingBucketSummary {
  bucket0to30: number;
  bucket31to60: number;
  bucket61to90: number;
  bucket90Plus: number;
  totalOverdue: number;
}

export function computeReceivableAging(
  invoices: Array<{
    invoice_date?: string | null;
    due_date?: string | null;
    grand_total?: number | null;
    paid_amount?: number | null;
    status?: string | null;
  }>,
  referenceDate: Date = new Date()
): AgingBucketSummary {
  let bucket0to30 = 0;
  let bucket31to60 = 0;
  let bucket61to90 = 0;
  let bucket90Plus = 0;

  const refMs = referenceDate.getTime();

  for (const inv of invoices || []) {
    if (inv.status === 'paid' || inv.status === 'cancelled') continue;
    const due = Math.max(0, round2((Number(inv.grand_total) || 0) - (Number(inv.paid_amount) || 0)));
    if (due <= 0) continue;

    const baseDateStr = inv.due_date || inv.invoice_date;
    const baseMs = baseDateStr ? new Date(baseDateStr).getTime() : refMs;
    const daysPast = Math.max(0, Math.floor((refMs - baseMs) / (1000 * 60 * 60 * 24)));

    if (daysPast <= 30) bucket0to30 = round2(bucket0to30 + due);
    else if (daysPast <= 60) bucket31to60 = round2(bucket31to60 + due);
    else if (daysPast <= 90) bucket61to90 = round2(bucket61to90 + due);
    else bucket90Plus = round2(bucket90Plus + due);
  }

  return {
    bucket0to30,
    bucket31to60,
    bucket61to90,
    bucket90Plus,
    totalOverdue: round2(bucket0to30 + bucket31to60 + bucket61to90 + bucket90Plus),
  };
}

export interface TruePnlInput {
  d2cOrders: any[];
  b2bInvoices: any[];
  marketplaceOrders: any[];
  marketplaceSettlements: any[];
  purchaseOrders: any[];
  expenses: any[];
  karigarWages: any[];
  jobWorkChallans: any[];
  creditDebitNotes?: any[];
}

export interface TruePnlSummary {
  d2cRevenue: number;
  b2bRevenue: number;
  marketplaceGrossRevenue: number;
  creditNotesTotal: number;
  grossRevenue: number;
  netRevenue: number;
  rawMaterialPurchaseCost: number;
  karigarWagesCost: number;
  jobWorkCost: number;
  directExpensesCost: number;
  debitNotesRecovery: number;
  totalCogs: number;
  grossProfit: number;
  grossMarginPct: number;
  marketplaceDeductionsCost: number;
  indirectExpensesCost: number;
  totalOperatingExpenses: number;
  netProfit: number;
  netMarginPct: number;
}

export function computeTruePnlSnapshot(input: TruePnlInput): TruePnlSummary {
  let d2cRevenue = 0;
  for (const ord of input.d2cOrders || []) {
    const st = String(ord.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'returned' || st === 'rto') continue;
    d2cRevenue += Number(ord.total) || 0;
  }

  let b2bRevenue = 0;
  for (const inv of input.b2bInvoices || []) {
    if (String(inv.status || '').toLowerCase() === 'cancelled') continue;
    b2bRevenue += Number(inv.grand_total) || 0;
  }

  let marketplaceGrossRevenue = 0;
  for (const mo of input.marketplaceOrders || []) {
    const st = String(mo.order_status || '').toLowerCase();
    if (st === 'cancelled' || st === 'returned' || st === 'rto') continue;
    marketplaceGrossRevenue += Number(mo.total_order_value) || 0;
  }

  let creditNotesTotal = 0;
  let debitNotesRecovery = 0;
  for (const note of input.creditDebitNotes || []) {
    if (String(note.status || '').toLowerCase() === 'cancelled') continue;
    if (note.note_type === 'credit_note') creditNotesTotal += Number(note.grand_total) || 0;
    else if (note.note_type === 'debit_note') debitNotesRecovery += Number(note.grand_total) || 0;
  }

  const grossRevenue = round2(d2cRevenue + b2bRevenue + marketplaceGrossRevenue);
  const netRevenue = round2(Math.max(0, grossRevenue - creditNotesTotal));

  let rawMaterialPurchaseCost = 0;
  for (const po of input.purchaseOrders || []) {
    if (String(po.status || '').toLowerCase() === 'cancelled') continue;
    rawMaterialPurchaseCost += Number(po.total_amount) || 0;
  }

  let karigarWagesCost = 0;
  for (const w of input.karigarWages || []) {
    karigarWagesCost += Number(w.gross_amount ?? w.net_payable ?? 0);
  }

  let jobWorkCost = 0;
  for (const jw of input.jobWorkChallans || []) {
    if (String(jw.status || '').toLowerCase() === 'cancelled') continue;
    jobWorkCost += Number(jw.total_wage) || 0;
  }

  let directExpensesCost = 0;
  let indirectExpensesCost = 0;
  for (const exp of input.expenses || []) {
    const amt = Number(exp.amount) || 0;
    const isDirect = Boolean(exp.category?.is_direct_cost);
    if (isDirect) directExpensesCost += amt;
    else indirectExpensesCost += amt;
  }

  let marketplaceDeductionsCost = 0;
  for (const st of input.marketplaceSettlements || []) {
    marketplaceDeductionsCost += Number(st.total_deductions) || 0;
  }

  const totalCogs = round2(
    Math.max(
      0,
      rawMaterialPurchaseCost + karigarWagesCost + jobWorkCost + directExpensesCost - debitNotesRecovery
    )
  );
  const grossProfit = round2(netRevenue - totalCogs);
  const grossMarginPct = netRevenue > 0 ? round2((grossProfit / netRevenue) * 100) : 0;

  const totalOperatingExpenses = round2(indirectExpensesCost + marketplaceDeductionsCost);
  const netProfit = round2(grossProfit - totalOperatingExpenses);
  const netMarginPct = netRevenue > 0 ? round2((netProfit / netRevenue) * 100) : 0;

  return {
    d2cRevenue: round2(d2cRevenue),
    b2bRevenue: round2(b2bRevenue),
    marketplaceGrossRevenue: round2(marketplaceGrossRevenue),
    creditNotesTotal: round2(creditNotesTotal),
    grossRevenue,
    netRevenue,
    rawMaterialPurchaseCost: round2(rawMaterialPurchaseCost),
    karigarWagesCost: round2(karigarWagesCost),
    jobWorkCost: round2(jobWorkCost),
    directExpensesCost: round2(directExpensesCost),
    debitNotesRecovery: round2(debitNotesRecovery),
    totalCogs,
    grossProfit,
    grossMarginPct,
    marketplaceDeductionsCost: round2(marketplaceDeductionsCost),
    indirectExpensesCost: round2(indirectExpensesCost),
    totalOperatingExpenses,
    netProfit,
    netMarginPct,
  };
}

export interface GstComplianceSummary {
  outputB2bTaxable: number;
  outputB2bCgst: number;
  outputB2bSgst: number;
  outputB2bIgst: number;
  outputB2bTax: number;
  outputB2cD2cTaxable: number;
  outputB2cD2cTax: number;
  outputMktTaxable: number;
  outputMktTax: number;
  creditNoteTaxReversal: number;
  totalOutputGst: number;
  inputPoGst: number;
  inputExpenseGst: number;
  inputMarketplaceFeeGst: number;
  debitNoteItcReversal: number;
  totalInputItc: number;
  netGstPayable: number;
  itcCarryForward: number;
  tdsPayable194c: number;
  marketplaceTcsCredit: number;
}

export function computeGstComplianceSnapshot(params: {
  b2bInvoices: any[];
  d2cOrders: any[];
  marketplaceOrders: any[];
  purchaseOrders: any[];
  expenses: any[];
  marketplaceSettlements: any[];
  creditDebitNotes?: any[];
}): GstComplianceSummary {
  let outputB2bTaxable = 0;
  let outputB2bCgst = 0;
  let outputB2bSgst = 0;
  let outputB2bIgst = 0;
  let outputB2bTax = 0;

  for (const inv of params.b2bInvoices || []) {
    if (String(inv.status || '').toLowerCase() === 'cancelled') continue;
    outputB2bTaxable += Number(inv.taxable_value) || 0;
    outputB2bCgst += Number(inv.cgst_amount) || 0;
    outputB2bSgst += Number(inv.sgst_amount) || 0;
    outputB2bIgst += Number(inv.igst_amount) || 0;
    outputB2bTax += Number(inv.total_tax) || 0;
  }

  let outputB2cD2cTaxable = 0;
  let outputB2cD2cTax = 0;
  for (const ord of params.d2cOrders || []) {
    const st = String(ord.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'returned' || st === 'rto') continue;
    const total = Number(ord.total) || 0;
    const explicitTax = Number(ord.tax) || 0;
    const gstRate = total > 1000 ? 0.12 : 0.05;
    const estimatedTax = explicitTax > 0 ? explicitTax : round2(total - total / (1 + gstRate));
    outputB2cD2cTaxable += round2(total - estimatedTax);
    outputB2cD2cTax += estimatedTax;
  }

  let outputMktTaxable = 0;
  let outputMktTax = 0;
  for (const mo of params.marketplaceOrders || []) {
    const st = String(mo.order_status || '').toLowerCase();
    if (st === 'cancelled' || st === 'returned' || st === 'rto') continue;
    const val = Number(mo.total_order_value) || 0;
    const unitPrice = Number(mo.selling_price) || val;
    const gstRate = unitPrice > 1000 ? 0.12 : 0.05;
    const tax = round2(val - val / (1 + gstRate));
    outputMktTaxable += round2(val - tax);
    outputMktTax += tax;
  }

  let creditNoteTaxReversal = 0;
  let debitNoteItcReversal = 0;
  for (const note of params.creditDebitNotes || []) {
    if (String(note.status || '').toLowerCase() === 'cancelled') continue;
    if (note.note_type === 'credit_note') creditNoteTaxReversal += Number(note.total_tax) || 0;
    if (note.note_type === 'debit_note') debitNoteItcReversal += Number(note.total_tax) || 0;
  }

  let inputPoGst = 0;
  for (const po of params.purchaseOrders || []) {
    if (String(po.status || '').toLowerCase() === 'cancelled') continue;
    inputPoGst += Number(po.gst_amount) || 0;
  }

  let inputExpenseGst = 0;
  let tdsPayable194c = 0;
  for (const exp of params.expenses || []) {
    if (exp.is_itc_eligible) inputExpenseGst += Number(exp.gst_amount) || 0;
    tdsPayable194c += Number(exp.tds_amount) || 0;
  }

  let inputMarketplaceFeeGst = 0;
  let marketplaceTcsCredit = 0;
  for (const st of params.marketplaceSettlements || []) {
    const taxableSellerFees =
      (Number(st.commission_fee) || 0) +
      (Number(st.closing_fee) || 0) +
      (Number(st.shipping_weight_fee) || 0) +
      (Number(st.payment_gateway_fee) || 0) +
      (Number(st.pick_pack_fee) || 0);
    inputMarketplaceFeeGst += round2(taxableSellerFees * 0.18);
    marketplaceTcsCredit += Number(st.tds_tcs_tax) || 0;
  }

  const totalOutputGst = round2(
    Math.max(0, outputB2bTax + outputB2cD2cTax + outputMktTax - creditNoteTaxReversal)
  );
  const totalInputItc = round2(
    Math.max(0, inputPoGst + inputExpenseGst + inputMarketplaceFeeGst - debitNoteItcReversal)
  );

  const netGstPayable = round2(Math.max(0, totalOutputGst - totalInputItc));
  const itcCarryForward = round2(Math.max(0, totalInputItc - totalOutputGst));

  return {
    outputB2bTaxable: round2(outputB2bTaxable),
    outputB2bCgst: round2(outputB2bCgst),
    outputB2bSgst: round2(outputB2bSgst),
    outputB2bIgst: round2(outputB2bIgst),
    outputB2bTax: round2(outputB2bTax),
    outputB2cD2cTaxable: round2(outputB2cD2cTaxable),
    outputB2cD2cTax: round2(outputB2cD2cTax),
    outputMktTaxable: round2(outputMktTaxable),
    outputMktTax: round2(outputMktTax),
    creditNoteTaxReversal: round2(creditNoteTaxReversal),
    totalOutputGst,
    inputPoGst: round2(inputPoGst),
    inputExpenseGst: round2(inputExpenseGst),
    inputMarketplaceFeeGst: round2(inputMarketplaceFeeGst),
    debitNoteItcReversal: round2(debitNoteItcReversal),
    totalInputItc,
    netGstPayable,
    itcCarryForward,
    tdsPayable194c: round2(tdsPayable194c),
    marketplaceTcsCredit: round2(marketplaceTcsCredit),
  };
}

export function isMigrationMissingError(error: any): boolean {
  const msg = String(error?.message || error || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

export async function safeSupabaseQuery<T = any>(
  promise: PromiseLike<{ data: T | null; error: any }>
): Promise<{ data: T | null; migrationMissing: boolean; error: string | null }> {
  try {
    const { data, error } = await promise;
    if (error) {
      return {
        data: null,
        migrationMissing: isMigrationMissingError(error),
        error: error.message || 'Database query error',
      };
    }
    return { data, migrationMissing: false, error: null };
  } catch (err: any) {
    return {
      data: null,
      migrationMissing: isMigrationMissingError(err),
      error: err?.message || 'Database query error',
    };
  }
}

export async function generateAccountingDocNo(
  supabase: any,
  docType: 'INV' | 'VCH' | 'CN' | 'DN' | 'ADV' | 'PO' | 'B2B',
  fallbackPrefix: string
): Promise<string> {
  try {
    const { data, error } = await supabase.rpc('next_erp_doc_no', { doc_type: docType });
    if (!error && data) return String(data);
  } catch {
    // Fallback below if sequence function not updated yet
  }
  const yr = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${fallbackPrefix}-${yr}-${rand}`;
}

const MODE_TO_ACCOUNT_CODE: Record<string, string> = {
  cash: 'CASH-GALLA',
  upi: 'UPI-MERCHANT',
  bank_transfer: 'BANK-SBI',
  cheque: 'BANK-SBI',
  razorpay: 'RAZORPAY-CLR',
  cod: 'COD-REMIT-CLR',
};

export async function resolveFinancialAccountId(
  supabase: any,
  paymentMode?: string | null,
  explicitAccountId?: string | null
): Promise<string | null> {
  if (explicitAccountId) return explicitAccountId;
  const code = MODE_TO_ACCOUNT_CODE[String(paymentMode || 'cash').toLowerCase()] || 'BANK-SBI';
  try {
    const { data } = await supabase
      .from('erp_financial_accounts')
      .select('id')
      .eq('code', code)
      .limit(1)
      .maybeSingle();
    if (data?.id) return data.id;

    const { data: fallback } = await supabase
      .from('erp_financial_accounts')
      .select('id')
      .eq('is_active', true)
      .order('is_default', { ascending: false })
      .limit(1)
      .maybeSingle();
    return fallback?.id || null;
  } catch {
    return null;
  }
}

export interface AutoPostVoucherParams {
  voucher_type:
    | 'receipt'
    | 'payment'
    | 'contra'
    | 'journal'
    | 'sales'
    | 'purchase'
    | 'expense'
    | 'payroll'
    | 'credit_note'
    | 'debit_note';
  voucher_date?: string;
  account_id?: string | null;
  contra_account_id?: string | null;
  party_type?: 'customer' | 'supplier' | 'karigar' | 'transporter' | 'marketplace' | 'internal';
  party_id?: string | null;
  party_name?: string | null;
  party_gstin?: string | null;
  taxable_amount?: number;
  gst_rate?: number;
  cgst_amount?: number;
  sgst_amount?: number;
  igst_amount?: number;
  gst_amount?: number;
  tds_amount?: number;
  total_amount: number;
  payment_mode?: string;
  utr_ref?: string | null;
  source_module: string;
  source_id?: string | null;
  is_reconciled?: boolean;
  notes?: string | null;
  skipBalanceUpdate?: boolean;
}

/**
 * Non-blocking best-effort voucher auto-posting & financial account balance updater.
 * Ensures every ERP operational transaction reflects inside Day Book and Cash/Bank Ledger.
 */
export async function postAccountingVoucher(
  supabase: any,
  params: AutoPostVoucherParams
): Promise<{ success: boolean; voucher?: any; error?: string }> {
  try {
    const total = round2(Math.max(0, Number(params.total_amount) || 0));
    if (total <= 0) return { success: false, error: 'Non-positive total skipped' };

    const accountId =
      params.account_id ||
      (params.payment_mode !== 'credit'
        ? await resolveFinancialAccountId(supabase, params.payment_mode, null)
        : null);

    const voucherNo = await generateAccountingDocNo(supabase, 'VCH', 'TLD-VCH');
    const voucherDate = params.voucher_date || new Date().toISOString().split('T')[0];

    const payload = {
      voucher_no: voucherNo,
      voucher_date: voucherDate,
      voucher_type: params.voucher_type,
      account_id: accountId,
      contra_account_id: params.contra_account_id || null,
      party_type: params.party_type || 'internal',
      party_id: params.party_id || null,
      party_name: params.party_name || null,
      party_gstin: params.party_gstin || null,
      taxable_amount: round2(params.taxable_amount ?? total),
      gst_rate: round2(params.gst_rate ?? 0),
      cgst_amount: round2(params.cgst_amount ?? 0),
      sgst_amount: round2(params.sgst_amount ?? 0),
      igst_amount: round2(params.igst_amount ?? 0),
      gst_amount: round2(params.gst_amount ?? 0),
      tds_amount: round2(params.tds_amount ?? 0),
      total_amount: total,
      payment_mode: params.payment_mode || 'bank_transfer',
      utr_ref: params.utr_ref || null,
      source_module: params.source_module,
      source_id: params.source_id || null,
      is_reconciled: Boolean(params.is_reconciled),
      reconciled_at: params.is_reconciled ? new Date().toISOString() : null,
      notes: params.notes || null,
    };

    const { data: voucher, error } = await supabase
      .from('erp_accounting_vouchers')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      return { success: false, error: error.message };
    }

    if (!params.skipBalanceUpdate && accountId) {
      if (params.voucher_type === 'contra' && params.contra_account_id) {
        await adjustFinancialAccountBalance(supabase, accountId, -total);
        await adjustFinancialAccountBalance(supabase, params.contra_account_id, total);
      } else if (params.voucher_type === 'receipt') {
        await adjustFinancialAccountBalance(supabase, accountId, total);
      } else if (
        params.voucher_type === 'payment' ||
        params.voucher_type === 'expense' ||
        params.voucher_type === 'payroll'
      ) {
        await adjustFinancialAccountBalance(supabase, accountId, -total);
      }
    }

    return { success: true, voucher };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Voucher posting failed' };
  }
}

export async function adjustFinancialAccountBalance(
  supabase: any,
  accountId: string,
  delta: number
): Promise<void> {
  try {
    const { data: acc } = await supabase
      .from('erp_financial_accounts')
      .select('current_balance')
      .eq('id', accountId)
      .single();

    if (acc) {
      const nextBal = round2((Number(acc.current_balance) || 0) + Number(delta || 0));
      await supabase
        .from('erp_financial_accounts')
        .update({ current_balance: nextBal, updated_at: new Date().toISOString() })
        .eq('id', accountId);
    }
  } catch {
    // Non-blocking best-effort
  }
}
