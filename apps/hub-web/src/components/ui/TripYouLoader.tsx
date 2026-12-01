'use client';

import React from 'react';

export interface TripYouLoaderProps {
  /** الوضع: full لشاشات التحميل الكاملة، compact لقائمة المحادثات والتحميل التدريجي */
  variant?: 'full' | 'compact';
  className?: string;
}

/**
 * اللودر المعتمد لـ TripYou ChatHUB:
 * حرف U من أربعة مقاطع مسطّحة تتجمع دوّارة + دبوس أحمر يسقط في الفراغ الداخلي + نص TripYou.
 * ممنوع استخدام أي سبينر عام غيره في نافذة المحادثات.
 */
export function TripYouLoader({ variant = 'full', className = '' }: TripYouLoaderProps) {
  const isCompact = variant === 'compact';
  const size = isCompact ? 44 : 84;

  return (
    <div
      role="status"
      aria-label="جارٍ التحميل — شعار TripYou المعتمد"
      className={`inline-flex flex-col items-center justify-center bg-[var(--card-bg)] border border-[var(--border-subtle)] ${
        isCompact
          ? 'rounded-2xl px-4 py-2.5 shadow-sm'
          : 'rounded-3xl px-9 py-6 shadow-xl'
      } ${className}`}
    >
      <svg
        className="ty-svg block"
        viewBox="0 0 120 120"
        width={size}
        height={size}
        aria-hidden="true"
      >
        <path
          className="ty-seg"
          style={{ ['--tx' as any]: '-34px', ['--ty' as any]: '-16px', ['--rot' as any]: '-40deg', animationDelay: '0.02s' }}
          d="M18 14h30v44H18z"
          fill="#34A853"
          stroke="#fff"
          strokeWidth="2.5"
        />
        <path
          className="ty-seg"
          style={{ ['--tx' as any]: '34px', ['--ty' as any]: '-16px', ['--rot' as any]: '40deg', animationDelay: '0.1s' }}
          d="M72 14h30v44H72z"
          fill="#34A853"
          stroke="#fff"
          strokeWidth="2.5"
        />
        <path
          className="ty-seg"
          style={{ ['--tx' as any]: '-18px', ['--ty' as any]: '26px', ['--rot' as any]: '24deg', animationDelay: '0.18s' }}
          d="M18 58h30v20c0 11 6 18 14 22l-12 9C32 104 18 89 18 73z"
          fill="#FBBC05"
          stroke="#fff"
          strokeWidth="2.5"
        />
        <path
          className="ty-seg"
          style={{ ['--tx' as any]: '18px', ['--ty' as any]: '26px', ['--rot' as any]: '-24deg', animationDelay: '0.26s' }}
          d="M72 58h30v15c0 18-15 32-34 37l-11-10c9-4 15-11 15-22z"
          fill="#4285F4"
          stroke="#fff"
          strokeWidth="2.5"
        />
        <g className="ty-pin">
          <path
            d="M68 32c-9.5 0-16 6.4-16 15C52 58 68 86 68 86s16-28 16-39c0-8.6-6.5-15-16-15z"
            fill="#EA4335"
          />
          <circle cx="68" cy="47" r="6" fill="#fff" />
        </g>
      </svg>
      <div
        dir="ltr"
        className={`font-extrabold text-[var(--text-main)] leading-tight ${
          isCompact ? 'text-sm mt-1' : 'text-2xl mt-2'
        }`}
      >
        {'TripYou'.split('').map((ch, i) => (
          <span
            key={i}
            className="ty-letter inline-block"
            style={{ animationDelay: `${(0.75 + i * 0.06).toFixed(2)}s` }}
          >
            {ch}
          </span>
        ))}
      </div>
      {!isCompact && (
        <div
          dir="ltr"
          className="text-[8.5px] tracking-[0.34em] text-[var(--text-muted)] font-semibold mt-1"
        >
          YOUR JOURNEY. CONNECTED.
        </div>
      )}
    </div>
  );
}
