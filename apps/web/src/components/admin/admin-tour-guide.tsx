'use client';

import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  Compass,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  CheckCircle2,
  Sparkles,
  Languages,
} from 'lucide-react';

interface TourStep {
  id: string;
  stageBadge: string;
  titleEn: string;
  titleHi: string;
  descEn: string;
  descHi: string;
  flowHintEn: string;
  flowHintHi: string;
  links: Array<{ label: string; href: string }>;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    stageBadge: 'START · OVERVIEW',
    titleEn: 'Welcome to TOLAND Denim ERP & Storefront',
    titleHi: 'TOLAND Denim ERP & Storefront me Swagat Hai!',
    descEn:
      'This 9-step walkthrough explains how data flows end-to-end — from raw fabric inward to factory cutting, stitching, QC, wholesale dispatch, storefront D2C sales, and accounting.',
    descHi:
      'Ye 9-step guide aapko dikhayega ki kaise raw fabric aane se lekar cutting, stitching, QC, wholesale dispatch, D2C storefront aur accounting tak poora data live connect hota hai.',
    flowHintEn: 'Tip: Use "Seed Full Demo Pipeline" in Master Data Studio to populate sample data across all stages.',
    flowHintHi: 'Tip: Demo dikhane ke liye Master Data Studio me "Seed Full Demo Pipeline" button use karein.',
    links: [
      { label: 'Command Dashboard', href: '/admin' },
      { label: 'Master Data Studio', href: '/admin/master-data' },
    ],
  },
  {
    id: 'stage1',
    stageBadge: 'STAGE 1 · MATERIALS & STOCK',
    titleEn: 'Suppliers → Purchase Orders → Raw Materials & Rolls',
    titleHi: 'Suppliers → Purchase Orders → Raw Materials & Fabric Rolls',
    descEn:
      'Start by adding Suppliers and raising a Purchase Order (PO). When GRN is received, Raw Material stock increases, Supplier Ledger updates, and Fabric Rolls track meters & shrinkage.',
    descHi:
      'Sabse pehle Suppliers aur Purchase Order (PO) banayein. Maal receive (GRN) hote hi Raw Material stock, Supplier Ledger, aur Fabric Rolls automatically update ho jate hain.',
    flowHintEn: 'Data Flow: PO Receipt (GRN) ➔ Raw Materials (+Stock) ➔ Supplier Ledger ➔ Stock Ledger.',
    flowHintHi: 'Data Flow: PO GRN ➔ Raw Materials (+Stock) ➔ Supplier Ledger ➔ Stock Ledger.',
    links: [
      { label: 'Suppliers', href: '/admin/erp/suppliers' },
      { label: 'Purchase Orders', href: '/admin/erp/purchase-orders' },
      { label: 'Raw Materials', href: '/admin/erp/raw-materials' },
      { label: 'Fabric Rolls', href: '/admin/erp/fabric-rolls' },
    ],
  },
  {
    id: 'stage2',
    stageBadge: 'STAGE 2 · DESIGN & SPECS',
    titleEn: 'Tech Packs, BOMs, Washing Recipes & Machines',
    titleHi: 'Tech Packs, BOM (Formula), Washing Recipes & Machines',
    descEn:
      'Define each jeans style formula in BOM (e.g., 1.35m Denim + 1 Zipper per piece), set Washing Recipes, and register floor sewing/laser machines.',
    descHi:
      'Yahan har jeans style ka BOM formula set hota hai (jaise 1 jeans me kitna meter kapda + zipper lagega), Washing Recipe aur Floor Machines register hoti hain.',
    flowHintEn: 'Data Flow: Product Style + BOM Formula ➔ Auto-calculates Raw Material needed per Batch.',
    flowHintHi: 'Data Flow: Product Style + BOM ➔ Production Batch me automatic raw material deduct hota hai.',
    links: [
      { label: 'Tech Packs', href: '/admin/erp/tech-packs' },
      { label: 'BOMs', href: '/admin/erp/boms' },
      { label: 'Washing Recipes', href: '/admin/erp/washing-recipes' },
      { label: 'Machines', href: '/admin/erp/machines' },
    ],
  },
  {
    id: 'stage3',
    stageBadge: 'STAGE 3 · PRODUCTION & QC',
    titleEn: 'Production Batches → Bundles → Karigar Challans → QC Gate',
    titleHi: 'Production Batch → Bundles → Karigar Challan → QC Gate',
    descEn:
      'Creating a Production Batch deducts BOM raw materials. Track floor bundles, issue Job Work Challans to Karigars, pass QC Gate inspection, and pack finished pieces into SKU stock.',
    descHi:
      'Production Batch start hote hi raw material deduct hota hai. Bundles track karein, Karigar Challan issue karein, QC Pass hone par Packing complete karein — finished SKU stock badh jayega!',
    flowHintEn: 'Data Flow: Batch Start (-Raw Material) ➔ Karigar/QC ➔ Packing Complete (+Finished Stock).',
    flowHintHi: 'Data Flow: Batch Start (-Kapda) ➔ Karigar/QC Pass ➔ Packing Complete (+Finished Jeans Stock).',
    links: [
      { label: 'Production Batches', href: '/admin/erp/production' },
      { label: 'Bundles (WIP)', href: '/admin/erp/bundles' },
      { label: 'Job Work Challans', href: '/admin/erp/job-work' },
      { label: 'QC Lab', href: '/admin/erp/qc' },
    ],
  },
  {
    id: 'stage4a',
    stageBadge: 'STAGE 4A · STOREFRONT & D2C',
    titleEn: 'Catalog Products, Stock Ledger & Customer D2C Orders',
    titleHi: 'Storefront Products, Stock Ledger & Customer D2C Orders',
    descEn:
      'Finished stock appears live on the customer Storefront (/products). Every D2C order deducts SKU stock automatically and logs into Stock Ledger; cancellations/returns restore stock.',
    descHi:
      'Packing ke baad stock Storefront (/products) par live dikhta hai. Har customer order par stock automatically deduct hota hai aur Stock Ledger me entry banti hai.',
    flowHintEn: 'Data Flow: Live Product (/products) ➔ D2C Order (-SKU Stock) ➔ Cancel/Return (+SKU Stock).',
    flowHintHi: 'Data Flow: Storefront (/products) ➔ Order (-Stock) ➔ Cancel/Return (+Stock Restore).',
    links: [
      { label: 'Catalog Products', href: '/admin/products' },
      { label: 'Stock Ledger', href: '/admin/erp/stock-ledger' },
      { label: 'D2C Orders', href: '/admin/orders' },
      { label: 'View Live Storefront', href: '/products' },
    ],
  },
  {
    id: 'stage4b',
    stageBadge: 'STAGE 4B · B2B, INVOICES & BILTY',
    titleEn: 'Wholesale Orders → GST Tax Invoices → Transporter Bilty',
    titleHi: 'Wholesale Orders → GST Tax Invoices → Transporter Bilty (LR)',
    descEn:
      'Manage bulk B2B orders, generate GST Tax Invoices (syncs Party Khata & Accounting), book Transporter Bilty with WhatsApp LR alerts, and reconcile Amazon/Flipkart orders.',
    descHi:
      'Bulk B2B orders se GST Tax Invoice banayein (Party Khata & Accounting auto-update), Transporter Bilty book karke WhatsApp par LR bhejein, aur Marketplace orders sync karein.',
    flowHintEn: 'Data Flow: Wholesale Dispatch (-Stock) ➔ GST Invoice (Party Khata) ➔ Bilty Freight Expense.',
    flowHintHi: 'Data Flow: Wholesale Dispatch (-Stock) ➔ GST Invoice (Khata) ➔ Bilty Freight Voucher.',
    links: [
      { label: 'Wholesale Orders', href: '/admin/erp/wholesale' },
      { label: 'B2B GST Invoices', href: '/admin/erp/invoices' },
      { label: 'Transporters & Bilty', href: '/admin/erp/transporters' },
      { label: 'Marketplaces', href: '/admin/erp/marketplaces' },
    ],
  },
  {
    id: 'stage5',
    stageBadge: 'STAGE 5 · ACCOUNTS & STAFF',
    titleEn: 'Payroll, Expenses, Cash/Bank & Accounting Day Book',
    titleHi: 'Staff Attendance/Payroll, Expenses, Cash/Bank & Accounting',
    descEn:
      'Every salary payout, factory expense, wholesale receipt, and PO payment posts directly into Accounting Day Book & updates live Cash/Bank balances.',
    descHi:
      'Staff attendance/salary, factory expenses, wholesale vasooli aur PO payments sabhi automatically Accounting Day Book aur live Cash/Bank balance me reflect hote hain.',
    flowHintEn: 'Data Flow: Payroll / Expenses / Invoices ➔ Accounting Day Book ➔ Live Cash & Bank Balance.',
    flowHintHi: 'Data Flow: Salary / Kharch / Vasooli ➔ Accounting Day Book ➔ Live Cash & Bank Balance.',
    links: [
      { label: 'HR & Payroll', href: '/admin/erp/payroll' },
      { label: 'Expenses', href: '/admin/erp/expenses' },
      { label: 'Cash, Bank & Daily Rokad', href: '/admin/erp/cash-bank?tab=rokad' },
      { label: 'Accounting Day Book', href: '/admin/erp/accounting' },
    ],
  },
  {
    id: 'crm_wa',
    stageBadge: 'CRM & WHATSAPP AI COPILOT',
    titleEn: 'Leads, Field Sales (FSE) & WhatsApp AI Copilot',
    titleHi: 'CRM Leads, Field Sales (FSE) & WhatsApp AI Copilot',
    descEn:
      'Track market visits & vasooli via Field Sales, automate customer WhatsApp updates, and ask TOLAND Admin Copilot on WhatsApp for instant PDF/Excel/PNG reports.',
    descHi:
      'Field Sales reps ke market visits & vasooli track karein, aur WhatsApp par TOLAND Admin Copilot se kisi bhi data ka instant PDF, Excel ya Summary Image mangwayein.',
    flowHintEn: 'Try on WhatsApp: "Total finished stock ka Excel bhejo" or "Aaj ke orders ka PDF bhejo".',
    flowHintHi: 'WhatsApp par puchhein: "Total finished stock ka Excel bhejo" ya "Aaj ke orders ka PDF bhejo".',
    links: [
      { label: 'CRM Leads', href: '/admin/crm/leads' },
      { label: 'Field Sales (FSE)', href: '/admin/crm/field-sales' },
      { label: 'WhatsApp Hub', href: '/admin/whatsapp' },
      { label: 'AI Copilot Test', href: '/admin/whatsapp/settings' },
    ],
  },
  {
    id: 'audit',
    stageBadge: 'GOVERNANCE · AUDIT & PROOFS',
    titleEn: 'User Activity Attribution & Reference Proof Docs',
    titleHi: 'Kisne Kya Entry Ki + Reference Bill/Slip Proof Docs',
    descEn:
      'Every data entry records the logged-in User/Employee name ("By: ...") and attaches any uploaded Image or PDF proof in the Global Activity Audit Log.',
    descHi:
      'Har data entry par user/employee ka naam ("By: ...") aur upload ki gayi bill/challan photo ya PDF proof permanently save hota hai — audit ke liye 100% transparent.',
    flowHintEn: 'You are ready! You can reopen this Tour Guide anytime from the bottom-right button.',
    flowHintHi: 'Tour complete! Aap jab chahein niche right button se ye Tour Guide dobara khol sakte hain.',
    links: [
      { label: 'Global Activity & Proof Log', href: '/admin/crm/activities' },
      { label: 'Master Data Studio', href: '/admin/master-data' },
    ],
  },
];

