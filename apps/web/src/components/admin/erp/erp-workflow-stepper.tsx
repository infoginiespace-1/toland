'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  LayoutDashboard,
} from 'lucide-react';
import {
  AdminModule,
  ERP_SEQUENTIAL_STEPS,
  ERP_STAGE_ORDER,
} from '@/lib/rbac';

interface ErpWorkflowStepperProps {
  permissions: AdminModule[];
  isSuperAdmin?: boolean;
}

export function ErpWorkflowStepper({
  permissions,
  isSuperAdmin = false,
}: ErpWorkflowStepperProps) {
  const pathname = usePathname();

  const visibleSteps = useMemo(() => {
    const allowed = new Set<AdminModule>(permissions);
    return ERP_SEQUENTIAL_STEPS.filter(
      (s) => isSuperAdmin || allowed.has(s.key)
    );
  }, [permissions, isSuperAdmin]);

  const stages = useMemo(() => {
    return ERP_STAGE_ORDER.map((stageTitle, idx) => {
      const steps = visibleSteps.filter((s) => s.stageTitle === stageTitle);
      const shortName = stageTitle.replace(/^\d+\.\s*/, '');
      return {
        stageNumber: idx + 1,
        stageTitle,
        shortName,
        steps,
        entryHref: steps[0]?.href || '/admin/erp',
      };
    }).filter((st) => st.steps.length > 0);
  }, [visibleSteps]);

  const activeIdx = visibleSteps.findIndex(
    (s) => pathname === s.href || pathname.startsWith(`${s.href}/`)
  );
  const activeStep = activeIdx >= 0 ? visibleSteps[activeIdx] : null;
  const prevStep = activeIdx > 0 ? visibleSteps[activeIdx - 1] : null;
  const nextStep =
    activeIdx >= 0 && activeIdx < visibleSteps.length - 1
      ? visibleSteps[activeIdx + 1]
      : null;

  if (stages.length === 0) return null;

  // On /admin/erp Overview or /admin/erp/sales-analytics, render compact 5-Stage Pipeline Ribbon
  if (!activeStep) {
    const isSalesAnalytics = pathname.startsWith('/admin/erp/sales-analytics');
    return (
      <div className="bg-white rounded-2xl border border-[#CFE0D5] px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-[#14532D]">
          <GitBranch className="w-4 h-4 shrink-0" />
          <span>
            {isSalesAnalytics
              ? 'Executive Sales Radar · Jump to Factory Workflow:'
              : 'Factory SOP Pipeline:'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
          {stages.map((st, idx) => (
            <React.Fragment key={st.stageTitle}>
              <Link
                href={st.entryHref}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0F7F2] hover:bg-[#14532D] hover:text-white text-[#14532D] text-[11px] font-bold whitespace-nowrap transition-colors border border-[#CFE0D5]"
              >
                <span className="font-mono text-[10px] opacity-80">
                  {st.stageNumber}.
                </span>
                <span>{st.shortName}</span>
              </Link>
              {idx < stages.length - 1 && (
                <ArrowRight className="w-3 h-3 text-slate-300 shrink-0" />
              )}
            </React.Fragment>
          ))}
        </div>

        {visibleSteps[0] && (
          <Link
            href={visibleSteps[0].href}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] hover:bg-[#14532D]/90 text-white text-[11px] font-bold whitespace-nowrap transition"
          >
            <span>Start: {visibleSteps[0].stepCode} {visibleSteps[0].label}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    );
  }

  const activeStage = stages.find(
    (st) => st.stageNumber === activeStep.stageNumber
  );

  return (
    <div className="bg-white rounded-xl border border-[#CFE0D5] px-3.5 py-2 shadow-sm flex flex-wrap items-center justify-between gap-2">
      {/* Compact Breadcrumb + Active Stage Steps */}
      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 min-w-0">
        <Link
          href="/admin/erp"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold shrink-0 transition"
          title="ERP Overview"
        >
          <LayoutDashboard className="w-3 h-3" />
          <span>ERP</span>
        </Link>

        <span className="text-slate-300 text-xs shrink-0">/</span>

        {activeStage && (
          <>
            <span className="text-[11px] font-bold text-[#14532D] bg-[#F0F7F2] border border-[#CFE0D5] px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
              {activeStage.stageNumber}. {activeStage.shortName}
            </span>
            <span className="text-slate-300 text-xs shrink-0">/</span>
            {activeStage.steps.map((step) => {
              const isCurrent = step.key === activeStep.key;
              return (
                <Link
                  key={step.key}
                  href={step.href}
                  className={`px-2 py-0.5 rounded-md text-[11px] whitespace-nowrap transition shrink-0 ${
                    isCurrent
                      ? 'bg-[#14532D] text-white font-bold shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 font-medium'
                  }`}
                >
                  {step.label}
                </Link>
              );
            })}
          </>
        )}
      </div>

      {/* Compact Prev / Next Step Buttons */}
      <div className="flex items-center gap-1.5 shrink-0">
        {prevStep && (
          <Link
            href={prevStep.href}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#CFE0D5] bg-white hover:bg-[#F0F7F2] text-[#14532D] text-[11px] font-bold transition whitespace-nowrap"
            title={`Previous: ${prevStep.label}`}
          >
            <ArrowLeft className="w-3 h-3" />
            <span className="hidden sm:inline">{prevStep.label}</span>
          </Link>
        )}

        {nextStep && (
          <Link
            href={nextStep.href}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] hover:bg-[#14532D]/90 text-white text-[11px] font-bold transition whitespace-nowrap shadow-sm"
            title={`Next: ${nextStep.label}`}
          >
            <span className="hidden sm:inline">{nextStep.label}</span>
            <ArrowRight className="w-3 h-3" />
          </Link>
        )}
      </div>
    </div>
  );
}
