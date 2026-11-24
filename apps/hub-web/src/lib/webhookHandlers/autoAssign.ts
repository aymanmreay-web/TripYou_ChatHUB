import { q } from '../pg';
import { insertNotification, getLineStaff, notifyStaffIds } from './notify';
import { governingShifts } from '../attendance/engine';
import type { ShiftAssignment, ShiftTemplate } from '../attendance/types';
import { logPolicyEvent } from '../inboxPolicy';
import { writeAssignmentHistory } from '../requests/engine';
import { recordAssignmentConversationEvent } from '../reports/conversationEvents';
import { scheduleActive, conversationTagIds, type RuleSchedule } from '../autoOpen';

/**
 * ASSIGN-C3 (Q-024) — الإسناد التلقائي بمُحلّل سياسات (§12.2).
 *
 * الترقية من المحرك الأصلي: مصدر الإعدادات صار «افتراضي عام (public.
 * app_settings.auto_assignment) ← سياسة الصندوق (hub.inbox_policies.
 * auto_assign) تتجاوزه»، ومفتاح إيقاف عام بيد المدير الأعلى يجمّد الكل.
 * بلا أي سياسة وبلا تفعيل عام: سلوك اليوم حرفياً (معطّل افتراضياً).
 *
 * التجمع (بسياسة صندوق): أعضاء الصندوق ∩ تصريح الخط قراءة+إرسال ∩
 * أدوار/إدراج/استبعاد. الربط بالوردية عبر محرك ATT-1 نفسه
 * (governingShifts) + حضور بنبض ≤150 ثانية + خمول بعتبة work_time.
 * ملاحظة صادقة: استراحات القوالب في ATT-1 مدد بلا أوقات مجدولة، فلا
 * توجد ساعة استراحة يمكن اختبارها — لا يُخترع لها وقت.
 * كل إسناد آلي: صف conversation_assignment_history (auto/auto_reassign)
 * + تدقيق + حدث سياسة + إشعار. سلسلة الاحتياط لا تصمت أبداً.
 */

export interface AssignResult {
  assigned: boolean;
  staffId: string | null;
  staffName: string | null;
  reason?: string;
}

export interface AutoAssignConfig {
  enabled?: boolean;
  kill_switch?: boolean;
  scope?: 'new' | 'backlog' | 'both';
  include_groups?: boolean;
  skip_groups?: boolean; // شكل الإرث العام
  line_ids?: string[];
  strategy?: 'rotation' | 'least_loaded' | 'longest_waiting' | 'capacity_weighted' | 'tag_routed';
  role_keys?: string[];
  include_staff_ids?: string[];
  exclude_staff_ids?: string[];
  bind_shifts?: boolean;
  ignore_shift?: boolean;
  max_open_per_staff?: number;
  max_per_day_per_staff?: number;
  max_per_hour_inbox?: number;
  weights?: Record<string, number>;
  tag_routes?: { tag_id: string; staff_ids: string[] }[];
  windows?: RuleSchedule;
  fallback?: { widen_off_shift?: boolean; assign_supervisor?: boolean; escalate_super?: boolean };
  reassign?: { enabled?: boolean; minutes?: number };
}

export interface AssignContext {
  inboxId: string | null;
  supervisorId: string | null;
  policyDriven: boolean;
  cfg: AutoAssignConfig;
  global: AutoAssignConfig;
}

const NOT_ASSIGNED: AssignResult = { assigned: false, staffId: null, staffName: null };

/* ───────────────────────── مُحلّل السياسات ───────────────────────── */

export async function loadGlobalAutoAssign(): Promise<AutoAssignConfig> {
  const rows = await q<{ value: any }>(`select value from public.app_settings where key = 'auto_assignment' limit 1`);
  return (rows[0]?.value || {}) as AutoAssignConfig;
}

