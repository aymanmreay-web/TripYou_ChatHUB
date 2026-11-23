/**
 * محرك الورديات والحضور النقي (ATT-1) — كل قواعد المالك هنا كدوال نقية
 * قابلة للاختبار (tests/attendance)، بلا قاعدة بيانات ولا شبكة:
 *  1) الوردية الحاكمة لليوم من الإسنادات المتعددة، والتخصيص يغلب القالب.
 *  2) صيغة إيقاف الخمول: المقاطع تُغلق عند آخر نشاط نفسه (أثر رجعي)،
 *     فلا تدخل ثانية خمول واحدة في العدّاد النشط أبداً.
 *  3) التأخر يُقاس من بداية وردية اليوم نفسها + سماحها هي؛ والغياب هو
 *     غياب أي نشاط داخل نافذة الوردية.
 *  4) كشف التعارض بين إسنادين في نفس اليوم والساعة.
 * اللحظات UTC دائماً، والمنطقة الزمنية قرار عرض وتجميع فقط.
 */
import { addLocalDays, localDayKey, startOfDayInTz, zonedTimeToUtc } from '../tasks/dates';
import type {
  AssignmentOverride,
  DaySummary,
  EffectiveShift,
  GoverningShift,
  OverlapWarning,
  ShiftAssignment,
  ShiftBreak,
  ShiftTemplate,
  ShiftVerdict,
} from './types';

const MIN = 60_000;
const DAY_MIN = 1440;

// ─── أدوات وقت محلية ────────────────────────────────────────────────

/** «HH:MM» → دقائق من منتصف الليل، أو null عند فساد الصيغة */
export function parseHHMM(v: string | null | undefined): number | null {
  if (!v) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** مدة نافذة (من–إلى) بالدقائق مع عبور منتصف الليل: إلى ≤ من ⇒ +يوم */
export function windowDurationMin(startMin: number, endMin: number): number {
  const d = endMin - startMin;
  return d > 0 ? d : d + DAY_MIN;
}

/** يوم الأسبوع المحلي (0=الأحد) للحظة في منطقة معينة */
export function localWeekday(date: Date, timeZone: string): number {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(date);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wd);
}

/** أجزاء التاريخ المحلي (سنة/شهر/يوم) للحظة في منطقة معينة */
function localYMD(date: Date, timeZone: string): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  return { y: get('year'), m: get('month'), d: get('day') };
}

/** لحظة UTC المقابلة لدقائق-من-منتصف-الليل في يوم محلي معيّن */
function dayMinutesToUtc(dayAnchor: Date, minutes: number, timeZone: string): number {
  const { y, m, d } = localYMD(dayAnchor, timeZone);
  const extraDays = Math.floor(minutes / DAY_MIN);
  const within = minutes - extraDays * DAY_MIN;
  const base = zonedTimeToUtc(y, m, d, Math.floor(within / 60), within % 60, timeZone);
  return base.getTime() + extraDays * 86_400_000;
}

// ─── الدمج: التخصيص يغلب القالب ─────────────────────────────────────

export function mergeAssignment(tpl: ShiftTemplate, asg: ShiftAssignment): EffectiveShift {
  const o: AssignmentOverride = asg.override || {};
  const pick = <K extends keyof AssignmentOverride>(key: K, fallback: EffectiveShift[K]): EffectiveShift[K] =>
    (key in o ? (o[key] as EffectiveShift[K]) : fallback);
  return {
    assignment_id: asg.id,
    template_id: tpl.id,
    name: pick('name', tpl.name),
    mode: pick('mode', tpl.mode),
    start_time: pick('start_time', tpl.start_time),
    end_time: pick('end_time', tpl.end_time),
    target_net_minutes: pick('target_net_minutes', tpl.target_net_minutes),
    window_start: pick('window_start', tpl.window_start),
    window_end: pick('window_end', tpl.window_end),
    peak_start: pick('peak_start', tpl.peak_start),
    peak_end: pick('peak_end', tpl.peak_end),
    breaks: pick('breaks', tpl.breaks),
    late_grace_minutes: pick('late_grace_minutes', tpl.late_grace_minutes),
  };
}

