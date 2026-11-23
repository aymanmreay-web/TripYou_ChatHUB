/**
 * منطق تأكيد الحذف النهائي على خطوتين (HUB-103، القسم 16-هـ) — دوال نقية.
 * الخطوة 1: الخادم يصدر رمزاً عشوائياً ويخزّن بصمته (SHA-256) مع انتهاء قصير.
 * الخطوة 2: لا تنفيذ إلا برمز صالح غير منتهٍ + كتابة كلمة «حذف» حرفياً.
 * توليد العشوائية والبصمة الفعلية يحدث في الخادم (node:crypto)؛ هنا قواعد التحقق فقط.
 */
import { PURGE_TOKEN_TTL_MINUTES, PURGE_TYPED_WORD } from './types';

export interface PurgeTokenRecord {
  /** بصمة SHA-256 للرمز (لا يُخزَّن الرمز نفسه) */
  token_hash: string;
  item_id: string;
  staff_id: string;
  expires_at: string; // ISO
}

/** هل انتهت صلاحية سجل الرمز؟ سجل فاسد التاريخ = منتهٍ (فشل آمن) */
export function isTokenExpired(record: Pick<PurgeTokenRecord, 'expires_at'>, now: Date = new Date()): boolean {
  const t = new Date(record.expires_at).getTime();
  return Number.isNaN(t) || t <= now.getTime();
}

/** لحظة انتهاء رمز يصدر الآن */
export function tokenExpiry(from: Date = new Date()): Date {
  return new Date(from.getTime() + PURGE_TOKEN_TTL_MINUTES * 60 * 1000);
}

/** مقارنة بصمات بطول ثابت وبزمن ثابت تقريباً (تجنّب تسريب التوقيت) */
export function hashesEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type PurgeCheck =
  | { ok: true }
  | { ok: false; error: string };

/**
 * التحقق الكامل من الخطوة الثانية:
 * - كلمة التأكيد يجب أن تكون «حذف» حرفياً (بعد قصّ المسافات الطرفية فقط).
 * - الرمز يجب أن يطابق سجلاً لنفس العنصر ونفس الموظف وألا يكون منتهياً.
 */
export function validatePurgeConfirmation(input: {
  typed: unknown;
  tokenHash: string | null;
  record: PurgeTokenRecord | null;
  itemId: string;
  staffId: string;
  now?: Date;
}): PurgeCheck {
  if (typeof input.typed !== 'string' || input.typed.trim() !== PURGE_TYPED_WORD) {
    return { ok: false, error: `للتأكيد اكتب كلمة «${PURGE_TYPED_WORD}» كما هي` };
  }
  if (!input.tokenHash || !input.record) {
    return { ok: false, error: 'رمز التأكيد مفقود أو غير صالح — اطلب رمزاً جديداً من الخطوة الأولى' };
  }
  if (input.record.item_id !== input.itemId) {
    return { ok: false, error: 'رمز التأكيد لا يخص هذا العنصر' };
  }
  if (input.record.staff_id !== input.staffId) {
    return { ok: false, error: 'رمز التأكيد صادر لموظف آخر' };
  }
  if (isTokenExpired(input.record, input.now)) {
    return { ok: false, error: 'انتهت صلاحية رمز التأكيد — اطلب رمزاً جديداً' };
  }
  if (!hashesEqual(input.tokenHash, input.record.token_hash)) {
    return { ok: false, error: 'رمز التأكيد غير صحيح' };
  }
  return { ok: true };
}