export async function resolveAutoAssignContext(lineId: string): Promise<AssignContext> {
  const global = await loadGlobalAutoAssign();
  const inboxes = await q<{ inbox_id: string; supervisor_id: string | null }>(
    `select il.inbox_id, i.supervisor_id from hub.inbox_lines il join hub.inboxes i on i.id = il.inbox_id where il.line_id = $1`,
    [lineId]
  );
  let policy: AutoAssignConfig | null = null;
  let inboxId: string | null = null;
  let supervisorId: string | null = null;
  for (const ib of inboxes) {
    const rows = await q<{ auto_assign: any }>(
      `select auto_assign from hub.inbox_policies where inbox_id = $1 limit 1`,
      [ib.inbox_id]
    );
    const pa = rows[0]?.auto_assign;
    if (pa && typeof pa === 'object' && Object.keys(pa).length > 0) {
      // أول صندوق بسياسة إسناد معرّفة يحكم الخط؛ صندوق بلا سياسة لا يحجب العام
      policy = pa as AutoAssignConfig;
      inboxId = ib.inbox_id;
      supervisorId = ib.supervisor_id;
      break;
    }
  }
  if (!inboxId && inboxes.length > 0) {
    inboxId = inboxes[0].inbox_id;
    supervisorId = inboxes[0].supervisor_id;
  }
  const cfg: AutoAssignConfig = { ...global, ...(policy || {}) };
  return { inboxId, supervisorId, policyDriven: policy !== null, cfg, global };
}

export function autoAssignEnabled(ctx: AssignContext): boolean {
  if (ctx.global.kill_switch === true) return false;
  return ctx.cfg.enabled === true;
}

function includeGroups(ctx: AssignContext): boolean {
  if (ctx.cfg.include_groups !== undefined) return ctx.cfg.include_groups;
  return ctx.cfg.skip_groups === false; // إرث: التخطي ما لم يُلغَ صراحة
}

/* ───────────────────────── التجمع والأهلية ───────────────────────── */

interface PoolMember {
  id: string;
  full_name: string;
}

async function basePool(ctx: AssignContext, lineId: string): Promise<PoolMember[]> {
  if (ctx.policyDriven && ctx.inboxId) {
    const rows = await q<PoolMember & { role_key: string }>(
      `select s.id, s.full_name, r.key as role_key
       from hub.inbox_access ia
       join hub.staff s on s.id = ia.staff_id
       left join hub.roles r on r.id = s.role_id
       join hub.line_access la on la.staff_id = s.id and la.line_id = $2 and la.can_read = true and la.can_send = true
       where ia.inbox_id = $1 and s.status = 'active'
       order by s.full_name`,
      [ctx.inboxId, lineId]
    );
    let pool: PoolMember[] = rows.map((r) => ({ id: r.id, full_name: r.full_name }));
    const roleById = new Map(rows.map((r) => [r.id, r.role_key]));
    if (Array.isArray(ctx.cfg.role_keys) && ctx.cfg.role_keys.length > 0) {
      const keys = new Set(ctx.cfg.role_keys);
      pool = pool.filter((m) => keys.has(roleById.get(m.id) || ''));
    }
    if (Array.isArray(ctx.cfg.include_staff_ids) && ctx.cfg.include_staff_ids.length > 0) {
      const inc = new Set(ctx.cfg.include_staff_ids);
      pool = pool.filter((m) => inc.has(m.id));
    }
    if (Array.isArray(ctx.cfg.exclude_staff_ids) && ctx.cfg.exclude_staff_ids.length > 0) {
      const exc = new Set(ctx.cfg.exclude_staff_ids);
      pool = pool.filter((m) => !exc.has(m.id));
    }
    return pool;
  }
  // المسار العام (إرث): تجمع الخط التنفيذي كما كان تماماً
  return getLineStaff(lineId, { agentsOnly: true });
}

