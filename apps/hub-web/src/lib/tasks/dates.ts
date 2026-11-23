/**
 * دوال تواريخ وحدة المهام (HUB-101) — واعية بمنطقة المستخدم الزمنية.
 * المنطقة تأتي دائماً كمعامل (من متصفح المستخدم) ولا تُثبَّت في العرض.
 * دوال نقية قابلة للاختبار: tests/tasks/
 */
import type { Task } from './types';

export type DueTone = 'overdue' | 'today' | 'week' | 'future' | 'none' | 'done';

export interface DueInfo {
  tone: DueTone;
  /** تسمية عربية قصيرة مثل «اليوم 14:30» أو «متأخرة بيومين» */
  label: string;
}

/** أجزاء التاريخ/الوقت في منطقة زمنية معينة */
function zonedParts(date: Date, timeZone: string): Record<string, number> {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hourCycle: 'h23',
    weekday: 'short',
  }).formatToParts(date);
  const out: Record<string, number> = {};
  for (const p of parts) {
    if (p.type === 'weekday') out.weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.value);
    else if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return out;
}

/** إزاحة المنطقة الزمنية (ms) عند لحظة معينة */
function tzOffsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUTC - Math.floor(date.getTime() / 1000) * 1000;
}

/** لحظة UTC المقابلة لوقت محلي (سنة/شهر/يوم/ساعة/دقيقة) في منطقة معينة */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  let utc = guess - tzOffsetMs(new Date(guess), timeZone);
  // تصحيح ثانٍ لاحتمال تغيّر الإزاحة حول انتقالات التوقيت الصيفي
  utc = guess - tzOffsetMs(new Date(utc), timeZone);
  return new Date(utc);
}

/** بداية اليوم المحلي (00:00) في منطقة المستخدم كـ Date */
export function startOfDayInTz(date: Date, timeZone: string): Date {
  const p = zonedParts(date, timeZone);
  return zonedTimeToUtc(p.year, p.month, p.day, 0, 0, timeZone);
}

/** إضافة أيام تقويمية محلية */
export function addLocalDays(date: Date, days: number, timeZone: string): Date {
  const p = zonedParts(date, timeZone);
  return zonedTimeToUtc(p.year, p.month, p.day + days, p.hour, p.minute, timeZone);
}

/** مفتاح اليوم المحلي YYYY-MM-DD في منطقة معينة — للمقارنة والتجميع */
export function localDayKey(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  const mm = String(p.month).padStart(2, '0');
  const dd = String(p.day).padStart(2, '0');
  return `${p.year}-${mm}-${dd}`;
}

/** هل يقع الموعد قبل بداية اليوم المحلي الحالي؟ */
export function isOverdue(task: Pick<Task, 'due_at' | 'status'>, timeZone: string, now: Date = new Date()): boolean {
  if (!task.due_at) return false;
  if (task.status === 'done' || task.status === 'cancelled') return false;
  return new Date(task.due_at).getTime() < startOfDayInTz(now, timeZone).getTime();
}

