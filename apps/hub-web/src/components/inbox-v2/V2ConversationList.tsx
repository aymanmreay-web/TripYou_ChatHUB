/**
 * @task عمود قائمة المحادثات بقياسات محاكاة الجولة 15 حرفياً: رأس
 * بحشوة 12px 12px 8px وفجوة 9px، زر جديد وأيقونات وبحث 40px سطح
 * مكتب و48px جوال، تبويبات حبوب بعدادات 34px و40px، صف بصورة 52px
 * و56px جوال، حلقة غوغل للفردي غير المقروء فقط أبداً للمجموعة،
 * شريط تمرير رفيع 6px، سحب وضغط مطول وتنقل أسهم وإدخال.
 */
'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive, BellOff, CheckCheck, ChevronDown, ChevronRight, Lock, Pin, Plus,
  Search, Star, User, UserRoundPlus, Users, Volume2, VolumeX, X,
} from 'lucide-react';
import type { V2ConvItem, V2FilterTab, V2LineOption, V2RowAction } from './types';
import { dsFocus } from '../../design-system/shared/ds';
import { V2MoreMenu, V2RowSheet, type MoreFilter } from './V2ListMenus';
import { V2NewChatDialog } from './V2NewChatDialog';
import { V2Avatar } from './V2Avatar';
interface Props {
  conversations: V2ConvItem[]; channelConvs: V2ConvItem[]; lines: V2LineOption[];
  selectedId: string | null; loading: boolean; error: boolean;
  onSelect: (id: string) => void; onRowAction: (conv: V2ConvItem, action: V2RowAction) => void;
  onRetry: () => void; pinnedOpen: boolean; onTogglePinned: () => void;
  currentUserId?: string; canTrash?: boolean; onOpenDetails?: (conv: V2ConvItem) => void;
  onStartedChat?: (chatJid: string) => void; onHideList: () => void; isMobile?: boolean;
  counts: Record<V2FilterTab, number>; muted: boolean; onToggleMute: () => void;
  accountName?: string; accountAvatarUrl?: string;
}
const TABS: Array<{ key: V2FilterTab; label: string }> = [
  { key: 'all', label: 'الكل' }, { key: 'unread', label: 'غير مقروء' },
  { key: 'mine', label: 'المسندة لي' }, { key: 'pinned', label: 'المثبتة' },
  { key: 'archived', label: 'المؤرشفة' }, { key: 'channels', label: 'القنوات والمجتمعات' },
];
// فلاتر الجوال كما لقطة التخيلية حرفياً: الكل، غير مقروءة، إليّ،
// غير مسندة في صف، و«المزيد» يلتف إلى صف لاحق؛ والمثبتة والمؤرشفة
// والقنوات والمجتمعات داخل المزيد بعداداتها.
const MOBILE_TABS: Array<{ key: V2FilterTab; label: string }> = [
  { key: 'all', label: 'الكل' }, { key: 'unread', label: 'غير مقروءة' },
  { key: 'mine', label: 'إليّ' }, { key: 'unassigned', label: 'غير مسندة' },
];
// شريط تمرير رفيع 6px كما المحاكاة، لا العريض الافتراضي.
const thinScroll = '[&::-webkit-scrollbar]:h-[6px] [&::-webkit-scrollbar]:w-[6px] '
  + '[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-[var(--ds-border)] '
  + '[&::-webkit-scrollbar-track]:bg-transparent';
