/**
 * C-1 — محرك الإيقاع v2 (دوال نقية): باقات السرعة، حساب المدة المتوقعة
 * والقيد الرابط، تخطيط جدول الإرسال لكل خط، ونوافذ الإرسال وساعات الهدوء.
 * الصيغ من دراسة الحملات §4؛ الإيقاع القديم (فاصل ثابت 350ms) يُستبدل
 * بفواصل عشوائية ضمن نطاق + دفعات واستراحات + سقوف متعددة الطبقات.
 */
import type { PacingConfig } from './types';

export const PACING_PRESETS: Record<Exclude<PacingConfig['preset'], 'custom'>, Omit<PacingConfig, 'preset' | 'campaign_daily_cap'>> = {
  // حذرة: خط جديد أو جمهور بارد — دراسة §4-ب
  cautious: { delay_min_sec: 45, delay_max_sec: 90, batch_size: 15, batch_pause_min: 10 },
  // متوازنة: الافتراضية لجمهور مختلط
  balanced: { delay_min_sec: 20, delay_max_sec: 45, batch_size: 30, batch_pause_min: 5 },
  // سريعة: خط دافئ موثوق وجمهور مشترك متفاعل
  fast: { delay_min_sec: 8, delay_max_sec: 15, batch_size: 50, batch_pause_min: 3 },
};

export const PRESET_LABELS: Record<PacingConfig['preset'], string> = {
  cautious: 'حذرة (خط جديد / جمهور بارد)',
  balanced: 'متوازنة (الافتراضية)',
  fast: 'سريعة (خط دافئ موثوق)',
  custom: 'مخصصة',
};

export const DEFAULT_PACING: PacingConfig = {
  preset: 'balanced',
  ...PACING_PRESETS.balanced,
  campaign_daily_cap: null,
};

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** تطبيع إعداد إيقاع قادم من الواجهة/القاعدة إلى قيم آمنة ضمن حدود معلنة */
export function normalizePacing(raw: unknown): PacingConfig {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const preset = (['cautious', 'balanced', 'fast', 'custom'] as const).includes(r.preset as any)
    ? (r.preset as PacingConfig['preset'])
    : 'balanced';
  const base = preset !== 'custom' ? PACING_PRESETS[preset] : PACING_PRESETS.balanced;
  let delayMin = num(r.delay_min_sec, base.delay_min_sec, 3, 3600);
  let delayMax = num(r.delay_max_sec, base.delay_max_sec, 3, 3600);
  if (delayMax < delayMin) [delayMin, delayMax] = [delayMax, delayMin];
  const capRaw = r.campaign_daily_cap;
  return {
    preset,
    delay_min_sec: delayMin,
    delay_max_sec: delayMax,
    batch_size: Math.round(num(r.batch_size, base.batch_size, 1, 500)),
    batch_pause_min: num(r.batch_pause_min, base.batch_pause_min, 0, 240),
    campaign_daily_cap:
      capRaw === null || capRaw === undefined || capRaw === '' ? null : Math.round(num(capRaw, 0, 1, 1_000_000)) || null,
  };
}

/** متوسط الفاصل الفعلي (ثوانٍ) عند التوزيع المنتظم داخل النطاق */
export function avgDelaySec(p: PacingConfig): number {
  return (p.delay_min_sec + p.delay_max_sec) / 2;
}

/**
 * معدل الخط الواحد (رسالة/دقيقة) — الأصغر بين حد الفاصل وحد الدفعات:
 * دورة الدفعة = batch_size × متوسط الفاصل + الاستراحة.
 */
export function perLineRatePerMin(p: PacingConfig): number {
  const avg = avgDelaySec(p);
  const delayRate = 60 / avg;
  const cycleSec = p.batch_size * avg + p.batch_pause_min * 60;
  const batchRate = cycleSec > 0 ? (p.batch_size / cycleSec) * 60 : delayRate;
  return Math.min(delayRate, batchRate);
}

export interface DurationEstimate {
  recipients: number;
  lines: number;
  combined_rate_per_min: number;
  /** صافي ساعات الإرسال الفعلي المطلوبة */
  send_hours: number;
  /** مجموع السقوف اليومية الفعالة عبر الخطوط (بعد التسخين وسقف الحملة) */
  total_daily_cap: number;
  days_by_daily_cap: number;
  days_by_window: number;
  /** المدة الكلية المتوقعة بالأيام */
  total_days: number;
  /** القيد الرابط: السقف اليومي أم النافذة/المعدل أم لا قيد (تنتهي اليوم) */
  binding: 'daily_cap' | 'window' | 'none';
  binding_label: string;
}

