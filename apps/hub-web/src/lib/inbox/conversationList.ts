/**
 * منطق قائمة المحادثات النقي — مستخرج حرفياً من NativeChatInbox.tsx ضمن
 * المرحلة 6 من الخطة الرئيسية (تفكيك خنقي Strangler، القسم 14):
 * النطاق (scope) ← الدمج الشكلي ← البحث والتبويبات ← العدّادات.
 *
 * القاعدة: لا تغيير في السلوك أثناء النقل. الاستثناء الوحيد المقصود هو
 * العدّادات: كانت تُحسب inline من القائمة الخام المكررة، وأصبحت تُحسب من
 * قائمة المصدر المدمجة نفسها التي تُعرَض (قرار المالك 1 + القسم 4-4:
 * «كل العدّادات من قائمة واحدة مفرَّدة»)، وبنفس مسندات التبويبات تماماً
 * حتى يطابق العدّاد ما يظهر عند فتح التبويب.
 *
 * تعديل FIX-OPS (2026-11-23، بأمر المالك المتكرر): تبويبات طوابير العمل
 * (غير مسندة / غير مقروء / رادار الاقتناص) تستبعد المحادثات المحلولة —
 * المحادثة المحلولة ليست عملاً معلّقاً، وبقاؤها في هذه العدّادات هو ما
 * جعل المحادثات القديمة المنظّفة من «مفتوحة» تعود إلى العدّادات.
 * تبويبا الجرد (الكل / العملاء / المجموعات) و«المسندة لي» و«المصعدة»
 * بلا تغيير.
 * WP4 (G12): حُذف مسار العدّ الثاني (countUniqueChats من القائمة المحصورة
 * الخام) نهائياً — مصدر العدّ الوحيد الآن هو buildSourceList: رقم «جميع
 * الخطوط» طول قائمة المصدر المدمجة نفسها، وعدّادات التبويبات منها أيضاً.
 */
import { ConversationItem } from '../../types';
import { mergeDisplayGroups } from './displayGroups';
import { arabicIncludes } from './arabicSearch'; import { isChannelOrCommunity } from './chatKind';
export type ConversationFilterTab =
  | 'all'
  | 'mine'
  | 'unassigned'
  | 'unread'
  | 'rescue'
  | 'direct'
  | 'groups'
  | 'pinned'
  | 'awaiting'
  | 'escalated'
  | 'archived' | 'channels';

export interface ScopeInbox {
  id: string;
  filter_type: string;
  line_ids: string[];
  /** وسوم الصندوق (معرّفات hub.hub_tags) — لازمة فقط لنوع التصفية 'tags' */
  tag_ids?: string[];
}

export interface ScopeUser {
  id?: string;
  full_name?: string;
  assigned_instances?: string[] | null;
}

/**
 * المحادثات المحصورة في نطاق الصندوق المختار وصلاحيات الموظف
 * (قبل تطبيق التبويبات والبحث والخط) — نقل حرفي من inboxScopedConversations.
 */
