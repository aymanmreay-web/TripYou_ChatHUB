/**
 * R-0 / G-3 — وقت الرسالة الحقيقي في واتساب (قراءة فقط، بلا مساس بمسار التخزين).
 *
 * `hub.messages.created_at` هو وقت الاستقبال/التخزين لا وقت الإرسال الفعلي.
 * الوقت الحقيقي يعيش داخل `raw_payload.messageTimestamp` (ثوانٍ epoch من
 * Evolution — الحقل نفسه الذي تستعمله lib/inbox/messageMapping.ts للعرض).
 *
 * التغطية المقاسة حياً (2026-11-24): 2,103 من 2,202 رسالة (95.5٪) تحمل
 * الحقل. الصفوف الفاقدة تبقى على `created_at` وتُوسم «تقريبي» في الصيغ.
 *
 * العمود `hub.messages.wa_at` + التعبئة الخلفية + الاستخراج عند التخزين
 * مقترح SQL (coordination/proposals/R-0.md — Q-025)؛ حتى يُطبَّق يُستخرج
 * الوقت عند القراءة بهذه الدوال وبمقابلها في SQL (FIRST_RESPONSE_CTES).
 */

/** استخراج طابع واتساب (epoch ثوانٍ) من الحمولة الخام — null عند غيابه/فساده */
export function extractWaTimestampSeconds(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const v: unknown = (raw as Record<string, unknown>).messageTimestamp;
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  if (!Number.isFinite(n)) return null;
  // طوابع Evolution بالثواني (10 خانات تقريباً)؛ ما دون 2001 أو فوق 2100 مرفوض
  if (n < 978307200 || n > 4102444800) return null;
  return Math.floor(n);
}

/** وقت الرسالة الفعّال: طابع واتساب الحقيقي إن وُجد، وإلا وقت التخزين */
export function effectiveMessageTime(raw: unknown, createdAt: Date | string): Date {
  const sec = extractWaTimestampSeconds(raw);
  if (sec !== null) return new Date(sec * 1000);
  return createdAt instanceof Date ? createdAt : new Date(createdAt);
}

/** هل الوقت المعروض تقريبي (من وقت التخزين لا من واتساب)؟ */
export function isApproximateTime(raw: unknown): boolean {
  return extractWaTimestampSeconds(raw) === null;
}

/**
 * مقابل SQL للاستخراج — يُستعمل داخل استعلامات التقارير حتى هبوط عمود wa_at.
 * يحرس ضد القيم غير الرقمية بنمط صارم قبل التحويل.
 */
export const WA_AT_SQL = (alias: string) =>
  `case when ${alias}.raw_payload->>'messageTimestamp' ~ '^[0-9]{9,11}$'
        then to_timestamp((${alias}.raw_payload->>'messageTimestamp')::bigint)
        else null end`;

/** وقت فعّال في SQL: wa_at المستخرج وإلا created_at */
export const EFFECTIVE_AT_SQL = (alias: string) =>
  `coalesce(${WA_AT_SQL(alias)}, ${alias}.created_at)`;
