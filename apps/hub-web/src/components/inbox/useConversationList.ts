'use client';

/**
 * خطاف قائمة المحادثات — المرحلة 6 (القسم 14: استخراج useConversationList).
 * يغلّف دوال lib/inbox/conversationList النقية بنفس ترتيب الاشتقاق الذي كان
 * داخل NativeChatInbox: نطاق ← مصدر مدمج ← تصفية ← عدّادات.
 *
 * WP4 (G12): مصدر العدّ الوحيد هو buildSourceList — حُذف مسار العدّ الثاني
 * (countUniqueChats من القائمة المحصورة الخام) الذي كان يعرض في قائمة
 * «جميع الخطوط» رقماً مختلفاً عن عدّاد «الكل». رقم «جميع الخطوط» الآن هو
 * طول قائمة المصدر المدمجة لكل الخطوط نفسها، وعدّادات التبويبات من قائمة
 * المصدر المعروضة بمسندات التصفية نفسها — فيطابق كل عدّاد ما يظهر عند
 * فتح تبويبه/خطه (مثبت باختبارات tests/inbox).
 */
import { useMemo } from 'react';
import { ConversationItem } from '../../types';
import {
  scopeConversations,
  buildSourceList,
  filterConversationList,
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
  /**
   * محلّل معرّف الوسم ← اسمه (سجل الوسوم) — يمرَّر إلى scopeConversations
   * حتى تطابق صناديق «حسب الوسوم» محادثاتها (المرحلة 2 من إعادة هيكلة
   * إدارة الصناديق). بدونه لا تطابق اسمي لصناديق الوسوم.
   */
  tagNamesById?: ReadonlyMap<string, string>;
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
    tagNamesById,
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
        tagNamesById,
      }),
    [conversations, currentInbox, inboxesList, user, isManager, isStaffWithoutInboxes, selectedInboxId, tagFilter, tagNamesById]
  );

  // قائمة المصدر: دمج شكلي للمجموعات فقط عندما يكون lineFilter === 'all'
  const sourceList = useMemo(
    () => buildSourceList(inboxScopedConversations, lineFilter, getLineDisplayTitle),
    [inboxScopedConversations, lineFilter, getLineDisplayTitle]
  );

  // WP4: إجمالي «جميع الخطوط» من قائمة المصدر المدمجة نفسها (لا عدّ موازٍ) —
  // عند اختيار كل الخطوط هو طول sourceList نفسه، وإلا يُبنى بنفس الدالة.
  const allLinesCount = useMemo(
    () =>
      lineFilter === 'all'
        ? sourceList.length
        : buildSourceList(inboxScopedConversations, 'all', getLineDisplayTitle).length,
    [inboxScopedConversations, lineFilter, sourceList, getLineDisplayTitle]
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
    allLinesCount,
    sourceList,
    filteredConversations,
    counts,
    lineCounts,
  };
}