export function scopeConversations(
  conversations: ConversationItem[],
  opts: {
    currentInbox: ScopeInbox | null | undefined;
    inboxesList: ScopeInbox[];
    selectedInboxId: string;
    user: ScopeUser | null | undefined;
    isManager: boolean;
    isStaffWithoutInboxes: boolean;
    tagFilter: string;
    /**
     * محلّل معرّف الوسم ← اسمه، لنوع التصفية 'tags': محادثات العميل تحمل
     * أسماء الوسوم نصاً (ConversationItem.tags — أسماء من
     * hub.conversation_tags عبر unionDbTagNames) بينما الصندوق يخزّن
     * المعرّفات (hub.inbox_tags). المتصل الذي يملك سجل الوسوم يمرّره هنا؛
     * بدونه تُطابَق المعرّفات مباشرة (لا يحدث تطابق اسمي).
     */
    tagNamesById?: ReadonlyMap<string, string>;
  }
): ConversationItem[] {
  const { currentInbox, inboxesList, selectedInboxId, user, isManager, isStaffWithoutInboxes, tagFilter, tagNamesById } = opts;
  if (isStaffWithoutInboxes) return [];
  // WP9: المحذوفة إلى السلة تُستبعد من النطاق نفسه — فلا تصل أي عدّادات
  // لاحقة (تبويبات/خطوط/«جميع الخطوط») إليها أصلاً حتى تُستعاد
  let list = conversations.filter((c) => !c.is_trashed);

  if (currentInbox) {
    // فلترة نوع المحادثات في الصندوق (فردي / مجموعات)
    if (currentInbox.filter_type === 'dm') list = list.filter((c) => !c.is_group);
    if (currentInbox.filter_type === 'groups') list = list.filter((c) => c.is_group);
    // تصفية «حسب الوسوم»: تبقى المحادثة التي تشارك الصندوق وسمًا واحدًا
    // على الأقل — تُطابَق بالاسم المحلَّل من المعرّف وبالمعرّف نفسه
    if (currentInbox.filter_type === 'tags') {
      const wanted = new Set<string>();
      for (const tagId of currentInbox.tag_ids || []) {
        wanted.add(tagId);
        const name = tagNamesById?.get(tagId);
        if (name) wanted.add(name);
      }
      list = list.filter((c) => (c.tags || []).some((t) => wanted.has(t)));
    }

    const allowedBoxLines = currentInbox.line_ids || [];
    if (allowedBoxLines.length > 0) {
      list = list.filter(
        (c) =>
          allowedBoxLines.includes(c.line_id) ||
          (c.available_lines && c.available_lines.some((l) => allowedBoxLines.includes(l)))
      );
    } else {
      // صندوق بلا خطوط مربوطة: لا نفرغ القائمة — المحادثات المسندة للموظف تبقى ظاهرة له (إصلاح اختفاء المحادثات)
      list = list.filter((c) => (c as any).assigned_staff_id === user?.id || c.assigned_staff_name === user?.full_name);
      if (!isManager && list.length === 0) {
        // للموظف فقط: صندوقه فارغ من الخطوط ولا شيء مسند له — نظهر فارغاً بلا خطأ
        list = conversations.filter((c) => (c as any).assigned_staff_id === user?.id || c.assigned_staff_name === user?.full_name);
      }
    }
  } else if (selectedInboxId === 'all' && !isManager && inboxesList.length > 0) {
    const staffBoxLines = Array.from(new Set(inboxesList.flatMap((ib) => ib.line_ids || [])));
    if (staffBoxLines.length > 0) {
      list = list.filter(
        (c) =>
          staffBoxLines.includes(c.line_id) ||
          (c.available_lines && c.available_lines.some((l) => staffBoxLines.includes(l)))
      );
    }
    // بلا خطوط في كل صناديقه: لا نفرغ — الإسناد يحدد الرؤية (فلتر الإسناد أدناه)
  }

  // تقييد الموظف بخطوطه المصرح له بها
  if (!isManager && user?.assigned_instances && user.assigned_instances.length > 0) {
    list = list.filter(
      (c) =>
        user.assigned_instances!.includes(c.line_id) ||
        (c.available_lines && c.available_lines.some((l) => user.assigned_instances!.includes(l)))
    );
  }

  // م3: فلتر الوسم المختار من الشريط العلوي
  if (tagFilter) {
    list = list.filter((c) => (c.tags || []).includes(tagFilter));
  }

  return list;
}

/**
 * قائمة المصدر قبل البحث والتبويبات — نقل حرفي من جسم filteredConversations:
 * منظور الخط الفردي بلا دمج وبلا فرز، ومنظور «كل الخطوط» بدمج المجموعات فقط
 * (قرار المالك: الفردية تبقى منفصلة لكل خط) مع فرز بالأحدث.
 */
export function buildSourceList(
  scoped: ConversationItem[],
  lineFilter: string,
  getLineDisplayTitle: (name: string) => string
): ConversationItem[] {
  if (lineFilter !== 'all') {
    // منظور الخط الفردي: خطه وحده مع إزالة تكرار نسخ الجهة نفسها عليه.
    return mergeDisplayGroups(scoped.filter((c) => c.line_id === lineFilter), getLineDisplayTitle);
  }

  // قرار المالك: المجموعات فقط تُدمج — الفردية تبقى منفصلة لكل خط وتُرد من خطها الوارد.
  // قاعدة مجموعة العرض الصارمة (2026-12-01): الدمج عبر lib/inbox/displayGroups —
  // الإسناد لا يختفي من أي نسخة، والصورة/الاسم الحقيقيان يغلبان، والأعلام باتحاد.
  const sourceList = mergeDisplayGroups(scoped, getLineDisplayTitle);
  sourceList.sort((a, b) => (b.last_customer_message_timestamp || 0) - (a.last_customer_message_timestamp || 0));
  return sourceList;
}

/**
 * مطابقة البحث النصي — توحيد عربي (spec D عبر lib/inbox/arabicSearch):
 * الهمزات/ة/ى والأرقام المشرقية تُقارَن موحّدة على العنوان ومعاينة آخر
 * رسالة والهاتف، فتطابق «احمد» كلمةَ «أحمد» والرقم اللاتيني نظيره العربي.
 */
export function matchesSearch(c: ConversationItem, searchQuery: string): boolean {
  return (
    arabicIncludes(c.title, searchQuery) ||
    arabicIncludes(c.phone_or_jid, searchQuery) ||
    arabicIncludes(c.last_message_text, searchQuery)
  );
}

/**
 * مسند التبويب — نقل حرفي من سلسلة شروط filteredConversations.
 * يُستخدَم للتصفية وللعدّادات معاً حتى يطابق العدّاد المحادثات الظاهرة.
 *
 * استثناء FIX-OPS الموثّق في ترويسة الملف: طوابير العمل الثلاثة
 * (unassigned/unread/rescue) تستبعد status='resolved'.
 */
