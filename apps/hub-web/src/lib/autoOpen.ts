import { q } from './pg';
import type { Caller } from './serverAuth';
import { logPolicyEvent } from './inboxPolicy';
import { insertNotification, notifyStaffIds } from './webhookHandlers/notify';
import { writeAssignmentHistory } from './requests/engine';
import { recordAssignmentConversationEvent } from './reports/conversationEvents';

/**
 * ASSIGN-C2 (Q-024) — محرك الفتح التلقائي والمستجيب الأول (§12.3 + §12.4).
 *
 * القواعد في hub.inbox_auto_open_rules؛ كل منح يُمثَّل بصف حقيقي في
 * hub.conversation_participants بمصدر 'auto_rule' ومعرّف القاعدة — لا
 * «رؤية شبح» بلا صف. التقييم خادمي بالكامل من الجداول، وكل فعل آلي
 * يُسجَّل في hub.inbox_policy_events. لا شيء هنا يلمس تخزين الرسائل أو
 * منطق الإرسال: الأفعال هي صفوف مشاركين وإسناد اقتناص وسجلّات فقط.
 */

export type AutoOpenMode = 'read' | 'participate' | 'participate_reply';

export interface AutoOpenRule {
  id: string;
  inbox_id: string;
  name: string;
  enabled: boolean;
  mode: AutoOpenMode;
  audience: RuleAudience;
  filters: RuleFilters;
  schedule: RuleSchedule;
  grant_ttl_hours: number | null;
  first_responder: boolean;
  first_responder_opts: { silence_hours?: number; exclude_oversight?: boolean };
  priority: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface RuleAudience {
  type: 'all' | 'roles' | 'staff' | 'trainees';
  role_keys?: string[];
  staff_ids?: string[];
}

export interface RuleFilters {
  is_group?: boolean;
  line_ids?: string[];
  assignment?: 'any' | 'unassigned' | 'assigned';
  statuses?: string[];
  tag_ids?: string[];
  tag_match?: 'any' | 'all';
}

export interface RuleSchedule {
  weekdays?: number[]; // 0=الأحد .. 6=السبت بتوقيت دمشق
  daily_start?: string; // 'HH:MM'
  daily_end?: string; // 'HH:MM' (قد يعبر منتصف الليل)
  date_from?: string; // 'YYYY-MM-DD'
  date_to?: string; // 'YYYY-MM-DD'
}

export const MODE_STRENGTH: Record<AutoOpenMode, number> = { read: 1, participate: 2, participate_reply: 3 };
export const DEFAULT_SILENCE_HOURS = 24;

/* ───────────────────────── الجدولة (دمشق) ───────────────────────── */

function damascusParts(now: Date): { weekday: number; minutes: number; date: string } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Damascus',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = parseInt(parts.hour, 10) % 24;
  return {
    weekday: weekdayMap[parts.weekday] ?? 0,
    minutes: hour * 60 + parseInt(parts.minute, 10),
    date: `${parts.year}-${parts.month}-${parts.day}`,
  };
}

function hmToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map((x) => parseInt(x, 10));
  return (h || 0) * 60 + (m || 0);
}

/** هل القاعدة داخل جدولها الآن؟ جدول فارغ = دائماً. */
export function scheduleActive(schedule: RuleSchedule, now: Date): boolean {
  const s = schedule || {};
  const p = damascusParts(now);
  if (s.date_from && p.date < s.date_from) return false;
  if (s.date_to && p.date > s.date_to) return false;
  if (Array.isArray(s.weekdays) && s.weekdays.length > 0 && !s.weekdays.includes(p.weekday)) return false;
  if (s.daily_start && s.daily_end) {
    const start = hmToMinutes(s.daily_start);
    const end = hmToMinutes(s.daily_end);
    if (start <= end) {
      if (p.minutes < start || p.minutes >= end) return false;
    } else {
      // نطاق يعبر منتصف الليل
      if (p.minutes < start && p.minutes >= end) return false;
    }
  }
  return true;
}

/* ───────────────────────── المرشحات (نقية) ───────────────────────── */

