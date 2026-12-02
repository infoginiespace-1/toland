'use client';

import React from 'react';
import { AlertTriangle, Database } from 'lucide-react';

export function AccountingMigrationBanner({ visible }: { visible?: boolean }) {
  if (!visible) return null;
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
          <AlertTriangle className="w-5 h-5" />
        </div>
        <div>
          <p className="text-sm font-bold flex items-center gap-1.5">
            <Database className="w-4 h-4" />
            Database Schema Migration Pending on Active Supabase Project
          </p>
          <p className="text-xs text-amber-800 mt-0.5 leading-relaxed">
            Run <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-[11px]">supabase/migrations/20261201000001_erp_accounting_suite.sql</code> inside your Supabase Dashboard SQL Editor to unlock live Cash/Bank Accounts, Accounting Vouchers, Payables Khata &amp; Credit/Debit Notes. Existing sales/orders continue loading safely.
          </p>
        </div>
      </div>
    </div>
  );
}