/** صافي دقائق وردية فعّالة: المحددة = مدة النافذة − البريكات غير المدفوعة؛ الحرة = هدفها */
export function netMinutesOf(shift: EffectiveShift): number {
  if (shift.mode === 'free') return Math.max(0, shift.target_net_minutes || 0);
  const s = parseHHMM(shift.start_time);
  const e = parseHHMM(shift.end_time);
  if (s === null || e === null) return 0;
  const unpaid = (shift.breaks || [])
    .filter((b) => !b.paid)
    .reduce((sum, b) => sum + Math.max(0, b.minutes || 0), 0);
  return Math.max(0, windowDurationMin(s, e) - unpaid);
}

// ─── الورديات الحاكمة لليوم ─────────────────────────────────────────

function instanceForDay(
  shift: EffectiveShift,
  dayAnchor: Date,
  timeZone: string,
  spillsFromYesterday: boolean
): GoverningShift | null {
  const dayKey = localDayKey(dayAnchor, timeZone);
  const dayStart = startOfDayInTz(dayAnchor, timeZone).getTime();
  if (shift.mode === 'fixed') {
    const s = parseHHMM(shift.start_time);
    const e = parseHHMM(shift.end_time);
    if (s === null || e === null) return null;
    const startMs = dayMinutesToUtc(dayAnchor, s, timeZone);
    const endMs = startMs + windowDurationMin(s, e) * MIN;
    return { shift, startMs, endMs, peakStartMs: null, peakEndMs: null, dayKey, spillsFromYesterday, netMinutes: netMinutesOf(shift) };
  }
  // حر: النافذة إن وُجدت، وإلا اليوم المحلي كله؛ والذروة الإلزامية
  // تُرسى على بداية النافذة (أو بداية اليوم بلا نافذة) بنفس منطق العبور
  const peakOf = (anchorStartMs: number, anchorMin: number | null): { peakStartMs: number | null; peakEndMs: number | null } => {
    const ps = parseHHMM(shift.peak_start);
    const pe = parseHHMM(shift.peak_end);
    if (ps === null || pe === null) return { peakStartMs: null, peakEndMs: null };
    const offset = anchorMin === null ? ps : (ps - anchorMin + DAY_MIN) % DAY_MIN;
    const start = anchorStartMs + offset * MIN;
    return { peakStartMs: start, peakEndMs: start + windowDurationMin(ps, pe) * MIN };
  };
  const ws = parseHHMM(shift.window_start);
  const we = parseHHMM(shift.window_end);
  if (ws !== null && we !== null) {
    const startMs = dayMinutesToUtc(dayAnchor, ws, timeZone);
    const endMs = startMs + windowDurationMin(ws, we) * MIN;
    return { shift, startMs, endMs, ...peakOf(startMs, ws), dayKey, spillsFromYesterday, netMinutes: netMinutesOf(shift) };
  }
  return {
    shift,
    startMs: dayStart,
    endMs: dayStart + 86_400_000,
    ...peakOf(dayStart, null),
    dayKey,
    spillsFromYesterday,
    netMinutes: netMinutesOf(shift),
  };
}

function assignmentActiveOn(asg: ShiftAssignment, dayKey: string): boolean {
  if (asg.active_from && dayKey < asg.active_from) return false;
  if (asg.active_to && dayKey > asg.active_to) return false;
  return true;
}

/**
 * الورديات الحاكمة ليوم محلي: إسنادات تبدأ اليوم (يوم أسبوعها يطابق) +
 * ما بدأ أمس وامتد عابراً منتصف الليل إلى اليوم. الحكم على اليوم يكون
 * ضد هذه النسخ تحديداً — لا ضد قالب عام.
 */
