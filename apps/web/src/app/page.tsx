import React from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { HeroSlider } from '@/components/storefront/hero-slider';
import { CategoryCircleSlider } from '@/components/storefront/category-circle-slider';
import { HomepageProductShowcase } from '@/components/storefront/homepage-product-showcase';
import { CouponOfferStrip } from '@/components/storefront/coupon-offer-strip';
import { TestimonialsSection } from '@/components/storefront/testimonials-section';
import type { ProductCardItem } from '@/components/storefront/storefront-product-card';
import { getMediaUrl } from '@/lib/media';
import { getStoreSettings } from '@/lib/store-settings';
import {
  ArrowRight,
  Sparkles,
  CheckCircle2,
  PhoneCall,
} from 'lucide-react';

export const dynamic = 'force-dynamic';

function mapProductCard(product: any): ProductCardItem {
  const sortedImages = Array.isArray(product.images)
    ? [...product.images].sort((a: any, b: any) => Number(a.sort || 0) - Number(b.sort || 0))
    : [];

  return {
    id: String(product.id),
    name: String(product.name ?? ''),
    slug: String(product.slug ?? ''),
    base_price: Number(product.base_price ?? 0),
    mrp: product.mrp ? Number(product.mrp) : null,
    categoryName: product.category?.name ? String(product.category.name) : undefined,
    images: sortedImages
      .map((img: any) => (img?.path ? getMediaUrl(img.path) : ''))
      .filter(Boolean),
    variants: Array.isArray(product.variants)
      ? product.variants.map((v: any) => ({
          id: String(v.id),
          sku: String(v.sku ?? ''),
          size: String(v.size ?? ''),
          color: v.color ? String(v.color) : 'Standard',
          fit: v.fit ? String(v.fit) : null,
          wash: v.wash ? String(v.wash) : null,
          price: v.price !== null && v.price !== undefined ? Number(v.price) : null,
          stock_qty: Number(v.stock_qty ?? 0),
        }))
      : [],
  };
}

