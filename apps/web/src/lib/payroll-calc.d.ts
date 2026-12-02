export function round2(val: unknown): number;
export function getDaysInMonth(salaryMonth: string): number;
export function computeAdvanceBalance(
  advances?: Array<{ entry_type?: string; amount?: number | string | null }>
): number;
export function calculateMonthlySalarySlip(params: {
  employmentType?: 'monthly_salary' | 'daily_wage' | 'piece_rate' | string;
  daysInMonth?: number;
  monthlySalary?: number;
  dailyWage?: number;
  ratePerPiece?: number;
  presentDays?: number;
  halfDays?: number;
  paidLeaveDays?: number;
  weekOffDays?: number;
  overtimeHours?: number;
  overtimeRatePerHour?: number;
  commissionAmount?: number;
  bonusAmount?: number;
  otherDeductions?: number;
  pendingAdvanceBalance?: number;
  advanceDeduction?: number | null;
}): {
  daysInMonth: number;
  payableDays: number;
  baseRate: number;
  earnedBase: number;
  overtimePay: number;
  commissionAmount: number;
  bonusAmount: number;
  grossSalary: number;
  advanceDeducted: number;
  otherDeductions: number;
  netPayable: number;
};
