/**
 * @task هيكل تحميل موحد (نص/دائرة/مستطيل) بنبض يحترم حركة المظهر،
 * لونه من متغيرات `--ds-*` فقط، ومخفي عن قارئات الشاشة.
 */
import { cx } from './ds';

export interface SkeletonProps {
  variant?: 'text' | 'circle' | 'rect';
  /** عرض CSS اختياري مثل ‎'60%'‎ أو ‎'3rem'‎. */
  width?: string;
  height?: string;
  className?: string;
}

export function Skeleton({ variant = 'text', width, height, className }: SkeletonProps) {
  const fallback = variant === 'circle'
    ? { width: '2.75rem', height: '2.75rem' }
    : variant === 'rect'
      ? { width: '100%', height: '5rem' }
      : { width: '100%', height: '0.875rem' };
  return (
    <span
      aria-hidden="true"
      className={cx('block animate-pulse', className)}
      style={{
        width: width ?? fallback.width,
        height: height ?? fallback.height,
        background: 'var(--ds-surface-muted)',
        borderRadius: variant === 'circle' ? 'var(--ds-radius-lg)' : 'var(--ds-radius-sm)',
        animationDuration: 'calc(var(--ds-motion-base, 200ms) * 8)',
      }}
    />
  );
}

/** صف هيكلي محايد (صورة + سطران) لقوائم التحميل دون بيانات وهمية. */
export function SkeletonRow() {
  return (
    <div aria-hidden="true" className="flex items-center gap-3 px-3 py-2">
      <Skeleton variant="circle" />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <Skeleton width="45%" />
        <Skeleton width="75%" />
      </span>
    </div>
  );
}
