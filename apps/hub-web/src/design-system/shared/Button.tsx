/**
 * @task زر موحد بأربعة أنماط وحجمين، ألوانه من متغيرات `--ds-*` فقط،
 * مع تركيز مرئي وانتقال تحكمه حركة المظهر.
 */
'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cx, dsFocus, dsTransition, pad } from './ds';
import { DsIcon } from './DsIcon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  icon?: LucideIcon;
  flipIconRtl?: boolean;
  children: ReactNode;
}

const variantStyle: Record<ButtonVariant, React.CSSProperties> = {
  primary: { background: 'var(--ds-accent)', color: 'var(--ds-on-accent)', borderColor: 'transparent' },
  secondary: { background: 'var(--ds-surface)', color: 'var(--ds-text)', borderColor: 'var(--ds-border)' },
  ghost: { background: 'transparent', color: 'var(--ds-text)', borderColor: 'transparent' },
  danger: { background: 'var(--ds-danger)', color: 'var(--ds-on-accent)', borderColor: 'transparent' },
};

export function Button({
  variant = 'primary', size = 'md', icon, flipIconRtl, children,
  className, style, type = 'button', ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center gap-2 border font-medium select-none',
        'disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]',
        size === 'sm' ? 'text-sm' : 'text-base',
        dsFocus, className,
      )}
      style={{
        ...variantStyle[variant], ...dsTransition,
        borderRadius: 'var(--ds-radius-md)',
        paddingBlock: pad(size === 'sm' ? 1 : 2),
        paddingInline: pad(size === 'sm' ? 3 : 4),
        ...style,
      }}
      {...rest}
    >
      {icon ? <DsIcon icon={icon} flipRtl={flipIconRtl} /> : null}
      <span>{children}</span>
    </button>
  );
}