async function shiftEligible(staffIds: string[], now: Date): Promise<Set<string>> {
  if (staffIds.length === 0) return new Set();
  const [templates, assignments, presence, activity, workTime] = await Promise.all([
    q<any>(`select * from hub.shift_templates`),
    q<any>(`select * from hub.staff_shift_assignments where staff_id = any($1::uuid[])`, [staffIds]),
    q<any>(`select staff_id, status, last_heartbeat_at from hub.staff_presence where staff_id = any($1::uuid[])`, [staffIds]),
    q<any>(
      `select distinct on (staff_id) staff_id, detail from hub.staff_activity_log
       where staff_id = any($1::uuid[]) and event_type = 'heartbeat' order by staff_id, created_at desc`,
      [staffIds]
    ),
    q<{ value: any }>(`select value from hub.app_settings where key = 'work_time' limit 1`),
  ]);
  const idleMinutes = Number(workTime[0]?.value?.idle_pause_minutes) || 5;
  const presenceById = new Map(presence.map((p: any) => [p.staff_id, p]));
  const activityById = new Map(activity.map((a: any) => [a.staff_id, a.detail]));
  const tpls = templates as unknown as ShiftTemplate[];
  const asgs = assignments as unknown as ShiftAssignment[];
  const eligible = new Set<string>();
  for (const staffId of staffIds) {
    // حضور فعلي: نبض حديث ≤150 ثانية
    const pres = presenceById.get(staffId);
    if (!pres || !pres.last_heartbeat_at) continue;
    if (now.getTime() - new Date(pres.last_heartbeat_at).getTime() > 150_000) continue;
    if (pres.status === 'offline') continue;
    // خمول فوق العتبة: يُستبعد من الإسناد (يبقى للفتح قراءةً)
    const lastActivity = activityById.get(staffId)?.last_activity_at;
    if (lastActivity && now.getTime() - new Date(lastActivity).getTime() > idleMinutes * 60_000) continue;
    // وردية حاكمة جارية الآن (محرك ATT-1 نفسه، بتوقيت دمشق)
    const governing = governingShifts(tpls, asgs, staffId, now, 'Asia/Damascus');
    if (!governing.some((g) => g.startMs <= now.getTime() && now.getTime() <= g.endMs)) continue;
    eligible.add(staffId);
  }
  return eligible;
}

async function openCounts(staffIds: string[]): Promise<Map<string, number>> {
  if (staffIds.length === 0) return new Map();
  const rows = await q<{ staff_id: string; n: number }>(
    `select assigned_staff_id as staff_id, count(*)::int as n from hub.conversations
     where assigned_staff_id = any($1::uuid[]) and status in ('open','in_progress')
     group by assigned_staff_id`,
    [staffIds]
  );
  return new Map(rows.map((r) => [r.staff_id, r.n]));
}

async function applyCaps(ctx: AssignContext, pool: PoolMember[], now: Date): Promise<PoolMember[]> {
  let out = pool;
  const cap = ctx.cfg.max_open_per_staff ?? (ctx.policyDriven ? 10 : undefined);
  if (cap !== undefined && cap > 0) {
    const counts = await openCounts(out.map((m) => m.id));
    out = out.filter((m) => (counts.get(m.id) || 0) < cap);
  }
  if (ctx.cfg.max_per_day_per_staff && ctx.cfg.max_per_day_per_staff > 0) {
    const rows = await q<{ staff_id: string; n: number }>(
      `select to_staff_id as staff_id, count(*)::int as n from hub.conversation_assignment_history
       where to_staff_id = any($1::uuid[]) and reason = 'auto' and created_at >= date_trunc('day', now())
       group by to_staff_id`,
      [out.map((m) => m.id)]
    );
    const counts = new Map(rows.map((r) => [r.staff_id, r.n]));
    out = out.filter((m) => (counts.get(m.id) || 0) < (ctx.cfg.max_per_day_per_staff as number));
  }
  return out;
}

async function inboxHourCapReached(ctx: AssignContext): Promise<boolean> {
  if (!ctx.inboxId || !ctx.cfg.max_per_hour_inbox || ctx.cfg.max_per_hour_inbox <= 0) return false;
  const rows = await q<{ n: number }>(
    `select count(*)::int as n from hub.inbox_policy_events
     where inbox_id = $1 and action = 'auto_assign' and created_at >= now() - interval '1 hour'`,
    [ctx.inboxId]
  );
  return (rows[0]?.n || 0) >= ctx.cfg.max_per_hour_inbox;
}

/* ───────────────────────── اختيار الاستراتيجية ───────────────────────── */

