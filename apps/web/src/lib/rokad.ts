export interface RokadSummary {
  date: string;
  openingCash: number;
  totalJama: number;
  totalKharch: number;
  closingCash: number;
  jamaRows: any[];
  kharchRows: any[];
}

export const CASH_DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

export function computeDenominationTotal(counts: Record<number, number>): number {
  return CASH_DENOMINATIONS.reduce(
    (sum, denom) => sum + denom * Math.max(0, Math.floor(Number(counts[denom] || 0))),
    0
  );
}

/**
 * Computes traditional Indian Daily Rokad Bahi (Cash Book) for a target YYYY-MM-DD date
 * using existing `erp_financial_accounts` (cash accounts) and `erp_accounting_vouchers`.
 */
export function computeDailyRokad(params: {
  accounts: any[];
  vouchers: any[];
  date: string;
}): RokadSummary {
  const { accounts = [], vouchers = [], date } = params;

  const cashAccounts = accounts.filter((a) => a.account_type === 'cash');
  const cashIds = new Set<string>(cashAccounts.map((a) => a.id));
  const openingSeed = cashAccounts.reduce((s, a) => s + Number(a.opening_balance || 0), 0);

  let priorDelta = 0;
  let totalJama = 0;
  let totalKharch = 0;
  const jamaRows: any[] = [];
  const kharchRows: any[] = [];

  for (const v of vouchers) {
    const amt = Number(v.total_amount || 0);
    if (amt <= 0) continue;

    const vDate = String(v.voucher_date || '').slice(0, 10);
    if (!vDate || vDate > date) continue;

    const mode = String(v.payment_mode || '').toLowerCase();
    const type = String(v.voucher_type || '').toLowerCase();
    const isCashMode = mode === 'cash' || cashIds.has(v.account_id);

    let isJama = false;
    let isKharch = false;

    if (type === 'contra') {
      if (cashIds.has(v.contra_account_id)) isJama = true; // Bank -> Cash withdrawal
      if (cashIds.has(v.account_id)) isKharch = true; // Cash -> Bank deposit
    } else if ((type === 'receipt' || type === 'sale') && isCashMode) {
      isJama = true;
    } else if (
      (type === 'payment' || type === 'expense' || type === 'purchase' || type === 'payroll') &&
      isCashMode
    ) {
      isKharch = true;
    }

    if (!isJama && !isKharch) continue;

    if (vDate < date) {
      if (isJama) priorDelta += amt;
      if (isKharch) priorDelta -= amt;
    } else if (vDate === date) {
      if (isJama) {
        totalJama += amt;
        jamaRows.push(v);
      }
      if (isKharch) {
        totalKharch += amt;
        kharchRows.push(v);
      }
    }
  }

  const round2 = (n: number) => Math.round(n * 100) / 100;
  const openingCash = round2(openingSeed + priorDelta);
  const jamaRounded = round2(totalJama);
  const kharchRounded = round2(totalKharch);
  const closingCash = round2(openingCash + jamaRounded - kharchRounded);

  return {
    date,
    openingCash,
    totalJama: jamaRounded,
    totalKharch: kharchRounded,
    closingCash,
    jamaRows,
    kharchRows,
  };
}