export interface ConvFacts {
  id: string;
  chat_jid: string;
  line_id: string;
  is_group: boolean;
  assigned_staff_id: string | null;
  status: string;
  contact_id: string | null;
}

/** انطباق مرشحات القاعدة على محادثة (بلا الجدولة — تُفحص منفصلة). */
export function filtersMatch(filters: RuleFilters, conv: ConvFacts, tagIds: Set<string>): boolean {
  const f = filters || {};
  if (f.is_group !== undefined && f.is_group !== conv.is_group) return false;
  if (Array.isArray(f.line_ids) && f.line_ids.length > 0 && !f.line_ids.includes(conv.line_id)) return false;
  if (f.assignment === 'unassigned' && conv.assigned_staff_id) return false;
  if (f.assignment === 'assigned' && !conv.assigned_staff_id) return false;
  if (Array.isArray(f.statuses) && f.statuses.length > 0 && !f.statuses.includes(conv.status)) return false;
  if (Array.isArray(f.tag_ids) && f.tag_ids.length > 0) {
    if ((f.tag_match || 'any') === 'all') {
      if (!f.tag_ids.every((t) => tagIds.has(t))) return false;
    } else if (!f.tag_ids.some((t) => tagIds.has(t))) {
      return false;
    }
  }
  return true;
}

/* ───────────────────────── تحميل البيانات ───────────────────────── */

export async function loadRulesForInbox(inboxId: string, enabledOnly = true): Promise<AutoOpenRule[]> {
  const rows = await q<any>(
    `select * from hub.inbox_auto_open_rules where inbox_id = $1 ${enabledOnly ? 'and enabled = true' : ''} order by priority desc, created_at asc`,
    [inboxId]
  );
  return rows as AutoOpenRule[];
}

export async function loadConversationById(id: string): Promise<ConvFacts | null> {
  const rows = await q<ConvFacts>(
    `select id, chat_jid, line_id, is_group, assigned_staff_id, status, contact_id from hub.conversations where id = $1 limit 1`,
    [id]
  );
  return rows[0] || null;
}

export async function loadConversationByJid(chatJid: string, instance?: string): Promise<ConvFacts | null> {
  const rows = instance
    ? await q<ConvFacts>(
        `select c.id, c.chat_jid, c.line_id, c.is_group, c.assigned_staff_id, c.status, c.contact_id
         from hub.conversations c join hub.lines l on l.id = c.line_id
         where c.chat_jid = $1 and l.instance_name = $2 limit 1`,
        [chatJid, instance]
      )
    : await q<ConvFacts>(
        `select id, chat_jid, line_id, is_group, assigned_staff_id, status, contact_id from hub.conversations where chat_jid = $1 limit 1`,
        [chatJid]
      );
  return rows[0] || null;
}

export async function conversationTagIds(conv: ConvFacts): Promise<Set<string>> {
  const ids = new Set<string>();
  const ct = await q<{ tag_id: string }>(
    `select tag_id from hub.conversation_tags where conversation_id = $1`,
    [conv.id]
  );
  ct.forEach((r) => ids.add(r.tag_id));
  if (conv.contact_id) {
    const kt = await q<{ tag_id: string }>(
      `select tag_id from hub.contact_tags where contact_id = $1`,
      [conv.contact_id]
    );
    kt.forEach((r) => ids.add(r.tag_id));
  }
  return ids;
}

async function inboxIdsForLine(lineId: string): Promise<string[]> {
  const rows = await q<{ inbox_id: string }>(
    `select inbox_id from hub.inbox_lines where line_id = $1`,
    [lineId]
  );
  return rows.map((r) => r.inbox_id);
}

/**
 * جمهور القاعدة كمعرفات موظفين: أعضاء الصندوق بنوع الجمهور، مقاطعين مع
 * تصريح قراءة خط المحادثة (حارس المنح الأجوف — إصلاح 11 في §12.3).
 * للإرسال (المستجيب الأول) يُطلب can_send بدل can_read.
 */
