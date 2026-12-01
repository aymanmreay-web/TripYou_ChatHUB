/**
 * مجموعة العرض (Display-Only Group Wrapping) — قاعدة المالك الصارمة
 * 2026-12-01: التغليف للعرض فقط. المجموعة الواحدة (chat_jid منتهٍ بـ
 * ‎@g.us) موجودة في البيانات صفّاً لكل خط من خطوطنا الأعضاء فيها، لكنها
 * تُعرَض مرة واحدة فقط في أي نطاق يضم أحد خطوطها أو كليهما، بخيط واحد
 * مدمج، وأي رسالة من أي خط من خطوطنا في جهة المُرسل دائماً.
 *
 * هذا الملف دوال نقية (تُختبَر في tests/displaygrp):
 * - mergeDisplayGroups: دمج نسخ المجموعة الواحدة في عنصر عرض واحد.
 * - planConversationDelete: أي صفوف تُحذف عند حذف محادثة من الواجهة.
 * - ownLineDigitSet: مجموعة أرقام خطوطنا (من hub.lines.phone_e164)
 *   بصيغة أرقام فقط للمقارنة مع هوية مرسل الرسالة.
 */
import type { ConversationItem } from '../../types';

/** عنوان مجموعة احتياطي مولّد (لا اسم حقيقي) — لا يغلب اسماً حقيقياً من نسخة أخرى */
export function isFallbackGroupTitle(title: string | null | undefined): boolean {
  return /^مجموعة (\(\d+\)|واتساب)$/.test(title || '');
}

/**
 * دمج نسخ مجموعة واحدة (نفس chat_jid، خطوط مختلفة) في عنصر عرض واحد:
 * - الأساس = النسخة الأحدث نشاطاً (آخر رسالة) — حالتها ومعاينتها تسود.
 * - الإسناد لا يختفي أبداً (درس Denis/test5): إن خلت النسخة الأساس من
 *   مسند إليه وحملته نسخة أخرى، يُحمَل منها اسماً ومعرّفاً.
 * - الصورة الحقيقية تغلب: أول avatar_url غير فارغ من النسخ (الأحدث أولاً)
 *   حتى يكون مصدر صورة القائمة هو نفسه مصدر الترويسة.
 * - الاسم الحقيقي يغلب الاسم الاحتياطي المولّد.
 * - غير المقروء يُجمَع، وأعلام القوائم الشخصية (تثبيت/أرشفة/كتم/سلة/قفل)
 *   باتحاد OR — فأي نسخة مثبّتة/محذوفة تجعل العرض كذلك.
 */
export function mergeDisplayGroupCopies(
  copies: ConversationItem[],
  getLineDisplayTitle: (name: string) => string
): ConversationItem {
  if (copies.length === 1) {
    const primary = copies[0];
    return {
      ...primary,
      available_lines: Array.from(new Set([primary.line_id, ...(primary.available_lines || [])])),
    };
  }
  // الأساس = الأحدث نشاطاً، وعند التعادل تفوز النسخة الأتية لاحقاً في
  // القائمة (دلالة الدمج الشكلي القائمة قبل هذه الحزمة — مثبّتة في
  // tests/inbox)، وترتيب الخطوط بترتيب أول ظهور لها في القائمة.
  let primary = copies[0];
  for (const c of copies.slice(1)) {
    if ((c.last_customer_message_timestamp || 0) >= (primary.last_customer_message_timestamp || 0)) {
      primary = c;
    }
  }
  const lines = Array.from(
    new Set(copies.flatMap((c) => [c.line_id, ...(c.available_lines || [])]).filter(Boolean))
  ) as string[];
  // تفضيلات العرض تُفحص من الأساس أولاً ثم بقية النسخ بترتيب القائمة
  const prefOrder = [primary, ...copies.filter((c) => c !== primary)];
  const withAssignee = prefOrder.find((c) => (c as any).assigned_staff_id || c.assigned_staff_name);
  const withAvatar = prefOrder.find((c) => c.avatar_url);
  const withRealTitle = prefOrder.find((c) => !isFallbackGroupTitle(c.title));
  const sorted = prefOrder;
  const title =
    !isFallbackGroupTitle(primary.title) || !withRealTitle ? primary.title : withRealTitle.title;
  return {
    ...primary,
    id: `unified__${primary.chat_jid}`,
    title,
    avatar_url: withAvatar?.avatar_url || primary.avatar_url,
    avatar_letter: title?.charAt(0) || primary.avatar_letter,
    assigned_staff_id:
      (primary as any).assigned_staff_id || (withAssignee as any)?.assigned_staff_id,
    assigned_staff_name: (primary as any).assigned_staff_id
      ? primary.assigned_staff_name
      : withAssignee?.assigned_staff_name || primary.assigned_staff_name,
    unread_count: sorted.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    available_lines: lines,
    line_id: primary.line_id,
    line_title: lines.map((l) => getLineDisplayTitle(l)).join(' • '),
    is_pinned: sorted.some((c) => !!c.is_pinned),
    is_archived: sorted.length > 0 && sorted.every((c) => !!c.is_archived),
    is_muted: sorted.some((c) => !!c.is_muted),
    is_trashed: sorted.some((c) => !!c.is_trashed),
    is_locked: sorted.some((c) => !!c.is_locked),
  } as ConversationItem;
}

/**
 * دمج قائمة كاملة: المجموعات تُدمج بمفتاح chat_jid وحده، والمحادثات
 * الفردية تمر كما هي (قرار المالك السابق: الفردية منفصلة لكل خط).
 */
export function mergeDisplayGroups(
  items: ConversationItem[],
  getLineDisplayTitle: (name: string) => string
): ConversationItem[] {
  const byKey = new Map<string, ConversationItem | ConversationItem[]>();
  const order: string[] = [];
  for (const item of items) {
    if (!item.is_group) {
      const k = `dm:${item.id}`;
      byKey.set(k, item);
      order.push(k);
      continue;
    }
    const k = `grp:${item.chat_jid}`;
    const existing = byKey.get(k);
    if (!existing) {
      byKey.set(k, [item]);
      order.push(k);
    } else if (Array.isArray(existing)) {
      existing.push(item);
    }
  }
  return order.map((k) => {
    const v = byKey.get(k)!;
    return Array.isArray(v) ? mergeDisplayGroupCopies(v, getLineDisplayTitle) : v;
  });
}

export interface ConversationRowRef {
  id: string;
  chat_jid: string;
  instance: string;
}

/**
 * خطة حذف محادثة من ChatHUB: مجموعة العرض تُحذف كل نسخها (كل الخطوط)
 * حتى لا تعود من خطها التوأم؛ المحادثة الفردية يُحذف صف خطّها المطلوب
 * فقط (الفردية منفصلة لكل خط أصلاً).
 */
export function planConversationDelete(
  rows: ConversationRowRef[],
  chatJid: string,
  instance: string
): ConversationRowRef[] {
  const mine = rows.filter((r) => r.chat_jid === chatJid);
  if (chatJid.endsWith('@g.us')) return mine;
  return mine.filter((r) => r.instance === instance);
}

/** أرقام خطوطنا بصيغة أرقام فقط — للمقارنة مع هوية المرسل في الرسائل */
export function ownLineDigitSet(phones: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  for (const p of phones) {
    const d = String(p || '').replace(/\D/g, '');
    if (d) out.add(d);
  }
  return out;
}
