/**
 * أهلية إرسال نموذج الرضا بعد اعتماد الحلّ (CSAT-1) — دوال نقية.
 *
 * قواعد منع الإزعاج المعتمدة من المالك (2026-11-23 «موافق» على صورة
 * النموذج وقاعدة العيّنة): يُرسل النموذج لكل حلٍّ معتمد من المشرف، مع:
 *  - حد أقصى مرة واحدة كل 7 أيام للعميل الواحد (حسب جهة الاتصال،
 *    عبر كل الخطوط والمحادثات).
 *  - لا إرسال للمحادثات القصيرة جداً: أقل من رسالتَي عميل واردتين
 *    (CSAT_MIN_CLIENT_MESSAGES = 2) — محادثة بلا تفاعل حقيقي لا معنى
 *    لتقييمها، وإزعاج صاحبها خطر على الخط.
 *  - لا إرسال للمحادثات الموسومة سبام/محظورة: لا يوجد عمود مخصص في
 *    المخطط الحالي، فالعلم هو وسم محادثة بمفتاح spam/blocked (أو
 *    الاسم العربي سبام/محظور) — يُوثَّق هذا في مقترح CSAT-1 كهامش.
 *  - لا إرسال للمجموعات إطلاقاً (النموذج فردي بطبيعته).
 * كل تخطٍّ يُسجَّل في csat_sends بحالة skipped وسببه — لا صمت.
 */

export const CSAT_COOLDOWN_DAYS = 7;
export const CSAT_MIN_CLIENT_MESSAGES = 2;
export const SPAM_TAG_KEYS = ['spam', 'blocked', 'سبام', 'محظور', 'حظر'];

export type CsatSkipReason = 'group' | 'too_short' | 'spam_flagged' | 'cooldown';

export const CSAT_SKIP_LABELS: Record<CsatSkipReason, string> = {
  group: 'محادثة مجموعة — لا يُرسل نموذج فردي',
  too_short: 'محادثة قصيرة جداً (أقل من رسالتَي عميل)',
  spam_flagged: 'محادثة موسومة سبام/محظورة',
  cooldown: 'أُرسل نموذج لهذا العميل خلال آخر 7 أيام',
};

export interface CsatEligibilityInput {
  isGroup: boolean;
  /** عدد رسائل العميل الواردة في المحادثة (direction='in') */
  clientMessageCount: number;
  /** مفاتيح/أسماء وسوم المحادثة الحالية */
  tagKeys: string[];
  /** وقت آخر إرسال ناجح (sent) لهذا العميل على أي خط، أو null */
  lastSentAt: string | Date | null;
  now: Date;
}

export type CsatEligibility =
  | { send: true }
  | { send: false; reason: CsatSkipReason };

export function evaluateCsatEligibility(input: CsatEligibilityInput): CsatEligibility {
  if (input.isGroup) return { send: false, reason: 'group' };
  const tags = (input.tagKeys || []).map((t) => String(t).trim().toLowerCase());
  if (tags.some((t) => SPAM_TAG_KEYS.includes(t))) return { send: false, reason: 'spam_flagged' };
  if (input.clientMessageCount < CSAT_MIN_CLIENT_MESSAGES) return { send: false, reason: 'too_short' };
  if (input.lastSentAt) {
    const last = input.lastSentAt instanceof Date ? input.lastSentAt : new Date(input.lastSentAt);
    const diffMs = input.now.getTime() - last.getTime();
    if (Number.isFinite(diffMs) && diffMs < CSAT_COOLDOWN_DAYS * 24 * 60 * 60 * 1000) {
      return { send: false, reason: 'cooldown' };
    }
  }
  return { send: true };
}