export async function resolveAudience(rule: AutoOpenRule, lineId: string, need: 'read' | 'send' = 'read'): Promise<string[]> {
  const members = await q<{ staff_id: string; role_key: string }>(
    `select ia.staff_id, s.role as role_key
     from hub.inbox_access ia join hub.staff s on s.id = ia.staff_id
     where ia.inbox_id = $1 and s.status = 'active'`,
    [rule.inbox_id]
  );
  const a = rule.audience || { type: 'all' };
  let pool: string[];
  if (a.type === 'roles') {
    const keys = new Set(a.role_keys || []);
    pool = members.filter((m) => keys.has(m.role_key)).map((m) => m.staff_id);
  } else if (a.type === 'staff') {
    const ids = new Set(a.staff_ids || []);
    pool = members.filter((m) => ids.has(m.staff_id)).map((m) => m.staff_id);
  } else if (a.type === 'trainees') {
    pool = members.filter((m) => m.role_key === 'trainee').map((m) => m.staff_id);
  } else {
    pool = members.map((m) => m.staff_id);
  }
  if (pool.length === 0) return [];
  const access = await q<{ staff_id: string }>(
    `select staff_id from hub.line_access where line_id = $1 and ${need === 'send' ? 'can_send' : 'can_read'} = true`,
    [lineId]
  );
  const allowed = new Set(access.map((r) => r.staff_id));
  return pool.filter((id) => allowed.has(id));
}

/* ───────────────────────── تقييم محادثة ───────────────────────── */

export interface EvalResult {
  granted: number;
  updated: number;
  skipped: number;
}

/**
 * تقييم كل قواعد صناديق المحادثة عليها وتجسيد المنح كصفوف مشاركين.
 * لكل موظف في الجمهور: أقوى أثر بين القواعد المنطبقة يفوز (مشاركة بالرد
 * > مشاركة > قراءة)، وعند التعادل الأعلى أولوية ثم الأقدم إنشاءً.
 * المنح الصريحة (request/manual/learning) لا تُمسّ أبداً — تعلو القواعد.
 */
export async function evaluateConversation(convId: string, now = new Date()): Promise<EvalResult> {
  const result: EvalResult = { granted: 0, updated: 0, skipped: 0 };
  const conv = await loadConversationById(convId);
  if (!conv) return result;
  const inboxIds = await inboxIdsForLine(conv.line_id);
  if (inboxIds.length === 0) return result;

  const rules: AutoOpenRule[] = [];
  for (const inboxId of inboxIds) {
    rules.push(...(await loadRulesForInbox(inboxId, true)));
  }
  if (rules.length === 0) return result;

  const tagIds = await conversationTagIds(conv);
  const matching = rules.filter((r) => filtersMatch(r.filters, conv, tagIds) && scheduleActive(r.schedule, now));
  if (matching.length === 0) return result;

  // فائز كل موظف
  const winners = new Map<string, AutoOpenRule>();
  for (const rule of matching) {
    const audience = await resolveAudience(rule, conv.line_id, 'read');
    for (const staffId of audience) {
      const cur = winners.get(staffId);
      if (
        !cur ||
        MODE_STRENGTH[rule.mode] > MODE_STRENGTH[cur.mode] ||
        (MODE_STRENGTH[rule.mode] === MODE_STRENGTH[cur.mode] &&
          (rule.priority > cur.priority || (rule.priority === cur.priority && rule.created_at < cur.created_at)))
      ) {
        winners.set(staffId, rule);
      }
    }
  }

  for (const [staffId, rule] of Array.from(winners.entries())) {
    const existing = await q<any>(
      `select id, source, rule_id, can_send from hub.conversation_participants
       where conversation_id = $1 and staff_id = $2 and removed_at is null
         and (expires_at is null or expires_at > now())
       order by created_at asc`,
      [conv.id, staffId]
    );
    if (existing.some((r: any) => r.source !== 'auto_rule')) {
      result.skipped++; // منح صريح يعلو القاعدة (§12.1-ج)
      continue;
    }
    const canSend = rule.mode === 'participate_reply';
    const expiresAt = rule.grant_ttl_hours ? new Date(now.getTime() + rule.grant_ttl_hours * 3600_000).toISOString() : null;
    const autoRow = existing.find((r: any) => r.source === 'auto_rule');
    if (autoRow) {
      const currentRule = rules.find((r) => r.id === autoRow.rule_id);
      const currentStrength = currentRule ? MODE_STRENGTH[currentRule.mode as AutoOpenMode] : 0;
      if (MODE_STRENGTH[rule.mode] <= currentStrength && autoRow.rule_id !== rule.id) {
        result.skipped++;
        continue;
      }
      if (autoRow.rule_id === rule.id && autoRow.can_send === canSend) {
        result.skipped++;
        continue;
      }
      await q(
        `update hub.conversation_participants set rule_id = $3, can_send = $4, expires_at = $5 where id = $1 and staff_id = $2`,
        [autoRow.id, staffId, rule.id, canSend, expiresAt]
      );
      result.updated++;
      continue;
    }
    await q(
      `insert into hub.conversation_participants (conversation_id, staff_id, source, rule_id, can_send, expires_at, added_by)
       values ($1, $2, 'auto_rule', $3, $4, $5, null)`,
      [conv.id, staffId, rule.id, canSend, expiresAt]
    );
    await logPolicyEvent({
      inboxId: rule.inbox_id,
      ruleId: rule.id,
      chatJid: conv.chat_jid,
      actor: 'system',
      action: 'auto_open_grant',
      details: { staff_id: staffId, mode: rule.mode, expires_at: expiresAt },
    });
    result.granted++;
  }
  return result;
}

