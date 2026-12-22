/**
 * روابط عمق المحادثات ?chat=<jid> — عقد موحّد لسطح المكتب والجوال (P16).
 *
 * الخلفية: إشعارات الإسناد والمفضلة واللوحة تحمل رابط /inbox?chat=<jid>،
 * وكان المستهلك الوحيد لهذا الباراميتر في طبقة سطح المكتب فقط
 * (NativeChatInbox + useInboxData) — طبقة الجوال لم تقرأه أبداً فلا تفتح
 * المحادثة المسندة على الهاتف. هنا تُجمَع قواعد العقد في مكان واحد حتى
 * لا تتباعد الطبقتان: الالتقاط من الرابط، ترتيب المطابقة، وحسم
 * «انتظار/فتح/خارج النطاق» بناءً على اكتمال تحميل القائمة — لا على
 * مهلات زمنية (مهلة الخمس ثوانٍ القديمة كانت تُسقط الهدف المعلّق قبل
 * وصول القائمة المتأخرة فلا تُفتح المحادثة أبداً).
 */
import type { ConversationItem } from '../../types';

/** رسالة «خارج النطاق» — نفس نص سطح المكتب حرفياً */
export const DEEP_LINK_OUT_OF_SCOPE_MESSAGE =
  'لم تُوجد المحادثة في نطاق صندوقك الحالي — افتح صندوقها أو خطها';

/** قراءة باراميتر المحادثة من رابط الصفحة الحالي (null عند غيابه) */
export function readChatDeepLinkParam(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    // جهات الاتصال تربط بـ ?phone=<رقم أو jid> — نفس عقد الفتح، والمطابقة
    // الرقمية في findDeepLinkTarget تحسمه للمحادثة الصحيحة.
    return params.get('chat') || params.get('phone');
  } catch {
    return null;
  }
}

/** حذف باراميتر المحادثة من الرابط دون إعادة تحميل — حتى لا يعيد التنقّل فتحها */
export function stripChatDeepLinkParam(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('chat');
    url.searchParams.delete('phone');
    window.history.replaceState({}, '', url.toString());
  } catch { /* صامت */ }
}

/**
 * مطابقة الهدف داخل القائمة — نفس ترتيب مستهلك سطح المكتب حرفياً:
 * jid كامل → المعرّف → لاحقة المعرّف الموحّد (__<jid>) → أرقام الهاتف.
 * التطابق الدقيق أولاً دائماً: محادثات @lid تُفتح بمعرّفها الكامل قبل أي
 * fallback رقمي (أرقام الـ lid قد ترد داخل أرقام محادثات أخرى).
 */
export function findDeepLinkTarget(
  conversations: ConversationItem[],
  wanted: string
): ConversationItem | undefined {
  const norm = (s: string) => (s || '').trim().toLowerCase();
  const w = norm(wanted);
  if (!w) return undefined;
  const wantedDigits = wanted.replace(/\D/g, '');
  return (
    conversations.find((c) => norm(c.chat_jid) === w) ||
    conversations.find((c) => norm(c.id) === w) ||
    conversations.find((c) => norm(c.id).endsWith(`__${w}`)) ||
    (wantedDigits.length >= 7
      ? conversations.find((c) => (c.chat_jid || '').replace(/\D/g, '').includes(wantedDigits))
      : undefined)
  );
}

export type DeepLinkResolution =
  | { action: 'idle' }
  | { action: 'wait' }
  | { action: 'open'; target: ConversationItem }
  | { action: 'miss' };

/**
 * حسم الرابط العميق:
 * - لا هدف معلّق → idle.
 * - الهدف موجود في القائمة الحالية (حتى لو من كاش بانتظار التحديث) → open.
 * - الهدف غائب وما زال التحميل جارياً أو لم يكتمل أي تحميل بعد → wait
 *   (الهدف المعلّق يبقى حياً — لا يُسقَط بمهلة زمنية).
 * - الهدف غائب بعد اكتمال تحميل القائمة وعدم وجود تحميل جارٍ → miss
 *   (خارج النطاق فعلاً — تُعرض الرسالة للمستخدم، لا صمت).
 */
export function resolveChatDeepLink(args: {
  wanted: string | null;
  loadingChats: boolean;
  listLoaded: boolean;
  conversations: ConversationItem[];
}): DeepLinkResolution {
  const { wanted, loadingChats, listLoaded, conversations } = args;
  if (!wanted) return { action: 'idle' };
  const target = findDeepLinkTarget(conversations, wanted);
  if (target) return { action: 'open', target };
  if (loadingChats || !listLoaded) return { action: 'wait' };
  return { action: 'miss' };
}
