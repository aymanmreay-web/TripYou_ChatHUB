/**
 * مفضلة جهة الاتصال — هوية موحّدة (قرار المالك 2026-12-01 21:21:
 * المفضلة تخص جهة الاتصال نفسها لا نسخة المحادثة على خط بعينه).
 *
 * المشكلة السابقة: نجمة المحادثة كانت تُخزَّن بمفتاح نسخة المحادثة
 * (سطح المكتب: `${instance}__${jid}` لكل خط، والجوال: chat_jid الخام)،
 * فالجهة الواحدة بمحادثتين على خطين تظهر مفضّلة في واحدة ومطفأة في
 * الأخرى، وتتكرر في درج المفضلة.
 *
 * الهوية القانونية هنا:
 * - مجموعة ← معرّف المجموعة نفسه (jid:…@g.us).
 * - فردية برقم حقيقي محلول ← phone:<digits> — يوحّد محادثة الرقم
 *   الحقيقي ومحادثة المعرّف المشفّر @lid للشخص نفسه.
 * - فردية بلا رقم محلول بعد ← jid:<chat_jid> (تراجع صادق).
 *
 * المطابقة تقبل كل الصيغ التاريخية (meta.chat_jid، المعرّف الخام،
 * لاحقة __<jid>) حتى لا تختفي أي مفضلة قائمة عند إعادة الربط،
 * والتبديل ينهار بالمكررات إلى عنصر واحد بالمفتاح القانوني.
 */
import { digitsOnly, isGroupJid } from '../contacts/phoneMatch';

export interface ContactIdentity {
  chatJid: string;
  isGroup?: boolean;
  /** الرقم الحقيقي المحلول للجهة (من /api/contacts/check) إن وُجد */
  resolvedPhone?: string | null;
}

export interface FavoriteLike {
  id: string;
  category: string;
  title?: string;
  subtitle?: string;
  meta?: any;
}

const CHAT_CATEGORIES = new Set(['direct_chat', 'group']);

/** المفتاح القانوني لمفضلة جهة (يُخزَّن item_id في جدول المفضلة) */
export function contactFavoriteKey(identity: ContactIdentity): string {
  const jid = (identity.chatJid || '').trim();
  if (identity.isGroup || isGroupJid(jid)) return `jid:${jid}`;
  const digits = digitsOnly(identity.resolvedPhone);
  if (digits) return `phone:${digits}`;
  return `jid:${jid}`;
}

/** هل يمثّل عنصر مفضلة مخزّن هذه الجهة (بأي صيغة تاريخية)؟ */
export function favoriteMatchesContact(fav: FavoriteLike, identity: ContactIdentity): boolean {
  if (!CHAT_CATEGORIES.has(fav.category)) return false;
  const key = contactFavoriteKey(identity);
  const jid = (identity.chatJid || '').trim();
  if (fav.id === key) return true;
  const meta = fav.meta || {};
  if (meta.contact_key && meta.contact_key === key) return true;
  if (meta.chat_jid && meta.chat_jid === jid) return true;
  if (fav.id === jid) return true;
  if (jid && fav.id.endsWith(`__${jid}`)) return true;
  const digits = digitsOnly(identity.resolvedPhone);
  if (digits) {
    if (meta.chat_jid && meta.chat_jid === `${digits}@s.whatsapp.net`) return true;
    if (digitsOnly(meta.resolved_phone) === digits) return true;
    if (fav.id === `phone:${digits}`) return true;
  }
  return false;
}

/** هل الجهة مفضّلة الآن في قائمة الموظف؟ */
export function isContactFavorited(list: FavoriteLike[], identity: ContactIdentity): boolean {
  return list.some((f) => favoriteMatchesContact(f, identity));
}

export interface ContactFavoritePlan {
  /** الحالة بعد التبديل */
  favorited: boolean;
  /** عناصر قائمة يجب حذفها من الخادم (كل المطابقات عند الإطفاء) */
  remove: { id: string; category: string }[];
  /** العنصر القانوني الوحيد عند الإضاءة */
  add: { id: string; category: string; meta: Record<string, unknown> } | null;
}

/**
 * خطة تبديل مفضلة جهة: مطابقة واحدة أو أكثر (تاريخية/مكررة) ← إطفاء
 * وحذف الكل؛ لا مطابقة ← إضاءة بعنصر قانوني واحد.
 */
export function planContactFavoriteToggle(
  list: FavoriteLike[],
  identity: ContactIdentity
): ContactFavoritePlan {
  const matches = list.filter((f) => favoriteMatchesContact(f, identity));
  if (matches.length > 0) {
    return {
      favorited: false,
      remove: matches.map((f) => ({ id: f.id, category: f.category })),
      add: null,
    };
  }
  const key = contactFavoriteKey(identity);
  const digits = digitsOnly(identity.resolvedPhone);
  return {
    favorited: true,
    remove: [],
    add: {
      id: key,
      category: identity.isGroup || isGroupJid(identity.chatJid) ? 'group' : 'direct_chat',
      meta: {
        chat_jid: identity.chatJid,
        contact_key: key,
        ...(digits ? { resolved_phone: `+${digits}` } : {}),
        is_group: !!(identity.isGroup || isGroupJid(identity.chatJid)),
      },
    },
  };
}