/* ───────────────────────── المستجيب الأول ───────────────────────── */

export type ClaimOutcome =
  | { outcome: 'claimed'; ruleId: string | null; inboxId: string }
  | { outcome: 'oversight' | 'not_covered' | 'not_unassigned' | 'lost' };

/**
 * تغطية المستجيب الأول لهذه المحادثة وهذا المتصل: قاعدة مفعّلة بخيار
 * first_responder منطبقة وهو في جمهورها بتصريح إرسال، أو قسم
 * first_responder في سياسة الصندوق مفعّل وهو عضو فيه بتصريح إرسال.
 */
async function firstResponderCoverage(
  caller: Caller,
  conv: ConvFacts,
  now: Date
): Promise<{ rule: AutoOpenRule | null; inboxId: string; silenceHours: number; excludeOversight: boolean } | null> {
  const inboxIds = await inboxIdsForLine(conv.line_id);
  const tagIds = await conversationTagIds(conv);
  for (const inboxId of inboxIds) {
    const rules = await loadRulesForInbox(inboxId, true);
    for (const rule of rules) {
      if (!rule.first_responder) continue;
      if (!filtersMatch(rule.filters, conv, tagIds) || !scheduleActive(rule.schedule, now)) continue;
      const audience = await resolveAudience(rule, conv.line_id, 'send');
      if (audience.includes(caller.staffId)) {
        return {
          rule,
          inboxId,
          silenceHours: rule.first_responder_opts?.silence_hours ?? DEFAULT_SILENCE_HOURS,
          excludeOversight: rule.first_responder_opts?.exclude_oversight ?? true,
        };
      }
    }
    // قسم سياسة الصندوق (بلا قاعدة): الجمهور = أعضاء الصندوق بتصريح إرسال
    const pol = await q<{ first_responder: any }>(
      `select first_responder from hub.inbox_policies where inbox_id = $1 limit 1`,
      [inboxId]
    );
    const fr = pol[0]?.first_responder;
    if (fr && fr.enabled === true) {
      const synthetic: AutoOpenRule = {
        id: '',
        inbox_id: inboxId,
        name: 'سياسة الصندوق',
        enabled: true,
        mode: 'participate_reply',
        audience: { type: 'all' },
        filters: {},
        schedule: {},
        grant_ttl_hours: null,
        first_responder: true,
        first_responder_opts: fr,
        priority: 0,
        created_by: null,
        created_at: '',
        updated_at: '',
      };
      const audience = await resolveAudience(synthetic, conv.line_id, 'send');
      if (audience.includes(caller.staffId)) {
        return {
          rule: null,
          inboxId,
          silenceHours: fr.silence_hours ?? DEFAULT_SILENCE_HOURS,
          excludeOversight: fr.exclude_oversight ?? true,
        };
      }
    }
  }
  return null;
}

