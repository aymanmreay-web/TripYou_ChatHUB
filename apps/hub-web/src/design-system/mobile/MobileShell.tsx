/**
 * @task هيكل موبايل مخصص: شاشة واحدة في كل مرة وتنقل سفلي ثابت بين
 * القائمة والمحادثة والتفاصيل، لا تصغير لنسخة سطح المكتب.
 */
'use client';

import { Info, MessageSquare, MessagesSquare, type LucideIcon } from 'lucide-react';
import { cx, dsFocus, dsFont, dsTransition, pad } from '../shared/ds';
import { Badge } from '../shared/Badge';
import { DsIcon } from '../shared/DsIcon';
import type { MobileShellProps, MobileView } from './types';

const TABS: Array<{ view: MobileView; label: string; icon: LucideIcon }> = [
  { view: 'list', label: 'المحادثات', icon: MessagesSquare },
  { view: 'chat', label: 'المحادثة', icon: MessageSquare },
  { view: 'details', label: 'التفاصيل', icon: Info },
];

export function MobileShell({
  activeView, onViewChange, list, chat, details, unreadCount,
}: MobileShellProps) {
  const screens: Record<MobileView, React.ReactNode> = { list, chat, details };
  return (
    <div
      dir="rtl"
      className="flex h-full min-h-0 flex-col"
      style={{ ...dsFont, background: 'var(--ds-bg)', color: 'var(--ds-text)' }}
    >
      <main className="min-h-0 flex-1" aria-label={TABS.find((t) => t.view === activeView)?.label}>
        {screens[activeView]}
      </main>
      <nav
        aria-label="التنقل"
        className="flex shrink-0 border-t"
        style={{
          background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        {TABS.map(({ view, label, icon }) => {
          const active = view === activeView;
          return (
            <button
              key={view}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onViewChange(view)}
              className={cx('relative flex flex-1 flex-col items-center gap-1 text-xs font-medium', dsFocus)}
              style={{
                ...dsTransition,
                color: active ? 'var(--ds-accent)' : 'var(--ds-text-muted)',
                background: active ? 'var(--ds-accent-soft)' : 'transparent',
                paddingBlock: pad(2),
              }}
            >
              <DsIcon icon={icon} />
              <span>{label}</span>
              {view === 'list' && unreadCount ? (
                <span className="absolute end-1/4 top-1"><Badge>{unreadCount}</Badge></span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