async function pickByStrategy(
  ctx: AssignContext,
  pool: PoolMember[],
  conv: { id: string; chat_jid: string },
  now: Date,
  lineId: string
): Promise<PoolMember | null> {
  if (pool.length === 0) return null;
  const strategy = ctx.cfg.strategy || 'rotation';
  if (strategy === 'least_loaded') {
    const counts = await openCounts(pool.map((m) => m.id));
    return [...pool].sort((a, b) => (counts.get(a.id) || 0) - (counts.get(b.id) || 0))[0];
  }
  if (strategy === 'longest_waiting') {
    const rows = await q<{ staff_id: string; last_at: string }>(
      `select to_staff_id as staff_id, max(created_at) as last_at from hub.conversation_assignment_history
       where to_staff_id = any($1::uuid[]) group by to_staff_id`,
      [pool.map((m) => m.id)]
    );
    const last = new Map(rows.map((r) => [r.staff_id, new Date(r.last_at).getTime()]));
    return [...pool].sort((a, b) => (last.get(a.id) ?? 0) - (last.get(b.id) ?? 0))[0];
  }
  if (strategy === 'capacity_weighted') {
    const counts = await openCounts(pool.map((m) => m.id));
    const weights = ctx.cfg.weights || {};
    return [...pool].sort(
      (a, b) => (counts.get(a.id) || 0) / (weights[a.id] || 1) - (counts.get(b.id) || 0) / (weights[b.id] || 1)
    )[0];
  }
  // rotation (وtag_routed بعد تضييق التجمع): التالي بعد آخر مسند إليه
  let lastStaffId: string | null = null;
  if (ctx.policyDriven && ctx.inboxId) {
    const rows = await q<{ auto_assign_state: any }>(
      `select auto_assign_state from hub.inbox_policies where inbox_id = $1 limit 1`,
      [ctx.inboxId]
    );
    lastStaffId = rows[0]?.auto_assign_state?.last_staff_id ?? null;
  } else {
    // إرث: عدّاد لكل خط كما في المحرك الأصلي حرفياً
    const rows = await q<{ value: any }>(`select value from public.app_settings where key = 'auto_assignment_state' limit 1`);
    const counters = rows[0]?.value?.counters || {};
    const idx = Number(counters[lineId] ?? -1);
    return pool[(idx + 1) % pool.length];
  }
  if (!lastStaffId) return pool[0];
  const idx = pool.findIndex((m) => m.id === lastStaffId);
  return pool[(idx + 1) % pool.length];
}

async function saveRotationState(ctx: AssignContext, lineId: string, staffId: string, poolSize: number): Promise<void> {
  if (ctx.policyDriven && ctx.inboxId) {
    await q(
      `update hub.inbox_policies set auto_assign_state = $2::jsonb, updated_at = now() where inbox_id = $1`,
      [ctx.inboxId, JSON.stringify({ last_staff_id: staffId })]
    );
    return;
  }
  // إرث: عدّادات لكل خط كما كانت
  const rows = await q<{ value: any }>(`select value from public.app_settings where key = 'auto_assignment_state' limit 1`);
  const state = rows[0]?.value || { counters: {} };
  const counters = state.counters || {};
  counters[lineId] = (Number(counters[lineId] ?? -1) + 1) % Math.max(poolSize, 1);
  await q(
    `insert into public.app_settings (key, value) values ('auto_assignment_state', $1::jsonb)
     on conflict (key) do update set value = $1::jsonb, updated_at = now()`,
    [JSON.stringify({ counters })]
  );
}

/* ───────────────────────── تنفيذ الإسناد ───────────────────────── */

async function commitAssignment(
  ctx: AssignContext,
  conv: { id: string; chat_jid: string; line_id: string },
  chosen: PoolMember,
  opts: { instanceName: string; contactName: string; reason: 'auto' | 'auto_reassign'; fromStaffId?: string | null; ignoreShift?: boolean }
): Promise<boolean> {
  const upd = await q<{ id: string }>(
    `update hub.conversations set assigned_staff_id = $2, status = 'in_progress'
     where id = $1 and assigned_staff_id is null returning id`,
    [conv.id, chosen.id]
  );
  if (upd.length === 0) return false;
  await q(
    `insert into hub.conversation_assignment_history (conversation_id, chat_jid, from_staff_id, to_staff_id, actor_id, reason, request_id)
     values ($1, $2, $3, $4, null, $5, null)`,
    [conv.id, conv.chat_jid, opts.fromStaffId ?? null, chosen.id, opts.reason]
  );
  // R-0/G-2: الحدث نفسه في سجل أحداث المحادثة الموحّد (محروس — Q-025)
  await recordAssignmentConversationEvent(q, {
    conversationId: conv.id,
    chatJid: conv.chat_jid,
    actorId: null,
    fromStaffId: opts.fromStaffId ?? null,
    toStaffId: chosen.id,
    detail: { via: opts.reason },
  });
  await writeAssignmentHistory(q, {
    actorId: null,
    chatJid: conv.chat_jid,
    fromStaffId: opts.fromStaffId ?? null,
    toStaffId: chosen.id,
    via: opts.reason === 'auto_reassign' ? 'auto_reassign' : 'auto_assign',
  }).catch(() => {});
  await logPolicyEvent({
    inboxId: ctx.inboxId,
    chatJid: conv.chat_jid,
    actor: 'system',
    action: opts.reason === 'auto_reassign' ? 'auto_reassign' : 'auto_assign',
    details: {
      staff_id: chosen.id,
      strategy: ctx.cfg.strategy || 'rotation',
      ...(opts.ignoreShift ? { ignore_shift: true } : {}),
      ...(opts.fromStaffId ? { from_staff_id: opts.fromStaffId } : {}),
    },
  });
  await insertNotification({
    staffId: chosen.id,
    kind: 'assignment',
    title: '📌 أُسندت إليك محادثة جديدة',
    body: `${opts.contactName} — خط ${opts.instanceName}`,
    link: `/inbox?chat=${encodeURIComponent(conv.chat_jid)}`,
    chatJid: conv.chat_jid,
    instanceName: opts.instanceName,
  });
  return true;
}