/**
 * محاولة اقتناص بالرد الأول — مقارنة وتبديل ذرّية على
 * assigned_staff_id IS NULL. تُستدعى من طبقة API للرد الصادر قبل
 * الإرسال؛ فشل الإرسال بعد فوز الاقتناص يُحرَّر بـreleaseClaim.
 */
export async function tryFirstResponderClaim(
  caller: Caller,
  chatJid: string,
  instance: string,
  now = new Date()
): Promise<ClaimOutcome> {
  const conv = await loadConversationByJid(chatJid, instance);
  if (!conv || conv.is_group) return { outcome: 'not_covered' };
  if (conv.assigned_staff_id) return { outcome: 'not_unassigned' };

  // الرقابة لا تقتنص (افتراضي §12.4): إن غطّت المحادثةَ قاعدة/سياسة
  // مستجيب أول لم تُلغِ استبعاد الرقابة صراحةً، فردّ مشرف الصندوق أو
  // المدير الأعلى رقابي — لا اقتناص، سواء أكان في جمهور القاعدة أم لا.
  const inboxIds = await inboxIdsForLine(conv.line_id);
  const tagIds = await conversationTagIds(conv);
  let oversightBlocked = false;
  for (const inboxId of inboxIds) {
    const rules = await loadRulesForInbox(inboxId, true);
    if (
      rules.some(
        (r) =>
          r.first_responder &&
          (r.first_responder_opts?.exclude_oversight ?? true) &&
          filtersMatch(r.filters, conv, tagIds) &&
          scheduleActive(r.schedule, now)
      )
    ) {
      oversightBlocked = true;
    }
    const pol = await q<{ first_responder: any }>(
      `select first_responder from hub.inbox_policies where inbox_id = $1 limit 1`,
      [inboxId]
    );
    const fr = pol[0]?.first_responder;
    if (fr?.enabled === true && (fr.exclude_oversight ?? true)) oversightBlocked = true;
  }
  if (oversightBlocked) {
    if (caller.isSuper) return { outcome: 'oversight' };
    for (const inboxId of inboxIds) {
      const sup = await q<{ supervisor_id: string | null }>(
        `select supervisor_id from hub.inboxes where id = $1 limit 1`,
        [inboxId]
      );
      if (sup[0]?.supervisor_id === caller.staffId) return { outcome: 'oversight' };
    }
  }

  const coverage = await firstResponderCoverage(caller, conv, now);
  if (!coverage) return { outcome: 'not_covered' };

  const won = await q<{ id: string }>(
    `update hub.conversations set assigned_staff_id = $2 where id = $1 and assigned_staff_id is null returning id`,
    [conv.id, caller.staffId]
  );
  if (won.length === 0) return { outcome: 'lost' };

  const ruleId = coverage.rule?.id || null;
  await q(
    `insert into hub.conversation_assignment_history (conversation_id, chat_jid, from_staff_id, to_staff_id, actor_id, reason, request_id)
     values ($1, $2, null, $3, $3, 'first_responder', null)`,
    [conv.id, conv.chat_jid, caller.staffId]
  );
  // R-0/G-2: حدث الاقتناص في سجل أحداث المحادثة الموحّد (محروس — Q-025)
  await recordAssignmentConversationEvent(q, {
    conversationId: conv.id,
    chatJid: conv.chat_jid,
    actorId: caller.staffId,
    fromStaffId: null,
    toStaffId: caller.staffId,
    detail: { via: 'first_responder', rule_id: ruleId },
  });
  await writeAssignmentHistory(q, {
    actorId: caller.staffId,
    chatJid: conv.chat_jid,
    fromStaffId: null,
    toStaffId: caller.staffId,
    via: 'first_responder',
  }).catch(() => {});
  await logPolicyEvent({
    inboxId: coverage.inboxId,
    ruleId,
    chatJid: conv.chat_jid,
    actor: caller.staffId,
    action: 'first_responder_claim',
    details: { claimer: caller.staffId, silence_hours: coverage.silenceHours },
  });

  // إشعار المشرف وبقية جمهور القاعدة (§12.4)
  const supRows = await q<{ supervisor_id: string | null }>(
    `select supervisor_id from hub.inboxes where id = $1 limit 1`,
    [coverage.inboxId]
  );
  const supervisorId = supRows[0]?.supervisor_id;
  if (supervisorId && supervisorId !== caller.staffId) {
    await insertNotification({
      staffId: supervisorId,
      kind: 'first_responder_claim',
      title: 'اقتناص بالمستجيب الأول',
      body: `${caller.fullName} اقتنص محادثة فردية بأول رد`,
      chatJid: conv.chat_jid,
      instanceName: instance,
    });
  }
  if (coverage.rule) {
    const audience = await resolveAudience(coverage.rule, conv.line_id, 'send');
    const others = audience.filter((id) => id !== caller.staffId && id !== supervisorId);
    await notifyStaffIds(others, {
      kind: 'first_responder_claim',
      title: 'محادثة اقتُنصت بأول رد',
      body: `${caller.fullName} أصبح المسند إليه — المحادثة لم تعد متاحة للاقتناص`,
      chatJid: conv.chat_jid,
      instanceName: instance,
    });
  }
  return { outcome: 'claimed', ruleId, inboxId: coverage.inboxId };
}

