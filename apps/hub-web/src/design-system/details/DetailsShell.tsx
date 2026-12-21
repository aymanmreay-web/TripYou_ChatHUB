/**
 * @task هيكل منطقة التفاصيل: رأس بأفاتار هيكلي وأقسام صفوف تسمية/قيمة
 * محايدة، دون ادعاء بيانات حقيقية.
 */
'use client';

import { Info, X } from 'lucide-react';
import { dsFont, dsTransition, pad } from '../shared/ds';
import { EmptyState } from '../shared/EmptyState';
import { IconButton } from '../shared/IconButton';
import { Skeleton } from '../shared/Skeleton';
import type { DetailsShellProps } from './types';

export function DetailsShell({
  title, subtitle, sections, onClose, footer, loading, emptyTitle = 'لا تفاصيل',
}: DetailsShellProps) {
  return (
    <aside
      dir="rtl" aria-label={title}
      className="flex h-full min-h-0 flex-col"
      style={{ ...dsFont, background: 'var(--ds-surface)', color: 'var(--ds-text)' }}
    >
      <header
        className="flex flex-col items-center gap-2 border-b text-center"
        style={{ borderColor: 'var(--ds-border)', padding: pad(4) }}
      >
        {onClose ? (
          <span className="self-start">
            <IconButton icon={X} label="إغلاق التفاصيل" onClick={onClose} />
          </span>
        ) : null}
        <span
          aria-hidden="true"
          className="inline-flex h-16 w-16 items-center justify-center text-xl font-semibold"
          style={{
            background: 'var(--ds-surface-muted)', color: 'var(--ds-text-muted)',
            borderRadius: 'var(--ds-radius-lg)',
          }}
        >
          {title.trim().charAt(0) || '؟'}
        </span>
        <h2 className="text-lg font-semibold">{title}</h2>
        {subtitle ? (
          <p className="text-sm" style={{ color: 'var(--ds-text-muted)' }}><bdi>{subtitle}</bdi></p>
        ) : null}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: pad(4) }}>
        {loading ? (
          <div role="status" aria-label="جارٍ التحميل" className="flex flex-col gap-3">
            <Skeleton width="40%" /><Skeleton /><Skeleton width="70%" />
          </div>
        ) : sections.length === 0 ? (
          <EmptyState icon={Info} title={emptyTitle} />
        ) : (
          <div className="flex flex-col" style={{ gap: pad(5) }}>
            {sections.map((section) => (
              <section key={section.id} aria-label={section.title}>
                <h3 className="mb-2 text-sm font-semibold" style={{ color: 'var(--ds-text-muted)' }}>
                  {section.title}
                </h3>
                <dl
                  className="flex flex-col border"
                  style={{
                    ...dsTransition,
                    background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)',
                    borderRadius: 'var(--ds-radius-md)', padding: pad(3), gap: pad(2),
                  }}
                >
                  {section.rows.map((row) => (
                    <div key={row.label} className="flex items-start justify-between gap-3">
                      <dt className="text-sm" style={{ color: 'var(--ds-text-muted)' }}>{row.label}</dt>
                      <dd className="text-start text-base"><bdi>{row.value}</bdi></dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        )}
      </div>
      {footer ? (
        <footer
          className="flex flex-wrap gap-2 border-t"
          style={{ borderColor: 'var(--ds-border)', padding: pad(3) }}
        >
          {footer}
        </footer>
      ) : null}
    </aside>
  );
}