/** معلومات الموعد للعرض: درجة لونية دلالية + تسمية عربية */
export function dueInfo(task: Pick<Task, 'due_at' | 'status'>, timeZone: string, now: Date = new Date()): DueInfo {
  if (task.status === 'done') return { tone: 'done', label: 'منجزة' };
  if (task.status === 'cancelled') return { tone: 'done', label: 'ملغاة' };
  if (!task.due_at) return { tone: 'none', label: 'بلا موعد' };

  const due = new Date(task.due_at);
  const todayStart = startOfDayInTz(now, timeZone);
  const tomorrowStart = addLocalDays(todayStart, 1, timeZone);
  const weekStart = addLocalDays(todayStart, 7, timeZone);
  const timeLabel = new Intl.DateTimeFormat('ar', { timeZone, hour: 'numeric', minute: '2-digit' }).format(due);
  const dayLabel = new Intl.DateTimeFormat('ar', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(due);

  if (due.getTime() < todayStart.getTime()) {
    const days = Math.max(1, Math.round((todayStart.getTime() - startOfDayInTz(due, timeZone).getTime()) / 86_400_000));
    return { tone: 'overdue', label: days === 1 ? 'متأخرة منذ أمس' : `متأخرة منذ ${days} أيام` };
  }
  if (due.getTime() < tomorrowStart.getTime()) return { tone: 'today', label: `اليوم ${timeLabel}` };
  if (due.getTime() < addLocalDays(todayStart, 2, timeZone).getTime()) return { tone: 'today', label: `غداً ${timeLabel}` };
  if (due.getTime() < weekStart.getTime()) return { tone: 'week', label: `${dayLabel} ${timeLabel}` };
  return { tone: 'future', label: `${dayLabel} ${timeLabel}` };
}

export interface TaskGroups {
  overdue: Task[];
  today: Task[];
  week: Task[];
  later: Task[];
  noDue: Task[];
  closed: Task[];
}

/** تجميع المهام لقائمة «يومي»: متأخرة / اليوم / هذا الأسبوع / لاحقاً / بلا موعد / مغلقة */
export function groupTasks(tasks: Task[], timeZone: string, now: Date = new Date()): TaskGroups {
  const groups: TaskGroups = { overdue: [], today: [], week: [], later: [], noDue: [], closed: [] };
  const todayStart = startOfDayInTz(now, timeZone);
  const tomorrowStart = addLocalDays(todayStart, 1, timeZone);
  const weekEnd = addLocalDays(todayStart, 7, timeZone);

  const byDue = [...tasks].sort((a, b) => {
    if (!a.due_at && !b.due_at) return a.created_at < b.created_at ? 1 : -1;
    if (!a.due_at) return 1;
    if (!b.due_at) return -1;
    return a.due_at < b.due_at ? -1 : 1;
  });

  for (const t of byDue) {
    if (t.status === 'done' || t.status === 'cancelled') { groups.closed.push(t); continue; }
    if (!t.due_at) { groups.noDue.push(t); continue; }
    const due = new Date(t.due_at).getTime();
    if (due < todayStart.getTime()) groups.overdue.push(t);
    else if (due < tomorrowStart.getTime()) groups.today.push(t);
    else if (due < weekEnd.getTime()) groups.week.push(t);
    else groups.later.push(t);
  }
  return groups;
}

/**
 * فهم موعد ذكي من نص حر في الإنشاء السريع:
 * «اليوم»، «غداً/غدا»، «بعد غد»، «2026-11-25»، «25/11/2026»، مع وقت اختياري «14:30» أو «٩».
 * يعيد ISO أو null عند عدم الفهم (لا تخمين).
 */
export function parseSmartDue(text: string, timeZone: string, now: Date = new Date()): string | null {
  const clean = (text || '').trim();
  if (!clean) return null;

  let hour = 18;
  let minute = 0;
  const timeMatch = clean.match(/(\d{1,2}):(\d{2})/);
  if (timeMatch) {
    hour = Math.min(23, Number(timeMatch[1]));
    minute = Math.min(59, Number(timeMatch[2]));
  }

  const isoMatch = clean.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return zonedTimeToUtc(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]), hour, minute, timeZone).toISOString();
  }
  const dmyMatch = clean.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (dmyMatch) {
    return zonedTimeToUtc(Number(dmyMatch[3]), Number(dmyMatch[2]), Number(dmyMatch[1]), hour, minute, timeZone).toISOString();
  }
  if (/بعد\s*غد/.test(clean)) {
    const p = zonedParts(addLocalDays(now, 2, timeZone), timeZone);
    return zonedTimeToUtc(p.year, p.month, p.day, hour, minute, timeZone).toISOString();
  }
  if (/غداً|غدا|بكرا|بكرة/.test(clean)) {
    const p = zonedParts(addLocalDays(now, 1, timeZone), timeZone);
    return zonedTimeToUtc(p.year, p.month, p.day, hour, minute, timeZone).toISOString();
  }
  if (/اليوم|الليلة/.test(clean)) {
    const p = zonedParts(now, timeZone);
    return zonedTimeToUtc(p.year, p.month, p.day, hour, minute, timeZone).toISOString();
  }
  return null;
}

/** استخراج عنوان المهمة من سطر الإنشاء السريع بعد إزالة عبارات الموعد المعروفة */
export function stripDueWords(text: string): string {
  return (text || '')
    .replace(/بعد\s*غد/g, ' ')
    .replace(/غداً|غدا|بكرا|بكرة|اليوم|الليلة/g, ' ')
    .replace(/\d{4}-\d{1,2}-\d{1,2}/g, ' ')
    .replace(/\d{1,2}[/.]\d{1,2}[/.]\d{4}/g, ' ')
    .replace(/\d{1,2}:\d{2}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
