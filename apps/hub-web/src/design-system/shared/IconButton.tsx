/**
 * @task زر أيقونة موحد بتسمية وصول إلزامية، ألوانه من متغيرات `--ds-*`
 * فقط، مع تركيز مرئي وانتقال تحكمه حركة المظهر.
 */
'use client';

import type { ButtonHTMLAttributes } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cx, dsFocus, dsTransition, pad } from './ds';
import { DsIcon } from './DsIcon';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: LucideIcon;
  /** تسمية وصول عربية إلزامية (لا نص مرئي في هذا الزر). */
  label: string;
  variant?: 'ghost' | 'secondary' | 'accent' | 'danger';
  iconSize?: 20 | 22;
  flipRtl?: boolean;
  /** حالة مفعّلة مرئية (مثل كتم الصوت أو التثبيت). */
  active?: boolean;
}

const variantStyle: Record<NonNullable<IconButtonProps['variant']>, React.CSSProperties> = {
  ghost: { background: 'transparent', color: 'var(--ds-text-muted)', borderColor: 'transparent' },
  secondary: { background: 'var(--ds-surface)', color: 'var(--ds-text)', borderColor: 'var(--ds-border)' },
  accent: { background: 'var(--ds-accent)', color: 'var(--ds-on-accent)', borderColor: 'transparent' },
  danger: { background: 'transparent', color: 'var(--ds-danger)', borderColor: 'transparent' },
};

export function IconButton({
  icon, label, variant = 'ghost', iconSize = 20, flipRtl, active,
  className, style, type = 'button', ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active === undefined ? undefined : active}
      className={cx(
        'inline-flex shrink-0 items-center justify-center border select-none',
        'disabled:opacity-50 disabled:pointer-events-none active:scale-[0.96]',
        dsFocus, className,
      )}
      style={{
        ...variantStyle[variant], ...dsTransition,
        ...(active ? { background: 'var(--ds-accent-soft)', color: 'var(--ds-accent)' } : null),
        borderRadius: 'var(--ds-radius-md)',
        padding: pad(2),
        ...style,
      }}
      {...rest}
    >
      <DsIcon icon={icon} size={iconSize} flipRtl={flipRtl} />
    </button>
  );
}
