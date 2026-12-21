/**
 * @task هيكل منطقة القائمة: عنوان وبحث وصفوف محادثات هيكلية محايدة
 * مع شارات غير المقروء والتثبيت والكتم، دون ادعاء بيانات حقيقية.
 */
'use client';

import { MessageSquare, Pin, VolumeX } from 'lucide-react';
import { cx, dsFocus, dsFont, dsTransition, pad } from '../shared/ds';
import { Badge } from '../shared/Badge';
import { DsIcon } from '../shared/DsIcon';
import { EmptyState } from '../shared/EmptyState';
import { SearchField } from '../shared/SearchField';
import { SkeletonRow } from '../shared/Skeleton';
import type { ConversationListShellProps } from './types';

export function ConversationListShell({
  items, selectedId, onSelect, searchValue, onSearchChange,
  title = 'المحادثات', loading, emptyTitle = 'لا محادثات',
}: ConversationListShellProps) {
  return (
    <section
      dir="rtl" aria-label={title}
      className="flex h-full min-h-0 flex-col"
      style={{ ...dsFont, background: 'var(--ds-surface)', color: 'var(--ds-text)' }}
    >
      <header style={{ padding: pad(4), paddingBottom: pad(2) }}>
        <h2 className="mb-3 text-lg font-semibold">{title}</h2>
        <SearchField
          value={searchValue} onChange={onSearchChange}
          label="بحث المحادثات" placeholder="ابحث في المحادثات…"
        />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto" style={{ paddingInline: pad(2), paddingBottom: pad(2) }}>
        {loading ? (
          <div role="status" aria-label="جارٍ التحميل">
            <SkeletonRow /><SkeletonRow /><SkeletonRow /><SkeletonRow />
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={MessageSquare} title={emptyTitle} />
        ) : (
          <ul className="flex flex-col">
            {items.map((item) => {
              const selected = item.id === selectedId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={selected ? 'true' : undefined}
                    onClick={() => onSelect(item.id)}
                    className={cx('flex w-full items-center gap-3 text-start', dsFocus)}
                    style={{
                      ...dsTransition,
                      background: selected ? 'var(--ds-accent-soft)' : 'transparent',
                      borderRadius: 'var(--ds-radius-md)',
                      paddingBlock: pad(2), paddingInline: pad(2),
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-base font-semibold"
                      style={{
                        background: 'var(--ds-surface-muted)', color: 'var(--ds-text-muted)',
                        borderRadius: 'var(--ds-radius-lg)',
                      }}
                    >
                      {item.title.trim().charAt(0) || '؟'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1">
                        <span className="truncate text-base font-medium">{item.title}</span>
                        {item.pinned ? (
                          <span style={{ color: 'var(--ds-text-muted)' }}><DsIcon icon={Pin} /></span>
                        ) : null}
                        {item.muted ? (
                          <span style={{ color: 'var(--ds-text-muted)' }}><DsIcon icon={VolumeX} /></span>
                        ) : null}
                      </span>
                      {item.preview ? (
                        <span className="block truncate text-sm" style={{ color: 'var(--ds-text-muted)' }}>
                          {item.preview}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {item.timeLabel ? (
                        <bdi className="text-xs tabular-nums" style={{ color: 'var(--ds-text-muted)' }}>
                          {item.timeLabel}
                        </bdi>
                      ) : null}
                      {item.unreadCount ? <Badge>{item.unreadCount}</Badge> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