export function governingShifts(
  templates: ShiftTemplate[],
  assignments: ShiftAssignment[],
  staffId: string,
  dayAnchor: Date,
  timeZone: string
): GoverningShift[] {
  const byId = new Map(templates.map((t) => [t.id, t]));
  const out: GoverningShift[] = [];
  const mine = assignments.filter((a) => a.staff_id === staffId);

  const collect = (anchor: Date, spills: boolean) => {
    const wd = localWeekday(anchor, timeZone);
    const key = localDayKey(anchor, timeZone);
    for (const asg of mine) {
      if (!asg.days.includes(wd) || !assignmentActiveOn(asg, key)) continue;
      const tpl = byId.get(asg.template_id);
      if (!tpl) continue;
      const inst = instanceForDay(mergeAssignment(tpl, asg), anchor, timeZone, spills);
      if (!inst) continue;
      // النسخة الممتدة من أمس لا تُحتسب إلا إن كانت ما تزال جارية عند بداية اليوم
      if (spills && inst.endMs <= startOfDayInTz(dayAnchor, timeZone).getTime()) continue;
      out.push(inst);
    }
  };

  collect(dayAnchor, false);
  collect(addLocalDays(dayAnchor, -1, timeZone), true);
  return out.sort((a, b) => a.startMs - b.startMs);
}

/** هدف اليوم بالدقائق = مجموع صافي الورديات الحاكمة (باستثناء الممتدة من أمس: صافيها ليوم بدئها) */
export function dailyTargetMinutes(governing: GoverningShift[]): number {
  return governing
    .filter((g) => !g.spillsFromYesterday)
    .reduce((sum, g) => sum + g.netMinutes, 0);
}

// ─── كشف التعارض بين الإسنادات ──────────────────────────────────────

interface DayInterval {
  assignment_id: string;
  day: number;
  start: number; // دقائق من منتصف الليل، قد تتجاوز 1440 عند العبور
  end: number;
}

function intervalsOf(tpl: ShiftTemplate, asg: ShiftAssignment): DayInterval[] {
  const shift = mergeAssignment(tpl, asg);
  const out: DayInterval[] = [];
  for (const day of asg.days) {
    if (shift.mode === 'fixed') {
      const s = parseHHMM(shift.start_time);
      const e = parseHHMM(shift.end_time);
      if (s === null || e === null) continue;
      out.push({ assignment_id: asg.id, day, start: s, end: s + windowDurationMin(s, e) });
    } else {
      const ws = parseHHMM(shift.window_start);
      const we = parseHHMM(shift.window_end);
      if (ws === null || we === null) continue; // حر بلا نافذة: لا تعارض زمني قابل للكشف
      out.push({ assignment_id: asg.id, day, start: ws, end: ws + windowDurationMin(ws, we) });
    }
  }
  return out;
}

/**
 * تعارض إسنادين لنفس الموظف: تقاطع فترتين في يوم مشترك (معالجة العبور:
 * فترة تعبر منتصف الليل تُقارن أيضاً بصورتها المنزاحة −يوم في يومها التالي).
 */
export function findOverlaps(
  templates: ShiftTemplate[],
  assignments: ShiftAssignment[]
): OverlapWarning[] {
  const byId = new Map(templates.map((t) => [t.id, t]));
  const warnings: OverlapWarning[] = [];
  const list = assignments
    .map((a) => ({ asg: a, iv: byId.get(a.template_id) ? intervalsOf(byId.get(a.template_id)!, a) : [] }))
    .filter((x) => x.iv.length > 0);

  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const A = list[i];
      const B = list[j];
      if (A.asg.staff_id !== B.asg.staff_id) continue;
      for (const ia of A.iv) {
        for (const ib of B.iv) {
          // نفس اليوم، أو فترة عابرة من أحدهما تسقط في يوم الآخر
          const pairs: Array<[DayInterval, DayInterval]> = [];
          if (ia.day === ib.day) pairs.push([ia, ib]);
          if ((ia.day + 1) % 7 === ib.day) pairs.push([{ ...ia, day: ib.day, start: ia.start - DAY_MIN, end: ia.end - DAY_MIN }, ib]);
          if ((ib.day + 1) % 7 === ia.day) pairs.push([ia, { ...ib, day: ia.day, start: ib.start - DAY_MIN, end: ib.end - DAY_MIN }]);
          for (const [x, y] of pairs) {
            const overlap = Math.min(x.end, y.end) - Math.max(x.start, y.start);
            if (overlap > 0) {
              warnings.push({
                a_assignment_id: A.asg.id,
                b_assignment_id: B.asg.id,
                day: x.day,
                overlap_minutes: overlap,
              });
            }
          }
        }
      }
    }
  }
  return warnings;
}

