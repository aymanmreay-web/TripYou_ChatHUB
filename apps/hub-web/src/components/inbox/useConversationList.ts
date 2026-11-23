'use client';

/**
 * خطاف قائمة المحادثات — المرحلة 6 (القسم 14: استخراج useConversationList).
 * يغلّف دوال lib/inbox/conversationList النقية بنفس ترتيب الاشتقاق الذي كان
 * داخل NativeChatInbox: نطاق ← مصدر مدمج ← تصفية ← عدّادات.
 */
import { useMemo } from 'react';
import { ConversationItem } from '../../types';
import {
  scopeConversations,
  buildSourceList,
  filterConversationList,
  countUniqueChats,
  computeConversationCounts,
  countConversationsByLine,
  type ConversationFilterTab,
  type ScopeInbox,
  type ScopeUser,
} from '../../lib/inbox/conversationList';

export interface UseConversationListParams {
  conversations: ConversationItem[];
  currentInbox: ScopeInbox | null | undefined;
  inboxesList: ScopeInbox[];
  selectedInboxId: string;
  user: ScopeUser | null | undefined;
  isManager: boolean;
  isStaffWithoutInboxes: boolean;
  tagFilter: string;
  lineFilter: string;
  searchQuery: string;
  filterTab: ConversationFilterTab;
  getLineDisplayTitle: (name: string) => string;
}

export function useConversationList(params: UseConversationListParams) {
  const {
    conversations,
    currentInbox,
    inboxesList,
    selectedInboxId,
    user,
    isManager,
    isStaffWithoutInboxes,
    tagFilter,
    lineFilter,
    searchQuery,
    filterTab,
    getLineDisplayTitle,
  } = params;

  // المحادثات المحصورة في نطاق الصندوق المختار وصلاحيات الموظف (قبل التبويبات والبحث والخط)
  const inboxScopedConversations = useMemo(
    () =>
      scopeConversations(conversations, {
        currentInbox,
        inboxesList,
        selectedInboxId,
        user,
        isManager,
        isStaffWithoutInboxes,
        tagFilter,
      }),
    [conversations, currentInbox, inboxesList, user, isManager, isStaffWithoutInboxes, selectedInboxId, tagFilter]
  );

  // إجمالي عدد المحادثات الفريدة في "جميع الخطوط" بعد الدمج الشكلي
  const allUniqueCount = useMemo(
    () => countUniqueChats(inboxScopedConversations),
    [inboxScopedConversations]
  );

  // قائمة المصدر: دمج شكلي للمجموعات فقط عندما يكون lineFilter === 'all'
  const sourceList = useMemo(
    () => buildSourceList(inboxScopedConversations, lineFilter, getLineDisplayTitle),
    [inboxScopedConversations, lineFilter, getLineDisplayTitle]
  );

  // تصفية المحادثات بالبحث والتبويب
  const filteredConversations = useMemo(
    () =>
      filterConversationList(sourceList, {
        searchQuery,
        filterTab,
        user,
        now: Date.now(),
      }),
    [sourceList, searchQuery, filterTab, user]
  );

  // عدّادات التبويبات من قائمة المصدر المدمجة (إصلاح المرحلة 6 المقرر)
  const counts = useMemo(
    () => computeConversationCounts(sourceList, user, Date.now()),
    [sourceList, user]
  );

  // عدّ المحادثات لكل خط (شريط الخطوط العلوي)
  const lineCounts = useMemo(
    () => countConversationsByLine(inboxScopedConversations),
    [inboxScopedConversations]
  );

  return {
    inboxScopedConversations,
    allUniqueCount,
    sourceList,
    filteredConversations,
    counts,
    lineCounts,
  };
}