export default async function HomePage() {
  const supabase = createClient();

  const [categoriesRes, featuredRes, newestRes, bannersRes, reviewsRes, couponsRes, storeSettings] = await Promise.all([
    supabase
      .from('categories')
      .select('*')
      .eq('is_active', true)
      .order('sort', { ascending: true }),
    supabase
      .from('products')
      .select(`
        *,
        category:categories(name, slug),
        variants:product_variants(*),
        images:product_images(path, sort)
      `)
      .eq('is_active', true)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('products')
      .select(`
        *,
        category:categories(name, slug),
        variants:product_variants(*),
        images:product_images(path, sort)
      `)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('banners')
      .select('*')
      .eq('is_active', true)
      .order('sort', { ascending: true }),
    supabase
      .from('reviews')
      .select('*')
      .eq('status', 'approved')
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(8),
    supabase
      .from('coupons')
      .select('code, discount_type, discount_value')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle(),
    getStoreSettings(),
  ]);

  const categories = categoriesRes.data || [];
  const featuredProducts = (featuredRes.data || []).map(mapProductCard);
  const newestProducts = (newestRes.data || []).map(mapProductCard);
  const banners = (bannersRes.data || []) as any[];
  const reviews = (reviewsRes.data || []) as any[];
  const activeCoupon = (couponsRes.data || null) as any;

  const hasActiveBanners = banners.some((b) => b.is_active !== false);

  return (
    <div className="flex flex-col">
      {/* 1. MOBILE-FIRST HERO SECTION */}
      <section className="relative overflow-hidden bg-gradient-to-b from-surface-alt via-white to-white border-b border-border py-6 sm:py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className={`grid grid-cols-1 ${hasActiveBanners ? 'lg:grid-cols-12' : ''} gap-6 lg:gap-10 items-center`}>
            {/* Left Content */}
            <div className={`${hasActiveBanners ? 'lg:col-span-7 order-last lg:order-first' : 'max-w-3xl'} space-y-4 sm:space-y-5`}>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20">
                <Sparkles className="w-3.5 h-3.5 text-accent" />
                <span>Direct-to-Wardrobe Denim &amp; Apparel</span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.15]">
                Heavyweight Denim. <br />
                <span className="text-primary">Factory Direct Value.</span>
              </h1>

              <p className="text-sm sm:text-base text-muted max-w-xl leading-relaxed">
                Premium 100% ring-spun cotton jeans, cargos, and casual wear tailored for everyday comfort — delivered across India with zero middleman markups.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/products"
                  className="px-6 py-3 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#0F3F22] shadow-card hover:shadow-card-hover transition-all flex items-center gap-2"
                >
                  <span>Shop Denim Collection</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                <Link
                  href="/b2b"
                  className="px-6 py-3 rounded-xl bg-white border border-border text-slate-800 text-sm font-semibold hover:bg-surface-alt transition-colors flex items-center gap-2 shadow-subtle"
                >
                  <span>Wholesale &amp; B2B Tiers</span>
                </Link>
              </div>

              {/* D2C Shopper Guarantees */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 pt-5 border-t border-border text-xs font-medium text-muted">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-accent shrink-0" />
                  <span>Cash on Delivery</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-accent shrink-0" />
                  <span>7-Day Size Exchange</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-accent shrink-0" />
                  <span>Free Shipping ₹999+</span>
                </div>
              </div>
            </div>

            {/* Right Hero Visual Showcase - Only shown when Admin uploads active banners */}
            {hasActiveBanners && (
              <div className="lg:col-span-5 relative order-first lg:order-last">
                <HeroSlider banners={banners} />
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. CATEGORIES OVERVIEW (Swiggy/Zomato Style Circle Ball Slider) */}
      <CategoryCircleSlider
        categories={(categories as any[]).map((category: any) => ({
          id: String(category.id),
          name: String(category.name ?? ''),
          slug: String(category.slug ?? ''),
          imageUrl: category.image_path
            ? getMediaUrl(category.image_path, 'product-images')
            : null,
        }))}
      />

      {/* 3. FEATURED / NEW ARRIVALS / UNDER ₹999 PRODUCT SHOWCASE */}
      <HomepageProductShowcase
        featuredProducts={featuredProducts}
        newestProducts={newestProducts}
        showDiscountBadge={storeSettings.show_discount_badge}
      />

      {/* 4. D2C TRUST STRIP & DYNAMIC COUPON BANNER */}
      <CouponOfferStrip activeCoupon={activeCoupon} />

      {/* 5. VERIFIED CUSTOMER RATINGS & REVIEWS */}
      <TestimonialsSection reviews={reviews} />

      {/* 6. B2B WHOLESALE BANNER */}
      <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="rounded-3xl bg-gradient-to-r from-primary to-primary-hover p-8 sm:p-10 text-white shadow-xl flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="max-w-xl space-y-2.5">
            <span className="inline-block px-3 py-1 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-white/10 text-white border border-white/20">
              For Retailers &amp; Wholesale Distributors
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
              Direct-from-Mill Wholesale Pricing
            </h2>
            <p className="text-xs sm:text-sm text-white/85 leading-relaxed">
              Order bulk denim lots (50 to 5,000+ pieces) with tiered wholesale pricing, custom tags, and guaranteed
              dispatch timelines.
            </p>
          </div>

          <div className="shrink-0 flex flex-col sm:flex-row gap-3 w-full md:w-auto">
            <Link
              href="/b2b"
              className="px-6 py-3 rounded-xl bg-white text-primary hover:bg-surface text-xs sm:text-sm font-bold shadow-md transition-colors text-center"
            >
              Calculate B2B Tier Pricing
            </Link>
            <a
              href="https://wa.me/918797186001?text=Hello%20TOLAND,%20I%20am%20interested%20in%20wholesale%20denim%20orders"
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-3 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-2 border border-white/15"
            >
              <PhoneCall className="w-4 h-4" />
              <span>WhatsApp Inquiries</span>
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