export function V2ConversationList(props: Props) {
  const { conversations, channelConvs, lines, selectedId, isMobile } = props;
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<V2FilterTab>('all');
  const [moreAt, setMoreAt] = useState<{ x: number; y: number } | null>(null);
  const [moreFilter, setMoreFilter] = useState<MoreFilter>({ line: '', tagId: '', tagName: '', inboxLineNames: [], inboxName: '' });
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [visible, setVisible] = useState(30);
  const [sheetConv, setSheetConv] = useState<V2ConvItem | null>(null);
  const suppressClick = useRef(false);
  const touch = useRef<{ x: number; y: number; conv: V2ConvItem; timer: ReturnType<typeof setTimeout> } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const sentinelRef = useRef<HTMLLIElement>(null);
  // تمرير مستمر كما التخيلية: لا زر عرض المزيد ولا فراغ أسفل القائمة.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setVisible((v) => v + 30);
    }, { root: listRef.current, rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  });
  const filtered = useMemo(() => {
    const source = tab === 'channels' ? channelConvs : conversations;
    const q = search.trim().toLowerCase();
    return source.filter((c) => {
      if (tab !== 'archived' && tab !== 'channels' && c.isArchived) return false;
      if (tab === 'archived' && !c.isArchived) return false;
      if (tab === 'unread' && (c.unreadCount === 0 || c.isMuted)) return false;
      if (tab === 'pinned' && !c.isPinned) return false;
      if (favOnly && !c.isFavorite) return false;
      if (tab === 'mine' && c.assigneeId !== props.currentUserId) return false;
      if (tab === 'unassigned' && c.assigneeId) return false;
      if (moreFilter.line && c.lineId !== moreFilter.line) return false;
      if (moreFilter.tagId && !c.tags.some((t) => t.id === moreFilter.tagId)) return false;
      if (moreFilter.inboxLineNames.length && !(c.lineId && moreFilter.inboxLineNames.includes(c.lineId))) return false;
      if (q && !c.title.toLowerCase().includes(q) && !(c.phone || '').includes(q)) return false;
      return true;
    });
  }, [conversations, channelConvs, tab, search, moreFilter, props.currentUserId, favOnly]);
  const rowTouch = (conv: V2ConvItem) => isMobile ? {
    onTouchStart: (e: React.TouchEvent) => {
      const t = e.touches[0];
      touch.current = { x: t.clientX, y: t.clientY, conv, timer: setTimeout(() => { setSheetConv(conv); suppressClick.current = true; }, 550) };
    },
    onTouchMove: () => { if (touch.current) clearTimeout(touch.current.timer); },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!touch.current) return;
      clearTimeout(touch.current.timer);
      const dx = e.changedTouches[0].clientX - touch.current.x;
      const dy = Math.abs(e.changedTouches[0].clientY - touch.current.y);
      if (dy < 40 && Math.abs(dx) > 70) suppressClick.current = true;
      if (dy < 40 && dx < -160 && props.canTrash) props.onRowAction(conv, 'trash');
      else if (dy < 40 && dx < -70) props.onRowAction(conv, 'pin');
      else if (dy < 40 && dx > 70) props.onRowAction(conv, 'archive');
      touch.current = null;
    },
  } : {};
  // تنقل لوحة المفاتيح في القائمة: الأسهم تنقل التركيز بين الصفوف
  // وإدخال يفتح الصف المركّز (سلوك الزر الأصلي).
  const onListKey = (e: React.KeyboardEvent) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('[data-conv-row]') || []);
    if (!rows.length) return;
    e.preventDefault();
    const at = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? rows.length - 1 : Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)));
    rows[next]?.focus();
    rows[next]?.scrollIntoView({ block: 'nearest' }); };
  const iconBtn = isMobile ? 'grid h-[48px] w-[48px] shrink-0 place-items-center rounded-[14px] border' : 'grid h-[40px] w-[40px] shrink-0 place-items-center rounded-[10px] border';
  const iconBtnStyle = {
    background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)',
  } as const;
  const pill = (active: boolean) => ({
    background: active ? 'var(--ds-accent)' : 'var(--ds-surface)', borderColor: active ? 'var(--ds-accent)' : 'var(--ds-border)', color: active ? 'var(--ds-on-accent)' : 'var(--ds-text-muted)',
  } as const);
  const moreActive = Boolean(moreFilter.line || moreFilter.tagId || moreFilter.inboxName);
  return (
    <section dir="rtl" aria-label="قائمة المحادثات" className={`relative flex h-full min-h-0 flex-col overflow-hidden border ${isMobile ? '' : 'rounded-[16px]'}`} style={{
        background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)', boxShadow: isMobile ? undefined : 'var(--ds-shadow-sm)',
      }}>
      <header className={`flex flex-col border-b ${isMobile ? 'gap-[10px] px-[14px] pb-[10px]' : 'gap-[9px] px-[12px] pb-[8px] pt-[12px]'}`} style={{ borderColor: 'var(--ds-border)', paddingTop: isMobile ? 'max(env(safe-area-inset-top, 0px), 8px)' : undefined }}>
        {isMobile && (
          <div className="flex items-center gap-[10px] px-[2px] pt-[2px]">
            <h2 className="flex-1 text-[27px] font-extrabold leading-[1.25]">المحادثات</h2>
            {props.accountAvatarUrl ? <img src={props.accountAvatarUrl} alt={props.accountName || 'الحساب'} className="h-[42px] w-[42px] shrink-0 rounded-full border-2 object-cover" style={{ borderColor: 'var(--ds-accent-soft)' }} /> : <span aria-label={props.accountName || 'الحساب'} className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full border-2 text-[16px] font-extrabold" style={{ background: 'var(--ds-accent-soft)', borderColor: 'var(--ds-accent-soft)', color: 'var(--ds-accent)' }}>{(props.accountName || '؟').trim().charAt(0)}</span>}
          </div> )}
        <div className="flex items-center gap-[8px]">
          <button type="button" onClick={() => setNewChatOpen(true)} className={`inline-flex flex-1 items-center justify-center whitespace-nowrap gap-[6px] px-[14px] font-bold ${isMobile ? 'h-[48px] rounded-[14px] text-[15px]' : 'h-[40px] rounded-[10px] text-[13.4px]'}`} style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)', boxShadow: '0 3px 10px color-mix(in srgb, var(--ds-accent) 35%, transparent)' }}>
            <Plus className="h-[18px] w-[18px]" strokeWidth={2.6} /><span>محادثة جديدة</span> </button>
          <button type="button" title="المفضلة" aria-label="المفضلة" aria-pressed={favOnly} onClick={() => { setFavOnly((v) => !v); setVisible(30); }} className={iconBtn} style={favOnly ? { background: 'var(--ds-accent-soft)', borderColor: 'var(--ds-accent)', color: 'var(--ds-accent)' } : iconBtnStyle}>
            <Star className="h-[20px] w-[20px]" strokeWidth={1.75} fill={favOnly ? 'currentColor' : 'none'} /> </button>
          {!isMobile && (
            <span className="flex gap-[5px]">
              <button type="button" onClick={props.onTogglePinned} aria-pressed={props.pinnedOpen} title={props.pinnedOpen ? 'قائمة المحادثات مثبّتة الظهور — الإخفاء التلقائي متوقف. اضغط للإلغاء' : 'قائمة المحادثات تلقائية الإخفاء. اضغط للتثبيت'} className="inline-flex h-[34px] items-center gap-[6px] rounded-[10px] border px-[11px] text-[11.9px] font-bold" style={props.pinnedOpen ? { background: 'var(--ds-accent)', borderColor: 'var(--ds-accent)', color: 'var(--ds-on-accent)', boxShadow: '0 3px 10px color-mix(in srgb, var(--ds-accent) 40%, transparent)' } : iconBtnStyle}>
                <Pin className="h-[16px] w-[16px]" strokeWidth={1.75} /><span>{props.pinnedOpen ? 'مثبّتة' : 'تلقائي'}</span> </button>
              <button type="button" onClick={props.onHideList} title="إخفاء قائمة المحادثات" aria-label="إخفاء قائمة المحادثات" className="grid h-[34px] w-[34px] place-items-center rounded-[10px] border" style={iconBtnStyle}>
                <ChevronRight className="h-[20px] w-[20px]" strokeWidth={1.75} /> </button>
            </span> )}
          <button type="button" title="إنشاء مجموعة" aria-label="إنشاء مجموعة" onClick={() => setNewChatOpen(true)} className={iconBtn} style={iconBtnStyle}>
            <UserRoundPlus className="h-[20px] w-[20px]" strokeWidth={1.75} /> </button>
          <button type="button" onClick={props.onToggleMute} title={props.muted ? 'الأصوات التفاعلية: مكتومة — اضغط للتشغيل' : 'الأصوات التفاعلية: مشغّلة — اضغط للكتم'} aria-label="تشغيل أو كتم الأصوات التفاعلية" aria-pressed={!props.muted} className={iconBtn} style={props.muted ? { ...iconBtnStyle, color: 'var(--ds-danger)' } : { background: 'var(--ds-accent-soft)', borderColor: 'var(--ds-accent)', color: 'var(--ds-accent)' }}>
            {props.muted ? <VolumeX className="h-[20px] w-[20px]" strokeWidth={1.75} /> : <Volume2 className="h-[20px] w-[20px]" strokeWidth={1.75} />} </button>
        </div>
        <div className="relative">
          <Search className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${isMobile ? 'right-[14px] h-[19px] w-[19px]' : 'right-[11px] h-[18px] w-[18px]'}`} strokeWidth={1.75} style={{ color: 'var(--ds-text-muted)' }} />
          <input dir="rtl" type="search" value={search} placeholder="بحث في المحادثات..." aria-label="بحث في المحادثات" onChange={(e) => { setSearch(e.target.value); setVisible(30); }} className={`w-full border pl-[12px] text-right ${isMobile ? 'h-[48px] rounded-[14px] pr-[40px] text-[13.4px]' : 'h-[40px] rounded-[10px] pr-[36px] text-[13.4px]'} ${dsFocus}`} style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }} />
        </div>
        <div className={`relative flex ${isMobile ? 'flex-wrap items-center gap-[7px]' : 'items-center gap-[3px]'}`}>
          <div role="tablist" aria-label="مرشحات المحادثات" className={isMobile ? 'contents' : 'flex min-w-0 flex-1 flex-nowrap gap-[3px] p-[2px]'}>
            {(isMobile ? MOBILE_TABS : TABS).map((t) => (
              <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setVisible(30); }} className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border font-semibold ${isMobile ? 'h-[40px] gap-[5px] px-[10px] text-[13px]' : 'h-[34px] gap-[3px] px-[7px] text-[11.5px]'}`} style={pill(tab === t.key)}>
                <span>{t.label}</span>
                <span className={`rounded-full border tabular-nums ${isMobile ? 'px-[5px] text-[11px]' : 'px-[4px] text-[10px]'}`} style={tab === t.key ? { background: 'color-mix(in srgb, var(--ds-on-accent) 22%, transparent)', borderColor: 'transparent', color: 'inherit' } : { background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}><bdi dir="ltr">{props.counts[t.key]}</bdi></span> </button>
            ))}
          </div>
          <button type="button" aria-haspopup="true" title="المزيد: تصنيف وفرز إضافي" onClick={(e) => setMoreAt({ x: e.clientX - 220, y: e.clientY + 8 })} className={`inline-flex shrink-0 items-center gap-[5px] rounded-full border font-bold ${isMobile ? 'h-[40px] px-[13px] text-[13.5px]' : 'h-[34px] px-[8px] text-[11.5px]'}`} style={moreActive || (isMobile && ['pinned', 'archived', 'channels'].includes(tab)) ? pill(true) : { background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
            <span>المزيد</span><ChevronDown className="h-[14px] w-[14px]" strokeWidth={2.6} /> </button>
        </div>
      </header>
      {(moreFilter.line || moreFilter.tagName || moreFilter.inboxName) && (
        <div className={`mx-0 mt-[8px] mb-[8px] flex flex-wrap gap-[6px] ${isMobile ? 'mx-[14px]' : 'mx-[12px]'}`}>
          {[
            moreFilter.line ? { key: 'line', text: `حسب الخط: ${lines.find((l) => l.instanceName === moreFilter.line)?.title || moreFilter.line}`, clear: () => setMoreFilter({ ...moreFilter, line: '' }) } : null,
            moreFilter.inboxName ? { key: 'inbox', text: `حسب الصندوق: ${moreFilter.inboxName}`, clear: () => setMoreFilter({ ...moreFilter, inboxLineNames: [], inboxName: '' }) } : null,
            moreFilter.tagName ? { key: 'tag', text: `حسب الوسم: ${moreFilter.tagName}`, clear: () => setMoreFilter({ ...moreFilter, tagId: '', tagName: '' }) } : null,
          ].filter(Boolean).map((chip) => chip && (
            <span key={chip.key} className="inline-flex items-center gap-[7px] rounded-full border py-[4px] pl-[12px] pr-[6px] text-[11.9px] font-bold" style={{ background: 'var(--ds-accent-soft)', borderColor: 'color-mix(in srgb, var(--ds-accent) 35%, transparent)', color: 'var(--ds-accent)' }}>
              <span>{chip.text}</span>
              <button type="button" aria-label={`إزالة ${chip.text}`} onClick={chip.clear} className="grid h-[22px] w-[22px] place-items-center rounded-full" style={{ background: 'color-mix(in srgb, var(--ds-accent) 18%, transparent)', color: 'inherit' }}>
                <X className="h-[12px] w-[12px]" strokeWidth={2.2} /> </button> </span>
          ))}
        </div> )}
      {moreAt && (
        <V2MoreMenu x={moreAt.x} y={moreAt.y} lines={lines} filter={moreFilter} counts={props.counts} activeTab={tab} onSelectTab={(t) => { setTab(t); setVisible(30); }} onChange={(f) => { setMoreFilter(f); setVisible(30); }} onClose={() => setMoreAt(null)} /> )}
      {newChatOpen && (
        <V2NewChatDialog lines={lines} onClose={() => setNewChatOpen(false)}
          onStarted={(jid) => props.onStartedChat?.(jid)} /> )}
      <ul ref={listRef} onKeyDown={onListKey} className={`min-h-0 flex-1 divide-y overflow-y-auto ${thinScroll}`} style={{ borderColor: 'var(--ds-border)', scrollbarWidth: 'thin' }}>
        {filtered.slice(0, visible).map((item) => {
          // حلقة غوغل للفردي غير المقروء فقط، أبداً للمجموعة أو القناة.
          const ring = item.chatKind === 'direct' && !item.isGroup && item.unreadCount > 0;
          const avatar = isMobile ? 'h-[56px] w-[56px]' : 'h-[52px] w-[52px]';
          return (
            <li key={item.id}>
              <button type="button" data-conv-row onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } props.onSelect(item.id); }} {...rowTouch(item)} onContextMenu={(e) => { e.preventDefault(); setSheetConv(item); }} aria-current={item.id === selectedId ? 'true' : undefined} className={`flex w-full items-center text-right transition-colors duration-200 ${isMobile ? 'min-h-[78px] gap-[12px] px-[14px] py-[11px]' : 'gap-[10px] px-[12px] py-[12px]'} ${dsFocus}`} style={{ background: item.id === selectedId ? 'var(--ds-accent-soft)' : 'transparent' }}>
                <span className={`relative grid ${avatar} shrink-0 place-items-center rounded-full`}>
                  {ring && <span aria-hidden="true" className="absolute -inset-[3px] rounded-full" style={{ background: 'conic-gradient(var(--ds-accent) 0 25%, var(--ds-danger) 25% 50%, var(--ds-warning) 50% 75%, var(--ds-success) 75% 100%)', WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 2.5px), var(--ds-text) calc(100% - 2px))', mask: 'radial-gradient(farthest-side, transparent calc(100% - 2.5px), var(--ds-text) calc(100% - 2px))' }} />}
                  <V2Avatar src={item.avatarUrl} title={item.title} isGroup={item.isGroup} size={isMobile ? 56 : 52} /> </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate leading-[1.35] ${item.unreadCount ? 'font-extrabold' : 'font-bold'} ${isMobile ? 'text-[16.5px]' : 'text-[14.3px]'}`}
                    style={{ unicodeBidi: 'plaintext' }}>
                    {item.title} </span>
                  <span className={`mt-[3px] flex min-w-0 items-center gap-[5px] truncate leading-[1.4] ${isMobile ? 'text-[14px]' : 'text-[13.4px]'} ${item.unreadCount ? 'font-semibold' : ''}`} style={{ color: item.unreadCount ? 'var(--ds-text)' : 'var(--ds-text-muted)' }}>
                    {item.previewFromMe && <CheckCheck className="h-[15px] w-[15px] shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />}
                    {item.isMuted && <BellOff className="h-[13px] w-[13px] shrink-0" strokeWidth={1.75} />}
                    {item.isLocked && <Lock className="h-[13px] w-[13px] shrink-0" strokeWidth={1.75} />}
                    {item.isArchived && <Archive className="h-[13px] w-[13px] shrink-0" strokeWidth={1.75} />}
                    {item.isFavorite && <Star className="h-[13px] w-[13px] shrink-0" strokeWidth={1.75} />}
                    <span className="truncate" style={{ unicodeBidi: 'plaintext' }}>{item.preview}</span> </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-[6px] self-start pt-[2px]">
                  <bdi dir="ltr" className={`text-[12px] tabular-nums ${item.unreadCount ? 'font-extrabold' : ''}`} style={{ color: item.unreadCount ? 'var(--ds-accent)' : 'var(--ds-text-muted)' }}>
                    {item.timeLabel}
                  </bdi>
                  {item.isPinned && <Pin className="h-[15px] w-[15px]" strokeWidth={1.75} style={{ color: 'var(--ds-text-muted)' }} />}
                  {item.unreadCount > 0 && (isMobile
                    ? <span aria-label="غير مقروء" className="h-[11px] w-[11px] rounded-full" style={{ background: 'var(--ds-accent)', boxShadow: '0 0 0 3px color-mix(in srgb, var(--ds-accent) 22%, transparent)' }} />
                    : <span className="grid h-[20px] min-w-[20px] place-items-center rounded-full px-[6px] text-[11px] font-extrabold tabular-nums" style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
                        <bdi dir="ltr">{item.unreadCount}</bdi>
                      </span>)}
                </span> </button>
            </li>
          );
        })}
        {filtered.length === 0 && (
          <li className="p-[24px] text-center text-[13.5px]" style={{ color: 'var(--ds-text-muted)' }}>
            {props.loading ? 'جارٍ تحميل المحادثات...' : props.error ? (
              <span>تعذّر تحميل المحادثات. <button type="button" onClick={props.onRetry} className="font-bold" style={{ color: 'var(--ds-accent)' }}>إعادة المحاولة</button></span>
            ) : 'لا توجد محادثات مطابقة'}
          </li> )}
        {filtered.length > visible && (
          <li ref={sentinelRef} aria-hidden="true" className="h-[24px]" />
        )}
      </ul>
      {sheetConv && (
        <V2RowSheet conv={sheetConv} canTrash={props.canTrash}
          onAction={props.onRowAction} onOpenDetails={props.onOpenDetails}
          onClose={() => setSheetConv(null)} /> )}
    </section>
  );
}
