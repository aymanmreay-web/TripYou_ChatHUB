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
import { dmDedupeKey, mergeDmCopies } from './dmDedupe';
export { isRawDisplayTitle } from './dmDedupe';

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
 * دمج قائمة كاملة: المجموعات تُدمج بمفتاح chat_jid وحده، والفردية
 * منفصلة لكل خط مع إزالة تكرار نسخ الجهة نفسها على الخط نفسه.
 */
export function mergeDisplayGroups(
  items: ConversationItem[],
  getLineDisplayTitle: (name: string) => string
): ConversationItem[] {
  const byKey = new Map<string, ConversationItem[]>();
  const order: string[] = [];
  for (const item of items) {
    const k = item.is_group ? `grp:${item.chat_jid}` : dmDedupeKey(item);
    const existing = byKey.get(k);
    if (!existing) {
      byKey.set(k, [item]);
      order.push(k);
    } else {
      existing.push(item);
    }
  }
  return order.map((k) => {
    const copies = byKey.get(k)!;
    return copies[0].is_group
      ? mergeDisplayGroupCopies(copies, getLineDisplayTitle)
      : mergeDmCopies(copies);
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

/** صف عضو مجموعة كما يرجع من استعلام الأعضاء (نسخة عن كل خط عضو) */
export interface GroupMemberRow {
  participant_jid?: string | null;
  phone_number?: string | null;
  participant_name?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  is_admin?: boolean | string | null;
  is_super_admin?: boolean | string | null;
  is_our_line?: boolean | string | null;
  our_line_title?: string | null;
  instance_name?: string | null;
  [key: string]: unknown;
}

/**
 * دمج أعضاء مجموعة العرض: السجل يخزّن الأعضاء نسخةً عن كل خط عضو في
 * المجموعة، فتظهر كل شخصية مرتين بشارتَي خط متضاربتين (دليل المالك
 * 19:11: أعضاء test5 ظهروا 6 وهم 3). الدمج بمفتاح رقم الهاتف المُسوّى
 * (أرقام فقط)، وعند غيابه بهوية المشارك: شخص واحد = صف واحد، رتبة
 * المشرف/المشرف العام تُحفظ إن حملتها أي نسخة، وشارة «خطّنا» تُحسم من
 * النسخة التي أثبتتها فعلاً فلا تتضارب الشارات. الترتيب = أول ظهور.
 */
export function mergeGroupMemberRows<T extends GroupMemberRow>(rows: T[]): T[] {
  const byKey = new Map<string, T>();
  const order: string[] = [];
  for (const row of rows || []) {
    const phone = String(row.phone_number || '').replace(/\D/g, '');
    const key = phone || String(row.participant_jid || '');
    if (!key) continue;
    const kept = byKey.get(key);
    if (!kept) {
      byKey.set(key, { ...row });
      order.push(key);
      continue;
    }
    const truthy = (v: unknown) => v === true || v === 'true';
    if (truthy(row.is_admin)) (kept as GroupMemberRow).is_admin = true;
    if (truthy(row.is_super_admin)) (kept as GroupMemberRow).is_super_admin = true;
    if (!kept.display_name && row.display_name) kept.display_name = row.display_name;
    if (!kept.participant_name && row.participant_name) kept.participant_name = row.participant_name;
    if (!kept.avatar_url && row.avatar_url) kept.avatar_url = row.avatar_url;
    if (!kept.phone_number && row.phone_number) kept.phone_number = row.phone_number;
    // شارة خطّنا: تُؤخذ من النسخة المُثبتة (is_our_line) — لا من نسخة عشوائية
    if (truthy(row.is_our_line) && !truthy(kept.is_our_line)) {
      (kept as GroupMemberRow).is_our_line = true;
      if (row.our_line_title) kept.our_line_title = row.our_line_title;
    } else if (!kept.our_line_title && row.our_line_title && truthy(kept.is_our_line)) {
      kept.our_line_title = row.our_line_title;
    }
  }
  return order.map((k) => byKey.get(k) as T);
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

/**
 * مفتاح هوية الأعلام الشخصية/الحالات (تثبيت/أرشفة/سلة) عند تطبيقها على
 * عناصر القائمة — تصحيح المالك 2026-12-01 21:14: الدمج للمجموعات فقط.
 * - المجموعة (@g.us): مفتاحها الـjid وحده — العلم على أي نسخة يسري على
 *   العرض المدمج كله (سلوك الحزم السابقة المعتمد).
 * - الفردية: مفتاحها jid + خطّها — نفس العميل على خطين محادثتان
 *   منفصلتان تماماً، فعلم إحداهما لا يمسّ الأخرى أبداً (حذف واحدة كان
 *   يُخفي الثانية لأن الأعلام تُبنى بمفتاح jid وحده).
 * تُبنى المجموعات المرجعية (تثبيتات/أرشيفات الموظف، ومهملات الدفعة)
 * بهذا المفتاح من صفوف تحمل (chat_jid + instance)، وتُفحص عناصر
 * القائمة بالمفتاح نفسه من (chat_jid + line_id).
 */
export function personalFlagKey(
  chatJid: string | null | undefined,
  instance?: string | null
): string {
  const jid = String(chatJid || '');
  if (jid.endsWith('@g.us')) return `jid:${jid}`;
  return `dm:${jid}|${String(instance || '')}`;
}
