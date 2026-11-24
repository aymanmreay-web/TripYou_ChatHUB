import React from 'react';
import { cn } from '../../lib/cn';

/**
 * رقاقة تصفية موحّدة (WP3 — G9) لصف التصفية الواحد (44px):
 * حالة التحديد بـ aria-pressed، وعدّ اختياري يتبع لون الرقاقة.
 * WP4: إصلاح فئتين ميتتين لا تولّدان CSS ‏(text-fs-meta/text-fs-micro ←
 * text-meta/text-micro بمفاتيح WP1 الفعلية) + whitespace-nowrap حتى لا
 * ينكسر نص الرقاقة داخل صف التمرير الأفقي في قائمة المحادثات.
 */
export interface FilterChipProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> {
  selected?: boolean;
  count?: number;
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
}

export const FilterChip = React.forwardRef<HTMLButtonElement, FilterChipProps>(
  function FilterChip({ selected = false, count, type = 'button', className, children, ...rest }, ref) {
    return (
      <button
        ref={ref}
        type={type}
        aria-pressed={selected}
        className={cn(
          'inline-flex h-8 whitespace-nowrap shrink-0 select-none items-center gap-1.5 rounded-full border px-3 text-meta font-medium transition-colors [@media(hover:none)]:min-h-[44px]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-glow)]',
          'disabled:pointer-events-none disabled:opacity-50',
          selected
            ? 'border-[color-mix(in_srgb,var(--accent)_45%,transparent)] bg-[var(--accent-soft)] text-[var(--accent)]'
            : 'border-[var(--border-subtle)] bg-[var(--card-elevated)] text-[var(--text-muted)] hover:text-[var(--text-main)]',
          className,
        )}
        {...rest}
      >
        {children}
        {typeof count === 'number' && (
          <span className="rounded-full bg-n-500/20 px-1.5 text-micro leading-4">{count}</span>
        )}
      </button>
    );
  },
);
