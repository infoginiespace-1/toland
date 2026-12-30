'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight, Layers } from 'lucide-react';

export interface CategorySliderItem {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
}

interface CategoryCircleSliderProps {
  categories: CategorySliderItem[];
}

/**
 * Horizontal Swiggy/Zomato-style circular category rail with snap scrolling
 * and desktop prev/next arrow controls.
 */
export function CategoryCircleSlider({ categories }: CategoryCircleSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(maxScroll - el.scrollLeft > 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    window.addEventListener('resize', updateScrollState);
    return () => window.removeEventListener('resize', updateScrollState);
  }, [categories.length, updateScrollState]);

  const scrollByStep = (direction: 'left' | 'right') => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.65));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth',
    });
  };

  return (
    <section className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      {/* Compact Header with Swiggy-style circular nav arrows + View All */}
      <div className="flex items-end justify-between gap-4 mb-5 sm:mb-6">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-accent">
            Browse By Fit
          </span>
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight mt-0.5">
            Denim Categories
          </h2>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {categories.length > 0 && (
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollByStep('left')}
                disabled={!canScrollLeft}
                aria-label="Scroll categories left"
                className="w-8 h-8 rounded-full border border-border bg-white text-slate-700 flex items-center justify-center shadow-subtle transition-all hover:border-primary/40 hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollByStep('right')}
                disabled={!canScrollRight}
                aria-label="Scroll categories right"
                className="w-8 h-8 rounded-full border border-border bg-white text-slate-700 flex items-center justify-center shadow-subtle transition-all hover:border-primary/40 hover:text-primary disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <Link
            href="/products"
            className="text-xs font-semibold text-primary hover:text-accent flex items-center gap-1 transition-colors uppercase tracking-wider"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Horizontal Circular Ball Rail */}
      {categories.length > 0 ? (
        <div className="relative">
          <div
            ref={trackRef}
            onScroll={updateScrollState}
            className="flex items-start gap-4 sm:gap-6 lg:gap-7 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          >
            {categories.map((category) => (
              <Link
                key={category.id}
                href={`/products?category=${category.slug}`}
                className="group shrink-0 snap-start w-[88px] sm:w-[106px] lg:w-[118px] flex flex-col items-center gap-2.5 focus:outline-none"
              >
                <div className="w-20 h-20 sm:w-24 sm:h-24 lg:w-28 lg:h-28 rounded-full bg-[#F5F4F0] ring-1 ring-border group-hover:ring-2 group-hover:ring-primary group-focus-visible:ring-2 group-focus-visible:ring-primary shadow-subtle group-hover:shadow-card overflow-hidden flex items-center justify-center transition-all duration-300">
                  {category.imageUrl ? (
                    <img
                      src={category.imageUrl}
                      alt={category.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                      <Layers className="w-5 h-5" />
                    </div>
                  )}
                </div>

                <span className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-primary text-center leading-snug line-clamp-2 transition-colors px-0.5">
                  {category.name}
                </span>
              </Link>
            ))}
          </div>

          {/* Subtle right-edge scroll cue when more items lie off-screen */}
          {canScrollRight && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 h-24 sm:h-28 w-8 bg-gradient-to-l from-white/90 to-transparent sm:hidden"
            />
          )}
        </div>
      ) : (
        <div className="py-6 text-center text-sm text-muted">
          Loading categories...
        </div>
      )}
    </section>
  );
}
