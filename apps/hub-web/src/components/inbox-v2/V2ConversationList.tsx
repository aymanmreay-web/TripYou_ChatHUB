/**
 * @task عمود قائمة المحادثات: صف 72px، فلاتر والمزيد، قسم قنوات ومجتمعات مستقل،
 * عرض 10 في المرة، سحب وضغط مطول وورقة سفلية على الموبايل، وقائمة المزيد الذكية.
 */
'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  Archive, BellOff, CheckCheck, ChevronLeft, ListFilter, Lock, MessageSquarePlus, Pin, PinOff,
  Search, Star, User, Users, X,
} from 'lucide-react';
import type { V2ConvItem, V2FilterTab, V2LineOption, V2RowAction } from './types';
import { dsFocus } from '../../design-system/shared/ds';
import { V2MoreMenu, V2RowSheet, type MoreFilter } from './V2ListMenus';
import { V2NewChatDialog } from './V2NewChatDialog';

interface Props {
  conversations: V2ConvItem[];
  channelConvs: V2ConvItem[];
  lines: V2LineOption[];
  selectedId: string | null;
  loading: boolean;
  error: boolean;
  onSelect: (id: string) => void;
  onRowAction: (conv: V2ConvItem, action: V2RowAction) => void;
  onRetry: () => void;
  pinnedOpen: boolean;
  onTogglePinned: () => void;
  currentUserId?: string;
  canTrash?: boolean;
  onOpenDetails?: (conv: V2ConvItem) => void;
  onStartedChat?: (chatJid: string) => void;
  onHideList: () => void;
  isMobile?: boolean;
}

const TABS: Array<{ key: V2FilterTab; label: string }> = [
  { key: 'all', label: 'الكل' }, { key: 'unread', label: 'غير مقروء' },
  { key: 'mine', label: 'المسندة لي' }, { key: 'pinned', label: 'المثبتة' },
  { key: 'archived', label: 'المؤرشفة' }, { key: 'channels', label: 'القنوات والمجتمعات' },
];

