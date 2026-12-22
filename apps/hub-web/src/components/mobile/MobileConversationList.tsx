'use client';

/**
 * قائمة محادثات الجوال — إعادة بناء حرفية على التصميم المعتمد
 * (معاينة التصميم W-01/W-01.1/W-01.2 + FOUNDATIONS §5):
 *  - ترويسة الهوية: شعار الشركة داخل Squircle بحلقة غوغل الدوّارة
 *    (46px)، عنوان المنصّة 16.5/700 وتحته «الشركة · اسم المستخدم»،
 *    وصورة المستخدم 42px تفتح «ملفي». زر محادثة جديدة = زر عائم
 *    سفلي (منطقة الإبهام §7) ببوابة chat.start.
 *  - بحث: حقل 42px بنصف قطر 14 وحدّ كامل.
 *  - الفلاتر: شرائح التصميم الستّ (الكل بعدّاده، المسندة لي، غير
 *    مسندة، غير المقروءة، المثبتة، المجموعات) بتمرير أفقي أصلي،
 *    وزر «⋯» يفتح قائمة صلبة بكل فلاتر الإنتاج الباقية + قسم الخط.
 *    «المثبتة» مرشّح محلي فوق بيانات تبويب «الكل» — لا مسار بيانات
 *    موازٍ: العدّادات والصفوف من useConversationList نفسه دائماً.
 *  - صفوف 72px: صورة 48 (حلقة غوغل لغير المقروء الفردي فقط، بلا
 *    نقطة حضور الخط إطلاقاً)، اسم 14.5/600، وقت 11px عند الحافة
 *    (غير المقروء: أكسنت عريض)، معاينة 12.5px بنصّ عاديّ مُجرَّد من
 *    علامات تنسيق واتساب (whatsappPlainText — قواعد المحلّل المحافظ
 *    نفسها) أو «مسودة:» بلون التحذير عند وجود مسودة، نقطة عدم قراءة
 *    9px أكسنت في نهاية سطر المعاينة. لا شريحة SLA في الصفوف
 *    (موطنها ورقة التفاصيل كما في التصميم).
 *  - سحب جانبي: تثبيت/كتم (W-01.2) بعرض 96px؛ والضغط المطوّل يفتح
 *    ورقة الإجراءات الصلبة (نفس عمليات WP9 على هدف واحد).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Search, Plus, Pin, PinOff, Archive, ArchiveRestore,
  BellOff, Bell, MailOpen, Mail, CheckSquare, Trash2, Check, Loader2, CloudOff,
  ShieldAlert, Crosshair, Mic, Image as ImageIcon, FileText, Video, Sticker,
  BarChart3, CheckCheck, ClipboardList, Lock, MoreHorizontal, Send, UsersRound,
  ChevronLeft, ChevronRight,
} from 'lucide-react';
import { groupTagsByCategory, filterTagsByScope } from '../../lib/tags/grouping';
import { inboxLineFilterOptions } from '../../lib/inbox/filterMenu';
import type { ConversationItem } from '../../types';
import { AR } from '../../lib/i18n/ar';
import { Avatar, TripYouLoader } from '../ui';
import { fetchCompany, type CompanyRow } from '../../lib/hubDb';
import { stripWhatsAppFormatting } from '../../lib/inbox/whatsappPlainText';
import type { ConversationFilterTab } from '../../lib/inbox/conversationList';
import type { MobileInboxData } from './useMobileInboxData';
import { MobileSheet } from './MobileSheet';
import { useWheelScrollX } from '../../lib/pwa/useWheelScrollX';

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
  /** مطابقة واتساب (بنود 5 و9): القوائم المخصصة + قراءة الكل +
   *  مجموعة جديدة من مستوى القائمة — اختيارية */
  parity?: {
    lists: { id: string; name: string; item_count: number; items: string[] }[];
    activeListId: string | null;
    onSelectList: (id: string | null) => void;
    onReadAll: () => void;
    onNewGroup: () => void;
    canManageGroups: boolean;
  };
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

