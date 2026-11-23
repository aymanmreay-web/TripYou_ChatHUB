import React from 'react';
import { cn } from '../../lib/cn';

/**
 * صف قائمة موحّد (WP3 — G9) بفتحات: start (أفاتار/أيقونة)، title،
 * description، meta (وقت/شارة)، end (إجراءات). الارتفاع الأدنى من
 * رمز --row-h (64 مريح / 56 مدمج). عند تمرير onClick يصبح الصف
 * زراً كاملاً بنفس السلوك البصري.
 */
export interface ListRowProps {
  start?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  meta?: React.ReactNode;
  end?: React.ReactNode;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
  ariaLabel?: string;
}

export function ListRow({
  start,
  title,
  description,
  meta,
  end,
  selected = false,
  onClick,
  className,
  ariaLabel,
}: ListRowProps) {
  const inner = (
    <>
      {start && <span className="shrink-0">{start}</span>}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-fs-list font-medium text-[var(--text-main)]">{title}</span>
          {meta && <span className="shrink-0 text-fs-micro text-[var(--text-muted)]">{meta}</span>}
        </span>
        {description && (
          <span className="mt-0.5 block truncate text-fs-meta text-[var(--text-muted)]">{description}</span>
        )}
      </span>
      {end && <span className="shrink-0">{end}</span>}
    </>
  );
  const classes = cn(
    'flex min-h-[var(--row-h)] w-full items-center gap-3 px-3 py-2 text-start',
    selected && 'bg-[var(--card-elevated)]',
    onClick && 'transition-colors hover:bg-[var(--card-surface)]',
    className,
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-label={ariaLabel} className={classes}>
        {inner}
      </button>
    );
  }
  return <div className={classes}>{inner}</div>;
}