/** تحرير اقتناص فائز حين يفشل الإرسال نفسه — يعيد المحادثة للتجمع. */
export async function releaseClaim(caller: Caller, chatJid: string, instance: string): Promise<void> {
  const conv = await loadConversationByJid(chatJid, instance);
  if (!conv || conv.assigned_staff_id !== caller.staffId) return;
  await q(
    `update hub.conversations set assigned_staff_id = null where id = $1 and assigned_staff_id = $2`,
    [conv.id, caller.staffId]
  );
  await logPolicyEvent({
    inboxId: null,
    chatJid: conv.chat_jid,
    actor: 'system',
    action: 'first_responder_release',
    details: { claimer: caller.staffId, reason: 'send_failed' },
  });
}

/* ───────────────────────── الكنّاس الدوري ───────────────────────── */

/**
 * مهلة صمت المقتنِص (§12.4): آخر اقتناص مستجيب أول للمحادثة أقدم من
 * مهلته، والمقتنِص لم يرسل أي رد لاحق، والمحادثة ما زالت له وغير
 * محلولة ⇒ تعود للتجمع (حدث + تدقيق، بلا صف تاريخ بسبب غير موجود في
 * قيد الجدول — التحرير ليس إعادة إسناد).
 */
export async function releaseSilentClaims(now = new Date(), limit = 50): Promise<number> {
  const claims = await q<any>(
    `select e.chat_jid, e.details, e.created_at, c.id as conv_id, c.assigned_staff_id, c.status
     from hub.inbox_policy_events e
     join hub.conversations c on c.chat_jid = e.chat_jid
     where e.action = 'first_responder_claim'
       and c.assigned_staff_id is not null
       and c.status <> 'resolved'
     order by e.created_at desc
     limit $1`,
    [limit * 4]
  );
  let released = 0;
  const seen = new Set<string>();
  for (const row of claims) {
    if (released >= limit) break;
    if (seen.has(row.chat_jid)) continue; // الأحدث فقط لكل محادثة
    seen.add(row.chat_jid);
    const claimer = row.details?.claimer;
    const silenceHours = row.details?.silence_hours ?? DEFAULT_SILENCE_HOURS;
    if (!claimer || row.assigned_staff_id !== claimer) continue;
    const claimAgeMs = now.getTime() - new Date(row.created_at).getTime();
    if (claimAgeMs < silenceHours * 3600_000) continue;
    const later = await q<{ n: number }>(
      `select count(*)::int as n from hub.messages where chat_jid = $1 and sent_by = $2 and created_at > $3`,
      [row.chat_jid, claimer, row.created_at]
    );
    if ((later[0]?.n || 0) > 0) continue; // لم يصمت
    const upd = await q<{ id: string }>(
      `update hub.conversations set assigned_staff_id = null where id = $1 and assigned_staff_id = $2 returning id`,
      [row.conv_id, claimer]
    );
    if (upd.length === 0) continue;
    await writeAssignmentHistory(q, {
      actorId: null,
      chatJid: row.chat_jid,
      fromStaffId: claimer,
      toStaffId: null,
      via: 'first_responder_silence',
    }).catch(() => {});
    // R-0/G-2: حدث التحرير بالصمت في سجل أحداث المحادثة (محروس — Q-025)
    await recordAssignmentConversationEvent(q, {
      conversationId: row.conv_id,
      chatJid: row.chat_jid,
      actorId: null,
      fromStaffId: claimer,
      toStaffId: null,
      detail: { via: 'first_responder_silence' },
    });
    await logPolicyEvent({
      inboxId: null,
      chatJid: row.chat_jid,
      actor: 'system',
      action: 'first_responder_release',
      details: { claimer, reason: 'silence', silence_hours: silenceHours },
    });
    released++;
  }
  return released;
}