type ChipKey = ConversationFilterTab | 'pinned';

/** شرائح التصميم الستّ بالترتيب الحرفي (العدّاد على «الكل» فقط) */
const PRIMARY_CHIPS: { key: ChipKey; label: string }[] = [
  { key: 'all', label: 'الكل' },
  { key: 'mine', label: 'المسندة لي' },
  { key: 'unassigned', label: 'غير مسندة' },
  { key: 'unread', label: 'غير المقروءة' },
  { key: 'pinned', label: 'المثبتة' },
  { key: 'groups', label: 'المجموعات' },
];

/** قائمة «⋯»: فلاتر التصميم الستّ ثم بقية فلاتر الإنتاج */
const MENU_FILTERS: { key: ChipKey; label: string; countKey?: keyof MobileInboxData['counts'] }[] = [
  { key: 'all', label: 'الكل', countKey: 'all' },
  { key: 'mine', label: 'المسندة لي' },
  { key: 'unassigned', label: 'غير مسندة', countKey: 'unassigned' },
  { key: 'unread', label: 'غير المقروءة', countKey: 'unread' },
  { key: 'pinned', label: 'المثبتة' },
  { key: 'groups', label: 'المجموعات', countKey: 'groups' },
  { key: 'direct', label: 'العملاء', countKey: 'direct' },
  { key: 'escalated', label: 'المصعدة', countKey: 'escalated' },
  { key: 'rescue', label: 'رادار الاقتناص السريع' },
  { key: 'archived', label: AR.select.archivedTab, countKey: 'archived' }, { key: 'channels', label: 'القنوات والمجتمعات', countKey: 'channels' },
];

const PAGE_SIZE = 10;

/* هوية الشركة — نفس مصدر إعدادات «عام» وسطح المكتب (fetchCompany)،
   تُجلب مرة واحدة لكل جلسة صفحة وتُخزَّن في الذاكرة. */
let companyPromise: Promise<CompanyRow | null> | null = null;
function loadCompanyOnce(): Promise<CompanyRow | null> {
  if (!companyPromise) {
    companyPromise = fetchCompany().catch(() => null);
  }
  return companyPromise;
}

