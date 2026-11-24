/**
 * R-1 — إعدادات التقارير (نقية): تُحفظ في hub.app_settings بالمفتاح
 * 'reports' بنمط إعدادات زمن العمل (ATT-1) — لا SQL جديد.
 * القرارات الافتراضية للمنسق (قابلة للتجاوز بقرار المالك):
 *  - هدف أول الرد الافتراضي العام: 5 دقائق (300 ثانية) — يحرّره المدير
 *    من قسم التقارير نفسه، ويغلبه هدف الموظف الفردي حيثما ضُبط.
 *  - رؤية المدير لصفحة الموظف الحالية (current_route): مخفية — لا يدخل
 *    هذا القسم في مراقبة الصفحات أصلاً (لا يُقرأ staff_presence هنا).
 *  - نطاق المشرف (view_team): قسمه حصراً (staff.department_id).
 */
export const REPORTS_SETTINGS_KEY = 'reports';

export interface ReportsSettings {
  /** هدف أول الرد الافتراضي العام بالثواني */
  first_response_target_sec: number;
}

export const DEFAULT_REPORTS_SETTINGS: ReportsSettings = {
  first_response_target_sec: 300,
};

export const FRT_TARGET_MIN_SEC = 30;
export const FRT_TARGET_MAX_SEC = 3600;

export function normalizeReportsSettings(raw: unknown): ReportsSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_REPORTS_SETTINGS };
  const r = raw as Record<string, unknown>;
  const v = r.first_response_target_sec;
  return {
    first_response_target_sec:
      typeof v === 'number' && Number.isFinite(v)
        ? Math.min(FRT_TARGET_MAX_SEC, Math.max(FRT_TARGET_MIN_SEC, Math.round(v)))
        : DEFAULT_REPORTS_SETTINGS.first_response_target_sec,
  };
}

export type ReportsSettingsInputResult =
  | { ok: true; value: ReportsSettings }
  | { ok: false; error: string };

export function validateReportsSettingsInput(body: unknown): ReportsSettingsInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, unknown>;
  if ('first_response_target_sec' in r) {
    const v = r.first_response_target_sec;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < FRT_TARGET_MIN_SEC || v > FRT_TARGET_MAX_SEC) {
      return {
        ok: false,
        error: `هدف أول الرد يجب أن يكون بين ${FRT_TARGET_MIN_SEC} ثانية و${FRT_TARGET_MAX_SEC / 60} دقيقة`,
      };
    }
  }
  return { ok: true, value: normalizeReportsSettings(r) };
}

/** تنسيق مدة بالثواني لعرض عربي موجز: «5 د» / «90 ث» / «1 س 5 د» */
export function formatDurationSec(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '—';
  const s = Math.round(sec);
  if (s < 60) return `${s} ث`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (m < 60) return rest ? `${m} د ${rest} ث` : `${m} د`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h < 48) return rm ? `${h} س ${rm} د` : `${h} س`;
  const days = s / 86_400;
  const dTxt = days >= 10 ? String(Math.round(days)) : days.toFixed(1).replace(/\.0$/, '');
  return days < 2 ? `${dTxt} يوم` : `${dTxt} أيام`;
}

/** تنسيق دقائق (قد تكون كسرية) */
export function formatMinutes(min: number | null | undefined): string {
  if (min === null || min === undefined || !Number.isFinite(min)) return '—';
  return formatDurationSec(min * 60);
}