async function notifySupers(kind: string, title: string, body: string, chatJid: string): Promise<void> {
  const rows = await q<{ id: string }>(
    `select s.id from hub.staff s join hub.roles r on r.id = s.role_id
     where r.key = 'super_admin' and s.status = 'active'`
  );
  await notifyStaffIds(rows.map((r) => r.id), { kind, title, body, chatJid });
}

/* ───────────────────────── المدخل الرئيسي ───────────────────────── */

export async function tryAutoAssign(opts: {
  conversationId: string;
  lineId: string;
  instanceName: string;
  chatJid: string;
  contactName: string;
  isGroup: boolean;
  excludeStaffId?: string;
  reason?: 'auto' | 'auto_reassign';
  fromStaffId?: string | null;
}): Promise<AssignResult> {
  try {
    const now = new Date();
    const ctx = await resolveAutoAssignContext(opts.lineId);
    if (!autoAssignEnabled(ctx)) return { ...NOT_ASSIGNED, reason: 'disabled' };
    if (opts.isGroup && !includeGroups(ctx)) return { ...NOT_ASSIGNED, reason: 'groups_off' };
    if (Array.isArray(ctx.cfg.line_ids) && ctx.cfg.line_ids.length > 0 && !ctx.cfg.line_ids.includes(opts.lineId)) {
      return { ...NOT_ASSIGNED, reason: 'line_out_of_scope' };
    }
    if (ctx.cfg.windows && !scheduleActive(ctx.cfg.windows, now)) {
      return { ...NOT_ASSIGNED, reason: 'outside_window' };
    }
    if (await inboxHourCapReached(ctx)) return { ...NOT_ASSIGNED, reason: 'inbox_hour_cap' };

    const convRows = await q<{ assigned_staff_id: string | null }>(
      `select assigned_staff_id from hub.conversations where id = $1 limit 1`,
      [opts.conversationId]
    );
    if (!convRows[0] || convRows[0].assigned_staff_id) return { ...NOT_ASSIGNED, reason: 'already_assigned' };

    // تضييق التوجيه بالوسوم قبل الأهلية
    let pool = await basePool(ctx, opts.lineId);
    if (ctx.cfg.strategy === 'tag_routed' && Array.isArray(ctx.cfg.tag_routes)) {
      const conv = await q<{ id: string; chat_jid: string; line_id: string; contact_id: string | null }>(
        `select id, chat_jid, line_id, contact_id from hub.conversations where id = $1 limit 1`,
        [opts.conversationId]
      );
      if (conv[0]) {
        const tagIds = await conversationTagIds(conv[0] as any);
        const route = ctx.cfg.tag_routes.find((r) => tagIds.has(r.tag_id));
        if (route) pool = pool.filter((m) => route.staff_ids.includes(m.id));
      }
    }
    if (opts.excludeStaffId) pool = pool.filter((m) => m.id !== opts.excludeStaffId);

    const bindShifts = ctx.cfg.bind_shifts ?? ctx.policyDriven;
    const ignoreShift = ctx.cfg.ignore_shift === true;
    let eligible = pool;
    let bindingApplied = false;
    if (bindShifts && !ignoreShift && pool.length > 0) {
      bindingApplied = true;
      const okIds = await shiftEligible(pool.map((m) => m.id), now);
      eligible = pool.filter((m) => okIds.has(m.id));
    }
    eligible = await applyCaps(ctx, eligible, now);

    let chosen = await pickByStrategy(ctx, eligible, { id: opts.conversationId, chat_jid: opts.chatJid }, now, opts.lineId);

    // سلسلة الاحتياط — لا صمت أبداً
    let usedIgnoreShift = ignoreShift;
    if (!chosen) {
      if (ctx.supervisorId) {
        await insertNotification({
          staffId: ctx.supervisorId,
          kind: 'auto_assign_fallback',
          title: 'محادثة بلا مؤهلين للإسناد التلقائي',
          body: `${opts.contactName} — خط ${opts.instanceName}: بقيت غير مسندة`,
          chatJid: opts.chatJid,
          instanceName: opts.instanceName,
        });
      }
      if (bindingApplied && ctx.cfg.fallback?.widen_off_shift) {
        const widened = await applyCaps(ctx, pool, now);
        chosen = await pickByStrategy(ctx, widened, { id: opts.conversationId, chat_jid: opts.chatJid }, now, opts.lineId);
        if (chosen) usedIgnoreShift = true; // التوسيع تجاوز الوردية — يُسجَّل في الحدث
      }
      if (!chosen && ctx.cfg.fallback?.assign_supervisor && ctx.supervisorId) {
        const sup = await q<{ full_name: string }>(`select full_name from hub.staff where id = $1 and status = 'active'`, [ctx.supervisorId]);
        if (sup[0]) chosen = { id: ctx.supervisorId, full_name: sup[0].full_name };
      }
      if (!chosen && ctx.cfg.fallback?.escalate_super) {
        await notifySupers('auto_assign_fallback', 'تصعيد إسناد تلقائي', `${opts.contactName} — خط ${opts.instanceName}: لا مؤهلين ولا احتياط`, opts.chatJid);
      }
      if (!chosen) return { ...NOT_ASSIGNED, reason: 'no_eligible' };
    }

    const committed = await commitAssignment(
      ctx,
      { id: opts.conversationId, chat_jid: opts.chatJid, line_id: opts.lineId },
      chosen,
      {
        instanceName: opts.instanceName,
        contactName: opts.contactName,
        reason: opts.reason || 'auto',
        fromStaffId: opts.fromStaffId ?? null,
        ignoreShift: usedIgnoreShift,
      }
    );
    if (!committed) return { ...NOT_ASSIGNED, reason: 'lost_race' };
    await saveRotationState(ctx, opts.lineId, chosen.id, Math.max(pool.length, 1));
    return { assigned: true, staffId: chosen.id, staffName: chosen.full_name };
  } catch (err) {
    console.warn('[autoAssign] non-critical:', (err as Error).message);
    return NOT_ASSIGNED;
  }
}

