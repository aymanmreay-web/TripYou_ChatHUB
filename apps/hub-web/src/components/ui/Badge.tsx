import React from 'react';
import { cn } from '../../lib/cn';

/**
 * شارة حالة موحّدة (WP3 — G9): خلفية ناعمة مشتقة من لون النبرة
 * ونص بلون النبرة نفسه، وكل النبرات من متغيرات الثيم أو السلم
 * المحايد n — لا لون ثابتاً.
 */
export type BadgeTone = 'neutral' | 'brand' | 'ok' | 'warn' | 'bad';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-n-500/15 text-n-300 border-n-500/25',
  brand:
    'bg-[var(--accent-soft)] text-[var(--accent)] border-[color-mix(in_srgb,var(--accent)_35%,transparent)]',
  ok: 'bg-[color-mix(in_srgb,var(--ok)_14%,transparent)] text-[var(--ok)] border-[color-mix(in_srgb,var(--ok)_35%,transparent)]',
  warn: 'bg-[color-mix(in_srgb,var(--warn)_14%,transparent)] text-[var(--warn)] border-[color-mix(in_srgb,var(--warn)_35%,transparent)]',
  bad: 'bg-[color-mix(in_srgb,var(--bad)_14%,transparent)] text-[var(--bad)] border-[color-mix(in_srgb,var(--bad)_35%,transparent)]',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = 'neutral', className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-fs-micro font-medium leading-5',
        TONES[tone],
        className,
      )}
      {...rest}
    />
  );
}
