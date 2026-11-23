/**
 * أنواع الورديات والحضور (ATT-1) — طبقة نقية بلا أي اعتماد على قاعدة
 * البيانات أو الشبكة؛ المحرك كله في engine.ts وتثبّته tests/attendance.
 *
 * نموذج التخزين المقترح (coordination/proposals/ATT-1.md):
 *   hub.shift_templates + hub.staff_shift_assignments + hub.staff.timezone
 * والجداول القائمة أصلاً من 0012 (staff_sessions / staff_activity_log /
 * staff_presence) هي طبقة الحضور الفعلية — لا مقترح عليها.
 */

export type ShiftMode = 'fixed' | 'free';

/** استراحة واحدة داخل الوردية */
export interface ShiftBreak {
  label: string;
  minutes: number;
  /** مدفوعة = تُحتسب ضمن زمن العمل؛ غير مدفوعة = تُخصم من الصافي */
  paid: boolean;
}

export interface ShiftTemplate {
  id: string;
  name: string;
  mode: ShiftMode;
  /** للنمط المحدد: «HH:MM» محلياً */
  start_time: string | null;
  end_time: string | null;
  /** للنمط الحر: هدف الصافي بالدقائق */
  target_net_minutes: number | null;
  /** للنمط الحر (اختياري): نافذة التواجد المتوقعة «HH:MM» */
  window_start: string | null;
  window_end: string | null;
  /** للنمط الحر (اختياري): ساعات ذروة إلزامية داخل النافذة «HH:MM» — يجب أن يكون متاحاً فيها */
  peak_start: string | null;
  peak_end: string | null;
  breaks: ShiftBreak[];
  /** سماح التأخر بالدقائق (افتراضي المالك: 10) */
  late_grace_minutes: number;
  /** قالب افتراضي مزروع من النظام (لا يُحذف، يُعطَّل بالتخصيص) */
  is_system?: boolean;
}

/**
 * تخصيص المدير لإسناد بعينه — أي حقل موجود يغلب القالب، والغياب يعني
 * «كما في القالب». هذه هي قاعدة المالك: تخصيصات الموظف تغلب القالب دائماً.
 */
export interface AssignmentOverride {
  name?: string;
  mode?: ShiftMode;
  start_time?: string | null;
  end_time?: string | null;
  target_net_minutes?: number | null;
  window_start?: string | null;
  window_end?: string | null;
  peak_start?: string | null;
  peak_end?: string | null;
  breaks?: ShiftBreak[];
  late_grace_minutes?: number;
}

export interface ShiftAssignment {
  id: string;
  staff_id: string;
  template_id: string;
  /** أيام الأسبوع المحلية: 0 = الأحد … 6 = السبت */
  days: number[];
  override: AssignmentOverride | null;
  /** نطاق سريان الإسناد بمفتاح يوم محلي YYYY-MM-DD (null = مفتوح) */
  active_from: string | null;
  active_to: string | null;
}

/** وردية فعّالة = قالب + تخصيص الإسناد مدموجين */
export interface EffectiveShift {
  assignment_id: string;
  template_id: string;
  name: string;
  mode: ShiftMode;
  start_time: string | null;
  end_time: string | null;
  target_net_minutes: number | null;
  window_start: string | null;
  window_end: string | null;
  peak_start: string | null;
  peak_end: string | null;
  breaks: ShiftBreak[];
  late_grace_minutes: number;
}

/** نسخة وردية حاكمة ليوم بعينه: فعّالة + فترتها UTC المحسوبة */
export interface GoverningShift {
  shift: EffectiveShift;
  /** بداية الفترة (UTC, ms) — للحر: بداية نافذة التواجد أو بداية اليوم */
  startMs: number;
  /** نهاية الفترة (UTC, ms) — قد تعبر منتصف الليل */
  endMs: number;
  /** نافذة الذروة الإلزامية المحسوبة (UTC, ms) — null إن لم تُضبط */
  peakStartMs: number | null;
  peakEndMs: number | null;
  /** مفتاح اليوم المحلي الذي بدأت فيه الوردية */
  dayKey: string;
  /** true إن بدأت أمس وامتدت إلى اليوم (وردية ليلية عابرة) */
  spillsFromYesterday: boolean;
  /** صافي الدقائق المستهدف لهذه النسخة */
  netMinutes: number;
}

export type PresenceStatus = 'active' | 'idle' | 'offline';

export type ShiftVerdictKind =
  | 'on_time' // حضر ضمن السماح
  | 'late' // حضر بعد السماح
  | 'absent' // انتهت النافذة بلا أي نشاط داخلها
  | 'pending' // النافذة جارية ولم يحضر بعد
  | 'upcoming' // لم تبدأ بعد
  | 'present_free' // نمط حر: يوجد نشاط (لا حكم تأخر)
  | 'met_free'; // نمط حر: تحقق هدف الصافي

export interface ShiftVerdict {
  kind: ShiftVerdictKind;
  /** دقائق التأخر بعد السماح (0 إن لم يوجد تأخر) */
  lateMinutes: number;
  /** أول نشاط داخل النافذة (ms) أو null */
  firstActivityMs: number | null;
  /** حر بذروة إلزامية: انتهت الذروة بلا أي نشاط داخلها */
  peakMissed: boolean;
}

export interface DaySummary {
  /** مجموع صافي دقائق الورديات الحاكمة لليوم */
  targetMinutes: number;
  /** الزمن النشط بصيغة الخمول (المقاطع) */
  activeMinutes: number;
  /** زمن الخمول المستبعد داخل زمن الاتصال */
  idleMinutes: number;
  /** زمن الاتصال الكلي (اتحاد الجلسات مقصوصاً باليوم) */
  connectedMinutes: number;
}

export interface WorkTimeSettings {
  /** المنطقة الزمنية الافتراضية للنظام (IANA) */
  timezone: string;
  /** عتبة إيقاف العدّاد عند الخمول بالدقائق — إعداد مدير لا ثابت */
  idle_pause_minutes: number;
}

export interface OverlapWarning {
  a_assignment_id: string;
  b_assignment_id: string;
  /** يوم الأسبوع المشترك (0=الأحد) */
  day: number;
  overlap_minutes: number;
}
