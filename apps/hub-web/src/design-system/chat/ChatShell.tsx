/**
 * @task هيكل منطقة المحادثة: رأس وفقاعات هيكلية محايدة وشريط كتابة
 * بأيقونات 22 وقلب اتجاهي للإرسال والرجوع في RTL، إرسال بـ Enter.
 */
'use client';

import { useEffect, useRef } from 'react';
import { ArrowRight, MessageSquare, Paperclip, Send, Smile } from 'lucide-react';
import { cx, dsFocus, dsFont, dsTransition, pad } from '../shared/ds';
import { DsIcon } from '../shared/DsIcon';
import { EmptyState } from '../shared/EmptyState';
import { IconButton } from '../shared/IconButton';
import { Skeleton } from '../shared/Skeleton';
import type { ChatShellProps } from './types';

export function ChatShell({
  title, subtitle, messages, composerValue, onComposerChange, onSend,
  onBack, headerActions, loading, composerDisabled,
  composerPlaceholder = 'اكتب رسالة…', emptyTitle = 'لا رسائل بعد',
}: ChatShellProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const canSend = composerValue.trim().length > 0 && !composerDisabled;

  return (
    <section
      dir="rtl" aria-label={title}
      className="flex h-full min-h-0 flex-col"
      style={{ ...dsFont, background: 'var(--ds-bg)', color: 'var(--ds-text)' }}
    >
      <header
        className="flex items-center gap-2 border-b"
        style={{
          background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',
          paddingBlock: pad(2), paddingInline: pad(3),
        }}
      >
        {onBack ? (
          <IconButton icon={ArrowRight} label="رجوع" iconSize={22} flipRtl onClick={onBack} />
        ) : null}
        <span
          aria-hidden="true"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center font-semibold"
          style={{
            background: 'var(--ds-surface-muted)', color: 'var(--ds-text-muted)',
            borderRadius: 'var(--ds-radius-lg)',
          }}
        >
          {title.trim().charAt(0) || '؟'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-semibold">{title}</span>
          {subtitle ? (
            <span className="block truncate text-sm" style={{ color: 'var(--ds-text-muted)' }}>
              {subtitle}
            </span>
          ) : null}
        </span>
        {headerActions}
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto" style={{ padding: pad(4) }}>
        {loading ? (
          <div role="status" aria-label="جارٍ التحميل" className="flex flex-col gap-3">
            <Skeleton width="55%" height="3rem" />
            <Skeleton width="45%" height="3rem" className="self-end" />
            <Skeleton width="60%" height="3rem" />
          </div>
        ) : messages.length === 0 ? (
          <EmptyState icon={MessageSquare} title={emptyTitle} />
        ) : (
          <ul className="flex flex-col gap-2">
            {/* في RTL: الصادرة يساراً (end) والواردة يميناً (start) */}
            {messages.map((msg) => (
              <li key={msg.id} className={cx('flex', msg.own ? 'justify-end' : 'justify-start')}>
                <div
                  className="max-w-[75%] border"
                  style={{
                    ...dsTransition,
                    background: msg.own ? 'var(--ds-accent-soft)' : 'var(--ds-surface)',
                    borderColor: 'var(--ds-border)',
                    borderRadius: 'var(--ds-radius-lg)',
                    boxShadow: 'var(--ds-shadow-sm)',
                    paddingBlock: pad(2), paddingInline: pad(3),
                  }}
                >
                  <p className="whitespace-pre-wrap break-words text-base">{msg.body}</p>
                  {msg.timeLabel || msg.statusLabel ? (
                    <p className="mt-1 flex items-center gap-2 text-xs" style={{ color: 'var(--ds-text-muted)' }}>
                      {msg.timeLabel ? <bdi className="tabular-nums">{msg.timeLabel}</bdi> : null}
                      {msg.statusLabel ? <span>{msg.statusLabel}</span> : null}
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer
        className="flex items-end gap-2 border-t"
        style={{
          background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',
          paddingBlock: pad(2), paddingInline: pad(3),
        }}
      >
        <IconButton icon={Smile} label="رموز تعبيرية" iconSize={22} disabled={composerDisabled} />
        <IconButton icon={Paperclip} label="إرفاق" iconSize={22} disabled={composerDisabled} />
        <textarea
          value={composerValue}
          disabled={composerDisabled}
          rows={1}
          aria-label="نص الرسالة"
          placeholder={composerPlaceholder}
          onChange={(e) => onComposerChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (canSend) onSend();
            }
          }}
          className={cx('max-h-32 min-w-0 flex-1 resize-none border text-base outline-none disabled:opacity-50', dsFocus)}
          style={{
            ...dsTransition,
            background: 'var(--ds-surface-muted)', color: 'var(--ds-text)',
            borderColor: 'var(--ds-border)', borderRadius: 'var(--ds-radius-lg)',
            paddingBlock: pad(2), paddingInline: pad(3),
          }}
        />
        <IconButton
          icon={Send} label="إرسال" iconSize={22} flipRtl
          variant="accent" disabled={!canSend} onClick={onSend}
        />
      </footer>
    </section>
  );
}
