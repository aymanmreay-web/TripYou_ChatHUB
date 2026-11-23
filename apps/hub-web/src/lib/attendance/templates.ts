/**
 * قوالب الورديات الافتراضية والتحقق (ATT-1) — دوال نقية.
 * الأسماء والقيم هي ما اعتمده المالك في صفحة المعاينة «إدارة الورديات
 * والدوام»: سبعة قوالب جاهزة + أسماء مقترحة إضافية + اسم مخصص حر.
 * سماح التأخر الافتراضي 10 دقائق (قرار المنسق المعتمد في الدراسة)،
 * والبريكات حتى 4 لكل وردية كما في المعاينة.
 */
import { parseHHMM, windowDurationMin } from './engine';
import type { ShiftBreak, ShiftTemplate } from './types';

export const MAX_BREAKS = 4;
export const DEFAULT_LATE_GRACE = 10;

const brk = (label: string, minutes: number, paid: boolean): ShiftBreak => ({ label, minutes, paid });

/** القوالب السبعة المعتمدة — تُزرع بقاعدة البيانات عند تطبيق مقترح ATT-1 */
export const DEFAULT_SHIFT_TEMPLATES: ShiftTemplate[] = [
  {
    id: 'tpl-morning', name: 'الصباحية', mode: 'fixed',
    start_time: '09:00', end_time: '17:00',
    target_net_minutes: null, window_start: null, window_end: null, peak_start: null, peak_end: null,
    breaks: [brk('استراحة غداء', 60, false)], late_grace_minutes: DEFAULT_LATE_GRACE, is_system: true,
  },
  {
    id: 'tpl-early', name: 'المبكرة', mode: 'fixed',
    start_time: '07:00', end_time: '15:00',
    target_net_minutes: null, window_start: null, window_end: null, peak_start: null, peak_end: null,
    breaks: [brk('استراحة', 30, false)], late_grace_minutes: DEFAULT_LATE_GRACE, is_system: true,
  },
  {
    id: 'tpl-evening', name: 'المسائية', mode: 'fixed',
    start_time: '16:00', end_time: '00:00',
    target_net_minutes: null, window_start: null, window_end: null, peak_start: null, peak_end: null,
    breaks: [brk('استراحة عشاء', 45, false)], late_grace_minutes: DEFAULT_LATE_GRACE, is_system: true,
  },
  {
    id: 'tpl-night', name: 'الليلية', mode: 'fixed',
    start_time: '22:00', end_time: '06:00',
    target_net_minutes: null, window_start: null, window_end: null, peak_start: null, peak_end: null,
    breaks: [brk('استراحة ليلية', 60, false)], late_grace_minutes: DEFAULT_LATE_GRACE, is_system: true,
  },
  {
    id: 'tpl-full-day', name: 'النهارية الكاملة', mode: 'fixed',
    start_time: '08:00', end_time: '20:00',
    target_net_minutes: null, window_start: null, window_end: null, peak_start: null, peak_end: null,
    breaks: [brk('استراحة غداء', 60, false), brk('استراحة قصيرة', 15, true)],
    late_grace_minutes: DEFAULT_LATE_GRACE, is_system: true,
  },
  {
    id: 'tpl-flex', name: 'المرن', mode: 'free',
    start_time: null, end_time: null,
    target_net_minutes: 480, window_start: '08:00', window_end: '22:00', peak_start: null, peak_end: null,
    breaks: [brk('استراحة', 60, false)], late_grace_minutes: DEFAULT_LATE_GRACE, is_system: true,
  },
  {
    id: 'tpl-part', name: 'جزئي', mode: 'fixed',
    start_time: '10:00', end_time: '14:00',
    target_net_minutes: null, window_start: null, window_end: null, peak_start: null, peak_end: null,
    breaks: [], late_grace_minutes: DEFAULT_LATE_GRACE, is_system: true,
  },
];

/** أسماء مقترحة إضافية عند إنشاء قالب مخصص (من المعاينة المعتمدة) */
export const SUGGESTED_SHIFT_NAMES: string[] = [
  'الفجرية', 'الظهرية', 'العصرية', 'المناوبة الأولى', 'المناوبة الثانية',
  'المناوبة الثالثة', 'نهاية الأسبوع', 'الطوارئ', 'الموسمية', 'التدريبية',
  'المختصرة', 'الممتدة',
];

export type TemplateInputResult =
  | { ok: true; value: Omit<ShiftTemplate, 'id' | 'is_system'> }
  | { ok: false; error: string };

function cleanBreaks(raw: unknown): ShiftBreak[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_BREAKS) return null;
  const out: ShiftBreak[] = [];
  for (const b of raw) {
    if (!b || typeof b !== 'object') return null;
    const r = b as Record<string, unknown>;
    const minutes = typeof r.minutes === 'number' ? Math.round(r.minutes) : NaN;
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 240) return null;
    out.push({
      label: typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 60) : 'استراحة',
      minutes,
      paid: r.paid === true,
    });
  }
  return out;
}

