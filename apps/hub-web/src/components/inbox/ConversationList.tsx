'use client';

/**
 * عمود قائمة المحادثات — مستخرج حرفياً من NativeChatInbox ضمن المرحلة 6
 * (القسم 14: استخراج ConversationList). البحث + تبويبات التصفية + منطقة
 * التمرير بالصفوف. العدّادات تأتي من useConversationList محسوبةً من قائمة
 * المصدر المدمجة (إصلاح الخطة المقرر)، وبقية السلوك كما كان تماماً.
 */
import React from 'react';
import { Search, Loader2, ShieldAlert, ChevronDown } from 'lucide-react';
import { ConversationItem } from '../../types';
import type { ConversationFilterTab, ConversationCounts } from '../../lib/inbox/conversationList';
import { ConversationRow } from './ConversationRow';
import { Button } from '../ui';

interface ConversationListProps {
  /** على الجوال: هل لوحة المحادثة مفتوحة (تُخفى القائمة)؟ */
  mobileChatOpen: boolean;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  filterTab: ConversationFilterTab;
  onFilterTabChange: (tab: ConversationFilterTab) => void;
  counts: ConversationCounts;
  loadingChats: boolean;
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
}

export function ConversationList({
  mobileChatOpen,
  searchQuery,
  onSearchQueryChange,
  filterTab,
  onFilterTabChange,
  counts,
  loadingChats,
  hasAnyConversations,
  isStaffWithoutInboxes,
  conversations,
  visibleCount,
  onLoadMore,
  activeConvId,
  onSelect,
  getLineDisplayTitle,
  multiLine,
}: ConversationListProps) {
  return (
    <div
      className={`w-full md:w-list flex flex-col flex-1 min-h-0 border-l border-[var(--border-subtle)] bg-[var(--card-bg)] shrink-0 ${
        mobileChatOpen ? 'hidden md:flex' : 'flex'
      }`}
    >
      {/* Search & Filters */}
      <div className="p-3 border-b border-[var(--border-subtle)] space-y-2.5">
        <div className="relative">
          <Search className="w-4 h-4 absolute right-3 top-3 text-[var(--text-muted)]" />
          <input
            type="text"
            placeholder="بحث في المحادثات أو الأرقام..."
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            className="w-full bg-[var(--card-elevated)] text-xs text-[var(--text-main)] pr-9 pl-3 py-2 rounded-2xl border border-[var(--border-subtle)] focus:border-purple-500 outline-none placeholder:text-[var(--text-muted)]"
          />
        </div>

        {/* Filter Tabs - سلايد تبويبات متحرك بنمط شريط تمرير ناعم وأنيق */}
        <div className="flex items-center gap-1.5 text-[11px] overflow-x-auto pb-1 scrollbar-none snap-x" dir="rtl">
          <Button variant="ghost"
            onClick={() => onFilterTabChange('all')}
            className={`h-auto min-h-0 [@media(hover:none)]:min-h-0 text-[11px] px-3 py-1.5 rounded-xl transition-all whitespace-nowrap shrink-0 snap-start font-medium ${
              filterTab === 'all'
                ? 'bg-purple-600 text-white font-bold shadow-sm shadow-purple-900/30'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)] bg-[var(--card-elevated)]'
            }`}
          >
            الكل ({counts.all})
          </Button>
          <Button variant="ghost"
            onClick={() => onFilterTabChange('mine')}
            className={`h-auto min-h-0 [@media(hover:none)]:min-h-0 text-[11px] px-3 py-1.5 rounded-xl transition-all whitespace-nowrap shrink-0 snap-start font-medium ${
              filterTab === 'mine'
                ? 'bg-purple-600 text-white font-bold shadow-sm shadow-purple-900/30'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)] bg-[var(--card-elevated)]'
            }`}
          >
            المسندة لي
          </Button>
          <Button variant="ghost"
            onClick={() => onFilterTabChange('unassigned')}
            className={`h-auto min-h-0 [@media(hover:none)]:min-h-0 text-[11px] px-3 py-1.5 rounded-xl transition-all whitespace-nowrap shrink-0 snap-start font-medium ${
              filterTab === 'unassigned'
                ? 'bg-amber-600 text-white font-bold shadow-sm shadow-amber-900/30'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)] bg-[var(--card-elevated)]'
            }`}
          >
            غير مسندة ({counts.unassigned})
          </Button>
          <Button variant="ghost"
            onClick={() => onFilterTabChange('unread')}
            className={`h-auto min-h-0 [@media(hover:none)]:min-h-0 text-[11px] px-3 py-1.5 rounded-xl transition-all whitespace-nowrap shrink-0 snap-start font-medium ${
              filterTab === 'unread'
                ? 'bg-purple-600 text-white font-bold shadow-sm shadow-purple-900/30'
                : 'text-[var(--text-muted)] hover:text-[var(--text-main)] bg-[var(--card-elevated)]'
            }`}
          >
            غير مقروء ({counts.unread})
          </Button>
          <Button variant="ghost"
            onClick={() => onFilterTabChange('rescue')}
            className={`h-auto min-h-0 [@media(hover:none)]:min-h-0 text-[11px] flex items-center gap-1 px-3 py-1.5 rounded-xl transition-all whitespace-nowrap shrink-0 snap-start font-medium ${
              filterTab === 'rescue'
                ? 'bg-gradient-to-r from-amber-600 to-rose-600 text-white font-bold shadow-md shadow-amber-900/40'
                : 'text-amber-400 hover:text-amber-300 bg-amber-950/30 border border-amber-800/40'
            }`}
            title="محادثات تأخر الرد عليها أكثر من 15 دقيقة تنتظر الإسعاف والاقتناص"
          >
            <span>🎯 رادار الاقتناص السريع</span>
          </Button>
          <Button variant="ghost"
            onClick={() => onFilterTabChange('direct')}
            className={`h-auto min-h-0 [@media(hover:none)]:min-h-0 text-[11px] px-2.5 py-1 rounded-xl transition-all whitespace-nowrap ${
              filterTab === 'direct'
                ? 'bg-purple-600/30 text-purple-300 font-semibold border border-purple-500/50'
                : 'text-n-400 hover:text-white bg-n-800/30'
            }`}
          >
            العملاء ({counts.direct})
          </Button>
          <Button variant="ghost"
            onClick={() => onFilterTabChange('groups')}
            className={`h-auto min-h-0 [@media(hover:none)]:min-h-0 text-[11px] px-2.5 py-1 rounded-xl transition-all whitespace-nowrap ${
              filterTab === 'groups'
                ? 'bg-purple-600/30 text-purple-300 font-semibold border border-purple-500/50'
                : 'text-n-400 hover:text-white bg-n-800/30'
            }`}
          >
            المجموعات ({counts.groups})
          </Button>
          <Button variant="ghost"
            onClick={() => onFilterTabChange('escalated')}
            className={`h-auto min-h-0 [@media(hover:none)]:min-h-0 text-[11px] px-2.5 py-1 rounded-xl transition-all whitespace-nowrap ${
              filterTab === 'escalated'
                ? 'bg-rose-600/30 text-rose-300 font-semibold border border-rose-500/50'
                : 'text-n-400 hover:text-white bg-n-800/30'
            }`}
          >
            المصعدة ({counts.escalated})
          </Button>
        </div>
      </div>

      {/* Conversations Scroll Area */}
      <div
        onScroll={(e) => {
          const target = e.currentTarget;
          if (target.scrollHeight - target.scrollTop - target.clientHeight < 250) {
            onLoadMore();
          }
        }}
        className="flex-1 overflow-y-auto divide-y divide-purple-900/20"
      >
        {loadingChats && !hasAnyConversations ? (
          <div className="p-8 text-center text-n-400 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 text-purple-400 animate-spin" />
            <span className="text-xs">جاري تحميل المحادثات الحقيقية من واتساب...</span>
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
            {searchQuery ? 'لا توجد محادثات مطابقة للبحث' : 'لا توجد محادثات على هذا الخط حتى الآن'}
          </div>
        ) : (
          <>
            {conversations.slice(0, visibleCount).map((conv) => (
              <ConversationRow
                key={conv.id}
                conv={conv}
                isSelected={conv.id === activeConvId}
                onSelect={onSelect}
                getLineDisplayTitle={getLineDisplayTitle}
                multiLine={multiLine}
              />
            ))}

            {conversations.length > visibleCount && (
              <div className="p-3 text-center">
                <Button variant="ghost"
                  onClick={onLoadMore}
                  className="w-full h-auto py-2 px-3 rounded-xl bg-purple-950/50 hover:bg-purple-900/60 border border-purple-500/30 text-purple-200 text-xs font-semibold gap-1.5 shadow-sm"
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
