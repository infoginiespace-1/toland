'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Check, Layers, ShoppingBag } from 'lucide-react';
import { useCart } from '@/context/cart-context';
import { QuickWishlistButton } from '@/components/storefront/quick-wishlist-button';
import { showAppToast } from '@/components/ui/toast-confirm-provider';

export interface ProductCardVariant {
  id: string;
  sku: string;
  size: string;
  color?: string | null;
  fit?: string | null;
  wash?: string | null;
  price?: number | null;
  stock_qty?: number | null;
}

export interface ProductCardItem {
  id: string;
  name: string;
  slug: string;
  base_price: number;
  mrp?: number | null;
  categoryName?: string;
  images: string[];
  variants: ProductCardVariant[];
}

const COLOR_SWATCH_MAP: Record<string, string> = {
  black: '#111827',
  'jet black': '#09090B',
  'smoke black': '#1F2937',
  'dark blue': '#1E3A8A',
  indigo: '#1E40AF',
  navy: '#172554',
  'navy blue': '#172554',
  'mid blue': '#2563EB',
  blue: '#3B82F6',
  'ice blue': '#93C5FD',
  'light blue': '#7DD3FC',
  sky: '#38BDF8',
  'sky blue': '#38BDF8',
  grey: '#6B7280',
  gray: '#6B7280',
  'dark grey': '#374151',
  'c.grey': '#4B5563',
  'smoke grey': '#4B5563',
  'silver grey': '#9CA3AF',
  'l grey': '#D1D5DB',
  pista: '#A3E635',
  olive: '#4D7C0F',
  'olive brown': '#655A3B',
  green: '#15803D',
  cream: '#FEF3C7',
  beige: '#E7D8C9',
  khaki: '#C2B280',
  brown: '#78350F',
  white: '#F8FAFC',
  standard: '#334155',
};

function resolveSwatchHex(color?: string | null): string {
  const key = String(color || '').trim().toLowerCase();
  if (COLOR_SWATCH_MAP[key]) return COLOR_SWATCH_MAP[key];
  for (const [name, hex] of Object.entries(COLOR_SWATCH_MAP)) {
    if (key.includes(name)) return hex;
  }
  return '#475569';
}

