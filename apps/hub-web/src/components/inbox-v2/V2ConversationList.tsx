/**
 * @task عمود قائمة المحادثات في الواجهة الجديدة (صف 72px، فلاتر، زر المزيد، حلقة ألوان، تثبيت ظهور)
 */
'use client';

import React, { useMemo, useState } from 'react';
import { CheckCheck, ChevronLeft, ListFilter, Pin, PinOff, Search, User, Users, X } from 'lucide-react';
import type { V2ConvItem, V2FilterTab, V2LineOption } from './types';
import { dsFocus, pad } from '../../design-system/shared/ds';

interface Props {
  conversations: V2ConvItem[];
  channelConvs: V2ConvItem[];
  lines: V2LineOption[];
  selectedJid: string | null;
  onSelect: (jid: string) => void;
  pinnedOpen: boolean;
  onTogglePinned: () => void;
  onHideList: () => void;
  isMobile?: boolean;
}

export function V2ConversationList({
  conversations, channelConvs, lines, selectedJid, onSelect, pinnedOpen, onTogglePinned, onHideList, isMobile,
}: Props) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<V2FilterTab>('all');
  const [moreOpen, setMoreOpen] = useState(false);
  const [lineFilter, setLineFilter] = useState<string>('');

  const source = tab === 'channels' ? channelConvs : conversations;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return source
      .filter((c) => {
        if (tab === 'unread' && c.unreadCount === 0) return false;
        if (tab === 'pinned' && !c.isPinned) return false;
        if (tab === 'mine' && !c.assigneeName) return false;
        if (lineFilter && c.lineId !== lineFilter) return false;
        if (q && !c.title.toLowerCase().includes(q) && !(c.phone || '').includes(q)) return false;
        return true;
      })
      .slice(0, 60);
  }, [source, tab, search, lineFilter]);

  const tabs: Array<{ key: V2FilterTab; label: string }> = [
    { key: 'all', label: 'الكل' },
    { key: 'unread', label: 'غير مقروء' },
    { key: 'mine', label: 'المسندة لي' },
    { key: 'pinned', label: 'المثبتة' },
    { key: 'channels', label: 'القنوات والمجتمعات' },
  ];

  return (
    <section
      dir="rtl"
      aria-label="قائمة المحادثات"
      className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border"
      style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}
    >
      <header className="flex items-center justify-between gap-2 border-b px-3.5 py-2.5" style={{ borderColor: 'var(--ds-border)' }}>
        <h2 className="text-base font-extrabold">المحادثات</h2>
        {!isMobile && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePinned}
              title={pinnedOpen ? 'مثبّتة — إيقاف التثبيت' : 'تختفي تلقائياً — تثبيت الظهور'}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold"
              style={{ borderColor: pinnedOpen ? 'var(--ds-accent)' : 'var(--ds-border)', color: pinnedOpen ? 'var(--ds-accent)' : 'var(--ds-text-muted)' }}
            >
              {pinnedOpen ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              <span>{pinnedOpen ? 'مثبّتة' : 'تلقائي'}</span>
            </button>
            <button type="button" onClick={onHideList} aria-label="إخفاء القائمة" className="grid h-8 w-8 place-items-center rounded-lg border" style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>
        )}
      </header>

      <div className="space-y-2 border-b p-3" style={{ borderColor: 'var(--ds-border)' }}>
        <div className="relative">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4" style={{ color: 'var(--ds-text-muted)' }} />
          <input
            dir="rtl"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو الرقم..."
            className={`w-full rounded-xl border py-2 pr-9 pl-3 text-sm text-right ${dsFocus}`}
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className="shrink-0 rounded-full border px-3 py-1 text-xs font-bold transition-colors"
                style={{
                  background: active ? 'var(--ds-accent)' : 'var(--ds-surface-muted)',
                  borderColor: active ? 'var(--ds-accent)' : 'var(--ds-border)',
                  color: active ? 'var(--ds-on-accent)' : 'var(--ds-text-muted)',
                }}
              >
                {t.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold"
            style={{ borderColor: lineFilter ? 'var(--ds-accent)' : 'var(--ds-border)', color: lineFilter ? 'var(--ds-accent)' : 'var(--ds-text-muted)' }}
          >
            <ListFilter className="h-3.5 w-3.5" />
            <span>المزيد</span>
          </button>
        </div>
        {lineFilter && (
          <div className="flex items-center gap-1">
            <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold" style={{ background: 'var(--ds-accent-soft)', borderColor: 'var(--ds-accent)', color: 'var(--ds-accent)' }}>
              <span>حسب الخط: {lines.find((l) => l.instanceName === lineFilter)?.title || lineFilter}</span>
              <button type="button" onClick={() => setLineFilter('')} aria-label="إزالة الفلتر"><X className="h-3 w-3" /></button>
            </span>
          </div>
        )}
      </div>

      {moreOpen && (
        <div className="absolute left-3 top-28 z-30 w-56 space-y-1 rounded-2xl border p-2 shadow-2xl" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          <div className="px-2 py-1 text-[11px] font-extrabold" style={{ color: 'var(--ds-text-muted)' }}>تصفية حسب الخط</div>
          <button type="button" onClick={() => { setLineFilter(''); setMoreOpen(false); }} className="w-full rounded-xl px-2.5 py-1.5 text-right text-xs font-semibold hover:opacity-80">كل الخطوط</button>
          {lines.map((l) => (
            <button key={l.instanceName} type="button" onClick={() => { setLineFilter(l.instanceName); setMoreOpen(false); }} className="w-full rounded-xl px-2.5 py-1.5 text-right text-xs font-semibold hover:opacity-80">
              {l.title}
            </button>
          ))}
        </div>
      )}

      <ul className="min-h-0 flex-1 divide-y overflow-y-auto" style={{ borderColor: 'var(--ds-border)' }}>
        {filtered.map((item) => {
          const active = item.chatJid === selectedJid;
          const unreadIndividual = !item.isGroup && item.unreadCount > 0;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onSelect(item.chatJid)}
                className="flex h-[72px] w-full items-center gap-3 px-3.5 text-right transition-colors"
                style={{ background: active ? 'var(--ds-accent-soft)' : 'transparent' }}
              >
                <span
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-full p-[2px]"
                  style={{
                    background: unreadIndividual
                      ? 'conic-gradient(var(--ds-accent), var(--ds-success), var(--ds-warning), var(--ds-danger), var(--ds-accent))'
                      : 'var(--ds-border)',
                  }}
                >
                  <span className="grid h-full w-full place-items-center rounded-full" style={{ background: 'var(--ds-surface-muted)', color: 'var(--ds-text-muted)' }}>
                    {item.isGroup ? <Users className="h-5 w-5" /> : <User className="h-5 w-5" />}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold">{item.title}</span>
                    <bdi dir="ltr" className="shrink-0 text-[11px] tabular-nums" style={{ color: 'var(--ds-text-muted)' }}>{item.timeLabel}</bdi>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 truncate text-xs" style={{ color: 'var(--ds-text-muted)' }}>
                      <CheckCheck className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ds-accent)' }} />
                      <span className="truncate">{item.preview}</span>
                    </span>
                    {item.unreadCount > 0 && (
                      <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums" style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
                        <bdi dir="ltr">{item.unreadCount}</bdi>
                      </span>
                    )}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="p-6 text-center text-sm" style={{ color: 'var(--ds-text-muted)', padding: pad(6) }}>لا توجد محادثات مطابقة</li>
        )}
      </ul>
    </section>
  );
}
