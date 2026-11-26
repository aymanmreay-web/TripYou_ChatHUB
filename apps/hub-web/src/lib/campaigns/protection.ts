/**
 * C-1 — إعدادات حماية الخطوط والحملات (دوال نقية): القيم الافتراضية هي
 * توصيات دراسة الحملات المعتمدة (§7-ب، §8-ج، أسئلة المالك 2 و7)، وكلها
 * قابلة للضبط من المدير في «الإعدادات ← الخطوط والإرسال ← حماية الحملات».
 * التخزين: hub.app_settings بالمفتاح 'campaign_protection' (نمط HUB-103).
 */
import type { ProtectionSettings, WarmupStage } from './types';

export const PROTECTION_KEY = 'campaign_protection';

/** سياسة ساعات الهدوء الموحّدة (قرار المالك 2026-11-26): تُدار من قسم
 * «ساعات الهدوء» في الإعدادات بيد المدير الأعلى فقط، وتُخزَّن داخل إعدادات
 * الحماية نفسها (hub.app_settings بالمفتاح 'campaign_protection') — لا مخزن
 * موازٍ. الافتراضي المعتمد C-1: 22:00–08:00 بتوقيت دمشق. */
export type QuietHours = ProtectionSettings['quiet_hours'];

export const DEFAULT_QUIET_HOURS: QuietHours = {
  enabled: true,
  from_hour: 22,
  to_hour: 8,
  timezone: 'Asia/Damascus',
};

/** تطبيع سياسة ساعات هدوء مخزّنة/قادمة — أي حقل فاسد يعود لافتراضيه */
export function normalizeQuietHours(raw: unknown): QuietHours {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_QUIET_HOURS };
  const qh = raw as Record<string, any>;
  return {
    enabled: qh.enabled !== false,
    from_hour: Math.round(num(qh.from_hour, DEFAULT_QUIET_HOURS.from_hour, 0, 23)),
    to_hour: Math.round(num(qh.to_hour, DEFAULT_QUIET_HOURS.to_hour, 0, 24)),
    timezone:
      typeof qh.timezone === 'string' && qh.timezone ? qh.timezone : DEFAULT_QUIET_HOURS.timezone,
  };
}

export type QuietHoursInputResult = { ok: true; value: QuietHours } | { ok: false; error: string };

/** تحقق جسم حفظ ساعات الهدوء القادم من واجهة قسم «ساعات الهدوء» */
export function validateQuietHoursInput(body: unknown): QuietHoursInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, any>;
  if (r.from_hour !== undefined && !Number.isFinite(Number(r.from_hour))) {
    return { ok: false, error: 'ساعة بدء الهدوء غير صالحة' };
  }
  if (r.to_hour !== undefined && !Number.isFinite(Number(r.to_hour))) {
    return { ok: false, error: 'ساعة انتهاء الهدوء غير صالحة' };
  }
  if (r.from_hour !== undefined && r.to_hour !== undefined && Number(r.from_hour) === Number(r.to_hour)) {
    return { ok: false, error: 'ساعة البدء والانتهاء متطابقتان — اختر نافذة هدوء صالحة' };
  }
  return { ok: true, value: normalizeQuietHours(r) };
}

export const DEFAULT_PROTECTION: ProtectionSettings = {
  approval_threshold: 500,
  approval_for_cold: true,
  global_freq_per_day: 1,
  global_freq_per_week: 3,
  cooldown_days: 0,
  forced_optout_line_cold: true,
  quiet_hours: { ...DEFAULT_QUIET_HOURS },
  breaker: {
    consecutive_failures: 3,
    failure_rate_window: 100,
    failure_rate_max: 0.1,
    optout_rate_max: 0.02,
    optout_min_sample: 50,
  },
  warmup_curve: [
    { up_to_days: 2, cap: 50 },
    { up_to_days: 7, cap: 100 },
    { up_to_days: 14, cap: 200 },
    { up_to_days: 21, cap: 350 },
  ],
  min_health_for_campaign: 30,
};

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeWarmupCurve(raw: unknown): WarmupStage[] {
  if (!Array.isArray(raw) || raw.length === 0) return DEFAULT_PROTECTION.warmup_curve.map((s) => ({ ...s }));
  const stages = raw
    .map((s: any) => ({
      up_to_days: Math.round(num(s?.up_to_days, 0, 1, 365)),
      cap: Math.round(num(s?.cap, 0, 1, 100000)),
    }))
    .filter((s) => s.up_to_days > 0 && s.cap > 0)
    .sort((a, b) => a.up_to_days - b.up_to_days);
  return stages.length > 0 ? stages : DEFAULT_PROTECTION.warmup_curve.map((s) => ({ ...s }));
}