/** إغلاق منح القواعد المنتهية المدة أو المحلولة محادثاتها + تسجيلها. */
export async function closeExpiredGrants(limit = 200): Promise<number> {
  const rows = await q<{ id: string; chat_jid: string; inbox_id: string | null; rule_id: string | null; staff_id: string }>(
    `select p.id, c.chat_jid, r.inbox_id, p.rule_id, p.staff_id
     from hub.conversation_participants p
     join hub.conversations c on c.id = p.conversation_id
     left join hub.inbox_auto_open_rules r on r.id = p.rule_id
     where p.source = 'auto_rule' and p.removed_at is null
       and ((p.expires_at is not null and p.expires_at <= now()) or c.status = 'resolved')
     limit $1`,
    [limit]
  );
  for (const row of rows) {
    await q(
      `update hub.conversation_participants set removed_at = now(), removed_by = null where id = $1 and removed_at is null`,
      [row.id]
    );
    await logPolicyEvent({
      inboxId: row.inbox_id,
      ruleId: row.rule_id,
      chatJid: row.chat_jid,
      actor: 'system',
      action: 'grant_expire',
      details: { staff_id: row.staff_id },
    });
  }
  return rows.length;
}

let sweeperTimer: ReturnType<typeof setInterval> | null = null;
let sweeperRunning = false;

/** دورة كنّاس واحدة: تجسيد منح + إغلاق منتهيات + تحرير صمت. لا ترمي. */
export async function runAutoOpenSweep(): Promise<void> {
  if (sweeperRunning) return;
  sweeperRunning = true;
  try {
    const inboxes = await q<{ inbox_id: string }>(
      `select distinct inbox_id from hub.inbox_auto_open_rules where enabled = true`
    );
    for (const { inbox_id } of inboxes) {
      const convs = await q<{ id: string }>(
        `select c.id from hub.conversations c
         join hub.inbox_lines il on il.line_id = c.line_id
         where il.inbox_id = $1 and c.status in ('open','in_progress')
         order by c.updated_at desc limit 100`,
        [inbox_id]
      );
      for (const c of convs) {
        await evaluateConversation(c.id).catch(() => {});
      }
    }
    await closeExpiredGrants().catch(() => {});
    await releaseSilentClaims().catch(() => {});
  } catch (err) {
    console.warn('[auto-open sweep]', (err as Error).message);
  } finally {
    sweeperRunning = false;
  }
}

/** بدء الكنّاس الدوري (يُستدعى من instrumentation عند إقلاع السيرفر). */
export function startAutoOpenSweeper(intervalMs = 60_000): void {
  if (sweeperTimer) return;
  sweeperTimer = setInterval(() => {
    void runAutoOpenSweep();
  }, intervalMs);
  setTimeout(() => void runAutoOpenSweep(), 15_000);
}
