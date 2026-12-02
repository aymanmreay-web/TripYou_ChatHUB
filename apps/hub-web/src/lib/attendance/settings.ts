/**
 * إعدادات «زمن العمل» (ATT-1، دراسة م-3 وم-4-هـ) — دوال نقية.
 * التخزين: hub.app_settings بالمفتاح 'work_time' (نفس نمط التحفيز في
 * 0008) — لا SQL جديد. طبقتان: افتراضي عام يضبطه المدير من الإعدادات،
 * وتجاوز شخصي لكل موظف (hub.staff.timezone — مقترح ATT-1) يغلب العام.
 * الملاذ الأخير المبرمج: Asia/Damascus (منطقة المالك).
 */
import type { WorkTimeSettings } from './types';

export const WORK_TIME_KEY = 'work_time';
export const FALLBACK_TIMEZONE = 'Asia/Damascus';

export const DEFAULT_WORK_TIME: WorkTimeSettings = {
  timezone: FALLBACK_TIMEZONE,
  idle_pause_minutes: 5,
};

/** هل الاسم منطقة IANA صالحة؟ (Intl يرفض غيرها) */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** تطبيع قيمة مخزّنة/قادمة: عتبة الخمول عدد صحيح ضمن 2–30، والمنطقة صالحة أو الافتراضية */
export function normalizeWorkTime(raw: unknown): WorkTimeSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_WORK_TIME };
  const r = raw as Record<string, unknown>;
  const idle =
    typeof r.idle_pause_minutes === 'number' && Number.isFinite(r.idle_pause_minutes)
      ? Math.min(30, Math.max(2, Math.round(r.idle_pause_minutes)))
      : DEFAULT_WORK_TIME.idle_pause_minutes;
  return {
    timezone: isValidTimeZone(r.timezone) ? r.timezone : DEFAULT_WORK_TIME.timezone,
    idle_pause_minutes: idle,
  };
}

export type WorkTimeInputResult =
  | { ok: true; value: WorkTimeSettings }
  | { ok: false; error: string };

/** تحقق جسم حفظ الإعدادات من الواجهة */
export function validateWorkTimeInput(body: unknown): WorkTimeInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, unknown>;
  if ('timezone' in r && !isValidTimeZone(r.timezone)) {
    return { ok: false, error: 'المنطقة الزمنية غير صالحة — اختر منطقة من القائمة' };
  }
  if ('idle_pause_minutes' in r) {
    const v = r.idle_pause_minutes;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 2 || v > 30) {
      return { ok: false, error: 'عتبة إيقاف الخمول يجب أن تكون بين 2 و30 دقيقة' };
    }
  }
  return { ok: true, value: normalizeWorkTime(r) };
}

/**
 * المنطقة الفعّالة لمشاهد: تجاوزه الشخصي إن وُجد وصالح ← الافتراضي
 * العام ← دمشق. تقود: الأوقات المعروضة، حدّ يوم العدّاد، نطاقات التقارير.
 */
export function resolveEffectiveTimezone(
  personal: string | null | undefined,
  system: string | null | undefined
): string {
  if (isValidTimeZone(personal)) return personal;
  if (isValidTimeZone(system)) return system;
  return FALLBACK_TIMEZONE;
}

/**
 * الاسم العربي المعروض لمنطقة زمنية من القائمة الشائعة (مثل «دمشق
 * (سوريا)») — لعرض «بتوقيت …» في الواجهات من الإعداد الفعلي لا من نص
 * ثابت. منطقة صالحة غير مدرجة تُعاد كما هي (معرّف IANA نفسه).
 */
export function tzDisplayName(tz: string | null | undefined): string {
  if (!tz) return COMMON_TIMEZONES[0].label;
  return COMMON_TIMEZONES.find((t) => t.value === tz)?.label ?? tz;
}

/** قائمة مناطق مقترحة للواجهتين (عام/شخصي) — القيمة الفعلية أي IANA صالحة */
export const COMMON_TIMEZONES: Array<{ value: string; label: string }> = [
  { value: 'Asia/Damascus', label: 'دمشق (سوريا)' },
  { value: 'Asia/Riyadh', label: 'الرياض (السعودية)' },
  { value: 'Asia/Dubai', label: 'دبي (الإمارات)' },
  { value: 'Asia/Beirut', label: 'بيروت (لبنان)' },
  { value: 'Asia/Amman', label: 'عمّان (الأردن)' },
  { value: 'Africa/Cairo', label: 'القاهرة (مصر)' },
  { value: 'Asia/Kuwait', label: 'الكويت' },
  { value: 'Asia/Qatar', label: 'الدوحة (قطر)' },
  { value: 'Europe/Istanbul', label: 'إسطنبول (تركيا)' },
  { value: 'Europe/London', label: 'لندن' },
  { value: 'Europe/Berlin', label: 'برلين' },
  { value: 'America/New_York', label: 'نيويورك' },
  { value: 'UTC', label: 'UTC' },
];
