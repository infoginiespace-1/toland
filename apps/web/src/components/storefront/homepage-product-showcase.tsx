'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Percent, Sparkles, Tag } from 'lucide-react';
import {
  StorefrontProductCard,
  type ProductCardItem,
} from '@/components/storefront/storefront-product-card';

interface HomepageProductShowcaseProps {
  featuredProducts: ProductCardItem[];
  newestProducts: ProductCardItem[];
  showDiscountBadge?: boolean;
}

type TabKey = 'featured' | 'new_arrivals' | 'under_999';

export function HomepageProductShowcase({
  featuredProducts,
  newestProducts,
  showDiscountBadge = true,
}: HomepageProductShowcaseProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('featured');

  const under999Products = useMemo(() => {
    const merged = [...featuredProducts, ...newestProducts];
    const unique = new Map<string, ProductCardItem>();
    for (const p of merged) {
      if (Number(p.base_price || 0) <= 999 && !unique.has(p.id)) {
        unique.set(p.id, p);
      }
    }
    return Array.from(unique.values()).slice(0, 8);
  }, [featuredProducts, newestProducts]);

  const displayed = useMemo(() => {
    if (activeTab === 'new_arrivals') return newestProducts.slice(0, 8);
    if (activeTab === 'under_999') return under999Products;
    return featuredProducts.slice(0, 8);
  }, [activeTab, featuredProducts, newestProducts, under999Products]);

  return (
    <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-12 sm:pb-16">
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-6 gap-4">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-accent">
            Signature Styles
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
            Shop Denim Collection
          </h2>
          <p className="text-xs text-muted mt-1">
            Pick your color &amp; size right from the card for instant 1-click checkout.
          </p>
        </div>

        {/* Discovery Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('featured')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all flex items-center gap-1.5 ${
              activeTab === 'featured'
                ? 'bg-[#14532D] text-white border-[#14532D] shadow-subtle'
                : 'bg-white text-slate-700 border-border hover:border-primary/40'
            }`}
          >
            <Percent className="w-3.5 h-3.5" />
            <span>Featured</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('new_arrivals')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all flex items-center gap-1.5 ${
              activeTab === 'new_arrivals'
                ? 'bg-[#14532D] text-white border-[#14532D] shadow-subtle'
                : 'bg-white text-slate-700 border-border hover:border-primary/40'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>New Arrivals</span>
          </button>

          {under999Products.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('under_999')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                activeTab === 'under_999'
                  ? 'bg-[#14532D] text-white border-[#14532D] shadow-subtle'
                  : 'bg-white text-slate-700 border-border hover:border-primary/40'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Under ₹999</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        {displayed.length > 0 ? (
          displayed.map((product) => (
            <StorefrontProductCard
              key={product.id}
              product={product}
              showDiscountBadge={showDiscountBadge}
            />
          ))
        ) : (
          <div className="col-span-full py-12 text-center text-sm text-muted">
            No products found in this tab.
          </div>
        )}
      </div>

      <div className="mt-8 flex justify-center">
        <Link
          href="/products"
          className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl border border-border bg-white hover:bg-surface-alt text-xs sm:text-sm font-semibold text-slate-900 shadow-subtle transition-colors"
        >
          <span>Explore All Products</span>
          <ArrowRight className="w-4 h-4 text-primary" />
        </Link>
      </div>
    </section>
  );
}
