'use client';

/**
 * قائمة محادثات الجوال (PWA-1 / W-04.1 + FOUNDATIONS §5):
 *  - شريط تطبيق 52px: العنوان + صورة المستخدم (تفتح «ملفي») + زر
 *    «محادثة جديدة» (بوابة chat.start كما في WP9).
 *  - بحث + تبويبات تصفية قابلة للتمرير أفقياً مع أزرار تنقّل وعدّادات
 *    من مصدر العدّ الوحيد (useConversationList) — الأرقام لا تُقرأ من
 *    الصفوف المعروضة أبداً.
 *  - صفوف 72px: صورة 48، اسم 15/600 بسطر واحد وmin-w-0، معاينة 13.5،
 *    وقت 12px عند الحافة. غير المقروء = نقطة تمييز + وقت/معاينة عريضان
 *    ملوّنان + حلقة غوغل المتحركة حول صورة المحادثة الفردية فقط.
 *    لا عدّادات أعضاء في الصفوف إطلاقاً. شريحة SLA في خانة محجوزة.
 *  - قسم «المثبتة» كما في سطح المكتب، وعرض تدريجي (50 + المزيد).
 *  - إجراءات الصف: سحب جانبي (تثبيت/أرشفة) أو ضغط مطوّل → ورقة
 *    إجراءات (نفس عمليات الشريط الجماعي WP9 على هدف واحد).
 *  - وضع التحديد المتعدد WP9: دخوله من ورقة الإجراءات أو زر التحديد.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Search, Plus, ChevronLeft, ChevronRight, Pin, PinOff, Archive, ArchiveRestore,
  BellOff, Bell, MailOpen, Mail, CheckSquare, Trash2, Check, Loader2, CloudOff,
  ShieldAlert, Crosshair, Mic, Image as ImageIcon, FileText, Video, Sticker,
  BarChart3, CheckCheck, ClipboardList, Lock,
} from 'lucide-react';
import type { ConversationItem } from '../../types';
import { AR } from '../../lib/i18n/ar';
import { Avatar } from '../ui';
import { SlaTimer } from '../inbox/SlaTimer';
import { lineKindBadgeColor } from '../../lib/inbox/uiMaps';
import type { ConversationFilterTab } from '../../lib/inbox/conversationList';
import type { MobileInboxData } from './useMobileInboxData';
import { MobileSheet } from './MobileSheet';

export type MobileRowAction =
  | 'pin' | 'unpin' | 'archive' | 'unarchive'
  | 'mute-8h' | 'mute-week' | 'mute-always' | 'unmute'
  | 'mark-read' | 'mark-unread' | 'select' | 'trash';

interface MobileConversationListProps {
  data: MobileInboxData;
  onOpen: (item: ConversationItem) => void;
  onNewChat: () => void;
  onOpenResolutionQueue: () => void;
  selectMode: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onEnterSelectMode: (id: string) => void;
  onRowAction: (item: ConversationItem, action: MobileRowAction) => void;
}

/** أيقونات نوع آخر رسالة — نفس خريطة صف سطح المكتب */
const KIND_ICON: Record<string, React.ElementType> = {
  audio: Mic,
  image: ImageIcon,
  document: FileText,
  video: Video,
  sticker: Sticker,
  poll: BarChart3,
};

const KIND_EMOJI: Record<string, string> = {
  audio: '🎵', image: '📷', document: '📄', video: '🎥', sticker: '🎨', poll: '📊',
};

const TABS: { key: ConversationFilterTab; label: string; countKey?: keyof MobileInboxData['counts'] }[] = [
  { key: 'all', label: 'الكل', countKey: 'all' },
  { key: 'mine', label: 'المسندة لي' },
  { key: 'unassigned', label: 'غير مسندة', countKey: 'unassigned' },
  { key: 'unread', label: 'غير مقروء', countKey: 'unread' },
  { key: 'rescue', label: 'رادار الاقتناص السريع' },
  { key: 'direct', label: 'العملاء', countKey: 'direct' },
  { key: 'groups', label: 'المجموعات', countKey: 'groups' },
  { key: 'escalated', label: 'المصعدة', countKey: 'escalated' },
  { key: 'archived', label: AR.select.archivedTab, countKey: 'archived' },
];

