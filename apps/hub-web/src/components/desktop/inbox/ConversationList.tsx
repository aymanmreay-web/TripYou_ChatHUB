'use client';

/**
 * عمود قائمة المحادثات — مستخرج حرفياً من NativeChatInbox ضمن المرحلة 6
 * (القسم 14: استخراج ConversationList). البحث + تبويبات التصفية + منطقة
 * التمرير بالصفوف. العدّادات تأتي من useConversationList محسوبةً من قائمة
 * المصدر المدمجة (إصلاح الخطة المقرر)، وبقية السلوك كما كان تماماً.
 *
 * WP4 (خطة التنفيذ v2، ‏§5-WP4): تبويبات التصفية صارت FilterChip الموحّدة
 * (تبنّي مؤجل من WP3 عمداً إلى هنا) بنفس دلالات الاختيار والعدّادات،
 * وقسم «المثبتة» يتصدّر القائمة عند وجود محادثات مثبتة (بيانات WP8 —
 * لا يُرسم أبداً بلا مثبتات)، وحالات الفراغ/التحميل/الخطأ بنصوص AR.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Search, ShieldAlert, ChevronDown, CloudOff, ListChecks, Pin, Check } from 'lucide-react';
import { ConversationItem } from '../../../types';
import type { ConversationFilterTab, ConversationCounts } from '../../../lib/inbox/conversationList';
import { AR } from '../../../lib/i18n/ar';
import { ConversationRow } from './ConversationRow';
import { Button, TripYouLoader } from '../../ui';
import { Menu } from '../../overlay/Menu';

interface ConversationListProps {
  /** على الجوال: هل لوحة المحادثة مفتوحة (تُخفى القائمة)؟ */
  mobileChatOpen: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  filterTab: ConversationFilterTab;
  onFilterTabChange: (tab: ConversationFilterTab) => void;
  counts: ConversationCounts;
  loadingChats: boolean;
  /** فشل تحميل المحادثات (WP4: حالة الخطأ مع إعادة المحاولة) */
  loadError?: boolean;
  onRetry?: () => void;
  /** هل توجد أي محادثات خام أصلاً (لشرط الدوّار كما كان)؟ */
  hasAnyConversations: boolean;
  isStaffWithoutInboxes: boolean;
  conversations: ConversationItem[];
  visibleCount: number;
  onLoadMore: () => void;
  activeConvId: string;
  onSelect: (id: string) => void;
  getLineDisplayTitle: (id: string) => string;
  multiLine: boolean;
  /** لون شارة الخط على ركن صورة الصف (من نوع الخط عبر uiMaps) */
  getLineBadgeColor?: (conv: ConversationItem) => string | undefined;
  /** WP9: وضع التحديد الجماعي نشط — شريط التحديد يحل محل كتلة البحث/التبويبات */
  selectMode?: boolean;
  /** WP9: معرّفات الصفوف المحددة جماعياً */
  selectedIds?: ReadonlySet<string>;
  /** WP9: تبديل تحديد صف (وضع التحديد) */
  onToggleSelect?: (id: string) => void;
  /** WP9: ضغطة مطوّلة على صف — دخول وضع التحديد مع تحديد الصف */
  onLongPressRow?: (id: string) => void;
  /** 2026-12-01: قائمة إجراءات الصف (تثبيت/أرشفة/تحديد/حذف) — ضغطة مستمرة أو نقر أيمن */
  onRowActionMenu?: (conv: ConversationItem, pos: { x: number; y: number }) => void;
  /** سحب الصف (2026-12-01 20:08): لليسار تثبيت/حذف، ولليمين أرشفة — تُنفَّذ في الأب بمعالجات قائمة الصف نفسها */
  /** هل يظهر زر الحذف في منطقة سحب الصف (صلاحية inbox.delete — كبوابة قائمة الصف) */
  /** WP9: دخول وضع التحديد من زر «تحديد» بجانب البحث */
  onEnterSelectMode?: () => void;
  /** WP9: شريط إجراءات التحديد الجماعي (يُبنى في الأب: BulkActionBar) */
  selectionBar?: React.ReactNode;
  /** بند 4 (2026-12-01): قسم «الخطوط» في قائمة التصفية — خطوط الصناديق
      المحددة حالياً فقط؛ عدسة تصفية لا تكتب اسم خط على أي محادثة */
  lineFilter?: string;
  onLineFilterChange?: (name: string) => void;
  lineOptions?: { name: string }[];
  lineCounts?: Record<string, number>;
}

