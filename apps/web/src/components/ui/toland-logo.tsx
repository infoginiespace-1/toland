import React from 'react';

interface TolandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  tagline?: string;
  tone?: 'brand' | 'light';
  className?: string;
}

const SIZE_MAP = {
  xs: {
    svgClass: 'h-4 sm:h-[18px] w-auto',
    taglineClass: 'text-[8px] sm:text-[9px] tracking-[0.06em] mt-0.5',
  },
  sm: {
    svgClass: 'h-5 sm:h-6 w-auto',
    taglineClass: 'text-[9px] sm:text-[10px] tracking-[0.06em] mt-0.5',
  },
  md: {
    svgClass: 'h-6 sm:h-7 w-auto',
    taglineClass: 'text-[10px] sm:text-[11px] tracking-[0.07em] mt-1',
  },
  lg: {
    svgClass: 'h-8 sm:h-9 w-auto',
    taglineClass: 'text-[11px] sm:text-xs tracking-[0.08em] mt-1.5',
  },
};

/**
 * Official TOLAND™ geometric wordmark logo + brand tagline.
 * Used uniformly across Storefront, Admin, Invoices, and Printable Docs.
 */
export function TolandLogo({
  size = 'sm',
  showTagline = true,
  tagline = 'A brand specially designed for Bihar',
  tone = 'brand',
  className = '',
}: TolandLogoProps) {
  const { svgClass, taglineClass } = SIZE_MAP[size];
  const fill = tone === 'light' ? '#FFFFFF' : '#082917';
  const taglineColor = tone === 'light' ? 'text-white/80' : 'text-[#3F5949]';

  return (
    <div className={`inline-flex flex-col items-start select-none ${className}`}>
      <svg
        viewBox="0 0 380 68"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={svgClass}
        role="img"
        aria-label="TOLAND"
      >
        {/* T */}
        <path
          d="M4 12H56V19.5H34V62H26V19.5H4V12Z"
          fill={fill}
        />
        {/* O */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M95 10.5C110.2 10.5 121.5 21.6 121.5 37C121.5 52.4 110.2 63.5 95 63.5C79.8 63.5 68.5 52.4 68.5 37C68.5 21.6 79.8 10.5 95 10.5ZM95 18C84.4 18 76.8 25.9 76.8 37C76.8 48.1 84.4 56 95 56C105.6 56 113.2 48.1 113.2 37C113.2 25.9 105.6 18 95 18Z"
          fill={fill}
        />
        {/* L */}
        <path
          d="M140 12H148V54.5H176V62H140V12Z"
          fill={fill}
        />
        {/* A (signature geometric chevron without crossbar) */}
        <path
          d="M212.5 11.5H221.5L244 62H235L217 20.8L199 62H190L212.5 11.5Z"
          fill={fill}
        />
        {/* N */}
        <path
          d="M259 12H267.5L296 49.5V12H304V62H295.5L267 24.5V62H259V12Z"
          fill={fill}
        />
        {/* D */}
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M324 12H342.5C358.2 12 368.5 22.1 368.5 37C368.5 51.9 358.2 62 342.5 62H324V12ZM332 19.5V54.5H342.2C353.3 54.5 360.2 47.6 360.2 37C360.2 26.4 353.3 19.5 342.2 19.5H332Z"
          fill={fill}
        />
        {/* TM superscript */}
        <text
          x="356"
          y="13"
          fill={fill}
          fontSize="11.5"
          fontWeight="700"
          fontFamily="system-ui, -apple-system, sans-serif"
          letterSpacing="0.5"
        >
          TM
        </text>
      </svg>

      {showTagline && (
        <span className={`font-semibold leading-tight ${taglineColor} ${taglineClass}`}>
          {tagline}
        </span>
      )}
    </div>
  );
}
