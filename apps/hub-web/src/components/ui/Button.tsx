import React from 'react';
import { cn } from '../../lib/cn';

/**
 * الزر الموحّد (WP3 — G9). كل زر في الواجهة يمر من هنا أو من
 * IconButton؛ الألوان من متغيرات الثيم فقط، والارتفاع من رمز
 * --ctl-h (36px) ويرتفع إلى 44px على أجهزة اللمس (hover:none)
 * وفق قاعدة §3-ج. الأصناف الممرَّرة عبر className تلغي المتعارض
 * من الأساس (cn = tailwind-merge).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'icon';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--primary)] text-[var(--bubble-user-text)] shadow-sm hover:brightness-110 active:brightness-95',
  secondary:
    'bg-[var(--card-elevated)] text-[var(--text-main)] border border-[var(--border-subtle)] hover:bg-[var(--card-surface)]',
  danger:
    'bg-[color-mix(in_srgb,var(--bad)_14%,transparent)] text-[var(--bad)] border border-[color-mix(in_srgb,var(--bad)_38%,transparent)] hover:bg-[color-mix(in_srgb,var(--bad)_24%,transparent)]',
  ghost:
    'text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 min-h-8 px-3 text-fs-meta gap-1.5 [@media(hover:none)]:min-h-[44px]',
  md: 'h-ctl px-4 text-fs-base gap-2 [@media(hover:none)]:min-h-[44px]',
  icon: 'h-ctl w-ctl p-0 [@media(hover:none)]:h-11 [@media(hover:none)]:w-11',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', type = 'button', className, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex shrink-0 select-none items-center justify-center rounded-xl font-medium transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-glow)]',
        'disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    />
  );
});