/**
 * حساب «المتوقع والقيد» الذي يعرضه المنشئ قبل الإطلاق (دراسة §4-ج):
 * زمن الحملة ≈ الجمهور ÷ مجموع المعدلات، مقيداً بالسقف اليومي الإجمالي
 * وبساعات النافذة اليومية — أيهما أبطأ هو القيد الرابط.
 */
export function estimateDuration(opts: {
  recipients: number;
  /** السقف اليومي الفعّال لكل خط مشارك (بعد التسخين) */
  line_daily_caps: number[];
  pacing: PacingConfig;
  window_hours_per_day: number;
}): DurationEstimate {
  const recipients = Math.max(0, Math.round(opts.recipients));
  const lines = opts.line_daily_caps.length;
  const rate = perLineRatePerMin(opts.pacing) * Math.max(1, lines);
  const sumCaps = opts.line_daily_caps.reduce((a, b) => a + Math.max(0, b), 0);
  const totalDailyCap = opts.pacing.campaign_daily_cap
    ? Math.min(sumCaps, opts.pacing.campaign_daily_cap)
    : sumCaps;
  const sendHours = rate > 0 ? recipients / rate / 60 : Infinity;
  const windowH = Math.max(1, opts.window_hours_per_day);
  const daysByWindow = Math.max(1, Math.ceil(sendHours / windowH));
  const daysByCap = totalDailyCap > 0 ? Math.max(1, Math.ceil(recipients / totalDailyCap)) : 1;
  const totalDays = Math.max(daysByWindow, daysByCap);
  let binding: DurationEstimate['binding'] = 'none';
  if (totalDays > 1) binding = daysByCap >= daysByWindow ? 'daily_cap' : 'window';
  return {
    recipients,
    lines,
    combined_rate_per_min: Math.round(rate * 100) / 100,
    send_hours: Math.round(sendHours * 10) / 10,
    total_daily_cap: totalDailyCap,
    days_by_daily_cap: daysByCap,
    days_by_window: daysByWindow,
    total_days: totalDays,
    binding,
    binding_label:
      binding === 'daily_cap'
        ? 'القيد الرابط: السقف اليومي للخطوط'
        : binding === 'window'
          ? 'القيد الرابط: نافذة الإرسال والمعدل'
          : 'تنتهي اليوم داخل النافذة',
  };
}

/** مولّد أرقام قابل للبذر — للاختبارات الحتمية ولتخطيط الجدول */
export function seededRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** فاصل عشوائي واحد داخل النطاق (ثوانٍ) */
export function randomDelaySec(p: PacingConfig, rng: () => number = Math.random): number {
  return p.delay_min_sec + rng() * (p.delay_max_sec - p.delay_min_sec);
}

/**
 * تخطيط جدول إرسال خط واحد: إزاحات زمنية (ثوانٍ من البداية) لكل رسالة،
 * بفواصل عشوائية واستراحات دفعات. يُستخدم لختم next_send_at عند توفر
 * العمود، وللمحاكاة في الواجهة والاختبارات.
 */
export function planSchedule(count: number, p: PacingConfig, rng: () => number = Math.random): number[] {
  const out: number[] = [];
  let t = 0;
  for (let i = 0; i < count; i++) {
    if (i > 0) {
      t += randomDelaySec(p, rng);
      if (i % p.batch_size === 0) t += p.batch_pause_min * 60;
    }
    out.push(Math.round(t));
  }
  return out;
}

/** هل اللحظة داخل نافذة إرسال (من–إلى بالساعات) في منطقة زمنية معينة؟ */
export function inSendWindow(now: Date, fromHour: number, toHour: number, timezone: string): boolean {
  const h = Number(
    new Date(now).toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: timezone })
  );
  if (fromHour <= toHour) return h >= fromHour && h < toHour;
  return h >= fromHour || h < toHour; // نافذة تعبر منتصف الليل
}

/** ساعات النافذة اليومية (لأجل حساب المدة) — نافذة 9→17 = 8 ساعات */
export function windowHours(fromHour: number, toHour: number): number {
  const d = toHour - fromHour;
  return d > 0 ? d : d + 24;
}

/**
 * لحظة بداية النافذة التالية عند الخروج عنها (لترحيل الجدول):
 * نبحث أماماً بدقة الساعة حتى أول لحظة داخل النافذة.
 */
export function nextWindowStart(from: Date, fromHour: number, toHour: number, timezone: string): Date {
  const t = new Date(from);
  for (let i = 0; i < 48; i++) {
    if (inSendWindow(t, fromHour, toHour, timezone)) return t;
    t.setTime(t.getTime() + 30 * 60 * 1000);
    t.setSeconds(0, 0);
  }
  return t;
}
