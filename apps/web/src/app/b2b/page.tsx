'use client';

import React, { useState } from 'react';
import {
  Sparkles,
  Phone,
  Building2,
  CheckCircle2,
  AlertCircle,
  Truck,
  ShieldCheck,
  Send,
  Scissors,
  Calculator,
  TrendingUp,
  ArrowRight,
  ExternalLink,
} from 'lucide-react';

export default function B2BWholesalePage() {
  const [calcQty, setCalcQty] = useState(250);

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    businessName: '',
    city: '',
    state: 'Bihar',
    estimatedQty: '100 - 300 pieces',
    notes: '',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const getTierDetails = (qty: number) => {
    if (qty < 100) {
      return { rate: 599, tier: 'Tier 1: Starter Batch', leadTime: '3–5 Days', margin: '60%' };
    } else if (qty < 300) {
      return { rate: 499, tier: 'Tier 2: Trade Lot', leadTime: '5–8 Days', margin: '67%' };
    } else if (qty < 600) {
      return { rate: 449, tier: 'Tier 2+: Regional Batch', leadTime: '8–12 Days', margin: '70%' };
    } else {
      return { rate: 399, tier: 'Tier 3: Mill Direct Private Label', leadTime: '12–16 Days', margin: '73%' };
    }
  };

  const currentTier = getTierDetails(calcQty);
  const subtotal = calcQty * currentTier.rate;
  const gst = Math.round(subtotal * 0.12);
  const totalWithGst = subtotal + gst;
  const projectedRetailRevenue = calcQty * 1499;
  const projectedProfit = projectedRetailRevenue - subtotal;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await fetch('/api/b2b/inquire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit inquiry');
      }

      setSubmitted(true);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9 space-y-8">
      {/* Header */}
      <div className="max-w-3xl space-y-2.5">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-primary/10 text-primary border border-primary/20">
          <Sparkles className="w-3.5 h-3.5 text-primary" />
          <span>Manufacturer Direct Wholesale</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
          Partner with TOLAND for Factory-Direct Denim Supply
        </h1>
        <p className="text-xs sm:text-sm text-muted leading-relaxed">
          We manufacture premium ring-spun denim for retail chains, distributors, and independent boutique owners
          across India. Enjoy custom labeling, reliable delivery schedules, and substantial wholesale margins.
        </p>
      </div>

      {/* 3 Tier Pricing Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-6 rounded-2xl bg-surface-alt border border-border space-y-4">
          <div className="text-xs font-bold uppercase tracking-wider text-muted">Tier 1: Starter Batch</div>
          <div className="text-2xl font-black text-text">50 – 199 Pcs</div>
          <p className="text-xs text-muted">
            Ideal for independent boutique stores testing fit and response. Assorted sizes and core washes.
          </p>
          <ul className="space-y-2 text-xs text-text border-t border-border pt-4">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>~25% Off Storefront Base Price</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>Full Size Assortment (28 to 38)</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>Dispatch in 3–5 Business Days</span>
            </li>
          </ul>
        </div>

        <div className="p-6 rounded-2xl bg-surface-alt border-2 border-primary space-y-4 relative shadow-sm">
          <span className="absolute -top-3 right-6 px-3 py-0.5 rounded-full text-2xs font-extrabold uppercase bg-primary text-white">
            Most Popular
          </span>
          <div className="text-xs font-bold uppercase tracking-wider text-primary">Tier 2: Trade Lot</div>
          <div className="text-2xl font-black text-text">200 – 499 Pcs</div>
          <p className="text-xs text-muted">
            For regional apparel distributors and multi-outlet stores requiring regular restocking.
          </p>
          <ul className="space-y-2 text-xs text-text border-t border-border pt-4">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>~35% Off Storefront Base Price</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>Customized In-House Wash Options</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>Dedicated Account Manager on WhatsApp</span>
            </li>
          </ul>
        </div>

        <div className="p-6 rounded-2xl bg-surface-alt border border-border space-y-4">
          <div className="text-xs font-bold uppercase tracking-wider text-muted">Tier 3: Mill Production</div>
          <div className="text-2xl font-black text-text">500+ Pcs</div>
          <p className="text-xs text-muted">
            Large-scale private label manufacturing with complete custom hardware, back patches, and wash specs.
          </p>
          <ul className="space-y-2 text-xs text-text border-t border-border pt-4">
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>Maximum Mill Direct Pricing</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>Custom Brand Patches & Buttons</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-success" />
              <span>Priority Floor Production in Bihar</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Interactive Live Bulk Tier Calculator (Unified Crisp White & Forest Green, Compact Layout) */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white border border-[#DCE7E0] shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#EEF3EF]">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#F0F7F2] text-primary border border-[#CFE0D5]">
              <Calculator className="w-3 h-3" />
              <span>Wholesale Estimator</span>
            </span>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
              Calculate Your Bulk Manufacturing Lot
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] uppercase tracking-wider text-muted font-semibold">Active Tier:</span>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary text-white">
              {currentTier.tier}
            </span>
          </div>
        </div>

        {/* Compact 2-Column Controls + Financial Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          {/* Left: Slider & Quick Select */}
          <div className="lg:col-span-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">Batch Order Quantity:</span>
              <div className="flex items-baseline gap-1">
                <span className="text-xl sm:text-2xl font-black font-mono text-primary">{calcQty}</span>
                <span className="text-xs text-muted font-semibold">pcs</span>
              </div>
            </div>

            <input
              type="range"
              min={50}
              max={2000}
              step={25}
              value={calcQty}
              onChange={(e) => {
                const val = Number(e.target.value);
                setCalcQty(val);
                setFormData((prev) => ({ ...prev, estimatedQty: `${val} pieces` }));
              }}
              className="w-full accent-[#14532D] h-2 bg-[#E6EFE9] rounded-lg cursor-pointer"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted font-medium mr-0.5">Quick:</span>
              {[50, 100, 250, 500, 1000, 2000].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setCalcQty(q);
                    setFormData((prev) => ({ ...prev, estimatedQty: `${q} pieces` }));
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border transition-all cursor-pointer ${
                    calcQty === q
                      ? 'bg-primary text-white border-primary shadow-sm'
                      : 'bg-surface-alt hover:bg-[#EBF4EE] text-slate-700 border-border'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Right: 4-Metric Financial Breakdown */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-surface-alt border border-[#DCE7E0]">
            <div>
              <span className="text-[10px] uppercase tracking-wider font-bold text-muted block">Factory Rate</span>
              <div className="text-base sm:text-lg font-black text-slate-900 font-mono mt-0.5">
                ₹{currentTier.rate}<span className="text-[11px] font-normal text-muted">/pc</span>
              </div>
              <span className="text-[11px] text-primary font-bold">~{currentTier.margin} Margin</span>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider font-bold text-muted block">Subtotal</span>
              <div className="text-base sm:text-lg font-black text-slate-900 font-mono mt-0.5">
                ₹{subtotal.toLocaleString('en-IN')}
              </div>
              <span className="text-[11px] text-muted">100% Cotton</span>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider font-bold text-muted block">Est. GST (12%)</span>
              <div className="text-base sm:text-lg font-black text-slate-900 font-mono mt-0.5">
                ₹{gst.toLocaleString('en-IN')}
              </div>
              <span className="text-[11px] text-muted">ITC Eligible</span>
            </div>

            <div>
              <span className="text-[10px] uppercase tracking-wider font-bold text-primary block">Est. Total</span>
              <div className="text-base sm:text-lg font-black text-primary font-mono mt-0.5">
                ₹{totalWithGst.toLocaleString('en-IN')}
              </div>
              <span className="text-[11px] text-muted">{currentTier.leadTime}</span>
            </div>
          </div>
        </div>

        {/* Slim Bottom Profit & Quote Bar */}
        <div className="px-3.5 py-2.5 rounded-xl bg-[#F0F7F2] border border-[#CFE0D5] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div className="text-xs text-slate-700 leading-snug">
              <span className="font-bold text-slate-900">Projected Resale Profit: </span>
              At ₹1,499/pc MRP, estimated gross margin is{' '}
              <strong className="text-primary font-mono">₹{projectedProfit.toLocaleString('en-IN')}</strong>.
            </div>
          </div>

          <a
            href={`https://wa.me/918797186001?text=Namaste%20TOLAND,%20I%20am%20interested%20in%20a%20B2B%20Wholesale%20Order%20of%20${calcQty}%20pcs%20at%20₹${currentTier.rate}/pc%20(Estimated%20Invoice:%20₹${totalWithGst.toLocaleString('en-IN')}).%20Please%20share%20catalog%20and%20GST%20quotation.`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer shadow-sm"
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Lock Quote on WhatsApp</span>
          </a>
        </div>
      </div>

      {/* Inquiry Form & WhatsApp Action */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Form Container */}
        <div className="lg:col-span-2 p-8 rounded-3xl bg-surface-alt border border-border shadow-sm space-y-6">
          <div className="space-y-1">
            <h2 className="text-xl font-black text-text">Request Wholesale Catalog & Rate Card</h2>
            <p className="text-xs text-muted">
              Submit your trade requirements. We typically respond within 2 business hours on WhatsApp.
            </p>
          </div>

          {submitted ? (
            <div className="p-8 rounded-2xl bg-success/10 border border-success/30 text-center space-y-4">
              <CheckCircle2 className="w-12 h-12 text-success mx-auto" />
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-text">Inquiry Received!</h3>
                <p className="text-xs text-muted max-w-sm mx-auto">
                  Namaste! We have received your wholesale request. Our B2B coordinator has sent an acknowledgement to your WhatsApp and will share the catalog shortly.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold"
              >
                Submit Another Inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMessage && (
                <div className="p-3 rounded-xl bg-danger/10 border border-danger/30 text-danger text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-2xs font-bold uppercase tracking-wider text-muted mb-1">
                    Your Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Amit Kumar"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-border text-xs text-text focus:outline-hidden focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-2xs font-bold uppercase tracking-wider text-muted mb-1">
                    WhatsApp Number *
                  </label>
                  <div className="flex">
                    <span className="inline-flex items-center px-3 rounded-l-xl border border-r-0 border-border bg-surface text-xs font-mono font-bold text-muted">
                      +91
                    </span>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="9876543210"
                      className="w-full px-3.5 py-2.5 rounded-r-xl bg-surface border border-border text-xs font-mono text-text focus:outline-hidden focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-2xs font-bold uppercase tracking-wider text-muted mb-1">
                    Shop / Company Name
                  </label>
                  <input
                    type="text"
                    value={formData.businessName}
                    onChange={(e) => setFormData({ ...formData, businessName: e.target.value })}
                    placeholder="e.g. Kumar Garments"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-border text-xs text-text focus:outline-hidden focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-2xs font-bold uppercase tracking-wider text-muted mb-1">
                    Estimated Lot Quantity *
                  </label>
                  <select
                    value={formData.estimatedQty}
                    onChange={(e) => setFormData({ ...formData, estimatedQty: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-border text-xs text-text focus:outline-hidden focus:border-primary"
                  >
                    <option value="50 - 199 pieces">50 – 199 pieces (Tier 1)</option>
                    <option value="200 - 499 pieces">200 – 499 pieces (Tier 2)</option>
                    <option value="500+ pieces">500+ pieces (Tier 3)</option>
                    <option value="Custom OEM Manufacturing">Custom OEM / Private Label</option>
                  </select>
                </div>

                <div>
                  <label className="block text-2xs font-bold uppercase tracking-wider text-muted mb-1">
                    City / Town *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    placeholder="City name"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-border text-xs text-text focus:outline-hidden focus:border-primary"
                  />
                </div>

                <div>
                  <label className="block text-2xs font-bold uppercase tracking-wider text-muted mb-1">
                    State *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.state}
                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                    placeholder="State name"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-border text-xs text-text focus:outline-hidden focus:border-primary"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-2xs font-bold uppercase tracking-wider text-muted mb-1">
                    Additional Requirement Notes
                  </label>
                  <textarea
                    rows={3}
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="Mention preferred fits (Slim, Regular), wash styles, or target delivery timeline..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-surface border border-border text-xs text-text focus:outline-hidden focus:border-primary"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3.5 rounded-xl bg-primary text-white hover:bg-primary-hover text-xs font-black uppercase tracking-wider shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{isSubmitting ? 'Sending Request...' : 'Submit Wholesale Inquiry'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Right Info Box */}
        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-surface-alt border border-border space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-primary" />
              <span>Factory Showroom & Visits</span>
            </h3>
            <p className="text-xs text-muted leading-relaxed">
              Wholesale buyers are welcome to visit our physical showroom and production floor to inspect denim rolls, sample fits, and discuss custom production runs.
            </p>
            <div className="p-3 bg-surface rounded-xl border border-border text-xs font-mono text-text">
              TOLAND Private Limited<br />
              Nalanda, Bihar 803101
            </div>
          </div>

          <div className="p-6 rounded-2xl bg-surface-alt border border-border space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text flex items-center gap-1.5">
              <Phone className="w-4 h-4 text-success" />
              <span>Instant WhatsApp Desk</span>
            </h3>
            <p className="text-xs text-muted">
              Prefer chatting directly? Message our wholesale sales lead on WhatsApp.
            </p>
            <a
              href="https://wa.me/918797186001?text=Hello%20TOLAND,%20I%20want%20to%20discuss%20a%20B2B%20wholesale%20denim%20order"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-success text-white text-xs font-bold hover:bg-success/90 transition-colors shadow-subtle"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Chat with B2B Sales</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
