import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  getDaysInMonth,
  computeAdvanceBalance,
  calculateMonthlySalarySlip,
} from '../apps/web/src/lib/payroll-calc.mjs';

describe('Unified Employee Payroll & Advance Engine', () => {
  test('getDaysInMonth computes exact calendar days per month', () => {
    assert.equal(getDaysInMonth('2026-12'), 31);
    assert.equal(getDaysInMonth('2026-02'), 28);
    assert.equal(getDaysInMonth('2024-02'), 29);
    assert.equal(getDaysInMonth('2026-04'), 30);
  });

  test('computeAdvanceBalance nets given advances against salary deductions and cash returns', () => {
    const balance = computeAdvanceBalance([
      { entry_type: 'advance_given', amount: 5000 },
      { entry_type: 'advance_given', amount: 2500 },
      { entry_type: 'salary_deduction', amount: 3000 },
      { entry_type: 'cash_returned', amount: 500 },
    ]);
    assert.equal(balance, 4000);
    assert.equal(computeAdvanceBalance([{ entry_type: 'cash_returned', amount: 500 }]), 0);
  });

  test('Calculates pro-rata Monthly Salary with Half Days, OT, Commission, Bonus, and capped Advance deduction', () => {
    const slip = calculateMonthlySalarySlip({
      employmentType: 'monthly_salary',
      daysInMonth: 30,
      monthlySalary: 15000,
      presentDays: 20,
      halfDays: 2,
      paidLeaveDays: 1,
      weekOffDays: 2, // payableDays = 20 + 1 + 2 + 1 = 24 -> 24 * 500 = 12000
      overtimeHours: 10,
      overtimeRatePerHour: 100, // 1000
      commissionAmount: 1500,
      bonusAmount: 500, // gross = 15000
      pendingAdvanceBalance: 3000,
      otherDeductions: 200,
    });

    assert.equal(slip.payableDays, 24);
    assert.equal(slip.earnedBase, 12000);
    assert.equal(slip.overtimePay, 1000);
    assert.equal(slip.grossSalary, 15000);
    assert.equal(slip.advanceDeducted, 3000);
    assert.equal(slip.netPayable, 11800);
  });

  test('Caps advance deduction safely so Net Payable never drops below zero', () => {
    const slip = calculateMonthlySalarySlip({
      employmentType: 'daily_wage',
      daysInMonth: 30,
      dailyWage: 500,
      presentDays: 4, // earned = 2000
      pendingAdvanceBalance: 5000,
    });

    assert.equal(slip.grossSalary, 2000);
    assert.equal(slip.advanceDeducted, 2000);
    assert.equal(slip.netPayable, 0);
  });
});