// ─── صيغة الخمول: مقاطع النشاط ──────────────────────────────────────

export interface SessionSpan {
  startMs: number;
  /** نهاية الاتصال المعروفة: ended_at أو آخر نبضة */
  endMs: number;
}

export interface SegmentResult {
  segments: Array<{ startMs: number; endMs: number }>;
  activeMinutes: number;
  idleMinutes: number;
  connectedMinutes: number;
}

function mergeSpans(spans: SessionSpan[]): SessionSpan[] {
  const sorted = [...spans].filter((s) => s.endMs > s.startMs).sort((a, b) => a.startMs - b.startMs);
  const out: SessionSpan[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.startMs <= last.endMs) last.endMs = Math.max(last.endMs, s.endMs);
    else out.push({ ...s });
  }
  return out;
}

/**
 * بناء مقاطع النشاط من لحظات النشاط المدموجة (كل التبويبات وكل الجلسات):
 * مقطع يمتد ما دام الفاصل بين نشاطين متتاليين ≤ العتبة؛ وعند تجاوزها
 * يُغلق المقطع عند لحظة آخر نشاط نفسها — بأثر رجعي — فتُستبعد الفجوة
 * كاملة كخمول ولا يدخل منها شيء في النشط. تُقصّ كل المدخلات بنافذة
 * اليوم أولاً حتى لا يتسرب زمن يوم آخر.
 */
export function buildSegments(
  activityMs: number[],
  spans: SessionSpan[],
  thresholdMinutes: number,
  clipStartMs: number,
  clipEndMs: number
): SegmentResult {
  const thresholdMs = Math.max(1, thresholdMinutes) * MIN;
  const clippedSpans = mergeSpans(
    spans
      .map((s) => ({ startMs: Math.max(s.startMs, clipStartMs), endMs: Math.min(s.endMs, clipEndMs) }))
      .filter((s) => s.endMs > s.startMs)
  );
  const connectedMinutes = clippedSpans.reduce((sum, s) => sum + (s.endMs - s.startMs) / MIN, 0);

  const points = Array.from(
    new Set(
      activityMs
        .filter((t) => t >= clipStartMs && t < clipEndMs)
        .filter((t) => clippedSpans.some((s) => t >= s.startMs && t <= s.endMs))
    )
  ).sort((a, b) => a - b);

  const segments: Array<{ startMs: number; endMs: number }> = [];
  let segStart: number | null = null;
  let last = 0;
  for (const t of points) {
    if (segStart === null) {
      segStart = t;
      last = t;
      continue;
    }
    if (t - last <= thresholdMs) {
      last = t;
    } else {
      segments.push({ startMs: segStart, endMs: last });
      segStart = t;
      last = t;
    }
  }
  if (segStart !== null) segments.push({ startMs: segStart, endMs: last });

  const activeMinutes = segments.reduce((sum, s) => sum + (s.endMs - s.startMs) / MIN, 0);
  return {
    segments,
    activeMinutes: Math.round(activeMinutes),
    idleMinutes: Math.max(0, Math.round(connectedMinutes - activeMinutes)),
    connectedMinutes: Math.round(connectedMinutes),
  };
}

/** ملخص اليوم: الهدف من الورديات الحاكمة + النشط/الخامل من المقاطع */
export function summarizeDay(
  governing: GoverningShift[],
  activityMs: number[],
  spans: SessionSpan[],
  thresholdMinutes: number,
  dayStartMs: number,
  dayEndMs: number
): DaySummary {
  const seg = buildSegments(activityMs, spans, thresholdMinutes, dayStartMs, dayEndMs);
  return {
    targetMinutes: dailyTargetMinutes(governing),
    activeMinutes: seg.activeMinutes,
    idleMinutes: seg.idleMinutes,
    connectedMinutes: seg.connectedMinutes,
  };
}