const PAGE_SIZE = 50;

export function MobileConversationList({
  data, onOpen, onNewChat, onOpenResolutionQueue, selectMode, selectedIds, onToggleSelect, onEnterSelectMode, onRowAction,
}: MobileConversationListProps) {
  const {
    user, conversations, loadingChats, chatsLoadError, fetchChats, isStaffWithoutInboxes,
    searchQuery, setSearchQuery, filterTab, setFilterTab, filteredConversations, counts,
    inboxesList, selectedInboxId, setSelectedInboxId, isManager,
    instances, lineFilter, setLineFilter, lineCounts, getLineDisplayTitle, can,
  } = data;

  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [sheetItem, setSheetItem] = useState<ConversationItem | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filterTab, lineFilter, searchQuery, selectedInboxId]);

  const pinned = useMemo(
    () => filteredConversations.filter((c) => c.is_pinned),
    [filteredConversations]
  );
  const rest = useMemo(
    () => filteredConversations.filter((c) => !c.is_pinned),
    [filteredConversations]
  );
  const showPinnedSection = filterTab !== 'archived' && pinned.length > 0;
  const ordered = useMemo(
    () => (showPinnedSection ? [...pinned, ...rest] : filteredConversations),
    [showPinnedSection, pinned, rest, filteredConversations]
  );
  const visible = ordered.slice(0, visibleCount);
  const visiblePinned = showPinnedSection ? visible.filter((c) => c.is_pinned) : [];
  const visibleRest = showPinnedSection ? visible.filter((c) => !c.is_pinned) : visible;

  const scrollTabs = (dir: 1 | -1) => {
    tabsRef.current?.scrollBy({ left: dir * 180, behavior: 'smooth' });
  };

  const canStart = can('chat.start');

  const renderRow = (conv: ConversationItem) => (
    <MobileConversationRow
      key={conv.id}
      conv={conv}
      lineBadgeColor={lineKindBadgeColor(data.lineKindMap[conv.line_id])}
      selectMode={selectMode}
      isChecked={selectedIds.has(conv.id)}
      onOpen={() => (selectMode ? onToggleSelect(conv.id) : onOpen(conv))}
      onToggleSelect={() => onToggleSelect(conv.id)}
      onLongPress={() => setSheetItem(conv)}
      onSwipeAction={(a) => onRowAction(conv, a)}
    />
  );

  return (
    <div className="flex h-full flex-col" dir="rtl">
      {/* شريط التطبيق 52px */}
      <div className="flex h-[52px] shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] px-3">
        <h1 className="flex-1 text-[17px] font-bold text-[var(--text-main)]">
          {AR.mobile.list.title}
          {counts.all > 0 && (
            <span className="ms-2 text-[13px] font-medium tabular-nums text-[var(--text-muted)]">
              <bdi>{counts.all}</bdi>
            </span>
          )}
        </h1>
        {selectMode ? (
          <span className="text-[13px] font-semibold text-[var(--accent)]">
            {AR.select.selectedCount(selectedIds.size)}
          </span>
        ) : (
          <>
            <button
              type="button"
              onClick={onOpenResolutionQueue}
              aria-label="طلبات اعتماد الحلّ"
              title="طلبات اعتماد الحلّ"
              className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-muted)]"
            >
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onNewChat}
              disabled={!canStart}
              aria-label={AR.mobile.list.newChat}
              title={canStart ? AR.mobile.list.newChat : AR.newChat.noPermission}
              className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--accent)] disabled:opacity-40"
            >
              <Plus className="h-6 w-6" aria-hidden="true" />
            </button>
            <Link href="/profile" aria-label={AR.mobile.more.profile} className="shrink-0 rounded-full">
              <Avatar name={user?.full_name || ''} seed={user?.id || ''} size={36} src={user?.avatar_url} />
            </Link>
          </>
        )}
      </div>

      {/* الصناديق (عند تعددها) */}
      {inboxesList.length > 1 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 pt-2 scrollbar-none" dir="rtl">
          {isManager && (
            <button
              type="button"
              onClick={() => setSelectedInboxId('all')}
              className={`min-h-[36px] shrink-0 rounded-full border px-3 text-[13px] font-medium ${
                selectedInboxId === 'all'
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
              }`}
            >
              كل الصناديق
            </button>
          )}
          {inboxesList.map((ib) => (
            <button
              key={ib.id}
              type="button"
              onClick={() => setSelectedInboxId(ib.id)}
              className={`min-h-[36px] shrink-0 rounded-full border px-3 text-[13px] font-medium ${
                selectedInboxId === ib.id
                  ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--accent)]'
                  : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
              }`}
            >
              {ib.name_ar}
            </button>
          ))}
        </div>
      )}

      {/* البحث */}
      <div className="shrink-0 px-3 pt-2">
        <label className="flex h-11 items-center gap-2 rounded-xl bg-[var(--card-surface)] px-3">
          <Search className="h-5 w-5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={AR.mobile.list.searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-[14.5px] text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]"
            type="search"
          />
        </label>
      </div>

      {/* تبويبات التصفية: تمرير أفقي + أزرار تنقّل تصل لكل تبويب */}
      <div className="flex shrink-0 items-center gap-1 px-2 pt-2">
        <div
          ref={tabsRef}
          className="flex flex-1 items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none"
          dir="rtl"
        >
          {TABS.map((tab) => {
            const selected = filterTab === tab.key;
            const count = tab.countKey ? counts[tab.countKey] : undefined;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterTab(tab.key)}
                aria-pressed={selected}
                className={`flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium ${
                  selected
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                    : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {tab.key === 'rescue' && <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />}
                {tab.label}
                {typeof count === 'number' && count > 0 && (
                  <span className={`text-[11px] tabular-nums ${selected ? 'text-white/85' : 'text-[var(--text-muted)]'}`}>
                    <bdi>{count}</bdi>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex shrink-0 items-center pb-1">
          <button type="button" aria-label="تبويبات سابقة" onClick={() => scrollTabs(1)} className="flex h-9 w-8 items-center justify-center text-[var(--text-muted)]">
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button type="button" aria-label="تبويبات لاحقة" onClick={() => scrollTabs(-1)} className="flex h-9 w-8 items-center justify-center text-[var(--text-muted)]">
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* الخطوط (عند تعددها) */}
      {instances.length > 1 && (
        <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 pb-1 scrollbar-none" dir="rtl">
          <button
            type="button"
            onClick={() => setLineFilter('all')}
            className={`min-h-[32px] shrink-0 rounded-full px-2.5 text-[12px] font-medium ${
              lineFilter === 'all' ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : 'text-[var(--text-muted)]'
            }`}
          >
            كل الخطوط
            {counts.all > 0 && (
              <span className="ms-1 tabular-nums"><bdi>{counts.all}</bdi></span>
            )}
          </button>
          {instances.map((inst) => (
            <button
              key={inst.name}
              type="button"
              onClick={() => setLineFilter(inst.name)}
              className={`min-h-[32px] shrink-0 rounded-full px-2.5 text-[12px] font-medium ${
                lineFilter === inst.name ? 'bg-[var(--accent)]/15 text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {getLineDisplayTitle(inst.name)}
              {typeof lineCounts?.[inst.name] === 'number' && (
                <span className="ms-1 tabular-nums"><bdi>{lineCounts[inst.name]}</bdi></span>
              )}
            </button>
          ))}
        </div>
      )}

      {/* جسم القائمة */}
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        onScroll={(e) => {
          const t = e.currentTarget;
          if (t.scrollHeight - t.scrollTop - t.clientHeight < 300) {
            setVisibleCount((n) => (n < ordered.length ? n + PAGE_SIZE : n));
          }
        }}
      >
        {loadingChats && conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--accent)]" />
            <span className="text-[13px] text-[var(--text-muted)]">{AR.mobile.list.loading}</span>
          </div>
        ) : chatsLoadError && conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
            <CloudOff className="h-8 w-8 text-[var(--bad)]/80" />
            <span className="text-[15px] font-bold text-[var(--text-main)]">{AR.list.loadError}</span>
            <span className="max-w-[240px] text-xs text-[var(--text-muted)]">{AR.list.loadErrorHint}</span>
            <button
              type="button"
              onClick={() => fetchChats()}
              className="mt-1 flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] px-4 text-sm font-semibold text-[var(--text-main)]"
            >
              {AR.common.retry}
            </button>
          </div>
        ) : isStaffWithoutInboxes ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
            <ShieldAlert className="h-8 w-8 text-[var(--warn)]" />
            <span className="text-[15px] font-bold text-[var(--text-main)]">لا يوجد صندوق مخصص لحسابك</span>
            <span className="max-w-[240px] text-xs text-[var(--text-muted)]">
              لم يتم إسناد أي صندوق محادثات لحسابك بعد. يرجى مراجعة إدارة النظام لربطك بالصندوق المطلوب.
            </span>
          </div>
        ) : ordered.length === 0 ? (
          <div className="p-10 text-center text-[13.5px] text-[var(--text-muted)]">
            {filterTab === 'archived'
              ? AR.select.archivedEmpty
              : searchQuery
                ? AR.mobile.list.emptySearch
                : AR.mobile.list.empty}
          </div>
        ) : (
          <>
            {visiblePinned.length > 0 && (
              <>
                <div className="flex items-center gap-1.5 px-4 pb-1 pt-3 text-[12px] font-semibold text-[var(--text-muted)]">
                  <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{`${AR.list.pinned} · ${pinned.length} من 10`}</span>
                </div>
                {visiblePinned.map(renderRow)}
              </>
            )}
            {visibleRest.map(renderRow)}
            {ordered.length > visibleCount && (
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                className="m-3 flex min-h-[44px] w-[calc(100%-24px)] items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[13px] font-semibold text-[var(--text-main)]"
              >
                عرض المزيد من المحادثات (المتبقي: <bdi dir="ltr">{ordered.length - visibleCount}</bdi>)
              </button>
            )}
          </>
        )}
      </div>

      {/* ورقة إجراءات الصف (الضغط المطوّل) */}
      <MobileSheet
        open={!!sheetItem}
        onClose={() => setSheetItem(null)}
        title={AR.mobile.list.actionsTitle}
        ariaLabel={AR.mobile.list.actionsTitle}
      >
        {sheetItem && (
          <div className="flex flex-col px-2 pb-4" dir="rtl">
            <div className="px-3 pb-2 text-[14px] font-semibold text-[var(--text-main)]">
              {sheetItem.title}
            </div>
            <SheetAction
              icon={sheetItem.is_pinned ? PinOff : Pin}
              label={sheetItem.is_pinned ? AR.mobile.list.unpin : AR.mobile.list.pin}
              onClick={() => { onRowAction(sheetItem, sheetItem.is_pinned ? 'unpin' : 'pin'); setSheetItem(null); }}
            />
            <SheetAction
              icon={sheetItem.is_archived ? ArchiveRestore : Archive}
              label={sheetItem.is_archived ? AR.mobile.list.unarchive : AR.mobile.list.archive}
              onClick={() => { onRowAction(sheetItem, sheetItem.is_archived ? 'unarchive' : 'archive'); setSheetItem(null); }}
            />
            {sheetItem.is_muted ? (
              <SheetAction
                icon={Bell}
                label={AR.mobile.list.unmute}
                onClick={() => { onRowAction(sheetItem, 'unmute'); setSheetItem(null); }}
              />
            ) : (
              <>
                <SheetAction icon={BellOff} label={`${AR.mobile.list.mute} · 8 ساعات`} onClick={() => { onRowAction(sheetItem, 'mute-8h'); setSheetItem(null); }} />
                <SheetAction icon={BellOff} label={`${AR.mobile.list.mute} · أسبوع`} onClick={() => { onRowAction(sheetItem, 'mute-week'); setSheetItem(null); }} />
                <SheetAction icon={BellOff} label={`${AR.mobile.list.mute} · دائماً`} onClick={() => { onRowAction(sheetItem, 'mute-always'); setSheetItem(null); }} />
              </>
            )}
            <SheetAction
              icon={sheetItem.unread_count > 0 ? MailOpen : Mail}
              label={sheetItem.unread_count > 0 ? AR.mobile.list.markRead : AR.mobile.list.markUnread}
              onClick={() => { onRowAction(sheetItem, sheetItem.unread_count > 0 ? 'mark-read' : 'mark-unread'); setSheetItem(null); }}
            />
            <SheetAction
              icon={CheckSquare}
              label={AR.mobile.list.selectMultiple}
              onClick={() => { onEnterSelectMode(sheetItem.id); setSheetItem(null); }}
            />
            {data.isSuperAdmin && (
              <SheetAction
                icon={Trash2}
                label={AR.mobile.list.trash}
                danger
                onClick={() => { onRowAction(sheetItem, 'trash'); setSheetItem(null); }}
              />
            )}
          </div>
        )}
      </MobileSheet>
    </div>
  );
}

