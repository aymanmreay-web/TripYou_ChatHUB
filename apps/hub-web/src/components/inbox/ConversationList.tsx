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
import React from 'react';
import { Search, Loader2, ShieldAlert, ChevronDown, CloudOff, Crosshair, ListChecks, Pin } from 'lucide-react';
import { ConversationItem } from '../../types';
import type { ConversationFilterTab, ConversationCounts } from '../../lib/inbox/conversationList';
import { AR } from '../../lib/i18n/ar';
import { ConversationRow } from './ConversationRow';
import { Button, FilterChip } from '../ui';
import { useWheelScrollX } from '../../lib/pwa/useWheelScrollX';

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
  /** WP9: دخول وضع التحديد من زر «تحديد» بجانب البحث */
  onEnterSelectMode?: () => void;
  /** WP9: شريط إجراءات التحديد الجماعي (يُبنى في الأب: BulkActionBar) */
  selectionBar?: React.ReactNode;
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
  onEnterSelectMode,
  selectionBar,
}: ConversationListProps) {
  // WP12 (ب-8): تمرير صف التبويبات بعجلة الفأرة
  const tabRowRef = useWheelScrollX<HTMLDivElement>();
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
    />
  );

  return (
    <div
      className={`w-full md:w-list flex flex-col flex-1 min-h-0 border-l border-[var(--border-subtle)] bg-[var(--card-bg)] shrink-0 ${
        mobileChatOpen ? 'hidden md:flex' : 'flex'
      }`}
    >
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

        {/* Filter Tabs — WP4: رقائق FilterChip الموحّدة (WP3) بنفس العدّادات والدلالات.
            WP12 (ب-8): تمرير بعجلة الفأرة أيضاً — الصفّ قابل للتمرير باللمس،
            والخطاف يجعل التبويبات الأخيرة قابلة للبلوغ بالفأرة على سطح المكتب. */}
        <div ref={tabRowRef} className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none snap-x" dir="rtl">
          <FilterChip
            selected={filterTab === 'all'}
            count={counts.all}
            onClick={() => onFilterTabChange('all')}
            className="snap-start"
          >
            الكل
          </FilterChip>
          <FilterChip
            selected={filterTab === 'mine'}
            onClick={() => onFilterTabChange('mine')}
            className="snap-start"
          >
            المسندة لي
          </FilterChip>
          <FilterChip
            selected={filterTab === 'unassigned'}
            count={counts.unassigned}
            onClick={() => onFilterTabChange('unassigned')}
            className="snap-start"
          >
            غير مسندة
          </FilterChip>
          <FilterChip
            selected={filterTab === 'unread'}
            count={counts.unread}
            onClick={() => onFilterTabChange('unread')}
            className="snap-start"
          >
            غير مقروء
          </FilterChip>
          <FilterChip
            selected={filterTab === 'rescue'}
            onClick={() => onFilterTabChange('rescue')}
            className="snap-start"
            title="محادثات تأخر الرد عليها أكثر من 15 دقيقة تنتظر الإسعاف والاقتناص"
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            رادار الاقتناص السريع
          </FilterChip>
          <FilterChip
            selected={filterTab === 'direct'}
            count={counts.direct}
            onClick={() => onFilterTabChange('direct')}
            className="snap-start"
          >
            العملاء
          </FilterChip>
          <FilterChip
            selected={filterTab === 'groups'}
            count={counts.groups}
            onClick={() => onFilterTabChange('groups')}
            className="snap-start"
          >
            المجموعات
          </FilterChip>
          <FilterChip
            selected={filterTab === 'escalated'}
            count={counts.escalated}
            onClick={() => onFilterTabChange('escalated')}
            className="snap-start"
          >
            المصعدة
          </FilterChip>
          <FilterChip
            selected={filterTab === 'archived'}
            count={counts.archived}
            onClick={() => onFilterTabChange('archived')}
            className="snap-start"
          >
            {AR.select.archivedTab}
          </FilterChip>
        </div>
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
        className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]"
      >
        {loadingChats && !hasAnyConversations ? (
          <div className="p-8 text-center text-n-400 flex flex-col items-center justify-center gap-2">
            <picture>
              <source srcSet="/icons/tripyou_master_loader_dark.svg" media="(prefers-color-scheme: dark)" />
              <img src="/icons/tripyou_master_loader.svg" alt="" width={48} height={48} aria-hidden className="mx-auto animate-pulse" />
            </picture>
            <span className="text-xs">جاري تحميل المحادثات الحقيقية من واتساب...</span>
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
          <div className="p-8 text-center text-amber-400 text-xs flex flex-col items-center justify-center gap-2">
            <ShieldAlert className="w-8 h-8 text-amber-400/80 mb-1" />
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