// ─── أحكام التأخر والغياب ───────────────────────────────────────────

/**
 * حكم وردية واحدة: التأخر من بدايتها + سماحها هي؛ الغياب = لا نشاط
 * داخل نافذتها وانتهت؛ الحر لا يُحكم عليه بالتأخر أبداً.
 */
export function judgeShift(gov: GoverningShift, activityMs: number[], nowMs: number): ShiftVerdict {
  const inWindow = activityMs
    .filter((t) => t >= gov.startMs && t < gov.endMs)
    .sort((a, b) => a - b);
  const first = inWindow.length ? inWindow[0] : null;

  if (gov.shift.mode === 'free') {
    // الذروة الإلزامية: انتهت بلا نشاط داخلها ⇒ علامة مستقلة عن حكم الحضور
    const peakMissed =
      gov.peakStartMs !== null &&
      gov.peakEndMs !== null &&
      nowMs >= gov.peakEndMs &&
      !activityMs.some((t) => t >= gov.peakStartMs! && t < gov.peakEndMs!);
    if (first === null) {
      return { kind: nowMs >= gov.endMs ? 'absent' : nowMs < gov.startMs ? 'upcoming' : 'pending', lateMinutes: 0, firstActivityMs: null, peakMissed };
    }
    return { kind: 'present_free', lateMinutes: 0, firstActivityMs: first, peakMissed };
  }

  if (first === null) {
    if (nowMs >= gov.endMs) return { kind: 'absent', lateMinutes: 0, firstActivityMs: null, peakMissed: false };
    if (nowMs < gov.startMs) return { kind: 'upcoming', lateMinutes: 0, firstActivityMs: null, peakMissed: false };
    return { kind: 'pending', lateMinutes: 0, firstActivityMs: null, peakMissed: false };
  }
  const graceEnd = gov.startMs + gov.shift.late_grace_minutes * MIN;
  if (first <= graceEnd) return { kind: 'on_time', lateMinutes: 0, firstActivityMs: first, peakMissed: false };
  return { kind: 'late', lateMinutes: Math.round((first - graceEnd) / MIN), firstActivityMs: first, peakMissed: false };
}

/** حكم حر مكتمل الهدف: نشاط اليوم النشط بلغ هدف الصافي */
export function judgeFreeCompletion(
  gov: GoverningShift,
  verdict: ShiftVerdict,
  dayActiveMinutes: number
): ShiftVerdict {
  if (gov.shift.mode !== 'free' || verdict.kind !== 'present_free') return verdict;
  if (dayActiveMinutes >= gov.netMinutes && gov.netMinutes > 0) {
    return { ...verdict, kind: 'met_free' };
  }
  return verdict;
}

// ─── حالة الحضور اللحظية ────────────────────────────────────────────

export type PresenceState = 'active' | 'idle' | 'offline';

/**
 * نشط: جلسة مفتوحة وآخر نشاط ضمن العتبة. خامل: جلسة مفتوحة والنشاط
 * أقدم من العتبة. غير متصل: لا جلسة مفتوحة.
 */
export function presenceState(
  hasOpenSession: boolean,
  lastActivityMs: number | null,
  thresholdMinutes: number,
  nowMs: number
): PresenceState {
  if (!hasOpenSession) return 'offline';
  if (lastActivityMs === null) return 'idle';
  return nowMs - lastActivityMs <= Math.max(1, thresholdMinutes) * MIN ? 'active' : 'idle';
}

export const PRESENCE_LABELS: Record<PresenceState, string> = {
  active: 'نشط',
  idle: 'خامل',
  offline: 'غير متصل',
};

export const VERDICT_LABELS: Record<ShiftVerdict['kind'], string> = {
  on_time: 'حاضر في الوقت',
  late: 'متأخر',
  absent: 'غائب',
  pending: 'بانتظار الحضور',
  upcoming: 'لم تبدأ بعد',
  present_free: 'حاضر (دوام حر)',
  met_free: 'حقق هدف الدوام الحر',
};

export type { ShiftBreak };