export function MobileConversationList({
  data, onOpen, onNewChat, onOpenResolutionQueue, selectMode, selectedIds, onToggleSelect, onEnterSelectMode, onRowAction,
  parity,
}: MobileConversationListProps) {
  const {
    user, conversations, loadingChats, chatsLoadError, fetchChats, isStaffWithoutInboxes,
    searchQuery, setSearchQuery, filterTab, setFilterTab, filteredConversations, counts,
    inboxesList, selectedInboxId, setSelectedInboxId, isManager, isSuperAdmin,
    instances, lineFilter, setLineFilter, lineCounts, getLineDisplayTitle, can, getDraft,
    tagFilter, setTagFilter, dbTags, tagCategories,
  } = data;

  // WP12 (ب-8): تمرير صفوف الرقائق بعجلة الفأرة (تابلت بفأرة/سطح مكتب ضيق)
  const inboxRowRef = useWheelScrollX<HTMLDivElement>();
  const chipRowRef = useWheelScrollX<HTMLDivElement>();
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [sheetItem, setSheetItem] = useState<ConversationItem | null>(null);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // بند 4 (2026-12-01): قائمة فرعية لتصنيفات الوسوم داخل قائمة «…»
  const [tagCatOpen, setTagCatOpen] = useState<string | null>(null);
  useEffect(() => { if (!menuOpen) setTagCatOpen(null); }, [menuOpen]);
  const tagGroups = useMemo(
    () => groupTagsByCategory(filterTagsByScope(dbTags as any[], 'conversation') as any, tagCategories || []),
    [dbTags, tagCategories]
  );
  // «الخطوط»: خطوط الصندوق/الصناديق المحددة حالياً فقط — عدسة فلترة
  const lineOptions = useMemo(
    () => inboxLineFilterOptions(inboxesList, selectedInboxId, instances, isSuperAdmin),
    [inboxesList, selectedInboxId, instances, isSuperAdmin]
  );
  const [company, setCompany] = useState<CompanyRow | null>(null);

  useEffect(() => {
    let alive = true;
    loadCompanyOnce().then((c) => { if (alive) setCompany(c); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filterTab, lineFilter, searchQuery, selectedInboxId, pinnedOnly]);

  const activeChip: ChipKey = pinnedOnly ? 'pinned' : filterTab;

  const selectChip = (key: ChipKey) => {
    if (key === 'pinned') {
      setFilterTab('all');
      setPinnedOnly(true);
    } else {
      setPinnedOnly(false);
      setFilterTab(key);
    }
    setMenuOpen(false);
  };

  const pinned = useMemo(
    () => filteredConversations.filter((c) => c.is_pinned),
    [filteredConversations]
  );
  const rest = useMemo(
    () => filteredConversations.filter((c) => !c.is_pinned),
    [filteredConversations]
  );
  const ordered = useMemo(() => {
    const base = pinnedOnly
      ? pinned
      : filterTab !== 'archived' && pinned.length > 0
        ? [...pinned, ...rest]
        : filteredConversations;
    // بند 5: تصفية القائمة المخصصة النشطة (بهوية المحادثة)
    const activeList = parity?.lists.find((l) => l.id === parity.activeListId);
    if (!activeList) return base;
    const member = new Set(activeList.items);
    return base.filter((c) => member.has(c.chat_jid));
  }, [pinnedOnly, pinned, rest, filterTab, filteredConversations, parity]);
  const visible = ordered.slice(0, visibleCount);

  const canStart = can('chat.start');
  const platformTitle = company?.platform_title || 'TripYOU - ChatHUB';
  const subtitle = [company?.company_name, user?.full_name].filter(Boolean).join(' · ');

  const renderRow = (conv: ConversationItem) => (
    <MobileConversationRow
      key={conv.id}
      conv={conv}
      draft={getDraft(conv.chat_jid)}
      selectMode={selectMode}
      isChecked={selectedIds.has(conv.id)}
      onOpen={() => (selectMode ? onToggleSelect(conv.id) : onOpen(conv))}
      onToggleSelect={() => onToggleSelect(conv.id)}
      onLongPress={() => setSheetItem(conv)}
      onSwipeAction={(a) => onRowAction(conv, a)}
      canTrash={can('inbox.delete')}
    />
  );

  return (
    <div className="relative flex h-full flex-col" dir="rtl">
      {/* ترويسة الهوية — تصميم W-01 حرفياً */}
      <div className="flex shrink-0 items-center gap-2.5 px-3.5 pb-2 pt-2.5">
        <span className="avatar-ring grid h-[46px] w-[46px] shrink-0 place-items-center rounded-[30%]" aria-hidden="true">
          <span className="grid h-10 w-10 place-items-center overflow-hidden rounded-[28%] bg-[var(--accent)] text-white">
            {company?.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={company.logo_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <Send className="h-[21px] w-[21px]" aria-hidden="true" />
            )}
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[16.5px] font-bold leading-tight text-[var(--text-main)]">
            {selectMode ? AR.select.selectedCount(selectedIds.size) : platformTitle}
          </div>
          {!selectMode && subtitle && (
            <div className="truncate text-[11.5px] leading-snug text-[var(--text-secondary)]">
              {subtitle}
            </div>
          )}
        </div>
        {!selectMode && (
          <>
            <button
              type="button"
              onClick={onOpenResolutionQueue}
              aria-label="طلبات اعتماد الحلّ"
              title="طلبات اعتماد الحلّ"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)]"
            >
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </button>
            <Link href="/profile" aria-label={AR.mobile.more.profile} className="shrink-0 rounded-full">
              <Avatar name={user?.full_name || ''} seed={user?.id || ''} size={42} src={user?.avatar_url} />
            </Link>
          </>
        )}
      </div>

      {/* الصناديق (عند تعددها) — بلغة شرائح التصميم نفسها */}
      {inboxesList.length > 1 && (
        <div ref={inboxRowRef} className="flex shrink-0 items-center gap-1.5 overflow-x-auto px-3.5 pb-2 scrollbar-none" dir="rtl">
          {isManager && (
            <button
              type="button"
              onClick={() => setSelectedInboxId('all')}
              className={`min-h-[38px] shrink-0 rounded-full border px-3 text-[12.5px] font-semibold ${
                selectedInboxId === 'all'
                  ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'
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
              className={`min-h-[38px] shrink-0 rounded-full border px-3 text-[12.5px] font-semibold ${
                selectedInboxId === ib.id
                  ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                  : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {ib.name_ar}
            </button>
          ))}
        </div>
      )}

      {/* البحث — حقل التصميم 42px / نصف قطر 14 / حدّ كامل */}
      <div className="shrink-0 px-3.5 pb-2 pt-0.5">
        <label className="flex h-[42px] items-center gap-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3">
          <Search className="h-[17px] w-[17px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={AR.mobile.list.searchPlaceholder}
            aria-label={AR.mobile.list.searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-[14.5px] text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]"
            type="search"
          />
        </label>
      </div>

      {/* الفلاتر: شرائح التصميم + زر «⋯» بقائمة صلبة */}
      <div className="relative flex shrink-0 items-center gap-1.5 px-3.5 pb-2.5">
        <div ref={chipRowRef} className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none" dir="rtl" role="tablist" aria-label="فلاتر المحادثات">
          {PRIMARY_CHIPS.map((chip) => {
            const selected = activeChip === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => selectChip(chip.key)}
                className={`flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-[12.5px] font-semibold ${
                  selected
                    ? 'border-[var(--accent-d)] bg-[var(--accent-d)] text-white'
                    : 'border-[var(--border-subtle)] bg-[var(--card-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {chip.label}
                {chip.key === 'all' && counts.all > 0 && (
                  <span className="font-medium tabular-nums opacity-75">
                    <bdi>{counts.all}</bdi>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="المزيد من الفلاتر"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          className="relative grid h-[38px] w-[38px] shrink-0 place-items-center rounded-full border border-[var(--border-subtle)] bg-[var(--card-bg)] text-[var(--text-secondary)]"
        >
          <MoreHorizontal className="h-[18px] w-[18px]" aria-hidden="true" />
          {(tagFilter || lineFilter !== 'all') && (
            <span className="absolute end-1 top-1 h-2 w-2 rounded-full bg-[var(--accent)]" aria-hidden="true" />
          )}
        </button>

        {menuOpen && (
          <>
            <button
              type="button"
              aria-hidden="true"
              tabIndex={-1}
              className="fixed inset-0 z-20 cursor-default"
              onClick={() => setMenuOpen(false)}
            />
            <div
              role="menu"
              aria-label="المزيد من الفلاتر"
              className="absolute end-3.5 top-[46px] z-30 max-h-[calc(100dvh-var(--bottom-inset)-190px)] min-w-[168px] overflow-y-auto overscroll-contain rounded-[14px] border border-[var(--border-subtle)] bg-[var(--card-bg)] p-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.35)]"
            >
              {MENU_FILTERS.map((f) => {
                const selected = activeChip === f.key;
                const count = f.countKey ? counts[f.countKey] : undefined;
                return (
                  <button
                    key={f.key}
                    type="button"
                    role="menuitem"
                    onClick={() => selectChip(f.key)}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[9px] px-2.5 text-[13px] ${
                      selected ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-main)]'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      {f.key === 'rescue' && <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />}
                      {f.label}
                    </span>
                    {typeof count === 'number' && count > 0 && (
                      <span className="tabular-nums text-[var(--text-muted)]">
                        <bdi>{count}</bdi>
                      </span>
                    )}
                  </button>
                );
              })}
              {dbTags.length > 0 && (
                <>
                  <div className="mx-2 my-1.5 border-t border-[var(--border-subtle)]" aria-hidden="true" />
                  <div className="px-2.5 pb-1 pt-0.5 text-[11px] font-bold text-[var(--text-muted)]">الوسوم</div>
                  {tagCatOpen === null ? (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => { setTagFilter(''); setMenuOpen(false); }}
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[9px] px-2.5 text-[13px] ${
                          !tagFilter ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-main)]'
                        }`}
                      >
                        <span>كل الوسوم</span>
                      </button>
                      {tagGroups.map((g) => (
                        <button
                          key={g.category.key}
                          type="button"
                          role="menuitem"
                          aria-haspopup="menu"
                          onClick={() => setTagCatOpen(g.category.key)}
                          className="flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[9px] px-2.5 text-[13px] text-[var(--text-main)]"
                        >
                          <span className="flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: g.category.color || 'var(--text-muted)' }}
                              aria-hidden="true"
                            />
                            {g.category.name_ar}
                          </span>
                          <span className="flex items-center gap-1 text-[var(--text-muted)]">
                            <bdi className="tabular-nums">{g.tags.length}</bdi>
                            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        </button>
                      ))}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => setTagCatOpen(null)}
                        className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] font-bold text-[var(--accent)]"
                      >
                        <span className="flex items-center gap-1.5">
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                          كل التصنيفات
                        </span>
                      </button>
                      {(tagGroups.find((g) => g.category.key === tagCatOpen)?.tags || []).map((t: any) => (
                        <button
                          key={t.id}
                          type="button"
                          role="menuitem"
                          onClick={() => { setTagFilter(t.name); setMenuOpen(false); }}
                          className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[9px] px-2.5 text-[13px] ${
                            tagFilter === t.name ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-main)]'
                          }`}
                        >
                          <span className="flex items-center gap-1.5">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: t.hex_color || 'var(--text-muted)' }}
                              aria-hidden="true"
                            />
                            {t.name}
                          </span>
                          {typeof t.count === 'number' && t.count > 0 && (
                            <span className="tabular-nums text-[var(--text-muted)]"><bdi>{t.count}</bdi></span>
                          )}
                        </button>
                      ))}
                    </>
                  )}
                </>
              )}
              {lineOptions.length > 0 && (
                <>
                  <div className="mx-2 my-1.5 border-t border-[var(--border-subtle)]" aria-hidden="true" />
                  <div className="px-2.5 pb-1 pt-0.5 text-[11px] font-bold text-[var(--text-muted)]">الخطوط</div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setLineFilter('all'); setMenuOpen(false); }}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[9px] px-2.5 text-[13px] ${
                      lineFilter === 'all' ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-main)]'
                    }`}
                  >
                    <span>كل الخطوط</span>
                    {counts.all > 0 && (
                      <span className="tabular-nums text-[var(--text-muted)]"><bdi>{counts.all}</bdi></span>
                    )}
                  </button>
                  {lineOptions.map((opt) => (
                    <button
                      key={opt.name}
                      type="button"
                      role="menuitem"
                      onClick={() => { setLineFilter(opt.name); setMenuOpen(false); }}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[9px] px-2.5 text-[13px] ${
                        lineFilter === opt.name ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-main)]'
                      }`}
                    >
                      <span>{getLineDisplayTitle(opt.name)}</span>
                      {typeof lineCounts?.[opt.name] === 'number' && (
                        <span className="tabular-nums text-[var(--text-muted)]"><bdi>{lineCounts[opt.name]}</bdi></span>
                      )}
                    </button>
                  ))}
                </>
              )}
              {parity && (
                <>
                  <div className="mx-2 my-1.5 border-t border-[var(--border-subtle)]" aria-hidden="true" />
                  <div className="px-2.5 pb-1 pt-0.5 text-[11px] font-bold text-[var(--text-muted)]">القوائم المخصصة</div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { parity.onSelectList(null); setMenuOpen(false); }}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[9px] px-2.5 text-[13px] ${
                      !parity.activeListId ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-main)]'
                    }`}
                  >
                    <span>كل المحادثات</span>
                  </button>
                  {parity.lists.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      role="menuitem"
                      onClick={() => { parity.onSelectList(l.id); setMenuOpen(false); }}
                      className={`flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-[9px] px-2.5 text-[13px] ${
                        parity.activeListId === l.id ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-main)]'
                      }`}
                    >
                      <span>{l.name}</span>
                      <span className="tabular-nums text-[var(--text-muted)]"><bdi>{l.item_count}</bdi></span>
                    </button>
                  ))}
                  <div className="mx-2 my-1.5 border-t border-[var(--border-subtle)]" aria-hidden="true" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); parity.onReadAll(); }}
                    className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] text-[var(--text-main)]"
                  >
                    <CheckCheck className="h-4 w-4" aria-hidden="true" />
                    <span>قراءة الكل</span>
                  </button>
                  {parity.canManageGroups && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => { setMenuOpen(false); parity.onNewGroup(); }}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] text-[var(--text-main)]"
                    >
                      <UsersRound className="h-4 w-4" aria-hidden="true" />
                      <span>مجموعة جديدة</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* جسم القائمة */}
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(var(--bottom-inset)+24px)]"
        onScroll={(e) => {
          const t = e.currentTarget;
          if (t.scrollHeight - t.scrollTop - t.clientHeight < 300) {
            setVisibleCount((n) => (n < ordered.length ? n + PAGE_SIZE : n));
          }
        }}
      >
        {loadingChats && conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 p-10 text-center">
            <TripYouLoader variant="compact" />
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
            {pinnedOnly
              ? 'لا توجد محادثات مثبتة'
              : filterTab === 'archived'
                ? AR.select.archivedEmpty
                : searchQuery
                  ? AR.mobile.list.emptySearch
                  : AR.mobile.list.empty}
          </div>
        ) : (
          <>
            {visible.map(renderRow)}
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

      {/* زر «محادثة جديدة» العائم — منطقة الإبهام (FOUNDATIONS §7) */}
      {!selectMode && (
        <button
          type="button"
          onClick={onNewChat}
          disabled={!canStart}
          aria-label={AR.mobile.list.newChat}
          title={canStart ? AR.mobile.list.newChat : AR.newChat.noPermission}
          className="absolute bottom-4 end-4 z-20 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-white shadow-[0_10px_24px_rgba(0,0,0,0.35)] disabled:opacity-40"
        >
          <Plus className="h-6 w-6" aria-hidden="true" />
        </button>
      )}

      {/* ورقة إجراءات الصف (الضغط المطوّل) — صلبة عبر MobileSheet */}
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
            {can('inbox.delete') && (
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

/* ─── صف المحادثة 72px (الحجم الحي المعتمد — تصحيح المالك 19:24: لا تكبير): سحب لليسار يكشف تثبيت/حذف (بصلاحية الحذف) على الجانب الأيمن المكشوف، وسحب لليمين يكشف الأرشفة على الأيسر (قاعدة المالك 20:08)، ضغط مطوّل للورقة ─── */
function MobileConversationRow({
  conv, draft, selectMode, isChecked, onOpen, onToggleSelect, onLongPress, onSwipeAction, canTrash,
}: {
  conv: ConversationItem;
  draft: string;
  selectMode: boolean;
  isChecked: boolean;
  onOpen: () => void;
  onToggleSelect: () => void;
  onLongPress: () => void;
  onSwipeAction: (a: MobileRowAction) => void;
  canTrash?: boolean;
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
  preview = stripWhatsAppFormatting(preview);
  const draftText = draft ? stripWhatsAppFormatting(draft) : '';

  // منطقتا السحب: لليسار (dx سالب) تثبيت+حذف للمدير العام بعرض 128px
  // (ولغيره تثبيت+كتم 96px)، ولليمين (dx موجب) أرشفة بعرض 64px — قول
  // المالك 2026-12-01 20:08: «سلايد نحو اليمين ارشفة».
  // هندسة الإزاحة: المحتوى المنزاح يساراً يكشف الشريط الأيمن حصراً،
  // والمنزاح يميناً يكشف الأيسر — منطقة الإجراءات على الجانب المكشوف
  // فقط. النسخة السابقة وضعت منطقة التثبيت/الحذف على الجانب المغطّى،
  // فكان سحب المالك يزيح الصف ويُظهر فراغاً بلا أي زر (شكواه 20:08).
  const zoneW = canTrash ? 128 : 96;
  const ARCHIVE_W = 64;
  const actionsOpen = swipeX <= (canTrash ? -56 : -48);
  const archiveOpen = swipeX >= 40;

  // وضع التحديد (عيب المالك 2026-12-01 21:32): دخول التحديد يعيد الصف
  // لموضعه فوراً ويخفي الشرائط كلياً — إزاحة سابقة كانت تبقى عالقة
  // (المعالجات تخرج مبكراً في التحديد فلا تُغلق أبداً) فتظهر الشرائط
  // من الجانبين فوق نص الصف.
  useEffect(() => {
    if (selectMode) {
      setSwipeX(0);
      setSwiping(false);
      startRef.current = null;
    }
  }, [selectMode]);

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
    // سحب أفقي غالب: لليسار يكشف التثبيت/الحذف، ولليمين يكشف الأرشفة
    if (Math.abs(dx) > Math.abs(dy)) {
      setSwiping(true);
      if (dx < 0) setSwipeX(Math.max(-(zoneW + 8), dx));
      else setSwipeX(Math.min(ARCHIVE_W + 8, dx));
    }
  };
  const endPointer = () => {
    clearTimers();
    if (swiping) {
      setSwipeX(archiveOpen ? ARCHIVE_W : actionsOpen ? -zoneW : 0);
      setSwiping(false);
    }
    startRef.current = null;
  };
  const handleClick = () => {
    if (actionsOpen || archiveOpen) {
      setSwipeX(0);
      return;
    }
    onOpen();
  };

  return (
    <div className="relative overflow-hidden border-b border-[var(--border-subtle)]" dir="rtl">
      {/* منطقة الأرشفة — على الجانب الأيسر، يكشفها السحب نحو اليمين.
          في وضع التحديد لا تُرسم الشرائط أصلاً (عيب 21:32). */}
      {!selectMode && (
      <div className="absolute inset-y-0 left-0 flex w-[64px]" aria-hidden={!archiveOpen}>
        <button
          type="button"
          tabIndex={archiveOpen ? 0 : -1}
          onClick={() => { setSwipeX(0); onSwipeAction(conv.is_archived ? 'unarchive' : 'archive'); }}
          className="flex flex-1 flex-col items-center justify-center gap-[3px] bg-[var(--warn)] text-[11.5px] font-semibold text-white"
        >
          {conv.is_archived ? <ArchiveRestore className="h-[19px] w-[19px]" /> : <Archive className="h-[19px] w-[19px]" />}
          {conv.is_archived ? 'إلغاء الأرشفة' : 'أرشفة'}
        </button>
      </div>

      )}
      {/* إجراءات السحب المكشوفة — على الجانب الأيمن (المكشوف عند الإزاحة
          لليسار): تثبيت/حذف للمدير العام (128px)، تثبيت/كتم لغيره (96px) */}
      {!selectMode && (
      <div className={`absolute inset-y-0 right-0 flex ${canTrash ? 'w-[128px]' : 'w-[96px]'}`} aria-hidden={!actionsOpen}>
        <button
          type="button"
          tabIndex={actionsOpen ? 0 : -1}
          onClick={() => { setSwipeX(0); onSwipeAction(conv.is_pinned ? 'unpin' : 'pin'); }}
          className="flex flex-1 flex-col items-center justify-center gap-[3px] bg-[var(--accent-d)] text-[11.5px] font-semibold text-white"
        >
          {conv.is_pinned ? <PinOff className="h-[19px] w-[19px]" /> : <Pin className="h-[19px] w-[19px]" />}
          {conv.is_pinned ? 'إلغاء التثبيت' : 'تثبيت'}
        </button>
        {canTrash ? (
          <button
            type="button"
            tabIndex={actionsOpen ? 0 : -1}
            onClick={() => { setSwipeX(0); onSwipeAction('trash'); }}
            className="flex flex-1 flex-col items-center justify-center gap-[3px] bg-[var(--bad)] text-[11.5px] font-semibold text-white"
          >
            <Trash2 className="h-[19px] w-[19px]" />
            حذف
          </button>
        ) : (
          <button
            type="button"
            tabIndex={actionsOpen ? 0 : -1}
            onClick={() => { setSwipeX(0); onSwipeAction(conv.is_muted ? 'unmute' : 'mute-always'); }}
            className="flex flex-1 flex-col items-center justify-center gap-[3px] bg-[var(--text-main)] text-[11.5px] font-semibold text-[var(--bg-main)]"
          >
            {conv.is_muted ? <Bell className="h-[19px] w-[19px]" /> : <BellOff className="h-[19px] w-[19px]" />}
            {conv.is_muted ? 'إلغاء الكتم' : 'كتم'}
          </button>
        )}
      </div>
      )}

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
        className={`relative flex h-[72px] w-full touch-pan-y items-center gap-[11px] px-3.5 text-right ${
          selectMode && isChecked ? 'bg-[var(--accent-soft)]' : 'bg-[var(--bg-main)]'
        }`}
        style={{
          // وضع التحديد: الصف في موضعه حتماً — لا إزاحة إطلاقاً
          transform: !selectMode && swipeX ? `translateX(${swipeX}px)` : undefined,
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

        {/* الصورة 48 — حلقة غوغل لغير المقروء الفردي فقط، بلا نقطة حضور */}
        <span className="relative shrink-0" title={conv.line_title}>
          {unread && !conv.is_group ? (
            <span className="avatar-ring inline-flex shrink-0 rounded-full p-[2px]">
              <Avatar
                name={conv.title}
                seed={conv.chat_jid}
                size={48}
                src={avatarSrc}
                fallbackSrc={conv.avatar_url ? proxySrc : undefined}
              />
            </span>
          ) : (
            <Avatar
              name={conv.title}
              seed={conv.chat_jid}
              size={48}
              src={avatarSrc}
              fallbackSrc={conv.avatar_url ? proxySrc : undefined}
            />
          )}
        </span>

        <span className="flex min-w-0 flex-1 flex-col justify-center overflow-hidden">
          <span className="flex w-full min-w-0 items-baseline gap-2">
            <span className="min-w-0 flex-1 truncate text-[14.5px] font-semibold leading-snug text-[var(--text-main)]">
              {conv.title}
            </span>
            {conv.is_pinned && (
              <Pin className="h-[13px] w-[13px] shrink-0 self-center text-[var(--text-muted)]" aria-label="محادثة مثبتة" />
            )}
            <span className={`shrink-0 text-[11px] leading-snug ${unread ? 'font-bold text-[var(--accent)]' : 'text-[var(--text-muted)]'}`}>
              <bdi>{conv.last_message_at}</bdi>
            </span>
          </span>
          <span className="mt-[3px] flex w-full min-w-0 items-center gap-1.5">
            {conv.last_message_from_me && (
              <CheckCheck className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-label="آخر رسالة صادرة منا" />
            )}
            {KindIcon && <KindIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}
            {conv.is_locked && (
              <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--bad)]" aria-label="محادثة مقفلة بقفلك" />
            )}
            {draftText ? (
              <span className="min-w-0 flex-1 truncate text-[12.5px] leading-snug text-[var(--text-secondary)]">
                <span className="font-bold text-[var(--warn)]">مسودة:</span> {draftText}
              </span>
            ) : (
              <span className={`min-w-0 flex-1 truncate text-[12.5px] leading-snug ${unread ? 'font-semibold text-[var(--text-main)]' : 'text-[var(--text-secondary)]'}`}>
                {preview}
              </span>
            )}
            {conv.is_muted && (
              <BellOff className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" role="img" aria-label={AR.select.mutedBadge} />
            )}
            {unread && (
              <span
                className="h-[9px] w-[9px] shrink-0 rounded-full bg-[var(--accent)]"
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
