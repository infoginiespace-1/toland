/**
 * Pure runtime Payroll, Attendance & Advance Calculation Engine for TOLAND HR & Payroll.
 * Shared across API routes, React UI, and Node.js unit tests.
 */

export function round2(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

export function getDaysInMonth(salaryMonth) {
  const match = String(salaryMonth || '').match(/^(\d{4})-(\d{2})$/);
  if (!match) return 30;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return 30;
  return new Date(year, month, 0).getDate();
}

export function computeAdvanceBalance(advances = []) {
  let given = 0;
  let recovered = 0;
  for (const row of advances || []) {
    const amt = Number(row?.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    if (row?.entry_type === 'advance_given') {
      given += amt;
    } else if (
      row?.entry_type === 'salary_deduction' ||
      row?.entry_type === 'cash_returned'
    ) {
      recovered += amt;
    }
  }
  return round2(Math.max(0, given - recovered));
}

export function calculateMonthlySalarySlip(params) {
  const employmentType = params.employmentType || 'monthly_salary';
  const daysInMonth = Math.max(1, Number(params.daysInMonth || 30));
  const monthlySalary = Math.max(0, Number(params.monthlySalary || 0));
  const dailyWage = Math.max(0, Number(params.dailyWage || 0));
  const presentDays = Math.max(0, Number(params.presentDays || 0));
  const halfDays = Math.max(0, Number(params.halfDays || 0));
  const paidLeaveDays = Math.max(0, Number(params.paidLeaveDays || 0));
  const weekOffDays = Math.max(0, Number(params.weekOffDays || 0));
  const overtimeHours = Math.max(0, Number(params.overtimeHours || 0));
  const overtimeRatePerHour = Math.max(0, Number(params.overtimeRatePerHour || 0));
  const commissionAmount = Math.max(0, Number(params.commissionAmount || 0));
  const bonusAmount = Math.max(0, Number(params.bonusAmount || 0));
  const otherDeductions = Math.max(0, Number(params.otherDeductions || 0));
  const pendingAdvanceBalance = Math.max(0, Number(params.pendingAdvanceBalance || 0));
  const requestedAdvanceDeduct =
    params.advanceDeduction !== undefined && params.advanceDeduction !== null
      ? Math.max(0, Number(params.advanceDeduction))
      : pendingAdvanceBalance;

  const payableDays = round2(
    Math.min(daysInMonth, presentDays + paidLeaveDays + weekOffDays + halfDays * 0.5)
  );

  let baseRate = 0;
  let earnedBase = 0;

  if (employmentType === 'monthly_salary') {
    baseRate = monthlySalary;
    const perDay = daysInMonth > 0 ? monthlySalary / daysInMonth : 0;
    // Full attendance cap = monthlySalary
    earnedBase =
      payableDays >= daysInMonth ? round2(monthlySalary) : round2(perDay * payableDays);
  } else if (employmentType === 'daily_wage') {
    baseRate = dailyWage;
    earnedBase = round2(dailyWage * payableDays);
  } else {
    // piece_rate workers earn primary wages via piece-rate slips/challans, plus optional OT/bonus/commission
    baseRate = Number(params.ratePerPiece || 0);
    earnedBase = 0;
  }

  const overtimePay = round2(overtimeHours * overtimeRatePerHour);
  const grossSalary = round2(earnedBase + overtimePay + commissionAmount + bonusAmount);
  const deductibleCap = Math.max(0, grossSalary - otherDeductions);
  const advanceDeducted = round2(
    Math.min(deductibleCap, pendingAdvanceBalance, requestedAdvanceDeduct)
  );
  const netPayable = round2(Math.max(0, grossSalary - advanceDeducted - otherDeductions));

  return {
    daysInMonth,
    payableDays,
    baseRate: round2(baseRate),
    earnedBase,
    overtimePay,
    commissionAmount: round2(commissionAmount),
    bonusAmount: round2(bonusAmount),
    grossSalary,
    advanceDeducted,
    otherDeductions: round2(otherDeductions),
    netPayable,
  };
}
