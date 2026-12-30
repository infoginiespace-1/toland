'use client';

import React, { useState } from 'react';
import { Check, Copy, RefreshCw, ShieldCheck, Truck, Wallet } from 'lucide-react';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

export interface ActiveCouponBanner {
  code: string;
  discount_type: string;
  discount_value: number;
}

export function CouponOfferStrip({
  activeCoupon,
}: {
  activeCoupon?: ActiveCouponBanner | null;
}) {
  const [copied, setCopied] = useState(false);

  const copyCode = async () => {
    if (!activeCoupon?.code) return;
    try {
      await navigator.clipboard.writeText(activeCoupon.code);
      setCopied(true);
      showAppToast(`Coupon code ${activeCoupon.code} copied!`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showAppToast(`Use code ${activeCoupon.code} at checkout`);
    }
  };

  const offerLabel = activeCoupon
    ? activeCoupon.discount_type === 'percentage'
      ? `Extra ${activeCoupon.discount_value}% OFF on your Order`
      : `Flat ₹${activeCoupon.discount_value} OFF on your Order`
    : '';

  return (
    <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-10 space-y-6">
      {/* 4-Column D2C Trust & Service Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-3.5 sm:p-4 rounded-2xl bg-surface-alt border border-border flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-900">Cash on Delivery</p>
            <p className="text-[11px] text-muted">Pay safely at doorstep</p>
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-2xl bg-surface-alt border border-border flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Truck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-900">Free Shipping ₹999+</p>
            <p className="text-[11px] text-muted">24-hour dispatch</p>
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-2xl bg-surface-alt border border-border flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <RefreshCw className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-900">7-Day Size Exchange</p>
            <p className="text-[11px] text-muted">Hassle-free fit swap</p>
          </div>
        </div>

        <div className="p-3.5 sm:p-4 rounded-2xl bg-surface-alt border border-border flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs sm:text-sm font-bold text-slate-900">100% Cotton Denim</p>
            <p className="text-[11px] text-muted">Direct factory pricing</p>
          </div>
        </div>
      </div>

      {/* Only show coupon banner when an active coupon exists in Admin -> Coupons */}
      {activeCoupon?.code && (
        <div className="rounded-2xl bg-[#F0F7F2] border border-[#CFE0D5] px-4 py-3.5 sm:px-6 sm:py-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-center sm:text-left">
            <p className="text-xs sm:text-sm font-bold text-[#14532D]">{offerLabel}</p>
            <p className="text-[11px] sm:text-xs text-slate-600">
              Apply code at checkout for instant savings on all jeans &amp; apparel.
            </p>
          </div>

          <button
            type="button"
            onClick={copyCode}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-dashed border-[#14532D] text-xs font-extrabold text-[#14532D] hover:bg-[#14532D] hover:text-white transition-colors shrink-0"
          >
            <span className="tracking-wider">{activeCoupon.code}</span>
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}
    </section>
  );
}