export function ConversationList({
  mobileChatOpen,
  searchQuery,
  onSearchQueryChange,
  filterTab,
  onFilterTabChange,
  counts,
  loadingChats,
  loadError = false,
  onRetry,
  hasAnyConversations,
  isStaffWithoutInboxes,
  conversations,
  visibleCount,
  onLoadMore,
  activeConvId,
  onSelect,
  getLineDisplayTitle,
  multiLine,
  getLineBadgeColor,
  selectMode = false,
  selectedIds,
  onToggleSelect,
  onLongPressRow,
  onRowActionMenu,
  onEnterSelectMode,
  selectionBar,
  lineFilter = 'all',
  onLineFilterChange,
  lineOptions,
  lineCounts,
}: ConversationListProps) {
  const [filterMenuPos, setFilterMenuPos] = useState<{ right: number; top: number } | null>(null);
  const pillsWrapRef = useRef<HTMLDivElement | null>(null);
  const [fitCount, setFitCount] = useState<number>(3);

  const FILTER_OPTIONS: { key: ConversationFilterTab; label: string; count?: number }[] = [
    { key: 'all', label: 'الكل', count: counts.all },
    { key: 'unread', label: 'غير المقروءة', count: counts.unread },
    { key: 'unassigned', label: 'غير المسندة', count: counts.unassigned },
    { key: 'mine', label: 'مسندة إليّ', count: counts.mine },
    { key: 'groups', label: 'المجموعات', count: counts.groups },
    { key: 'direct', label: 'الفردية', count: counts.direct },
    { key: 'pinned', label: 'المثبتة', count: counts.pinned },
    { key: 'awaiting', label: 'بانتظار الرد', count: counts.awaiting },
    { key: 'archived', label: AR.select.archivedTab, count: counts.archived },
    { key: 'channels', label: 'القنوات والمجتمعات', count: counts.channels },
  ];
  const quickFilters = FILTER_OPTIONS.filter((o) => o.key !== 'all');

  // حساب عدد الشرائح التي تتسع بالكامل دون قصّ آخر أيقونة
  const recomputeFit = () => {
    const el = pillsWrapRef.current;
    if (!el) return;
    const avail = el.clientWidth;
    if (avail <= 0) return;
    let used = 0;
    let count = 0;
    for (const opt of quickFilters) {
      // تقدير آمن لعرض الشريحة بالبكسل: الحشوة + النص + العدّاد + الفجوة
      const labelLen = opt.label.length;
      const countLen = typeof opt.count === 'number' && opt.count > 0 ? String(opt.count).length + 1 : 0;
      const est = Math.ceil(labelLen * 7.2 + countLen * 6.5 + 28) + 6;
      if (used + est <= avail) {
        used += est;
        count++;
      } else {
        break;
      }
    }
    setFitCount(Math.max(0, count));
  };

  useLayoutEffect(() => {
    recomputeFit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counts.unread, counts.unassigned, counts.mine, counts.groups, counts.direct, counts.pinned, counts.awaiting]);

  useEffect(() => {
    const el = pillsWrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => recomputeFit());
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visibleQuickFilters = quickFilters.slice(0, fitCount);
  const currentFilterOpt = FILTER_OPTIONS.find((o) => o.key === filterTab) || FILTER_OPTIONS[0];
  // WP4: المثبتة أولاً (قسم مستقل بعنوان «المثبتة · n من 10») ثم الباقي،
  // والتقطيع التدريجي يعمل على القائمة المرتبة كلها كما كان.
  const pinned = conversations.filter((c) => c.is_pinned);
  const ordered =
    pinned.length > 0
      ? [...pinned, ...conversations.filter((c) => !c.is_pinned)]
      : conversations;
  const visible = ordered.slice(0, visibleCount);
  const visiblePinned = visible.filter((c) => c.is_pinned);
  const visibleRest = visible.filter((c) => !c.is_pinned);

  const renderRow = (conv: ConversationItem) => (
    <ConversationRow
      key={conv.id}
      conv={conv}
      isSelected={conv.id === activeConvId}
      onSelect={onSelect}
      getLineDisplayTitle={getLineDisplayTitle}
      multiLine={multiLine}
      lineBadgeColor={getLineBadgeColor ? getLineBadgeColor(conv) : undefined}
      selectMode={selectMode}
      isChecked={selectedIds ? selectedIds.has(conv.id) : false}
      onToggleSelect={onToggleSelect}
      onLongPress={onLongPressRow}
      onLongPressMenu={onRowActionMenu}
    />
  );

  return (
    <div className="w-full flex flex-col flex-1 min-h-0 bg-[var(--card-bg)]">
      {/* WP9: في وضع التحديد يحل شريط الإجراءات الجماعية محل البحث والتبويبات */}
      {selectMode ? (
        selectionBar
      ) : (
      <>
      {/* Search & Filters */}
      <div className="p-3 border-b border-[var(--border-subtle)] space-y-2.5">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute right-3 top-3 text-[var(--text-muted)]" />
            <input
              type="text"
              placeholder="بحث في المحادثات أو الأرقام..."
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              className="w-full bg-[var(--card-elevated)] text-list text-[var(--text-main)] pr-9 pl-3 py-2 rounded-2xl border border-[var(--border-subtle)] focus:border-[var(--accent)] outline-none placeholder:text-[var(--text-muted)]"
            />
          </div>
          <Button
            variant="ghost"
            onClick={onEnterSelectMode}
            aria-label={AR.select.enter}
            title={AR.select.enter}
            className="h-9 w-9 shrink-0 p-0 text-[var(--text-muted)]"
          >
            <ListChecks className="h-5 w-5" />
          </Button>
        </div>

        {/* صف مرشحات أفقي بلا قصّ: يعرض فقط ما يتسع بالكامل، وآخر زر دائماً «الكل» */}
        <div className="flex items-center gap-1.5 min-w-0" dir="rtl">
          <div ref={pillsWrapRef} className="flex flex-1 min-w-0 items-center gap-1.5 overflow-hidden py-0.5">
            {visibleQuickFilters.map((opt) => {
              const active = opt.key === filterTab;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onFilterTabChange(opt.key)}
                  className={`shrink-0 inline-flex items-center gap-1 h-8 px-2.5 rounded-full text-[11.5px] font-semibold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--accent)] text-[var(--ds-on-accent)] border-[var(--accent)] shadow-sm'
                      : 'bg-[var(--card-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-main)] hover:border-[var(--accent)]/50'
                  }`}
                >
                  <span>{opt.label}</span>
                  {typeof opt.count === 'number' && opt.count > 0 && (
                    <bdi dir="ltr" className="opacity-80 font-mono text-[10px]">{opt.count}</bdi>
                  )}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setFilterMenuPos({
                right: Math.max(8, window.innerWidth - r.right),
                top: r.bottom + 6,
              });
            }}
            aria-expanded={!!filterMenuPos}
            aria-haspopup="menu"
            className={`shrink-0 inline-flex items-center gap-1 h-8 px-3 rounded-full text-[11.5px] font-bold shadow-sm hover:opacity-90 transition-opacity whitespace-nowrap ${
              filterTab === 'all' || !visibleQuickFilters.some((o) => o.key === filterTab)
                ? 'bg-[var(--text-main)] text-[var(--card-bg)]'
                : 'bg-[var(--card-elevated)] text-[var(--text-main)] border border-[var(--border-subtle)]'
            }`}
          >
            <span>{visibleQuickFilters.some((o) => o.key === filterTab) ? 'الكل' : currentFilterOpt.label}</span>
            <bdi dir="ltr" className="opacity-80 font-mono text-[10.5px]">
              ({visibleQuickFilters.some((o) => o.key === filterTab) ? counts.all : currentFilterOpt.count ?? counts.all})
            </bdi>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${filterMenuPos ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <Menu
          open={!!filterMenuPos}
          onClose={() => setFilterMenuPos(null)}
          ariaLabel="قائمة تصفية المحادثات"
          className="w-56"
          style={
            filterMenuPos
              ? {
                  right: filterMenuPos.right,
                  top: Math.min(filterMenuPos.top, window.innerHeight - 360),
                  // القائمة لا تتجاوز أسفل الشاشة أبداً: ارتفاعها الأقصى
                  // محسوب من موضع فتحها، وداخلها يمرَّر (قاعدة Menu نفسها)
                  maxHeight: `calc(100dvh - ${Math.min(filterMenuPos.top, window.innerHeight - 360)}px - 12px)`,
                }
              : undefined
          }
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = opt.key === filterTab;
            return (
              <Button
                key={opt.key}
                variant="ghost"
                onClick={() => {
                  onFilterTabChange(opt.key);
                  setFilterMenuPos(null);
                }}
                className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs hover:bg-[var(--card-elevated)] ${
                  active ? 'bg-[var(--accent-soft)] font-bold text-[var(--primary)]' : 'text-[var(--text-main)] font-medium'
                }`}
              >
                <span className="flex-1">{opt.label}</span>
                {typeof opt.count === 'number' && (
                  <span className="text-[11px] text-[var(--text-muted)] font-mono">{opt.count}</span>
                )}
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              </Button>
            );
          })}
          {/* قسم «الخطوط» (بند 4): خطوط الصناديق المحددة — تصفية فقط */}
          {onLineFilterChange && lineOptions && lineOptions.length > 0 && (
            <>
              <div className="mx-3 my-1.5 border-t border-[var(--border-subtle)]" aria-hidden="true" />
              <div className="px-3 pt-1 pb-1 text-[10px] font-bold text-[var(--text-muted)]">الخطوط</div>
              <Button
                variant="ghost"
                onClick={() => {
                  onLineFilterChange('all');
                  setFilterMenuPos(null);
                }}
                className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs hover:bg-[var(--card-elevated)] ${
                  lineFilter === 'all' ? 'bg-[var(--accent-soft)] font-bold text-[var(--primary)]' : 'text-[var(--text-main)] font-medium'
                }`}
              >
                <span className="flex-1">كل الخطوط</span>
                {lineFilter === 'all' && <Check className="w-3.5 h-3.5 shrink-0" />}
              </Button>
              {lineOptions.map((opt) => {
                const active = lineFilter === opt.name;
                return (
                  <Button
                    key={opt.name}
                    variant="ghost"
                    onClick={() => {
                      onLineFilterChange(opt.name);
                      setFilterMenuPos(null);
                    }}
                    className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs hover:bg-[var(--card-elevated)] ${
                      active ? 'bg-[var(--accent-soft)] font-bold text-[var(--primary)]' : 'text-[var(--text-main)] font-medium'
                    }`}
                  >
                    <span className="flex-1">{getLineDisplayTitle(opt.name)}</span>
                    {typeof lineCounts?.[opt.name] === 'number' && (
                      <span className="text-[11px] text-[var(--text-muted)] font-mono">{lineCounts[opt.name]}</span>
                    )}
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </Button>
                );
              })}
            </>
          )}
        </Menu>
      </div>
      </>
      )}

      {/* Conversations Scroll Area */}
      <div
        onScroll={(e) => {
          const target = e.currentTarget;
          if (target.scrollHeight - target.scrollTop - target.clientHeight < 250) {
            onLoadMore();
          }
        }}
        className="flex-1 overflow-y-auto px-2 pt-2 pb-[calc(var(--bottom-inset)+8px)] space-y-1.5"
      >
        {loadingChats && !hasAnyConversations ? (
          <div className="p-8 text-center flex flex-col items-center justify-center gap-2">
            <TripYouLoader variant="compact" />
          </div>
        ) : loadError && conversations.length === 0 ? (
          <div className="p-8 text-center text-xs flex flex-col items-center justify-center gap-2">
            <CloudOff className="w-8 h-8 text-[var(--bad)]/80 mb-1" />
            <span className="font-bold text-sm text-[var(--text-main)]">{AR.list.loadError}</span>
            <span className="text-[11px] text-n-400 max-w-[220px]">{AR.list.loadErrorHint}</span>
            {onRetry && (
              <Button variant="secondary" size="sm" onClick={onRetry} className="mt-1">
                {AR.common.retry}
              </Button>
            )}
          </div>
        ) : isStaffWithoutInboxes ? (
          <div className="p-8 text-center text-[var(--warn)] text-xs flex flex-col items-center justify-center gap-2">
            <ShieldAlert className="w-8 h-8 text-[color-mix(in_srgb,var(--warn)_80%,transparent)] mb-1" />
            <span className="font-bold text-sm">لا يوجد صندوق مخصص لحسابك</span>
            <span className="text-[11px] text-n-400 max-w-[220px]">
              لم يتم إسناد أي صندوق محادثات لحسابك بعد. يرجى مراجعة إدارة النظام لربطك بالصندوق المطلوب.
            </span>
          </div>
        ) : conversations.length === 0 ? (
          <div className="p-8 text-center text-n-500 text-xs">
            {filterTab === 'archived'
              ? AR.select.archivedEmpty
              : searchQuery
                ? AR.list.emptySearch
                : AR.list.empty}
          </div>
        ) : (
          <>
            {visiblePinned.length > 0 && (
              <>
                <div className="flex items-center gap-1.5 px-3 pt-2.5 pb-1 text-micro font-semibold text-[var(--text-muted)]">
                  <Pin className="h-3 w-3" aria-hidden="true" />
                  <span>{`${AR.list.pinned} · ${pinned.length} من 10`}</span>
                </div>
                {visiblePinned.map(renderRow)}
              </>
            )}
            {visibleRest.map(renderRow)}

            {conversations.length > visibleCount && (
              <div className="p-3 text-center">
                <Button
                  variant="secondary"
                  onClick={onLoadMore}
                  className="w-full h-auto py-2 px-3 text-xs font-semibold gap-1.5"
                >
                  <span>عرض المزيد من المحادثات (المتبقي: <bdi dir="ltr">{conversations.length - visibleCount}</bdi>)</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
