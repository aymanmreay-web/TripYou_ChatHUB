/**
 * @task إزالة تكرار المحادثات الفردية داخل الخط الواحد (حزمة اللابتوب
 * 2026-12-26): نسخ الجهة نفسها على الخط نفسه (@lid و@s.whatsapp.net
 * أو تكرار مصدر) صف عرض واحد، والفردية تبقى منفصلة لكل خط.
 */
import type { ConversationItem } from '../../types';

/** عنوان خام لا يصلح اسماً معروضاً: معرّف JID أو رقم مجرد أو فارغ */
export function isRawDisplayTitle(title: string | null | undefined): boolean {
  const t = String(title || '').trim();
  return !t || t.includes('@') || /^[0-9+\- ]+$/.test(t);
}

export function dmDedupeKey(item: ConversationItem): string {
  const phone = String(item.phone_or_jid || '').replace(/\D/g, '');
  const jidPhone = item.chat_jid.endsWith('@s.whatsapp.net')
    ? item.chat_jid.replace(/\D/g, '')
    : '';
  const identity = phone.length >= 7 ? phone : jidPhone.length >= 7 ? jidPhone : item.chat_jid;
  return `dm:${item.line_id}:${identity}`;
}

export function mergeDmCopies(copies: ConversationItem[]): ConversationItem {
  if (copies.length === 1) return copies[0];
  let primary = copies[0];
  for (const c of copies.slice(1)) {
    if ((c.last_customer_message_timestamp || 0) >= (primary.last_customer_message_timestamp || 0)) {
      primary = c;
    }
  }
  const prefOrder = [primary, ...copies.filter((c) => c !== primary)];
  const withRealTitle = prefOrder.find((c) => !isRawDisplayTitle(c.title));
  const withAvatar = prefOrder.find((c) => c.avatar_url);
  const title = isRawDisplayTitle(primary.title) && withRealTitle ? withRealTitle.title : primary.title;
  return {
    ...primary,
    title,
    avatar_url: withAvatar?.avatar_url || primary.avatar_url,
    avatar_letter: title?.charAt(0) || primary.avatar_letter,
    // نسخ المحادثة نفسها: غير المقروء لا يُجمع فيتضاعف، بل الأكبر.
    unread_count: Math.max(...copies.map((c) => c.unread_count || 0)),
    is_pinned: copies.some((c) => !!c.is_pinned),
    is_archived: copies.every((c) => !!c.is_archived),
    is_muted: copies.some((c) => !!c.is_muted),
    is_trashed: copies.some((c) => !!c.is_trashed),
    is_locked: copies.some((c) => !!c.is_locked),
  } as ConversationItem;
}

/** اسم مرسل آمن للعرض: المعرف الخام لا يصل السطح أبداً. */
export function safeSenderName(name: string | null | undefined, fallback = 'مشارك'): string {
  const t = String(name || '').trim();
  return isRawDisplayTitle(t) ? fallback : t;
}