/* ───────────────────────── الكنّاس: رصيد + إعادة إسناد ───────────────────────── */

async function reassignStale(now: Date): Promise<number> {
  const rows = await q<any>(
    `select h.conversation_id, h.chat_jid, h.to_staff_id, h.created_at, c.line_id, c.assigned_staff_id, l.instance_name
     from hub.conversation_assignment_history h
     join hub.conversations c on c.id = h.conversation_id
     join hub.lines l on l.id = c.line_id
     where h.reason = 'auto' and c.assigned_staff_id = h.to_staff_id and c.status in ('open','in_progress')
     order by h.created_at desc
     limit 200`
  );
  let done = 0;
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.conversation_id)) continue;
    seen.add(row.conversation_id);
    const ctx = await resolveAutoAssignContext(row.line_id);
    if (!autoAssignEnabled(ctx) || !ctx.cfg.reassign?.enabled) continue;
    const minutes = ctx.cfg.reassign.minutes ?? 15;
    if (now.getTime() - new Date(row.created_at).getTime() < minutes * 60_000) continue;
    // لم يُردّ عليها من المسند إليه منذ الإسناد؟
    const replies = await q<{ n: number }>(
      `select count(*)::int as n from hub.messages where chat_jid = $1 and sent_by = $2 and created_at > $3`,
      [row.chat_jid, row.to_staff_id, row.created_at]
    );
    if ((replies[0]?.n || 0) > 0) continue;
    // المسند إليه خرج من الحضور/الوردية؟
    const still = await shiftEligible([row.to_staff_id], now);
    const bindShifts = ctx.cfg.bind_shifts ?? ctx.policyDriven;
    if (bindShifts && ctx.cfg.ignore_shift !== true) {
      if (still.has(row.to_staff_id)) continue;
    } else {
      // بلا ربط وردية: الحضور وحده هو الشرط — نبض قديم يعني خرج
      const pres = await q<{ last_heartbeat_at: string | null }>(
        `select last_heartbeat_at from hub.staff_presence where staff_id = $1 limit 1`,
        [row.to_staff_id]
      );
      const hb = pres[0]?.last_heartbeat_at;
      if (hb && now.getTime() - new Date(hb).getTime() <= 150_000) continue;
    }
    // إخلاء ذرّي ثم إعادة إسناد مع استبعاد السابق
    const cleared = await q<{ id: string }>(
      `update hub.conversations set assigned_staff_id = null where id = $1 and assigned_staff_id = $2 returning id`,
      [row.conversation_id, row.to_staff_id]
    );
    if (cleared.length === 0) continue;
    await q(
      `insert into hub.conversation_assignment_history (conversation_id, chat_jid, from_staff_id, to_staff_id, actor_id, reason, request_id)
       values ($1, $2, $3, null, null, 'auto_reassign', null)`,
      [row.conversation_id, row.chat_jid, row.to_staff_id]
    );
    // R-0/G-2: حدث الإخلاء في سجل أحداث المحادثة الموحّد (محروس — Q-025)
    await recordAssignmentConversationEvent(q, {
      conversationId: row.conversation_id,
      chatJid: row.chat_jid,
      actorId: null,
      fromStaffId: row.to_staff_id,
      toStaffId: null,
      detail: { via: 'auto_reassign_release' },
    });
    await logPolicyEvent({
      inboxId: ctx.inboxId,
      chatJid: row.chat_jid,
      actor: 'system',
      action: 'auto_reassign',
      details: { from_staff_id: row.to_staff_id, phase: 'released' },
    });
    const res = await tryAutoAssign({
      conversationId: row.conversation_id,
      lineId: row.line_id,
      instanceName: row.instance_name,
      chatJid: row.chat_jid,
      contactName: row.chat_jid,
      isGroup: false,
      excludeStaffId: row.to_staff_id,
      reason: 'auto_reassign',
      fromStaffId: row.to_staff_id,
    });
    if (res.assigned) done++;
  }
  return done;
}

