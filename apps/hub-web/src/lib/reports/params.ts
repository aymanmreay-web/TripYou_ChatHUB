/**
 * R-1 — تطبيع معاملات التقارير (نقية): النطاقات الزمنية والحبيبية بتوقيت
 * Asia/Damascus حصراً (لا توقيت خادم صامت — قرار الدراسة قسم 3).
 * كل الأزمنة هنا «محلية ساذجة» بصيغة 'YYYY-MM-DD HH:mm:ss' تُفسَّر في
 * SQL بمنطقة دمشق، فلا يلزم تحويل إزاحات في JS.
 */
import type { Granularity } from './types';

export const REPORTS_TIMEZONE = 'Asia/Damascus';
export const MAX_RANGE_DAYS = 366;

export interface CivilDate { y: number; m: number; d: number }

/* ── حساب مدني للأيام (Hinnant) — بلا أي منطقة زمنية ─────────────────── */
export function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = (m + 9) % 12;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
export function civilFromDays(z: number): CivilDate {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: m <= 2 ? y + 1 : y, m, d };
}
export function addDays(c: CivilDate, n: number): CivilDate {
  return civilFromDays(daysFromCivil(c.y, c.m, c.d) + n);
}
/** يوم الأسبوع ISO: 1 = الاثنين … 7 = الأحد */
export function isoDow(c: CivilDate): number {
  const z = daysFromCivil(c.y, c.m, c.d);
  return ((((z + 3) % 7) + 7) % 7) + 1; // 1970-01-01 كان خميساً (4)
}

const pad = (n: number) => String(n).padStart(2, '0');
export const fmtDate = (c: CivilDate) => `${c.y}-${pad(c.m)}-${pad(c.d)}`;
export const fmtLocal = (c: CivilDate, hh = 0, mm = 0, ss = 0) =>
  `${fmtDate(c)} ${pad(hh)}:${pad(mm)}:${pad(ss)}`;

/** أجزاء «الآن» في دمشق */
export function damascusNowParts(now: Date = new Date()): CivilDate & { hh: number; mm: number; ss: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: REPORTS_TIMEZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { y: get('year'), m: get('month'), d: get('day'), hh: get('hour') % 24, mm: get('minute'), ss: get('second') };
}

export interface ReportRange {
  preset: string;
  fromLocal: string;
  toLocal: string;
  label: string;
}

export const RANGE_PRESETS: Array<{ key: string; label: string }> = [
  { key: 'today', label: 'اليوم' },
  { key: 'yesterday', label: 'أمس' },
  { key: '7d', label: 'آخر 7 أيام' },
  { key: '30d', label: 'آخر 30 يوماً' },
  { key: 'week', label: 'هذا الأسبوع' },
  { key: 'month', label: 'هذا الشهر' },
  { key: 'last_month', label: 'الشهر الماضي' },
  { key: 'custom', label: 'نطاق مخصص' },
];

export function resolveRange(preset: string, customFrom?: string, customTo?: string, now: Date = new Date()): ReportRange {
  const n = damascusNowParts(now);
  const today: CivilDate = { y: n.y, m: n.m, d: n.d };
  const nowLocal = fmtLocal(today, n.hh, n.mm, n.ss);
  switch (preset) {
    case 'yesterday': {
      const y = addDays(today, -1);
      return { preset, fromLocal: fmtLocal(y), toLocal: fmtLocal(today), label: `أمس (${fmtDate(y)})` };
    }
    case '7d': {
      const f = addDays(today, -6);
      return { preset, fromLocal: fmtLocal(f), toLocal: nowLocal, label: `آخر 7 أيام (${fmtDate(f)} ← اليوم)` };
    }
    case '30d': {
      const f = addDays(today, -29);
      return { preset, fromLocal: fmtLocal(f), toLocal: nowLocal, label: `آخر 30 يوماً (${fmtDate(f)} ← اليوم)` };
    }
    case 'week': {
      const f = addDays(today, -(isoDow(today) - 1));
      return { preset, fromLocal: fmtLocal(f), toLocal: nowLocal, label: `هذا الأسبوع (من ${fmtDate(f)})` };
    }
    case 'month': {
      const f: CivilDate = { y: today.y, m: today.m, d: 1 };
      return { preset, fromLocal: fmtLocal(f), toLocal: nowLocal, label: `هذا الشهر (${fmtDate(f)} ← اليوم)` };
    }
    case 'last_month': {
      const firstThis: CivilDate = { y: today.y, m: today.m, d: 1 };
      const firstPrev = civilFromDays(daysFromCivil(firstThis.y, firstThis.m, 1) - 1);
      const fp: CivilDate = { y: firstPrev.y, m: firstPrev.m, d: 1 };
      return { preset, fromLocal: fmtLocal(fp), toLocal: fmtLocal(firstThis), label: `الشهر الماضي (${fmtDate(fp)} ← ${fmtDate(firstThis)})` };
    }
    case 'custom': {
      const f = parseDateOnly(customFrom);
      const t = parseDateOnly(customTo);
      if (!f || !t) return resolveRange('30d', undefined, undefined, now);
      const to = addDays(t, 1);
      return { preset, fromLocal: fmtLocal(f), toLocal: fmtLocal(to), label: `${fmtDate(f)} ← ${fmtDate(t)}` };
    }
    case 'today':
    default:
      return { preset: 'today', fromLocal: fmtLocal(today), toLocal: nowLocal, label: `اليوم (${fmtDate(today)})` };
  }
}

