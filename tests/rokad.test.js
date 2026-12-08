import test from 'node:test';
import assert from 'node:assert/strict';

// Mirror of apps/web/src/lib/rokad.ts pure functions for fast Node test runner verification
const CASH_DENOMINATIONS = [500, 200, 100, 50, 20, 10, 5, 2, 1];

function computeDenominationTotal(counts) {
  return CASH_DENOMINATIONS.reduce(
    (sum, denom) => sum + denom * Math.max(0, Math.floor(Number(counts[denom] || 0))),
    0
  );
}

function computeDailyRokad({ accounts = [], vouchers = [], date }) {
  const cashAccounts = accounts.filter((a) => a.account_type === 'cash');
  const cashIds = new Set(cashAccounts.map((a) => a.id));
  const openingSeed = cashAccounts.reduce((s, a) => s + Number(a.opening_balance || 0), 0);

  let priorDelta = 0;
  let totalJama = 0;
  let totalKharch = 0;
  const jamaRows = [];
  const kharchRows = [];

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
      if (cashIds.has(v.contra_account_id)) isJama = true;
      if (cashIds.has(v.account_id)) isKharch = true;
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

  const round2 = (n) => Math.round(n * 100) / 100;
  const openingCash = round2(openingSeed + priorDelta);
  const jamaRounded = round2(totalJama);
  const kharchRounded = round2(totalKharch);
  const closingCash = round2(openingCash + jamaRounded - kharchRounded);

  return { date, openingCash, totalJama: jamaRounded, totalKharch: kharchRounded, closingCash, jamaRows, kharchRows };
}

test('Daily Rokad Bahi & Galla Counter Suite', async (t) => {
  await t.test('computes opening, jama, kharch, contra & closing cash accurately while ignoring UPI/Bank', () => {
    const accounts = [
      { id: 'cash-1', account_type: 'cash', opening_balance: 10000 },
      { id: 'bank-1', account_type: 'bank', opening_balance: 50000 },
    ];
    const vouchers = [
      // Prior day cash receipt (+5000) & expense (-1500) -> Opening on 2026-12-08 should be 13500
      { id: 'v1', voucher_date: '2026-12-07', voucher_type: 'receipt', payment_mode: 'cash', total_amount: 5000 },
      { id: 'v2', voucher_date: '2026-12-07', voucher_type: 'expense', payment_mode: 'cash', total_amount: 1500 },
      // UPI receipt should NOT affect Rokad
      { id: 'v3', voucher_date: '2026-12-08', voucher_type: 'receipt', payment_mode: 'upi', total_amount: 9999 },
      // Today cash receipt (+4000) + bank->cash contra (+6000) = 10000 Jama
      { id: 'v4', voucher_date: '2026-12-08', voucher_type: 'receipt', payment_mode: 'cash', total_amount: 4000 },
      { id: 'v5', voucher_date: '2026-12-08', voucher_type: 'contra', account_id: 'bank-1', contra_account_id: 'cash-1', total_amount: 6000 },
      // Today cash expense (-1200) + karigar cash payment (-800) = 2000 Kharch
      { id: 'v6', voucher_date: '2026-12-08', voucher_type: 'expense', payment_mode: 'cash', total_amount: 1200 },
      { id: 'v7', voucher_date: '2026-12-08', voucher_type: 'payroll', payment_mode: 'cash', total_amount: 800 },
    ];

    const res = computeDailyRokad({ accounts, vouchers, date: '2026-12-08' });
    assert.equal(res.openingCash, 13500);
    assert.equal(res.totalJama, 10000);
    assert.equal(res.totalKharch, 2000);
    assert.equal(res.closingCash, 21500);
    assert.equal(res.jamaRows.length, 2);
    assert.equal(res.kharchRows.length, 2);
  });

  await t.test('computes physical Galla denomination total cleanly', () => {
    const total = computeDenominationTotal({ 500: 20, 200: 15, 100: 10, 50: 4, 10: 5 });
    assert.equal(total, 10000 + 3000 + 1000 + 200 + 50);
  });
});