export function matchesFilterTab(
  c: ConversationItem,
  filterTab: ConversationFilterTab,
  user: ScopeUser | null | undefined,
  now: number
): boolean {
  // WP9: المحذوفة إلى السلة خارج كل تبويب وعدّاد حتى تُستعاد من وحدة السلة
  if (c.is_trashed) return false;
  if (isChannelOrCommunity(c)) return filterTab === 'channels'; if (filterTab === 'channels') return false;
  // WP9: المؤرشفة (لهذا الموظف) تعيش في تبويبها فقط وتخرج من كل الباقي
  if (filterTab === 'archived') return !!c.is_archived;
  if (c.is_archived) return false;
  if (filterTab === 'mine') return c.assigned_staff_name === user?.full_name || (c as any).assigned_staff_id === user?.id;
  if (filterTab === 'unassigned') return c.status !== 'resolved' && !(c as any).assigned_staff_id && (!c.assigned_staff_name || c.assigned_staff_name === 'غير مسند');
  // WP9: المكتومة (لهذا الموظف) خارج «غير مقروءة» وعدّادها له وحده — كتم واتساب صمتٌ شخصي
  if (filterTab === 'unread') return c.status !== 'resolved' && c.unread_count > 0 && !c.is_muted;
  if (filterTab === 'rescue') {
    if (c.status === 'resolved') return false;
    const delay = now - (c.last_customer_message_timestamp || 0);
    return delay >= 15 * 60 * 1000;
  }
  if (filterTab === 'direct') return !c.is_group;
  if (filterTab === 'groups') return c.is_group;
  if (filterTab === 'pinned') return !!c.is_pinned;
  if (filterTab === 'awaiting') {
    if (c.status === 'resolved') return false;
    return !c.last_message_from_me && !!(c.last_customer_message_timestamp || c.last_message_at);
  }
  if (filterTab === 'escalated') return c.status === 'escalated';
  return true;
}

/** تطبيق البحث والتبويب على قائمة المصدر — نقل حرفي من filteredConversations. */
export function filterConversationList(
  sourceList: ConversationItem[],
  opts: {
    searchQuery: string;
    filterTab: ConversationFilterTab;
    user: ScopeUser | null | undefined;
    now: number;
  }
): ConversationItem[] {
  const { searchQuery, filterTab, user, now } = opts;
  return sourceList.filter((c) => {
    if (!matchesSearch(c, searchQuery)) return false;
    return matchesFilterTab(c, filterTab, user, now);
  });
}

export interface ConversationCounts {
  all: number;
  mine: number;
  unassigned: number;
  unread: number;
  rescue: number;
  direct: number;
  groups: number;
  pinned: number;
  awaiting: number;
  escalated: number;
  archived: number; channels: number;
}

/**
 * عدّادات التبويبات من قائمة المصدر المدمجة نفسها (لا من القائمة الخام) —
 * هذا هو إصلاح المرحلة 6 المقرر في الخطة (قرار 1 + القسم 4-4 + القسم 14).
 * قبل الإصلاح: «الكل/غير مسندة/غير مقروء/العملاء/المجموعات» من القائمة
 * الخام المكررة عبر الخطوط، و«المصعدة» من كل المحادثات بلا حصر للنطاق.
 */
export function computeConversationCounts(
  sourceList: ConversationItem[],
  user: ScopeUser | null | undefined,
  now: number
): ConversationCounts {
  const counts: ConversationCounts = {
    // WP9: «الكل» بعدّاد المسند نفسه لا بطول المصدر — حتى لا تدخل المحذوفة/
    // المؤرشفة في الرقم بينما تبويبها لا يعرضها (درس FIX-INBOX-2)
    all: 0,
    mine: 0,
    unassigned: 0,
    unread: 0,
    rescue: 0,
    direct: 0,
    groups: 0,
    pinned: 0,
    awaiting: 0,
    escalated: 0,
    archived: 0, channels: 0,
  };
  for (const c of sourceList) {
    if (matchesFilterTab(c, 'all', user, now)) counts.all++;
    if (matchesFilterTab(c, 'mine', user, now)) counts.mine++;
    if (matchesFilterTab(c, 'unassigned', user, now)) counts.unassigned++;
    if (matchesFilterTab(c, 'unread', user, now)) counts.unread++;
    if (matchesFilterTab(c, 'rescue', user, now)) counts.rescue++;
    if (matchesFilterTab(c, 'direct', user, now)) counts.direct++;
    if (matchesFilterTab(c, 'groups', user, now)) counts.groups++;
    if (matchesFilterTab(c, 'pinned', user, now)) counts.pinned++;
    if (matchesFilterTab(c, 'awaiting', user, now)) counts.awaiting++;
    if (matchesFilterTab(c, 'escalated', user, now)) counts.escalated++;
    if (matchesFilterTab(c, 'archived', user, now)) counts.archived++; if (matchesFilterTab(c, 'channels', user, now)) counts.channels++;
  }
  return counts;
}

/** عدّ المحادثات لكل خط من القائمة المحصورة — كما كان inline في الشريط العلوي. */
export function countConversationsByLine(scoped: ConversationItem[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of scoped) {
    counts[c.line_id] = (counts[c.line_id] || 0) + 1;
  }
  return counts;
}
