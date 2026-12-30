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
    titleEn: 'Welcome to TOLAND Storefront Admin',
    titleHi: 'TOLAND Storefront Admin me Swagat Hai!',
    descEn:
      'Manage your entire online clothing store from one clean dashboard — products, stock, categories, hero banners, orders, returns, coupons, customers, and WhatsApp.',
    descHi:
      'Yahan se aap poori website manage kar sakte hain — products, stock, categories, banners, online orders, returns, coupons, customers aur WhatsApp.',
    flowHintEn: 'Tip: Check the Dashboard Priority Queue daily for pending UPI orders, low-stock SKUs, and return tickets.',
    flowHintHi: 'Tip: Roz Dashboard par pending orders, low-stock SKUs aur return tickets check karein.',
    links: [
      { label: 'Storefront Dashboard', href: '/admin' },
      { label: 'View Live Storefront', href: '/' },
    ],
  },
  {
    id: 'catalog',
    stageBadge: 'STEP 1 · CATALOG & STOCK',
    titleEn: 'Products, Quick Stock & Categories',
    titleHi: 'Products, Quick Stock & Categories',
    descEn:
      'Add products with size/color variants and flat photos. Use the "Quick Stock & Price" button on the Products page for 1-click inline stock updates.',
    descHi:
      'Products page par naye items add karein ya "Quick Stock & Price" button se kisi bhi size/color ka stock aur price 1-click me update karein.',
    flowHintEn: 'Categories you update in Admin automatically appear in the homepage circle slider and navbar.',
    flowHintHi: 'Admin me update ki gayi categories homepage ke circle slider aur navbar me automatic dikhti hain.',
    links: [
      { label: 'Products & Quick Stock', href: '/admin/products' },
      { label: 'Categories', href: '/admin/categories' },
    ],
  },
  {
    id: 'merchandising',
    stageBadge: 'STEP 2 · BANNERS & REVIEWS',
    titleEn: 'Hero Banners, Reviews & Discount Coupons',
    titleHi: 'Hero Banners, Reviews & Discount Coupons',
    descEn:
      'Upload homepage hero banners, approve verified customer reviews, and create active coupon codes (e.g. TOLAND10) that customers can apply at checkout.',
    descHi:
      'Homepage ke liye Hero Banners upload karein, customer reviews approve karein, aur checkout ke liye active coupon codes banayein.',
    flowHintEn: 'Active coupons created here automatically appear on the homepage offer banner.',
    flowHintHi: 'Yahan banaya gaya active coupon homepage ke offer banner par automatic show hota hai.',
    links: [
      { label: 'Hero Banners', href: '/admin/banners' },
      { label: 'Discount Coupons', href: '/admin/coupons' },
      { label: 'Customer Reviews', href: '/admin/reviews' },
    ],
  },
  {
    id: 'sales',
    stageBadge: 'STEP 3 · ORDERS & CUSTOMERS',
    titleEn: 'Online Orders, Returns & Customer Insights',
    titleHi: 'Online Orders, Returns & Customer Insights',
    descEn:
      'Verify UPI payments, update order status (Packed → Shipped → Delivered), handle 7-day exchanges, and view repeat buyers in Storefront Customers.',
    descHi:
      'UPI payments verify karein, order status update karein, 7-day exchange tickets handle karein, aur Customers page par repeat buyers dekhein.',
    flowHintEn: 'Every order status update automatically sends a WhatsApp notification to the customer.',
    flowHintHi: 'Har order status update par customer ko automatic WhatsApp message jata hai.',
    links: [
      { label: 'Online Orders', href: '/admin/orders' },
      { label: 'Returns & Exchanges', href: '/admin/returns' },
      { label: 'Customers', href: '/admin/customers' },
    ],
  },
  {
    id: 'whatsapp',
    stageBadge: 'STEP 4 · WHATSAPP & TEAM',
    titleEn: 'WhatsApp Setup, AI Copilot & Team Roles',
    titleHi: 'WhatsApp Setup, AI Copilot & Team Roles',
    descEn:
      'Keep your Evolution WhatsApp connected for Login OTPs, order alerts, and Storefront AI Copilot queries, and manage team permissions under Users & Roles.',
    descHi:
      'Login OTPs, order alerts aur AI Copilot ke liye WhatsApp connection active rakhein, aur Users & Roles se team permissions manage karein.',
    flowHintEn: 'You are ready! Reopen this guide anytime from the bottom-right button.',
    flowHintHi: 'Tour complete! Aap jab chahein niche right button se ye guide dobara khol sakte hain.',
    links: [
      { label: 'WhatsApp Inbox', href: '/admin/whatsapp' },
      { label: 'WhatsApp Setup', href: '/admin/whatsapp/settings' },
      { label: 'Users & Roles', href: '/admin/users' },
    ],
  },
];

const TOUR_STORAGE_KEY = 'toland_admin_tour_done_v2';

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
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#14532D] hover:bg-[#0F3E22] text-white text-xs font-black shadow-xl border border-emerald-400/30 transition cursor-pointer"
          title="Open Storefront Admin Guide"
        >
          <Compass className="w-4 h-4 text-emerald-300" />
          <span>Admin Guide</span>
        </button>
      )}

      {open && (
        <div className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-md bg-white rounded-2xl shadow-2xl border-2 border-[#14532D]/20 overflow-hidden">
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

          <div className="h-1 bg-emerald-100 w-full">
            <div
              className="h-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${((stepIdx + 1) / TOUR_STEPS.length) * 100}%` }}
            />
          </div>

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