const TOUR_STORAGE_KEY = 'toland_admin_tour_done_v1';

export function AdminTourGuide() {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [lang, setLang] = useState<'hi' | 'en'>('hi');

  useEffect(() => {
    try {
      const done = localStorage.getItem(TOUR_STORAGE_KEY);
      if (done !== '1') {
        setOpen(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const closeAndRemember = () => {
    setOpen(false);
    try {
      localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
  };

  const step = TOUR_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;

  return (
    <>
      {/* Floating Launcher Pill */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#14532D] hover:bg-[#0F3E22] text-white text-xs font-black shadow-xl border border-emerald-400/30 transition cursor-pointer"
          title="Open Interactive App Tour Guide"
        >
          <Compass className="w-4 h-4 text-emerald-300" />
          <span>Tour Guide</span>
        </button>
      )}

      {/* Interactive Floating Tour Card */}
      {open && (
        <div className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-md bg-white rounded-2xl shadow-2xl border-2 border-[#14532D]/20 overflow-hidden">
          {/* Header */}
          <div className="bg-[#14532D] text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-[11px] font-black uppercase tracking-wider truncate">
                {step.stageBadge}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setLang((l) => (l === 'hi' ? 'en' : 'hi'))}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[10px] font-bold"
                title="Switch Hinglish / English"
              >
                <Languages className="w-3 h-3" />
                {lang === 'hi' ? 'Hinglish' : 'English'}
              </button>
              <button
                type="button"
                onClick={closeAndRemember}
                className="p-1 rounded hover:bg-white/20"
                title="Close Tour"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="h-1 bg-emerald-100 w-full">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${((stepIdx + 1) / TOUR_STEPS.length) * 100}%` }}
            />
          </div>

          {/* Body */}
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between text-[11px] font-bold text-emerald-800">
              <span>
                Step {stepIdx + 1} of {TOUR_STEPS.length}
              </span>
              <span className="font-mono text-gray-400 truncate max-w-[180px]">{pathname}</span>
            </div>

            <h3 className="text-sm font-black text-gray-900 leading-snug">
              {lang === 'hi' ? step.titleHi : step.titleEn}
            </h3>

            <p className="text-xs text-gray-600 leading-relaxed">
              {lang === 'hi' ? step.descHi : step.descEn}
            </p>

            <div className="p-2.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] text-[11px] font-semibold text-[#14532D]">
              {lang === 'hi' ? step.flowHintHi : step.flowHintEn}
            </div>

            {/* Quick Jump Module Buttons */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                Open Module Live
              </div>
              <div className="flex flex-wrap gap-1.5">
                {step.links.map((lnk) => {
                  const isActive = pathname === lnk.href;
                  return (
                    <button
                      key={lnk.href}
                      type="button"
                      onClick={() => router.push(lnk.href)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        isActive
                          ? 'bg-[#14532D] text-white border-[#14532D]'
                          : 'bg-white hover:bg-emerald-50 text-[#14532D] border-[#CFE0D5]'
                      }`}
                    >
                      <span>{lnk.label}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Footer Navigation */}
          <div className="px-4 py-3 bg-gray-50 border-t border-gray-200 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={closeAndRemember}
              className="text-[11px] font-semibold text-gray-500 hover:text-gray-800"
            >
              Skip Tour
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 text-xs font-bold text-gray-700 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Back
              </button>

              {isLast ? (
                <button
                  type="button"
                  onClick={closeAndRemember}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#14532D] hover:bg-[#0F3E22] text-white text-xs font-bold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Finish Tour
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-[#14532D] hover:bg-[#0F3E22] text-white text-xs font-bold"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
