/**
 * طبقة خادم الحضور والورديات (ATT-1) — فوق lib/pg مباشرة.
 *
 * ما يعمل اليوم بلا أي SQL جديد:
 *  - إعدادات زمن العمل من hub.app_settings (0008) بالمفتاح 'work_time'.
 *  - كاتب الحضور على جداول 0012 القائمة: staff_sessions (فتح/إغلاق)،
 *    staff_activity_log (login/logout/heartbeat بحمولة last_activity_at
 *    ولحظات النشاط)، staff_presence (الحالة اللحظية).
 *  - الكنّاس: يغلق الجلسات المعلّقة عند آخر نبضة (timeout).
 *
 * ما ينتظر مقترح ATT-1 (coordination/proposals/ATT-1.md) ويتحلل برشاقة:
 *  - hub.shift_templates + hub.staff_shift_assignments (قوالب وإسنادات).
 *  - hub.staff.timezone (التجاوز الشخصي).
 * غيابها ⇒ FeatureOffError ⇒ المسارات تعيد حالة «غير مفعّلة بعد» عربية
 * (نفس نمط سلة HUB-103: 503 عربي بالتصميم، لا انهيار أبداً).
 */
import { q } from '../pg';
import { WORK_TIME_KEY, normalizeWorkTime } from './settings';
import type { ShiftAssignment, ShiftTemplate, WorkTimeSettings } from './types';

export class FeatureOffError extends Error {
  constructor(public feature: string) {
    super(`feature_off:${feature}`);
    this.name = 'FeatureOffError';
  }
}

/** هل الخطأ هو «جدول/عمود غير موجود» (42P01/42703)؟ */
export function isMissingRelation(err: any): boolean {
  const code = err?.code;
  if (code === '42P01' || code === '42703') return true;
  const msg = String(err?.message || '');
  return /does not exist/i.test(msg) && /(relation|column|table)/i.test(msg);
}

async function guard<T>(feature: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err: any) {
    if (isMissingRelation(err)) throw new FeatureOffError(feature);
    throw err;
  }
}

// ─── إعدادات زمن العمل (app_settings — تعمل اليوم) ──────────────────

export async function loadWorkTimeSettings(): Promise<WorkTimeSettings> {
  try {
    const rows = await q<{ value: any }>(`select value from hub.app_settings where key = $1`, [WORK_TIME_KEY]);
    return normalizeWorkTime(rows[0]?.value);
  } catch {
    return normalizeWorkTime(null);
  }
}