function SheetAction({
  icon: Icon, label, onClick, danger,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-[52px] items-center gap-3 rounded-xl px-3 text-[15px] font-medium ${
        danger ? 'text-[var(--bad)]' : 'text-[var(--text-main)]'
      }`}
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      {label}
    </button>
  );
}

/* ─── صف المحادثة: 72px، سحب جانبي يكشف التثبيت/الأرشفة، ضغط مطوّل للورقة ─── */
function MobileConversationRow({
  conv, lineBadgeColor, selectMode, isChecked, onOpen, onToggleSelect, onLongPress, onSwipeAction,
}: {
  conv: ConversationItem;
  lineBadgeColor?: string;
  selectMode: boolean;
  isChecked: boolean;
  onOpen: () => void;
  onToggleSelect: () => void;
  onLongPress: () => void;
  onSwipeAction: (a: 'pin' | 'archive') => void;
}) {
  const unread = conv.unread_count > 0;
  const [swipeX, setSwipeX] = useState(0);
  const [swiping, setSwiping] = useState(false);
  const startRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const movedRef = useRef(false);

  const proxySrc = conv.chat_jid
    ? `/api/avatars/${encodeURIComponent(conv.chat_jid)}?instance=${encodeURIComponent(conv.line_id || 'Master')}`
    : undefined;
  const avatarSrc = conv.avatar_url || proxySrc;

  const kind = conv.last_message_kind;
  const KindIcon = kind ? KIND_ICON[kind] : undefined;
  let preview = conv.last_message_text || '';
  const emoji = kind ? KIND_EMOJI[kind] : undefined;
  if (emoji && preview.startsWith(emoji)) preview = preview.slice(emoji.length).trimStart();

  const showSla = !conv.is_group && conv.last_message_from_me !== true;
  const actionsOpen = swipeX <= -64;

  const clearTimers = () => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (selectMode) return;
    startRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    movedRef.current = false;
    longPressTimer.current = setTimeout(() => {
      if (!movedRef.current) onLongPress();
    }, 550);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = startRef.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      movedRef.current = true;
      clearTimers();
    }
    // في RTL: السحب نحو اليسار (dx سالب) يكشف إجراءات الحافة البعيدة
    if (Math.abs(dx) > Math.abs(dy) && dx < 0) {
      setSwiping(true);
      setSwipeX(Math.max(-120, dx));
    }
  };
  const endPointer = () => {
    clearTimers();
    if (swiping) {
      setSwipeX(actionsOpen ? -112 : 0);
      setSwiping(false);
    }
    startRef.current = null;
  };
  const handleClick = () => {
    if (actionsOpen) {
      setSwipeX(0);
      return;
    }
    onOpen();
  };

  return (
    <div className="relative overflow-hidden border-b border-[var(--border-subtle)]" dir="rtl">
      {/* إجراءات السحب المكشوفة */}
      <div className="absolute inset-y-0 left-0 flex w-[112px]" aria-hidden={!actionsOpen}>
        <button
          type="button"
          tabIndex={actionsOpen ? 0 : -1}
          onClick={() => { setSwipeX(0); onSwipeAction('pin'); }}
          className="flex w-14 flex-col items-center justify-center gap-1 bg-[var(--accent)] text-[11px] font-semibold text-white"
        >
          {conv.is_pinned ? <PinOff className="h-5 w-5" /> : <Pin className="h-5 w-5" />}
          {conv.is_pinned ? 'إلغاء' : 'تثبيت'}
        </button>
        <button
          type="button"
          tabIndex={actionsOpen ? 0 : -1}
          onClick={() => { setSwipeX(0); onSwipeAction('archive'); }}
          className="flex w-14 flex-col items-center justify-center gap-1 bg-[var(--warn)] text-[11px] font-semibold text-white"
        >
          {conv.is_archived ? <ArchiveRestore className="h-5 w-5" /> : <Archive className="h-5 w-5" />}
          {conv.is_archived ? 'إخراج' : 'أرشفة'}
        </button>
      </div>

      <div
        role="button"
        tabIndex={0}
        aria-label={conv.title}
        aria-pressed={selectMode ? isChecked : undefined}
        onClick={handleClick}
        onKeyDown={(e) => { if (e.key === 'Enter') handleClick(); }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onPointerLeave={endPointer}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative flex h-[72px] w-full touch-pan-y items-center gap-3 bg-[var(--card-bg)] px-3 text-right ${
          selectMode && isChecked ? 'bg-[var(--accent)]/10' : ''
        }`}
        style={{
          transform: swipeX ? `translateX(${swipeX}px)` : undefined,
          transition: swiping ? 'none' : 'transform 200ms ease',
        }}
      >
        {selectMode && (
          <span
            aria-hidden="true"
            className={`flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-full border-2 ${
              isChecked
                ? 'border-[var(--accent)] bg-[var(--accent)] text-white'
                : 'border-[var(--text-muted)] bg-transparent'
            }`}
          >
            {isChecked && <Check className="h-4 w-4" strokeWidth={3.5} />}
          </span>
        )}

        <span className="relative shrink-0" title={conv.line_title}>
          {unread && !conv.is_group ? (
            <span className="avatar-ring inline-flex shrink-0 rounded-full p-[2px]">
              <Avatar
                name={conv.title}
                seed={conv.chat_jid}
                size={48}
                src={avatarSrc}
                fallbackSrc={conv.avatar_url ? proxySrc : undefined}
                presenceColor={lineBadgeColor}
              />
            </span>
          ) : (
            <Avatar
              name={conv.title}
              seed={conv.chat_jid}
              size={48}
              src={avatarSrc}
              fallbackSrc={conv.avatar_url ? proxySrc : undefined}
              presenceColor={lineBadgeColor}
            />
          )}
        </span>

        <span className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          <span className="flex w-full min-w-0 items-center gap-1.5">
            <span className="min-w-0 truncate text-[15px] font-semibold text-[var(--text-main)]">
              {conv.title}
            </span>
            <span className="flex-1" />
            <span className={`shrink-0 text-[12px] ${unread ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}>
              <bdi>{conv.last_message_at}</bdi>
            </span>
          </span>
          <span className="flex w-full min-w-0 items-center gap-1.5">
            {conv.last_message_from_me && (
              <CheckCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-label="آخر رسالة صادرة منا" />
            )}
            {KindIcon && <KindIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}
            {conv.is_locked && (
              <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--bad)]" aria-label="محادثة مقفلة بقفلك" />
            )}
            <span className={`min-w-0 flex-1 truncate text-[13.5px] leading-snug ${unread ? 'font-semibold text-[var(--accent)]' : 'text-[var(--text-secondary)]'}`}>
              {preview}
            </span>
            {showSla && (
              <span className="flex w-16 shrink-0 items-center justify-end">
                <SlaTimer since={conv.last_customer_message_timestamp} status={conv.status} isGroup={false} />
              </span>
            )}
            {conv.is_muted && (
              <BellOff className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" role="img" aria-label={AR.select.mutedBadge} />
            )}
            {unread && (
              <span
                className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]"
                role="img"
                aria-label={`رسائل غير مقروءة: ${conv.unread_count}`}
              />
            )}
          </span>
        </span>
      </div>
    </div>
  );
}
