/**
 * مؤشر الكتابة/التسجيل بالأسماء (wave-2.1 + wave-6.3):
 * حالة موحّدة تصل من بث الخادم (inbox-typing) — من يكتب (بهويات JID)
 * وبأي حالة (composing = يكتب، recording = يسجّل صوتاً) — وتسمية
 * عربية جاهزة للعرض: فردياً باسم المحادثة، وجماعياً باسم المشارك
 * المحلول من بيانات العميل المتاحة (أسماء مرسلي الرسائل أولاً،
 * وعضوية المجموعة إن مرّرها المستدعي، وإلا رقم الهاتف).
 */

export type TypingPresenceState = 'composing' | 'recording';

export interface TypingInfo {
  active: boolean;
  state: TypingPresenceState | null;
  /** هويات المشاركين الكاتبين/المسجّلين كما وصلت من خريطة الحضور */
  jids: string[];
}

export const IDLE_TYPING: TypingInfo = { active: false, state: null, jids: [] };

/** فكّ حمولة بث الكتابة (متوافقة مع الحمولة القديمة {k,c} بلا p/s) */
export function parseTypingPayload(payload: any): TypingInfo {
  if (!payload || payload.c !== 1) return IDLE_TYPING;
  const jids: string[] = Array.isArray(payload.p)
    ? payload.p
        .map((x: any) => (typeof x === 'string' ? x : x?.jid))
        .filter((x: any): x is string => typeof x === 'string' && !!x)
    : [];
  const state: TypingPresenceState =
    payload.s === 'recording' ||
    (Array.isArray(payload.p) && payload.p.some((x: any) => x?.state === 'recording'))
      ? 'recording'
      : 'composing';
  return { active: true, state, jids };
}

function digitsOf(jidLike: unknown): string {
  return String(jidLike || '')
    .replace(/[:@].*$/, '')
    .replace(/\D/g, '');
}

/**
 * حلّ اسم مشارك من رسائل الخيط نفسه: رسالة واردة منه تحمل اسمه
 * (sender_name). المطابقة بالهوية الحرفية أو برقم الهاتف (لهويات
 * ‎@lid‎ يُفحص البديل الهاتفي أيضاً).
 */
export function nameFromMessages(
  jid: string,
  messages: readonly { sender_name?: string | null; key_participant?: string | null; key_participant_alt?: string | null; direction?: string }[]
): string | null {
  const digits = digitsOf(jid);
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m.sender_name) continue;
    if (m.key_participant === jid || m.key_participant_alt === jid) return m.sender_name;
    if (
      digits &&
      (digitsOf(m.key_participant) === digits || digitsOf(m.key_participant_alt) === digits)
    ) {
      return m.sender_name;
    }
  }
  return null;
}

/** تسمية مؤشر الكتابة/التسجيل — null حين لا نشاط */
export function typingLabelFor(
  info: TypingInfo,
  opts: {
    isGroup: boolean;
    /** عنوان المحادثة (للفردي: اسم الطرف الآخر) */
    title?: string | null;
    /** حلّ اسم مشارك من بيانات العميل المتاحة؛ يعيد null عند العجز */
    resolveName?: (jid: string) => string | null;
  }
): string | null {
  if (!info.active) return null;
  const verb = info.state === 'recording' ? 'يسجّل صوتًا الآن…' : 'يكتب الآن…';
  if (!opts.isGroup) {
    return `${opts.title || 'العميل'} ${verb}`;
  }
  const names = info.jids.map((jid) => {
    const resolved = opts.resolveName?.(jid);
    if (resolved) return resolved;
    const digits = digitsOf(jid);
    return digits ? `+${digits}` : 'أحد المشاركين';
  });
  if (names.length === 0) return `أحد المشاركين ${verb}`;
  return `${names.join('، ')} ${verb}`;
}
