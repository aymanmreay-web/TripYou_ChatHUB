/**
 * @task شارة صغيرة موحدة (عدّاد/حالة) بأرقام غربية معزولة بـ bdi،
 * ألوانها من متغيرات `--ds-*` فقط.
 */
import type { ReactNode } from 'react';
import { cx, dsTransition } from './ds';

export interface BadgeProps {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'danger';
  className?: string;
}

const toneStyle: Record<NonNullable<BadgeProps['tone']>, React.CSSProperties> = {
  neutral: { background: 'var(--ds-surface-muted)', color: 'var(--ds-text-muted)' },
  accent: { background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' },
  danger: { background: 'var(--ds-danger)', color: 'var(--ds-on-accent)' },
};

export function Badge({ children, tone = 'accent', className }: BadgeProps) {
  return (
    <span
      className={cx('inline-flex min-w-5 items-center justify-center px-1.5 py-0.5 text-xs font-semibold leading-none', className)}
      style={{ ...toneStyle[tone], ...dsTransition, borderRadius: 'var(--ds-radius-lg)' }}
    >
      <bdi>{children}</bdi>
    </span>
  );
}