/** تحقق إنشاء/تعديل قالب: نمطان فقط، وبريكات حتى 4، وسماح 0–120 */
export function validateTemplateInput(body: unknown): TemplateInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, unknown>;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  if (!name) return { ok: false, error: 'اسم الوردية مطلوب' };
  if (name.length > 80) return { ok: false, error: 'اسم الوردية طويل جداً' };
  const mode = r.mode === 'free' ? 'free' : r.mode === 'fixed' ? 'fixed' : null;
  if (!mode) return { ok: false, error: 'نمط الوردية يجب أن يكون محدداً أو حراً' };

  const breaks = cleanBreaks(r.breaks);
  if (breaks === null) {
    return { ok: false, error: `البريكات: حتى ${MAX_BREAKS} بريكات، مدة كل منها 1–240 دقيقة` };
  }
  const grace =
    typeof r.late_grace_minutes === 'number' && Number.isFinite(r.late_grace_minutes)
      ? Math.round(r.late_grace_minutes)
      : DEFAULT_LATE_GRACE;
  if (grace < 0 || grace > 120) return { ok: false, error: 'سماح التأخر يجب أن يكون بين 0 و120 دقيقة' };

  if (mode === 'fixed') {
    const s = parseHHMM(typeof r.start_time === 'string' ? r.start_time : null);
    const e = parseHHMM(typeof r.end_time === 'string' ? r.end_time : null);
    if (s === null || e === null) return { ok: false, error: 'وقتا البدء والانتهاء مطلوبان بصيغة HH:MM' };
    const dur = windowDurationMin(s, e);
    if (dur < 30 || dur > 23 * 60) return { ok: false, error: 'مدة الوردية يجب أن تكون بين 30 دقيقة و23 ساعة' };
    return {
      ok: true,
      value: {
        name, mode,
        start_time: typeof r.start_time === 'string' ? r.start_time : null,
        end_time: typeof r.end_time === 'string' ? r.end_time : null,
        target_net_minutes: null, window_start: null, window_end: null, peak_start: null, peak_end: null,
        breaks, late_grace_minutes: grace,
      },
    };
  }

  const target =
    typeof r.target_net_minutes === 'number' && Number.isFinite(r.target_net_minutes)
      ? Math.round(r.target_net_minutes)
      : NaN;
  if (!Number.isFinite(target) || target < 30 || target > 20 * 60) {
    return { ok: false, error: 'هدف الصافي للدوام الحر يجب أن يكون بين 30 دقيقة و20 ساعة' };
  }
  const ws = typeof r.window_start === 'string' ? r.window_start : null;
  const we = typeof r.window_end === 'string' ? r.window_end : null;
  if ((ws === null) !== (we === null)) {
    return { ok: false, error: 'نافذة التواجد: حدّد البدء والانتهاء معاً أو اتركهما معاً' };
  }
  if (ws !== null && (parseHHMM(ws) === null || parseHHMM(we) === null)) {
    return { ok: false, error: 'نافذة التواجد بصيغة HH:MM' };
  }
  // ساعات الذروة الإلزامية (من المعاينة المعتمدة): زوج كامل أو لا شيء،
  // وداخل نافذة التواجد حين توجد — الموظف يجب أن يكون متاحاً فيها
  const ps = typeof r.peak_start === 'string' ? r.peak_start : null;
  const pe = typeof r.peak_end === 'string' ? r.peak_end : null;
  if ((ps === null) !== (pe === null)) {
    return { ok: false, error: 'ساعات الذروة: حدّد البدء والانتهاء معاً أو اتركهما معاً' };
  }
  if (ps !== null) {
    const psM = parseHHMM(ps);
    const peM = parseHHMM(pe);
    if (psM === null || peM === null) return { ok: false, error: 'ساعات الذروة بصيغة HH:MM' };
    if (windowDurationMin(psM, peM) > 12 * 60) return { ok: false, error: 'ساعات الذروة لا تتجاوز 12 ساعة' };
    if (ws !== null && we !== null) {
      const wsM = parseHHMM(ws)!;
      const weM = parseHHMM(we)!;
      const winDur = windowDurationMin(wsM, weM);
      const offStart = (psM - wsM + 1440) % 1440;
      const offEnd = offStart + windowDurationMin(psM, peM);
      if (offEnd > winDur) return { ok: false, error: 'ساعات الذروة يجب أن تقع داخل نافذة التواجد' };
    }
  }
  return {
    ok: true,
    value: {
      name, mode, start_time: null, end_time: null,
      target_net_minutes: target, window_start: ws, window_end: we,
      peak_start: ps, peak_end: pe,
      breaks, late_grace_minutes: grace,
    },
  };
}

export type AssignmentInputResult =
  | {
      ok: true;
      value: {
        staff_id: string;
        template_id: string;
        days: number[];
        override: Record<string, unknown> | null;
        active_from: string | null;
        active_to: string | null;
      };
    }
  | { ok: false; error: string };

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** تحقق إنشاء/تعديل إسناد: أيام 0–6 بلا تكرار، ونطاق سريان سليم */
export function validateAssignmentInput(body: unknown): AssignmentInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, unknown>;
  const staff_id = typeof r.staff_id === 'string' ? r.staff_id : '';
  const template_id = typeof r.template_id === 'string' ? r.template_id : '';
  if (!staff_id || !template_id) return { ok: false, error: 'الموظف والقالب مطلوبان' };
  if (!Array.isArray(r.days) || r.days.length === 0) {
    return { ok: false, error: 'اختر يوماً واحداً على الأقل للإسناد' };
  }
  const days = Array.from(new Set(r.days.map((d) => Number(d)))).sort((a, b) => a - b);
  if (days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
    return { ok: false, error: 'أيام الإسناد يجب أن تكون بين 0 (الأحد) و6 (السبت)' };
  }
  const active_from = typeof r.active_from === 'string' && DAY_KEY_RE.test(r.active_from) ? r.active_from : null;
  const active_to = typeof r.active_to === 'string' && DAY_KEY_RE.test(r.active_to) ? r.active_to : null;
  if (active_from && active_to && active_to < active_from) {
    return { ok: false, error: 'نهاية سريان الإسناد قبل بدايته' };
  }
  const override =
    r.override && typeof r.override === 'object' && !Array.isArray(r.override)
      ? (r.override as Record<string, unknown>)
      : null;
  return { ok: true, value: { staff_id, template_id, days, override, active_from, active_to } };
}
