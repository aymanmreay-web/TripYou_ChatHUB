/**
 * تجميع «مراقبة دوام اليوم» (ATT-1) — خادمي: يقرأ جلسات ونبضات اليوم
 * من جداول 0012، ويحسب لكل موظف: الحضور اللحظي، مقاطع النشط/الخامل
 * بصيغة الخمول، والورديات الحاكمة لليوم مع أحكامها — كل ذلك بالمحرك
 * النقي (engine.ts) وبالمنطقة الفعّالة (افتراضي النظام؛ العدّاد اليومي
 * قرار نظام لا مشاهد). حدّ اليوم منتصف الليل بالمنطقة الفعّالة،
 * والجلسة العابرة تُشطر حسابياً عند الحدّ بقصّ النوافذ.
 */
import { addLocalDays, localDayKey, startOfDayInTz } from '../tasks/dates';
import {
  governingShifts,
  judgeFreeCompletion,
  judgeShift,
  presenceState,
  summarizeDay,
  type SessionSpan,
} from './engine';
import {
  FeatureOffError,
  listAssignments,
  listTemplates,
  loadActiveStaff,
  loadActivityBetween,
  loadPresenceRows,
  loadSessionsBetween,
  loadWorkTimeSettings,
  sweepStaleSessions,
} from './server';
import type { GoverningShift, ShiftVerdict } from './types';

export interface StaffDayReport {
  staff_id: string;
  full_name: string;
  role_name: string | null;
  presence: 'active' | 'idle' | 'offline';
  /** آخر نشاط معروف (ISO) أو null */
  last_activity_at: string | null;
  target_minutes: number;
  active_minutes: number;
  idle_minutes: number;
  connected_minutes: number;
  shifts: Array<{
    assignment_id: string;
    name: string;
    mode: string;
    start: string;
    end: string;
    net_minutes: number;
    spills_from_yesterday: boolean;
    verdict: ShiftVerdict['kind'];
    late_minutes: number;
    peak_missed: boolean;
  }>;
}

export interface TodayReport {
  timezone: string;
  idle_pause_minutes: number;
  day_key: string;
  /** هل جداول القوالب/الإسنادات مطبّقة؟ false ⇒ عدّادات وحضور فقط */
  shifts_available: boolean;
  staff: StaffDayReport[];
}

export async function buildTodayReport(now: Date = new Date()): Promise<TodayReport> {
  const settings = await loadWorkTimeSettings();
  const tz = settings.timezone;
  const idleMin = settings.idle_pause_minutes;

  // الكنّاس أولاً (انتهازي، لا يُفشل التقرير أبداً)
  await sweepStaleSessions().catch(() => 0);

  const dayStart = startOfDayInTz(now, tz);
  const dayEnd = addLocalDays(dayStart, 1, tz);
  const fromIso = dayStart.toISOString();
  const toIso = dayEnd.toISOString();

  const [staff, sessions, activity, presenceRows] = await Promise.all([
    loadActiveStaff(),
    loadSessionsBetween(fromIso, toIso),
    loadActivityBetween(fromIso, toIso),
    loadPresenceRows(),
  ]);

  let templates: Awaited<ReturnType<typeof listTemplates>> = [];
  let assignments: Awaited<ReturnType<typeof listAssignments>> = [];
  let shiftsAvailable = true;
  try {
    [templates, assignments] = await Promise.all([listTemplates(), listAssignments()]);
  } catch (err) {
    if (err instanceof FeatureOffError) shiftsAvailable = false;
    else throw err;
  }

  const presenceByStaff = new Map(presenceRows.map((p) => [p.staff_id, p]));
  const nowMs = now.getTime();

  const reports: StaffDayReport[] = staff.map((s) => {
    const mySessions = sessions.filter((x) => x.staff_id === s.id);
    const spans: SessionSpan[] = mySessions.map((x) => ({
      startMs: Date.parse(x.started_at),
      endMs: Date.parse(x.ended_at || x.last_seen_at),
    }));
    const points = activity.filter((a) => a.staff_id === s.id).map((a) => a.at);
    // بدء الجلسة (الدخول) نشاط بحد ذاته
    for (const sp of spans) points.push(sp.startMs);

    const governing: GoverningShift[] = shiftsAvailable
      ? governingShifts(templates, assignments, s.id, now, tz)
      : [];
    const summary = summarizeDay(governing, points, spans, idleMin, dayStart.getTime(), dayEnd.getTime());

    const lastActivity = points.length ? Math.max(...points) : null;
    const hasOpen = mySessions.some((x) => !x.ended_at);
    const presenceRow = presenceByStaff.get(s.id);
    const presence = !hasOpen && presenceRow?.status === 'offline'
      ? 'offline'
      : presenceState(hasOpen, lastActivity, idleMin, nowMs);

    return {
      staff_id: s.id,
      full_name: s.full_name,
      role_name: s.role_name,
      presence,
      last_activity_at: lastActivity ? new Date(lastActivity).toISOString() : null,
      target_minutes: summary.targetMinutes,
      active_minutes: summary.activeMinutes,
      idle_minutes: summary.idleMinutes,
      connected_minutes: summary.connectedMinutes,
      shifts: governing.map((g) => {
        const v = judgeFreeCompletion(g, judgeShift(g, points, nowMs), summary.activeMinutes);
        return {
          assignment_id: g.shift.assignment_id,
          name: g.shift.name,
          mode: g.shift.mode,
          start: new Date(g.startMs).toISOString(),
          end: new Date(g.endMs).toISOString(),
          net_minutes: g.netMinutes,
          spills_from_yesterday: g.spillsFromYesterday,
          verdict: v.kind,
          late_minutes: v.lateMinutes,
          peak_missed: v.peakMissed,
        };
      }),
    };
  });

  return {
    timezone: tz,
    idle_pause_minutes: idleMin,
    day_key: localDayKey(now, tz),
    shifts_available: shiftsAvailable,
    staff: reports,
  };
}