export function StorefrontProductCard({ product }: { product: ProductCardItem }) {
  const { addToCart } = useCart();
  const variants = product.variants || [];

  const colors = useMemo(
    () =>
      Array.from(
        new Set(variants.map((v) => String(v.color || 'Standard').trim()).filter(Boolean))
      ),
    [variants]
  );

  const [selectedColor, setSelectedColor] = useState<string>(colors[0] || 'Standard');

  const variantsForColor = useMemo(() => {
    const filtered = variants.filter(
      (v) => String(v.color || 'Standard').trim() === selectedColor
    );
    return filtered.length > 0 ? filtered : variants;
  }, [variants, selectedColor]);

  const firstInStock =
    variantsForColor.find((v) => Number(v.stock_qty || 0) > 0) || variantsForColor[0];

  const [selectedVariantId, setSelectedVariantId] = useState<string>(firstInStock?.id || '');
  const [justAdded, setJustAdded] = useState(false);

  const activeVariant =
    variantsForColor.find((v) => v.id === selectedVariantId) || firstInStock;

  const displayPrice = Number(activeVariant?.price ?? product.base_price ?? 0);
  const mrpPrice = product.mrp ? Number(product.mrp) : 0;
  const discountPercent =
    mrpPrice > displayPrice ? Math.round(((mrpPrice - displayPrice) / mrpPrice) * 100) : 0;

  const totalStock = variants.reduce((s, v) => s + Math.max(0, Number(v.stock_qty || 0)), 0);
  const activeStock = Number(activeVariant?.stock_qty ?? 0);
  const isAllOutOfStock = variants.length > 0 && totalStock <= 0;
  const isSelectedOutOfStock = variants.length > 0 && activeStock <= 0;
  const isLowStock = !isAllOutOfStock && activeStock > 0 && activeStock <= 5;

  const primaryImage = product.images[0] || '';
  const secondaryImage = product.images[1] || '';

  const handleColorClick = (color: string) => {
    setSelectedColor(color);
    const match =
      variants.find(
        (v) => String(v.color || 'Standard').trim() === color && Number(v.stock_qty || 0) > 0
      ) || variants.find((v) => String(v.color || 'Standard').trim() === color);
    if (match) setSelectedVariantId(match.id);
  };

  const handleQuickAdd = () => {
    if (!activeVariant || isSelectedOutOfStock) return;
    addToCart(
      {
        productId: product.id,
        variantId: activeVariant.id,
        name: product.name,
        slug: product.slug,
        sku: activeVariant.sku || product.slug,
        size: activeVariant.size || '32',
        color: activeVariant.color || selectedColor,
        fit: activeVariant.fit || 'Regular Fit',
        wash: activeVariant.wash || 'Standard',
        price: displayPrice,
        mrp: mrpPrice || displayPrice,
        image: primaryImage,
        stockQty: activeStock,
      },
      1
    );
    setJustAdded(true);
    showAppToast(`Added ${product.name} (Size ${activeVariant.size}) to bag`);
    setTimeout(() => setJustAdded(false), 1400);
  };

  return (
    <div className="group rounded-2xl bg-white border border-border hover:border-primary/40 hover:shadow-card-hover transition-all flex flex-col justify-between overflow-hidden shadow-subtle">
      {/* 1:1 Image Container with 2nd-Image Hover Preview */}
      <div className="relative aspect-square bg-white border-b border-border overflow-hidden">
        <div className="absolute top-2 left-2 sm:top-3 sm:left-3 z-10 flex flex-col gap-1 pointer-events-none">
          {discountPercent > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold uppercase bg-danger text-white shadow-subtle w-fit">
              {discountPercent}% OFF
            </span>
          )}
          {isAllOutOfStock ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-900/85 text-white shadow-subtle w-fit">
              Sold Out
            </span>
          ) : isLowStock ? (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white shadow-subtle w-fit">
              Only {activeStock} left
            </span>
          ) : null}
        </div>

        <QuickWishlistButton
          item={{
            productId: product.id,
            name: product.name,
            slug: product.slug,
            price: displayPrice,
            mrp: mrpPrice || undefined,
            image: primaryImage || undefined,
            category: product.categoryName,
          }}
          className="absolute top-2 right-2 sm:top-3 sm:right-3 z-20"
        />

        <Link href={`/products/${product.slug}`} className="block w-full h-full relative">
          {primaryImage ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={primaryImage}
                alt={product.name}
                className={`w-full h-full object-cover object-top transition-all duration-500 ${
                  secondaryImage ? 'group-hover:opacity-0' : 'group-hover:scale-105'
                }`}
                loading="lazy"
              />
              {secondaryImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={secondaryImage}
                  alt={`${product.name} alternate view`}
                  className="hidden sm:block absolute inset-0 w-full h-full object-cover object-top opacity-0 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500"
                  loading="lazy"
                />
              )}
            </>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 sm:p-6 text-center bg-gradient-to-br from-surface-alt to-white">
              <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mb-2">
                <Layers className="w-6 h-6 sm:w-8 sm:h-8" />
              </div>
              <span className="text-xs font-semibold text-text line-clamp-1">{product.name}</span>
            </div>
          )}
        </Link>
      </div>

      {/* Details + Swatches + Quick Size & Add */}
      <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between space-y-2.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-primary truncate">
              {product.categoryName || 'Denim'}
            </span>
            {colors.length > 0 && (
              <div className="flex items-center gap-1 shrink-0" title={selectedColor}>
                {colors.slice(0, 4).map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => handleColorClick(color)}
                    aria-label={`Select color ${color}`}
                    title={color}
                    className={`w-3.5 h-3.5 rounded-full border transition-transform ${
                      selectedColor === color
                        ? 'ring-2 ring-primary ring-offset-1 scale-110 border-white'
                        : 'border-slate-300 hover:scale-110'
                    }`}
                    style={{ backgroundColor: resolveSwatchHex(color) }}
                  />
                ))}
                {colors.length > 4 && (
                  <span className="text-[10px] font-semibold text-muted">+{colors.length - 4}</span>
                )}
              </div>
            )}
          </div>

          <Link href={`/products/${product.slug}`} className="block">
            <h3 className="text-xs sm:text-sm font-semibold text-text line-clamp-1 group-hover:text-primary transition-colors">
              {product.name}
            </h3>
          </Link>

          {/* Interactive Size Selector Pills */}
          {variantsForColor.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {variantsForColor.slice(0, 5).map((v) => {
                const isSelected = activeVariant?.id === v.id;
                const noStock = Number(v.stock_qty || 0) <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={noStock}
                    onClick={() => setSelectedVariantId(v.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-mono font-semibold border transition-colors ${
                      isSelected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : noStock
                        ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                        : 'bg-surface-alt text-slate-700 border-border hover:border-primary/50'
                    }`}
                  >
                    {v.size}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-border flex items-center justify-between gap-1.5">
          <div className="min-w-0">
            <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
              ₹{displayPrice}
            </div>
            {mrpPrice > displayPrice && (
              <div className="text-[10px] sm:text-xs text-muted line-through truncate">
                ₹{mrpPrice}
              </div>
            )}
          </div>

          {activeVariant ? (
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={isSelectedOutOfStock}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all flex items-center gap-1 shrink-0 shadow-subtle ${
                justAdded
                  ? 'bg-emerald-600 text-white'
                  : isSelectedOutOfStock
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  : 'bg-[#14532D] text-white hover:bg-[#0F3F22]'
              }`}
            >
              {justAdded ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Added</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>{isSelectedOutOfStock ? 'Sold Out' : 'Add'}</span>
                </>
              )}
            </button>
          ) : (
            <Link
              href={`/products/${product.slug}`}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] sm:text-xs font-medium hover:bg-slate-800 transition-colors shrink-0"
            >
              View
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