export function parseDateOnly(s?: string | null): CivilDate | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const c = { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  if (c.m < 1 || c.m > 12 || c.d < 1 || c.d > 31) return null;
  const back = civilFromDays(daysFromCivil(c.y, c.m, c.d));
  return back.y === c.y && back.m === c.m && back.d === c.d ? c : null;
}

/** الحبيبية المقترحة من طول النطاق (قرار الدراسة) */
export function autoGranularity(fromLocal: string, toLocal: string): Granularity {
  const spanH = (Date.parse(toLocal.replace(' ', 'T')) - Date.parse(fromLocal.replace(' ', 'T'))) / 3_600_000;
  if (spanH <= 48) return 'hour';
  if (spanH <= 24 * 120) return 'day';
  if (spanH <= 24 * 370) return 'week';
  return 'month';
}

export const GRANULARITY_STEP: Record<Granularity, string> = {
  hour: '1 hour', day: '1 day', week: '1 week', month: '1 month',
};
export const GRANULARITY_LABELS: Record<Granularity, string> = {
  hour: 'بالساعة', day: 'باليوم', week: 'بالأسبوع', month: 'بالشهر',
};

export interface NormalizedParams {
  range: ReportRange;
  granularity: Granularity;
  lineId: string | null;
  staffId: string | null;
  group: boolean | null;
  q: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === 'string' && UUID_RE.test(s);

export type ParamsResult =
  | { ok: true; value: NormalizedParams }
  | { ok: false; error: string };

/** تطبيع معاملات طلب تقرير من معاملات URL */
export function normalizeParams(sp: URLSearchParams, now: Date = new Date()): ParamsResult {
  const preset = sp.get('preset') || '30d';
  if (!RANGE_PRESETS.some((p) => p.key === preset)) {
    return { ok: false, error: 'نطاق زمني غير معروف' };
  }
  const range = resolveRange(preset, sp.get('from') || undefined, sp.get('to') || undefined, now);
  const spanDays =
    (Date.parse(range.toLocal.replace(' ', 'T')) - Date.parse(range.fromLocal.replace(' ', 'T'))) / 86_400_000;
  if (!(spanDays > 0)) return { ok: false, error: 'النطاق الزمني فارغ أو معكوس' };
  if (spanDays > MAX_RANGE_DAYS) {
    return { ok: false, error: `النطاق الأقصى للتقارير ${MAX_RANGE_DAYS} يوماً — قصّر الفترة` };
  }
  const gRaw = sp.get('granularity');
  let granularity: Granularity =
    gRaw === 'hour' || gRaw === 'day' || gRaw === 'week' || gRaw === 'month'
      ? gRaw
      : autoGranularity(range.fromLocal, range.toLocal);
  // حبيبية الساعة على نطاق طويل = آلاف الحاويات — تُخفَّض ليوم حمايةً للمحرك
  if (granularity === 'hour' && spanDays > 2) granularity = 'day';
  const lineId = sp.get('line_id');
  const staffId = sp.get('staff_id');
  if (lineId && !isUuid(lineId)) return { ok: false, error: 'معرّف الخط غير صالح' };
  if (staffId && !isUuid(staffId)) return { ok: false, error: 'معرّف الموظف غير صالح' };
  const groupRaw = sp.get('group');
  return {
    ok: true,
    value: {
      range,
      granularity,
      lineId: lineId || null,
      staffId: staffId || null,
      group: groupRaw === 'true' ? true : groupRaw === 'false' ? false : null,
      q: (sp.get('q') || '').trim().slice(0, 120) || null,
    },
  };
}