async function assignBacklog(now: Date): Promise<number> {
  const inboxes = await q<{ inbox_id: string }>(
    `select inbox_id from hub.inbox_policies where auto_assign is not null`
  );
  let done = 0;
  for (const { inbox_id } of inboxes) {
    const convs = await q<any>(
      `select c.id, c.line_id, c.chat_jid, c.is_group, l.instance_name
       from hub.conversations c
       join hub.inbox_lines il on il.line_id = c.line_id
       join hub.lines l on l.id = c.line_id
       where il.inbox_id = $1 and c.assigned_staff_id is null and c.status in ('open','in_progress')
       order by c.created_at asc limit 50`,
      [inbox_id]
    );
    for (const conv of convs) {
      const ctx = await resolveAutoAssignContext(conv.line_id);
      if (!autoAssignEnabled(ctx)) continue;
      const scope = ctx.cfg.scope || 'new';
      if (scope !== 'backlog' && scope !== 'both') continue;
      const res = await tryAutoAssign({
        conversationId: conv.id,
        lineId: conv.line_id,
        instanceName: conv.instance_name,
        chatJid: conv.chat_jid,
        contactName: conv.chat_jid,
        isGroup: !!conv.is_group,
      });
      if (res.assigned) done++;
    }
  }
  return done;
}

let sweepTimer: ReturnType<typeof setInterval> | null = null;
let sweepRunning = false;

export async function runAutoAssignSweep(): Promise<void> {
  if (sweepRunning) return;
  sweepRunning = true;
  try {
    const now = new Date();
    await assignBacklog(now).catch(() => {});
    await reassignStale(now).catch(() => {});
  } catch (err) {
    console.warn('[autoAssign sweep]', (err as Error).message);
  } finally {
    sweepRunning = false;
  }
}

export function startAutoAssignSweeper(intervalMs = 60_000): void {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => {
    void runAutoAssignSweep();
  }, intervalMs);
  setTimeout(() => void runAutoAssignSweep(), 20_000);
}