export async function saveWorkTimeSettings(value: WorkTimeSettings): Promise<void> {
  await q(
    `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
    [WORK_TIME_KEY, JSON.stringify(value)]
  );
}

// ─── القوالب والإسنادات (مقترح ATT-1 — تتحلل برشاقة) ────────────────

interface TemplateRow {
  id: string;
  name: string;
  mode: string;
  start_time: string | null;
  end_time: string | null;
  target_net_minutes: number | null;
  window_start: string | null;
  window_end: string | null;
  peak_start: string | null;
  peak_end: string | null;
  breaks: any;
  late_grace_minutes: number;
  is_system: boolean;
}

const rowToTemplate = (r: TemplateRow): ShiftTemplate => ({
  id: r.id,
  name: r.name,
  mode: r.mode === 'free' ? 'free' : 'fixed',
  start_time: r.start_time ? String(r.start_time).slice(0, 5) : null,
  end_time: r.end_time ? String(r.end_time).slice(0, 5) : null,
  target_net_minutes: r.target_net_minutes,
  window_start: r.window_start ? String(r.window_start).slice(0, 5) : null,
  window_end: r.window_end ? String(r.window_end).slice(0, 5) : null,
  peak_start: r.peak_start ? String(r.peak_start).slice(0, 5) : null,
  peak_end: r.peak_end ? String(r.peak_end).slice(0, 5) : null,
  breaks: Array.isArray(r.breaks) ? r.breaks : [],
  late_grace_minutes: r.late_grace_minutes ?? 10,
  is_system: r.is_system === true,
});

export async function listTemplates(): Promise<ShiftTemplate[]> {
  const rows = await guard('shifts', () =>
    q<TemplateRow>(`select * from hub.shift_templates order by is_system desc, name`)
  );
  return rows.map(rowToTemplate);
}

export async function createTemplate(
  v: Omit<ShiftTemplate, 'id' | 'is_system'>,
  createdBy: string
): Promise<ShiftTemplate> {
  const rows = await guard('shifts', () =>
    q<TemplateRow>(
      `insert into hub.shift_templates
         (name, mode, start_time, end_time, target_net_minutes, window_start, window_end, peak_start, peak_end, breaks, late_grace_minutes, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12)
       returning *`,
      [v.name, v.mode, v.start_time, v.end_time, v.target_net_minutes, v.window_start, v.window_end, v.peak_start, v.peak_end,
       JSON.stringify(v.breaks), v.late_grace_minutes, createdBy]
    )
  );
  return rowToTemplate(rows[0]);
}

export async function updateTemplate(
  id: string,
  v: Omit<ShiftTemplate, 'id' | 'is_system'>
): Promise<ShiftTemplate | null> {
  const rows = await guard('shifts', () =>
    q<TemplateRow>(
      `update hub.shift_templates set
         name=$2, mode=$3, start_time=$4, end_time=$5, target_net_minutes=$6,
         window_start=$7, window_end=$8, peak_start=$9, peak_end=$10, breaks=$11::jsonb, late_grace_minutes=$12, updated_at=now()
       where id=$1 returning *`,
      [id, v.name, v.mode, v.start_time, v.end_time, v.target_net_minutes, v.window_start, v.window_end, v.peak_start, v.peak_end,
       JSON.stringify(v.breaks), v.late_grace_minutes]
    )
  );
  return rows[0] ? rowToTemplate(rows[0]) : null;
}

export async function deleteTemplate(id: string): Promise<boolean> {
  const rows = await guard('shifts', () =>
    q<{ id: string }>(`delete from hub.shift_templates where id=$1 and is_system=false returning id`, [id])
  );
  return rows.length > 0;
}

interface AssignmentRow {
  id: string;
  staff_id: string;
  template_id: string;
  days: any;
  override: any;
  active_from: string | null;
  active_to: string | null;
}

const rowToAssignment = (r: AssignmentRow): ShiftAssignment => ({
  id: r.id,
  staff_id: r.staff_id,
  template_id: r.template_id,
  days: Array.isArray(r.days) ? r.days.map((d: any) => Number(d)) : [],
  override: r.override && typeof r.override === 'object' ? r.override : null,
  active_from: r.active_from ? String(r.active_from).slice(0, 10) : null,
  active_to: r.active_to ? String(r.active_to).slice(0, 10) : null,
});

export async function listAssignments(staffId?: string): Promise<ShiftAssignment[]> {
  const rows = await guard('shifts', () =>
    staffId
      ? q<AssignmentRow>(`select * from hub.staff_shift_assignments where staff_id=$1 order by created_at`, [staffId])
      : q<AssignmentRow>(`select * from hub.staff_shift_assignments order by created_at`)
  );
  return rows.map(rowToAssignment);
}

export async function createAssignment(
  v: { staff_id: string; template_id: string; days: number[]; override: any; active_from: string | null; active_to: string | null },
  createdBy: string
): Promise<ShiftAssignment> {
  const rows = await guard('shifts', () =>
    q<AssignmentRow>(
      `insert into hub.staff_shift_assignments (staff_id, template_id, days, override, active_from, active_to, created_by)
       values ($1,$2,$3::jsonb,$4::jsonb,$5,$6,$7) returning *`,
      [v.staff_id, v.template_id, JSON.stringify(v.days),
       v.override ? JSON.stringify(v.override) : null, v.active_from, v.active_to, createdBy]
    )
  );
  return rowToAssignment(rows[0]);
}

export async function updateAssignment(
  id: string,
  v: { template_id: string; days: number[]; override: any; active_from: string | null; active_to: string | null }
): Promise<ShiftAssignment | null> {
  const rows = await guard('shifts', () =>
    q<AssignmentRow>(
      `update hub.staff_shift_assignments set template_id=$2, days=$3::jsonb, override=$4::jsonb,
         active_from=$5, active_to=$6, updated_at=now()
       where id=$1 returning *`,
      [id, v.template_id, JSON.stringify(v.days), v.override ? JSON.stringify(v.override) : null, v.active_from, v.active_to]
    )
  );
  return rows[0] ? rowToAssignment(rows[0]) : null;
}

export async function deleteAssignment(id: string): Promise<boolean> {
  const rows = await guard('shifts', () =>
    q<{ id: string }>(`delete from hub.staff_shift_assignments where id=$1 returning id`, [id])
  );
  return rows.length > 0;
}

// ─── التجاوز الشخصي للمنطقة (عمود مقترح — يتحلل برشاقة) ─────────────

export async function loadStaffTimezone(staffId: string): Promise<{ available: boolean; timezone: string | null }> {
  try {
    const rows = await q<{ timezone: string | null }>(`select timezone from hub.staff where id=$1`, [staffId]);
    return { available: true, timezone: rows[0]?.timezone ?? null };
  } catch (err: any) {
    if (isMissingRelation(err)) return { available: false, timezone: null };
    throw err;
  }
}

export async function saveStaffTimezone(staffId: string, timezone: string | null): Promise<boolean> {
  try {
    await q(`update hub.staff set timezone=$2, updated_at=now() where id=$1`, [staffId, timezone]);
    return true;
  } catch (err: any) {
    if (isMissingRelation(err)) return false;
    throw err;
  }
}

// ─── كاتب الحضور (جداول 0012 القائمة) ───────────────────────────────

/** عتبة اعتبار الجلسة معلّقة: لا نبضة منذ 5 دقائق (مقترح الدراسة م-1) */
export const SWEEP_STALE_MINUTES = 5;

export async function openSession(
  staffId: string,
  meta: { ip: string | null; userAgent: string | null; device: string | null }
): Promise<string> {
  // دخول جديد من نفس الجهاز يغلق جلسته القديمة المفتوحة (replaced كما صممت 0012)
  await q(
    `update hub.staff_sessions set ended_at=last_seen_at, close_reason='replaced'
      where staff_id=$1 and ended_at is null and device is not distinct from $2`,
    [staffId, meta.device]
  );
  const rows = await q<{ id: string }>(
    `insert into hub.staff_sessions (staff_id, ip, user_agent, device) values ($1,$2::inet,$3,$4) returning id`,
    [staffId, meta.ip, meta.userAgent, meta.device]
  ).catch(async () => {
    // ip قد لا تكون inet صالحة (وكيل/IPv6 مقنّع) — لا نُفشل الدخول بسببها
    return q<{ id: string }>(
      `insert into hub.staff_sessions (staff_id, user_agent, device) values ($1,$2,$3) returning id`,
      [staffId, meta.userAgent, meta.device]
    );
  });
  const sessionId = rows[0].id;
  await q(
    `insert into hub.staff_activity_log (staff_id, session_id, event_type) values ($1,$2,'login')`,
    [staffId, sessionId]
  );
  await upsertPresence(staffId, sessionId, 'online', null);
  return sessionId;
}

export async function upsertPresence(
  staffId: string,
  sessionId: string | null,
  status: 'online' | 'idle' | 'offline',
  route: string | null
): Promise<void> {
  await q(
    `insert into hub.staff_presence (staff_id, status, session_id, current_route, last_heartbeat_at, updated_at)
     values ($1,$2,$3,$4,now(),now())
     on conflict (staff_id) do update set
       status=excluded.status, session_id=excluded.session_id,
       current_route=coalesce(excluded.current_route, hub.staff_presence.current_route),
       last_heartbeat_at=now(), updated_at=now()`,
    [staffId, status, sessionId, route]
  );
}

/**
 * نبضة 60 ثانية: تحدّث آخر ظهور الجلسة، وتسجّل لحظات النشاط منذ النبضة
 * السابقة + last_activity_at في سجل النشاط (مصدر مقاطع صيغة الخمول).
 */
export async function heartbeat(
  staffId: string,
  sessionId: string,
  payload: { last_activity_at: string | null; activity: string[]; route: string | null; idle: boolean }
): Promise<void> {
  await q(`update hub.staff_sessions set last_seen_at=now() where id=$1 and staff_id=$2 and ended_at is null`, [
    sessionId,
    staffId,
  ]);
  await q(
    `insert into hub.staff_activity_log (staff_id, session_id, event_type, route, detail)
     values ($1,$2,'heartbeat',$3,$4::jsonb)`,
    [
      staffId,
      sessionId,
      payload.route,
      JSON.stringify({
        last_activity_at: payload.last_activity_at,
        activity: payload.activity.slice(0, 120),
      }),
    ]
  );
  await upsertPresence(staffId, sessionId, payload.idle ? 'idle' : 'online', payload.route);
}

export async function closeSession(staffId: string, sessionId: string | null): Promise<void> {
  if (sessionId) {
    await q(
      `update hub.staff_sessions set ended_at=now(), close_reason='logout'
        where id=$1 and staff_id=$2 and ended_at is null`,
      [sessionId, staffId]
    );
  } else {
    await q(
      `update hub.staff_sessions set ended_at=now(), close_reason='logout'
        where staff_id=$1 and ended_at is null`,
      [staffId]
    );
  }
  await q(
    `insert into hub.staff_activity_log (staff_id, session_id, event_type) values ($1,$2,'logout')`,
    [staffId, sessionId]
  );
  await upsertPresence(staffId, null, 'offline', null);
}

/**
 * الكنّاس: كل جلسة مفتوحة بلا نبضة منذ عتبة التعليق تُغلق عند آخر نبضة
 * لها (لا عند لحظة الاكتشاف) بسبب timeout — «نسي الخروج» و«انهار
 * التبويب» و«انقطعت الكهرباء» حالات محسوبة تلقائياً.
 */
export async function sweepStaleSessions(): Promise<number> {
  const rows = await q<{ id: string; staff_id: string }>(
    `update hub.staff_sessions set ended_at=last_seen_at, close_reason='timeout'
      where ended_at is null and last_seen_at < now() - ($1 || ' minutes')::interval
      returning id, staff_id`,
    [String(SWEEP_STALE_MINUTES)]
  );
  for (const r of rows) {
    await q(
      `insert into hub.staff_activity_log (staff_id, session_id, event_type) values ($1,$2,'timeout')`,
      [r.staff_id, r.id]
    ).catch(() => undefined);
    await q(
      `update hub.staff_presence set status='offline', session_id=null, updated_at=now()
        where staff_id=$1 and session_id=$2`,
      [r.staff_id, r.id]
    ).catch(() => undefined);
  }
  return rows.length;
}

// ─── قراءات المراقبة ────────────────────────────────────────────────

export interface SessionRow {
  id: string;
  staff_id: string;
  started_at: string;
  last_seen_at: string;
  ended_at: string | null;
}

export async function loadSessionsBetween(fromIso: string, toIso: string): Promise<SessionRow[]> {
  return q<SessionRow>(
    `select id, staff_id, started_at, last_seen_at, ended_at
       from hub.staff_sessions
      where started_at < $2 and coalesce(ended_at, last_seen_at) >= $1
      order by started_at`,
    [fromIso, toIso]
  );
}

/** لحظات النشاط المُبلّغة في النبضات ضمن نافذة (مدموجة من كل الجلسات/التبويبات) */
export async function loadActivityBetween(fromIso: string, toIso: string): Promise<Array<{ staff_id: string; at: number }>> {
  const rows = await q<{ staff_id: string; detail: any }>(
    `select staff_id, detail from hub.staff_activity_log
      where event_type='heartbeat' and at >= $1 and at < $2`,
    [fromIso, toIso]
  );
  const out: Array<{ staff_id: string; at: number }> = [];
  for (const r of rows) {
    const list = Array.isArray(r.detail?.activity) ? r.detail.activity : [];
    for (const iso of list) {
      const t = Date.parse(String(iso));
      if (Number.isFinite(t)) out.push({ staff_id: r.staff_id, at: t });
    }
    const last = r.detail?.last_activity_at ? Date.parse(String(r.detail.last_activity_at)) : NaN;
    if (Number.isFinite(last)) out.push({ staff_id: r.staff_id, at: last });
  }
  return out;
}

export async function loadPresenceRows(): Promise<
  Array<{ staff_id: string; status: string; last_heartbeat_at: string }>
> {
  return q(`select staff_id, status, last_heartbeat_at from hub.staff_presence`);
}

export async function loadActiveStaff(): Promise<Array<{ id: string; full_name: string; role_name: string | null }>> {
  return q(
    `select s.id, s.full_name, coalesce(r.title_ar, r.key) as role_name
       from hub.staff s left join hub.roles r on r.id = s.role_id
      where s.status='active' order by s.full_name`
  );
}