/** تطبيع قيمة مخزّنة/قادمة — أي حقل فاسد يعود لافتراضيه، لا يُكسر الإعداد كله */
export function normalizeProtection(raw: unknown): ProtectionSettings {
  if (!raw || typeof raw !== 'object') return structuredClone(DEFAULT_PROTECTION);
  const r = raw as Record<string, any>;
  const br = (r.breaker || {}) as Record<string, any>;
  return {
    approval_threshold: Math.round(num(r.approval_threshold, DEFAULT_PROTECTION.approval_threshold, 0, 1_000_000)),
    approval_for_cold: r.approval_for_cold !== false,
    global_freq_per_day: Math.round(num(r.global_freq_per_day, 1, 0, 50)),
    global_freq_per_week: Math.round(num(r.global_freq_per_week, 3, 0, 200)),
    cooldown_days: Math.round(num(r.cooldown_days, 0, 0, 365)),
    forced_optout_line_cold: r.forced_optout_line_cold !== false,
    quiet_hours: normalizeQuietHours(r.quiet_hours),
    breaker: {
      consecutive_failures: Math.round(num(br.consecutive_failures, 3, 1, 50)),
      failure_rate_window: Math.round(num(br.failure_rate_window, 100, 10, 10000)),
      failure_rate_max: num(br.failure_rate_max, 0.1, 0.01, 1),
      optout_rate_max: num(br.optout_rate_max, 0.02, 0.001, 1),
      optout_min_sample: Math.round(num(br.optout_min_sample, 50, 1, 10000)),
    },
    warmup_curve: normalizeWarmupCurve(r.warmup_curve),
    min_health_for_campaign: Math.round(num(r.min_health_for_campaign, 30, 0, 100)),
  };
}

export type ProtectionInputResult = { ok: true; value: ProtectionSettings } | { ok: false; error: string };

/** تحقق جسم الحفظ القادم من الواجهة قبل التطبيع والتخزين */
export function validateProtectionInput(body: unknown): ProtectionInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, any>;
  if (r.quiet_hours !== undefined && (typeof r.quiet_hours !== 'object' || r.quiet_hours === null)) {
    return { ok: false, error: 'ساعات الهدوء يجب أن تكون كائناً' };
  }
  if (r.breaker !== undefined && (typeof r.breaker !== 'object' || r.breaker === null)) {
    return { ok: false, error: 'إعدادات قاطع الدائرة يجب أن تكون كائناً' };
  }
  if (r.warmup_curve !== undefined && !Array.isArray(r.warmup_curve)) {
    return { ok: false, error: 'منحنى التسخين يجب أن يكون قائمة مراحل' };
  }
  return { ok: true, value: normalizeProtection(r) };
}

/** عمر الخط بالأيام من تاريخ إنشائه */
export function lineAgeDays(createdAt: string | Date, now: Date): number {
  const ms = now.getTime() - new Date(createdAt).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

/** مرحلة التسخين الحالية للخط (null = خارج التسخين أو تجاوز كل المراحل) */
export function warmupStageFor(ageDays: number, curve: WarmupStage[]): WarmupStage | null {
  for (const s of curve) if (ageDays <= s.up_to_days) return s;
  return null;
}

/**
 * السقف اليومي الفعّال للخط: أثناء التسخين (warmup_until بالمستقبل) يُخفَّض
 * بسقف مرحلته من المنحنى، ويُؤخذ الأصغر بينه وبين daily_cap اليدوي.
 * يعيد null عند غياب أي سقف (غير محدود).
 */
export function effectiveDailyCap(opts: {
  daily_cap: number | null;
  warmup_until: string | Date | null;
  created_at: string | Date;
  settings: ProtectionSettings;
  now: Date;
}): number | null {
  const manual = opts.daily_cap != null && opts.daily_cap > 0 ? opts.daily_cap : null;
  const inWarmup = opts.warmup_until != null && new Date(opts.warmup_until).getTime() > opts.now.getTime();
  if (!inWarmup) return manual;
  const stage = warmupStageFor(lineAgeDays(opts.created_at, opts.now), opts.settings.warmup_curve);
  if (!stage) return manual;
  return manual != null ? Math.min(manual, stage.cap) : stage.cap;
}

/** هل الخط في فترة التسخين الآن؟ */
export function isInWarmup(warmupUntil: string | Date | null, now: Date): boolean {
  return warmupUntil != null && new Date(warmupUntil).getTime() > now.getTime();
}

/** فحص سقف التكرار العالمي على جهة اتصال (من عدّادات قاعدة البيانات) */
export function frequencyAllowed(
  sentLast24h: number,
  sentLast7d: number,
  settings: ProtectionSettings
): { allowed: boolean; reason: 'freq_day' | 'freq_week' | null } {
  if (settings.global_freq_per_day > 0 && sentLast24h >= settings.global_freq_per_day) {
    return { allowed: false, reason: 'freq_day' };
  }
  if (settings.global_freq_per_week > 0 && sentLast7d >= settings.global_freq_per_week) {
    return { allowed: false, reason: 'freq_week' };
  }
  return { allowed: true, reason: null };
}

/** جمهور «بارد»: أقل من نصف جمهوره سبق أن راسلنا (لا تفاعل سابق غالب) */
export const COLD_INBOUND_SHARE = 0.5;
export function isColdAudience(inboundShare: number): boolean {
  return inboundShare < COLD_INBOUND_SHARE;
}

/** قرار موافقة الإطلاق عند الإنشاء (دراسة §8-ج + سؤال المالك 2 بالتوصية المعتمدة) */
export function requiresApproval(
  recipientCount: number,
  inboundShare: number,
  settings: ProtectionSettings
): { required: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (settings.approval_threshold > 0 && recipientCount > settings.approval_threshold) {
    reasons.push(`حجم الجمهور ${recipientCount} يتجاوز عتبة الموافقة ${settings.approval_threshold}`);
  }
  if (settings.approval_for_cold && isColdAudience(inboundShare)) {
    reasons.push('جمهور بارد: أغلب المستلمين بلا تفاعل سابق معنا');
  }
  return { required: reasons.length > 0, reasons };
}