export function V2ConversationList(props: Props) {
  const { conversations, channelConvs, lines, selectedId, isMobile } = props;
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<V2FilterTab>('all');
  const [moreAt, setMoreAt] = useState<{ x: number; y: number } | null>(null);
  const [moreFilter, setMoreFilter] = useState<MoreFilter>({ line: '', tagId: '', tagName: '', inboxLineNames: [], inboxName: '' });
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [visible, setVisible] = useState(10);
  const [sheetConv, setSheetConv] = useState<V2ConvItem | null>(null);
  const touch = useRef<{ x: number; y: number; conv: V2ConvItem; timer: ReturnType<typeof setTimeout> } | null>(null);

  const filtered = useMemo(() => {
    const source = tab === 'channels' ? channelConvs : conversations;
    const q = search.trim().toLowerCase();
    return source.filter((c) => {
      if (tab !== 'archived' && tab !== 'channels' && c.isArchived) return false;
      if (tab === 'archived' && !c.isArchived) return false;
      if (tab === 'unread' && (c.unreadCount === 0 || c.isMuted)) return false;
      if (tab === 'pinned' && !c.isPinned) return false;
      if (tab === 'mine' && c.assigneeId !== props.currentUserId) return false;
      if (moreFilter.line && c.lineId !== moreFilter.line) return false;
      if (moreFilter.tagId && !c.tags.some((t) => t.id === moreFilter.tagId)) return false;
      if (moreFilter.inboxLineNames.length && !(c.lineId && moreFilter.inboxLineNames.includes(c.lineId))) return false;
      if (q && !c.title.toLowerCase().includes(q) && !(c.phone || '').includes(q)) return false;
      return true;
    });
  }, [conversations, channelConvs, tab, search, moreFilter, props.currentUserId]);

  const rowTouch = (conv: V2ConvItem) => isMobile ? {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      touch.current = { x: t.clientX, y: t.clientY, conv, timer: setTimeout(() => setSheetConv(conv), 550) };
    },
    onTouchMove: () => { if (touch.current) clearTimeout(touch.current.timer); },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!touch.current) return;
      clearTimeout(touch.current.timer);
      const dx = e.changedTouches[0].clientX - touch.current.x;
      const dy = Math.abs(e.changedTouches[0].clientY - touch.current.y);
      if (dy < 40 && dx < -160 && props.canTrash) props.onRowAction(conv, 'trash');
      else if (dy < 40 && dx < -70) props.onRowAction(conv, 'pin');
      else if (dy < 40 && dx > 70) props.onRowAction(conv, 'archive');
      touch.current = null;
    },
  } : {};

  return (
    <section dir="rtl" aria-label="قائمة المحادثات"
      className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border"
      style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
      <header className="flex items-center justify-between gap-2 border-b px-3.5 py-2.5" style={{ borderColor: 'var(--ds-border)' }}>
        <h2 className="text-base font-extrabold">المحادثات</h2>
        <button type="button" onClick={() => setNewChatOpen(true)} aria-label="محادثة جديدة"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border"
          style={{ borderColor: 'var(--ds-accent)', color: 'var(--ds-accent)' }}>
          <MessageSquarePlus className="h-4.5 w-4.5 h-[18px] w-[18px]" strokeWidth={1.75} />
        </button>
        {!isMobile && (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={props.onTogglePinned}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold"
              style={{ borderColor: props.pinnedOpen ? 'var(--ds-accent)' : 'var(--ds-border)', color: props.pinnedOpen ? 'var(--ds-accent)' : 'var(--ds-text-muted)' }}>
              {props.pinnedOpen ? <Pin className="h-3.5 w-3.5" strokeWidth={1.75} /> : <PinOff className="h-3.5 w-3.5" strokeWidth={1.75} />}
              <span>{props.pinnedOpen ? 'مثبّتة' : 'تلقائي'}</span>
            </button>
            <button type="button" onClick={props.onHideList} aria-label="إخفاء القائمة"
              className="grid h-8 w-8 place-items-center rounded-lg border" style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
              <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        )}
      </header>

      <div className="space-y-2 border-b p-3" style={{ borderColor: 'var(--ds-border)' }}>
        <div className="relative">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4" strokeWidth={1.75} style={{ color: 'var(--ds-text-muted)' }} />
          <input dir="rtl" type="search" value={search} placeholder="بحث بالاسم أو الرقم..."
            onChange={(e) => { setSearch(e.target.value); setVisible(10); }}
            className={`w-full rounded-xl border py-2 pl-3 pr-9 text-right text-sm ${dsFocus}`}
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }} />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {TABS.map((t) => (
            <button key={t.key} type="button" onClick={() => { setTab(t.key); setVisible(10); }}
              className="min-h-[32px] shrink-0 rounded-full border px-3 py-1 text-xs font-bold transition-colors duration-200"
              style={{
                background: tab === t.key ? 'var(--ds-accent)' : 'var(--ds-surface-muted)',
                borderColor: tab === t.key ? 'var(--ds-accent)' : 'var(--ds-border)',
                color: tab === t.key ? 'var(--ds-on-accent)' : 'var(--ds-text-muted)',
              }}>{t.label}</button>
          ))}
          <button type="button" onClick={(e) => setMoreAt({ x: e.clientX - 220, y: e.clientY + 8 })}
            className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold"
            style={{ borderColor: (moreFilter.line || moreFilter.tagId || moreFilter.inboxName) ? 'var(--ds-accent)' : 'var(--ds-border)', color: (moreFilter.line || moreFilter.tagId || moreFilter.inboxName) ? 'var(--ds-accent)' : 'var(--ds-text-muted)' }}>
            <ListFilter className="h-3.5 w-3.5" strokeWidth={1.75} /><span>المزيد</span>
          </button>
        </div>
        {(moreFilter.line || moreFilter.tagName || moreFilter.inboxName) && (
          <span className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold"
            style={{ background: 'var(--ds-accent-soft)', borderColor: 'var(--ds-accent)', color: 'var(--ds-accent)' }}>
            {[moreFilter.line ? `حسب الخط: ${lines.find((l) => l.instanceName === moreFilter.line)?.title || moreFilter.line}` : '',
              moreFilter.tagName ? `حسب الوسم: ${moreFilter.tagName}` : '',
              moreFilter.inboxName ? `حسب الصندوق: ${moreFilter.inboxName}` : ''].filter(Boolean).join(' · ')}
            <button type="button" aria-label="إزالة الفلاتر"
              onClick={() => setMoreFilter({ line: '', tagId: '', tagName: '', inboxLineNames: [], inboxName: '' })}>
              <X className="h-3 w-3" strokeWidth={1.75} />
            </button>
          </span>
        )}
      </div>

      {moreAt && (
        <V2MoreMenu x={moreAt.x} y={moreAt.y} lines={lines} filter={moreFilter}
          onChange={(f) => { setMoreFilter(f); setVisible(10); }} onClose={() => setMoreAt(null)} />
      )}
      {newChatOpen && (
        <V2NewChatDialog lines={lines} onClose={() => setNewChatOpen(false)}
          onStarted={(jid) => props.onStartedChat?.(jid)} />
      )}

      <ul className="min-h-0 flex-1 divide-y overflow-y-auto" style={{ borderColor: 'var(--ds-border)' }}>
        {filtered.slice(0, visible).map((item) => {
          const unreadDm = !item.isGroup && item.unreadCount > 0;
          return (
            <li key={item.id}>
              <button type="button" onClick={() => props.onSelect(item.id)} {...rowTouch(item)}
                onContextMenu={(e) => { e.preventDefault(); setSheetConv(item); }}
                className="flex h-[72px] w-full items-center gap-3 px-3.5 text-right transition-colors duration-200"
                style={{ background: item.id === selectedId ? 'var(--ds-accent-soft)' : 'transparent' }}>
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full p-[2px]"
                  style={{ background: unreadDm ? 'conic-gradient(var(--ds-accent), var(--ds-success), var(--ds-warning), var(--ds-danger), var(--ds-accent))' : 'var(--ds-border)' }}>
                  {item.avatarUrl
                    ? <img src={item.avatarUrl} alt="" className="h-full w-full rounded-full object-cover" />
                    : <span className="grid h-full w-full place-items-center rounded-full" style={{ background: 'var(--ds-surface-muted)', color: 'var(--ds-text-muted)' }}>
                        {item.isGroup ? <Users className="h-5 w-5" strokeWidth={1.75} /> : <User className="h-5 w-5" strokeWidth={1.75} />}
                      </span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className={`truncate text-sm ${item.unreadCount ? 'font-extrabold' : 'font-bold'}`}>{item.title}</span>
                    <bdi dir="ltr" className="shrink-0 text-[11px] tabular-nums" style={{ color: 'var(--ds-text-muted)' }}>{item.timeLabel}</bdi>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 truncate text-xs" style={{ color: 'var(--ds-text-muted)' }}>
                      {item.previewFromMe && <CheckCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />}
                      {item.isPinned && <Pin className="h-3 w-3 shrink-0" strokeWidth={1.75} />}
                      {item.isMuted && <BellOff className="h-3 w-3 shrink-0" strokeWidth={1.75} />}
                      {item.isLocked && <Lock className="h-3 w-3 shrink-0" strokeWidth={1.75} />}
                      {item.isArchived && <Archive className="h-3 w-3 shrink-0" strokeWidth={1.75} />}
                      {item.isFavorite && <Star className="h-3 w-3 shrink-0" strokeWidth={1.75} />}
                      <span className="truncate">{item.preview}</span>
                    </span>
                    {item.unreadCount > 0 && (isMobile
                      ? <span aria-label="غير مقروء" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: 'var(--ds-accent)' }} />
                      : <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums"
                          style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
                          <bdi dir="ltr">{item.unreadCount}</bdi>
                        </span>)}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="p-6 text-center text-sm" style={{ color: 'var(--ds-text-muted)' }}>
            {props.loading ? 'جارٍ تحميل المحادثات...' : props.error ? (
              <span>تعذّر تحميل المحادثات. <button type="button" onClick={props.onRetry} className="font-bold" style={{ color: 'var(--ds-accent)' }}>إعادة المحاولة</button></span>
            ) : 'لا توجد محادثات مطابقة'}
          </li>
        )}
        {filtered.length > visible && (
          <li className="p-3 text-center">
            <button type="button" onClick={() => setVisible((v) => v + 10)}
              className="min-h-[44px] rounded-full border px-5 py-2 text-xs font-bold"
              style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-accent)' }}>عرض المزيد</button>
          </li>
        )}
      </ul>

      {sheetConv && (
        <V2RowSheet conv={sheetConv} canTrash={props.canTrash}
          onAction={props.onRowAction} onOpenDetails={props.onOpenDetails}
          onClose={() => setSheetConv(null)} />
      )}
    </section>
  );
}
