/**
 * منطق خادم CSAT-1: طلبات اعتماد الحلّ، إرسال النموذج بعد الاعتماد،
 * والتقاط الردود من الويب هوك. يُستخدم من مسارات API والويب هوك فقط.
 *
 * التدهور الرشيق (نمط HUB-103): جداول resolution_requests / csat_sends /
 * csat_responses مقترحة في coordination/proposals/CSAT-1.md ولم تُطبَّق
 * بعد — أي استعلام يلمسها قبل التطبيق يرمي خطأ «relation does not
 * exist» تترجمه المسارات إلى 503 عربية (validation.ts)، والويب هوك
 * يبتلع الخطأ بصمت (لا تعطيل لمعالجة الرسائل أبداً).
 * إعدادات القوالب وحدها تعمل فوراً: تخزينها hub.app_settings الموجود.
 */
import { q } from '../pg';
import type { Caller } from '../serverAuth';
import { insertNotification, notifyStaffIds } from '../webhookHandlers/notify';
import type { InboundMessage } from '../webhookHandlers/storeMessage';
import {
  CSAT_SETTINGS_KEY,
  CSAT_THANK_YOU,
  CSAT_THANK_YOU_BAD,
  normalizeCsatConfig,
  normalizedScoreFor,
  resolveTemplate,
  templateDef,
  type CsatTemplatesConfig,
  type ResolvedCsatTemplate,
} from './templates';
import {
  canRequestResolution,
  conversationStatusAfterDecision,
  nextStatusAfterDecision,
  type ResolutionDecision,
} from './stateMachine';
import { evaluateCsatEligibility } from './eligibility';
import { extractInteractiveDisplayText, extractInteractiveReplyId, parseCsatReplyId } from './responseMatch';
import { sendCsatForm, sendCsatReasonForm, sendCsatText } from './send';
import { recordStatusConversationEvent } from '../reports/conversationEvents';
import { PERM_APPROVE_RESOLUTION } from './validation';

// ─── إعدادات القوالب (app_settings — تعمل قبل تطبيق المقترح) ───

export async function loadCsatConfig(): Promise<CsatTemplatesConfig> {
  try {
    const rows = await q<{ value: any }>(`select value from hub.app_settings where key = $1`, [CSAT_SETTINGS_KEY]);
    return normalizeCsatConfig(rows[0]?.value);
  } catch {
    return normalizeCsatConfig(null);
  }
}

export async function saveCsatConfig(config: CsatTemplatesConfig): Promise<void> {
  await q(
    `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
    [CSAT_SETTINGS_KEY, JSON.stringify(config)]
  );
}

// ─── المحادثات والمشرفون ───

export interface ConvRef {
  id: string;
  chat_jid: string;
  status: string;
  is_group: boolean;
  contact_id: string | null;
  line_id: string | null;
  instance_name: string | null;
  assigned_staff_id: string | null;
  title: string | null;
  contact_name: string | null;
}

export async function findConversation(chatJid: string, instance: string): Promise<ConvRef | null> {
  const rows = await q<ConvRef>(
    `select c.id, c.chat_jid, c.status, c.is_group, c.contact_id, c.line_id,
            l.instance_name, c.assigned_staff_id, c.title,
            coalesce(nullif(k.display_name, ''), nullif(k.full_name, '')) as contact_name
     from hub.conversations c
     join hub.lines l on l.id = c.line_id
     left join hub.contacts k on k.id = c.contact_id
     where c.chat_jid = $1 and l.instance_name = $2
     limit 1`,
    [chatJid, instance]
  );
  return rows[0] || null;
}

/** المشرفون المخوّلون بالبتّ: دور مشرف معروف أو حاملو صلاحية الاعتماد المقترحة */
export async function listSupervisorIds(excludeStaffId?: string): Promise<string[]> {
  const rows = await q<{ id: string }>(
    `select distinct s.id
     from hub.staff s
     join hub.roles r on r.id = s.role_id
     where s.status = 'active'
       and ($2::uuid is null or s.id <> $2::uuid)
       and (
         r.key in ('super_admin', 'sales_lead')
         or exists (
           select 1 from hub.role_permissions rp
           where rp.role_id = s.role_id and rp.permission_key = $1
         )
         or exists (
           select 1 from hub.staff_permission_overrides o
           where o.staff_id = s.id and o.permission_key = $1 and o.effect = 'allow'
         )
       )`,
    [PERM_APPROVE_RESOLUTION, excludeStaffId || null]
  );
  return rows.map((r) => r.id);
}

// ─── طلبات الحلّ ───

export interface ResolutionRequestRow {
  id: string;
  conversation_id: string;
  chat_jid: string;
  instance_name: string | null;
  contact_name: string | null;
  requested_by: string;
  requester_name: string | null;
  status: string;
  created_at: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
}

const REQUEST_SELECT = `
  select rr.id, rr.conversation_id, rr.chat_jid, l.instance_name,
         coalesce(nullif(k.display_name, ''), nullif(k.full_name, ''), c.title) as contact_name,
         rr.requested_by, rs.full_name as requester_name, rr.status,
         rr.created_at, rr.decided_by, rr.decided_at, rr.decision_note
  from hub.resolution_requests rr
  join hub.conversations c on c.id = rr.conversation_id
  left join hub.lines l on l.id = c.line_id
  left join hub.contacts k on k.id = c.contact_id
  left join hub.staff rs on rs.id = rr.requested_by`;

export async function createResolutionRequest(
  auth: Caller,
  conv: ConvRef
): Promise<{ ok: true; request: ResolutionRequestRow } | { ok: false; status: number; error: string }> {
  const pending = await q<{ id: string }>(
    `select id from hub.resolution_requests where conversation_id = $1 and status = 'pending' limit 1`,
    [conv.id]
  );
  const gate = canRequestResolution({
    conversationStatus: conv.status,
    hasPendingRequest: pending.length > 0,
  });
  if (!gate.ok) return { ok: false, status: 409, error: gate.error };

  const inserted = await q<{ id: string }>(
    `insert into hub.resolution_requests (conversation_id, chat_jid, line_id, requested_by)
     values ($1, $2, $3, $4) returning id`,
    [conv.id, conv.chat_jid, conv.line_id, auth.staffId]
  );
  const requestId = inserted[0].id;

  const supervisors = await listSupervisorIds(auth.staffId);
  await notifyStaffIds(supervisors, {
    kind: 'resolution_request',
    title: '✅ طلب اعتماد حلّ محادثة',
    body: `${auth.fullName} طلب حلّ محادثة ${conv.contact_name || conv.title || conv.chat_jid} — بانتظار اعتمادك`,
    link: `/inbox?chat=${encodeURIComponent(conv.chat_jid)}`,
    chatJid: conv.chat_jid,
    instanceName: conv.instance_name || undefined,
  }).catch(() => 0);

  const rows = await q<ResolutionRequestRow>(`${REQUEST_SELECT} where rr.id = $1`, [requestId]);
  return { ok: true, request: rows[0] };
}

export async function listPendingRequests(): Promise<ResolutionRequestRow[]> {
  return q<ResolutionRequestRow>(
    `${REQUEST_SELECT} where rr.status = 'pending' order by rr.created_at asc limit 100`
  );
}

export async function listMyRequests(staffId: string): Promise<ResolutionRequestRow[]> {
  return q<ResolutionRequestRow>(
    `${REQUEST_SELECT} where rr.requested_by = $1 order by rr.created_at desc limit 50`,
    [staffId]
  );
}

/**
 * البتّ في طلب: تحديث ذرّي مشروط بـ pending (قرار مكرر ⇒ 409)، ثم أثره
 * على المحادثة، وإشعار الطالب، وعند الاعتماد فقط: تشغيل تقييم أهلية
 * الرضا وإرسال النموذج (أخطاء الإرسال تُسجَّل ولا تُفشل الاعتماد).
 */
export async function decideResolutionRequest(
  auth: Caller,
  requestId: string,
  decision: ResolutionDecision,
  note?: string
): Promise<
  | { ok: true; request: ResolutionRequestRow; csat: string }
  | { ok: false; status: number; error: string }
> {
  const existing = await q<{ id: string; status: string }>(
    `select id, status from hub.resolution_requests where id = $1`,
    [requestId]
  );
  if (!existing[0]) return { ok: false, status: 404, error: 'طلب الحلّ غير موجود' };
  const next = nextStatusAfterDecision(existing[0].status, decision);
  if (!next) return { ok: false, status: 409, error: 'سبق البتّ في هذا الطلب — لا يمكن القرار مرتين' };

  const claimed = await q<{ id: string; conversation_id: string; chat_jid: string; requested_by: string }>(
    `update hub.resolution_requests
     set status = $2, decided_by = $3, decided_at = now(), decision_note = $4
     where id = $1 and status = 'pending'
     returning id, conversation_id, chat_jid, requested_by`,
    [requestId, next, auth.staffId, note?.trim()?.slice(0, 500) || null]
  );
  if (!claimed[0]) return { ok: false, status: 409, error: 'سبق البتّ في هذا الطلب — لا يمكن القرار مرتين' };
  const reqRow = claimed[0];

  const convStatus = conversationStatusAfterDecision(decision);
  // R-0/G-2: حالات الصفوف قبل الأثر لتسجيل أحداث المحادثة بعده (محروس)
  const prevConvRows = await q<{ id: string; status: string }>(
    `select id, status from hub.conversations where chat_jid = $1`,
    [reqRow.chat_jid]
  ).catch(() => [] as { id: string; status: string }[]);
  if (decision === 'approve') {
    // نفس دلالة all_lines في PATCH المحادثات: حالة العميل موحّدة عبر خطوطه
    await q(
      `update hub.conversations set status = 'resolved', resolved_at = now(), updated_at = now()
       where chat_jid = $1`,
      [reqRow.chat_jid]
    );
  } else {
    await q(
      `update hub.conversations set status = 'in_progress', updated_at = now()
       where chat_jid = $1 and status <> 'resolved'`,
      [reqRow.chat_jid]
    );
  }
  // R-0/G-2: حدث لكل صف تغيّرت حالته فعلاً (الحلّ عند الاعتماد حدث مستقل).
  // عند الرفض لا يمسّ التحديث الصفوف المحلولة (شرط status <> 'resolved')
  // فلا حدث لها — تسجيل «reopened» لها كان سيكون كذباً.
  for (const row of prevConvRows) {
    if (decision === 'reject' && row.status === 'resolved') continue;
    await recordStatusConversationEvent(q, {
      conversationId: row.id,
      chatJid: reqRow.chat_jid,
      actorId: auth.staffId || null,
      fromStatus: row.status,
      toStatus: convStatus,
      detail: { via: 'csat_decision', request_id: requestId, decision },
    });
  }

  const conv = await q<{ contact_name: string | null; instance_name: string | null }>(
    `select coalesce(nullif(k.display_name, ''), nullif(k.full_name, ''), c.title) as contact_name,
            l.instance_name
     from hub.conversations c
     left join hub.contacts k on k.id = c.contact_id
     left join hub.lines l on l.id = c.line_id
     where c.id = $1 limit 1`,
    [reqRow.conversation_id]
  );
  const convName = conv[0]?.contact_name || reqRow.chat_jid;
  await insertNotification({
    staffId: reqRow.requested_by,
    kind: 'resolution_decision',
    title: decision === 'approve' ? '✅ اعتُمد حلّ المحادثة' : '↩️ رُفض طلب الحلّ — المحادثة عادت للعمل',
    body:
      decision === 'approve'
        ? `${convName} — اعتمد ${auth.fullName} الحلّ، وأُرسل نموذج تقييم الرضا للعميل إن كان مؤهلاً`
        : `${convName} — رفض ${auth.fullName} طلب الحلّ${note?.trim() ? `: ${note.trim().slice(0, 200)}` : ''}`,
    link: `/inbox?chat=${encodeURIComponent(reqRow.chat_jid)}`,
    chatJid: reqRow.chat_jid,
    instanceName: conv[0]?.instance_name || undefined,
  }).catch(() => undefined);

  let csat = 'not_applicable';
  if (decision === 'approve') {
    csat = await runCsatAfterApproval(reqRow.conversation_id, reqRow.requested_by).catch((e: any) => {
      console.error('[csat] run after approval failed:', e?.message);
      return 'failed';
    });
  }

  const rows = await q<ResolutionRequestRow>(`${REQUEST_SELECT} where rr.id = $1`, [requestId]);
  return { ok: true, request: rows[0], csat };
}

// ─── إرسال الرضا بعد الاعتماد (مع تسجيل كل تخطٍّ وسببه) ───

export async function runCsatAfterApproval(conversationId: string, resolvedByStaffId: string): Promise<string> {
  const convRows = await q<{
    id: string; chat_jid: string; is_group: boolean; contact_id: string | null;
    line_id: string | null; instance_name: string | null;
  }>(
    `select c.id, c.chat_jid, c.is_group, c.contact_id, c.line_id, l.instance_name
     from hub.conversations c
     left join hub.lines l on l.id = c.line_id
     where c.id = $1 limit 1`,
    [conversationId]
  );
  const conv = convRows[0];
  if (!conv || !conv.instance_name) return 'no_conversation';

  const config = await loadCsatConfig();
  const tpl = resolveTemplate(config);

  const [countRows, tagRows, lastRows] = await Promise.all([
    q<{ n: string }>(
      `select count(*)::text as n from hub.messages where conversation_id = $1 and direction = 'in'`,
      [conversationId]
    ),
    q<{ key: string | null; name_ar: string | null }>(
      `select t.key, t.name_ar from hub.conversation_tags ct
       join hub.hub_tags t on t.id = ct.tag_id where ct.conversation_id = $1`,
      [conversationId]
    ),
    conv.contact_id
      ? q<{ created_at: string }>(
          `select created_at from hub.csat_sends
           where contact_id = $1 and status = 'sent'
           order by created_at desc limit 1`,
          [conv.contact_id]
        )
      : Promise.resolve([] as { created_at: string }[]),
  ]);

  const eligibility = evaluateCsatEligibility({
    isGroup: conv.is_group,
    clientMessageCount: Number(countRows[0]?.n || 0),
    tagKeys: tagRows.flatMap((t) => [t.key || '', t.name_ar || '']).filter(Boolean),
    lastSentAt: lastRows[0]?.created_at || null,
    now: new Date(),
  });

  if (!eligibility.send) {
    await q(
      `insert into hub.csat_sends
         (conversation_id, contact_id, chat_jid, line_id, template_key, status, skip_reason, staff_id, snapshot)
       values ($1, $2, $3, $4, $5, 'skipped', $6, $7, $8::jsonb)`,
      [conv.id, conv.contact_id, conv.chat_jid, conv.line_id, tpl.key, eligibility.reason, resolvedByStaffId, JSON.stringify(tpl.snapshot)]
    );
    return `skipped:${eligibility.reason}`;
  }

  try {
    const waId = await sendCsatForm(conv.instance_name, conv.chat_jid, tpl);
    await q(
      `insert into hub.csat_sends
         (conversation_id, contact_id, chat_jid, line_id, template_key, status, wa_message_id, staff_id, snapshot)
       values ($1, $2, $3, $4, $5, 'sent', $6, $7, $8::jsonb)`,
      [conv.id, conv.contact_id, conv.chat_jid, conv.line_id, tpl.key, waId, resolvedByStaffId, JSON.stringify(tpl.snapshot)]
    );
    return 'sent';
  } catch (e: any) {
    await q(
      `insert into hub.csat_sends
         (conversation_id, contact_id, chat_jid, line_id, template_key, status, detail, staff_id, snapshot)
       values ($1, $2, $3, $4, $5, 'failed', $6, $7, $8::jsonb)`,
      [conv.id, conv.contact_id, conv.chat_jid, conv.line_id, tpl.key, String(e?.message || 'send failed').slice(0, 300), resolvedByStaffId, JSON.stringify(tpl.snapshot)]
    );
    return 'failed';
  }
}

// ─── التقاط ردود العملاء (يُستدعى من الويب هوك — لا يرمي أبداً) ───

function resolvedFromSnapshot(send: { template_key: string; snapshot: any }): ResolvedCsatTemplate {
  const config = normalizeCsatConfig(null);
  const base = resolveTemplate(config, send.template_key);
  const snap = send.snapshot && typeof send.snapshot === 'object' ? send.snapshot : null;
  if (!snap) return base;
  const options = Array.isArray(snap.options)
    ? base.options.map((o) => {
        const s = snap.options.find((x: any) => x?.state === o.state);
        return s ? { ...o, label: String(s.label || o.label) } : o;
      })
    : base.options;
  const reasons = Array.isArray(snap.reasons)
    ? base.reasons.map((r) => {
        const s = snap.reasons.find((x: any) => x?.key === r.key);
        return s ? { ...r, label: String(s.label || r.label) } : r;
      })
    : base.reasons;
  return {
    ...base,
    title: typeof snap.title === 'string' ? snap.title : base.title,
    message: typeof snap.message === 'string' ? snap.message : base.message,
    options,
    reasons,
    reasonMessage: typeof snap.reasonMessage === 'string' ? snap.reasonMessage : base.reasonMessage,
  };
}

/**
 * محاولة التقاط ردّ رضا من رسالة واردة. يعيد true إن كان الردّ رضا
 * وتمّت معالجته. أي خطأ (بما فيه غياب الجداول قبل تطبيق المقترح)
 * يبتلعه المستدعي — الويب هوك لا يتعطل أبداً بسبب الرضا.
 */
export async function tryCaptureCsatResponse(instance: string, msg: InboundMessage): Promise<boolean> {
  const replyId = extractInteractiveReplyId(msg.raw?.message);
  const parsed = parseCsatReplyId(replyId);
  if (!parsed) return false;

  const convRows = await q<{ id: string }>(
    `select c.id from hub.conversations c
     join hub.lines l on l.id = c.line_id
     where c.chat_jid = $1 and l.instance_name = $2 limit 1`,
    [msg.chatJid, instance]
  );
  const conversationId = convRows[0]?.id;
  if (!conversationId) return false;

  if (parsed.kind === 'reason') {
    const rows = await q<{ response_id: string; send_id: string }>(
      `select r.id as response_id, s.id as send_id
       from hub.csat_sends s
       join hub.csat_responses r on r.send_id = s.id
       where s.conversation_id = $1 and s.awaiting_reason = true and r.reason_key is null
       order by s.created_at desc limit 1`,
      [conversationId]
    );
    if (!rows[0]) return false;
    await q(`update hub.csat_responses set reason_key = $2 where id = $1`, [rows[0].response_id, parsed.reasonKey]);
    await q(`update hub.csat_sends set awaiting_reason = false where id = $1`, [rows[0].send_id]);
    await sendCsatText(instance, msg.chatJid, CSAT_THANK_YOU_BAD).catch(() => undefined);
    return true;
  }

  // ردّ تقييم: يُطابَق مع آخر إرسال معلّق (sent بلا رد) لنفس المحادثة والقالب
  const sends = await q<any>(
    `select * from hub.csat_sends
     where conversation_id = $1 and status = 'sent'
     order by created_at desc limit 1`,
    [conversationId]
  );
  const send = sends[0];
  if (!send || send.template_key !== parsed.templateKey) return false;

  const norm = normalizedScoreFor(parsed.templateKey, parsed.state);
  if (!norm) return false;
  const displayText = extractInteractiveDisplayText(msg.raw?.message);

  const inserted = await q<{ id: string }>(
    `insert into hub.csat_responses
       (send_id, conversation_id, contact_id, staff_id, template_key,
        raw_reply_id, raw_label, state_key, score, nps_category)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     on conflict (send_id) do nothing
     returning id`,
    [
      send.id, conversationId, send.contact_id, send.staff_id, parsed.templateKey,
      replyId, displayText, parsed.state, norm.score, norm.nps,
    ]
  );
  if (!inserted[0]) return true; // ردّ مكرر (إعادة توصيل الويب هوك) — مُلتقَط سلفاً
  await q(`update hub.csat_sends set status = 'responded' where id = $1`, [send.id]);

  const tpl = resolvedFromSnapshot(send);
  const isBad = norm.score !== null && norm.score <= 1;
  if (tpl.hasReasonFollowup && isBad && templateDef(parsed.templateKey)?.hasReasonFollowup) {
    await q(`update hub.csat_sends set awaiting_reason = true where id = $1`, [send.id]);
    await sendCsatReasonForm(instance, msg.chatJid, tpl).catch((e: any) =>
      console.error('[csat] reason form failed:', e?.message)
    );
  } else {
    await sendCsatText(instance, msg.chatJid, isBad ? CSAT_THANK_YOU_BAD : CSAT_THANK_YOU).catch(
      () => undefined
    );
  }
  return true;
}

// ─── بطاقة «رضا اليوم» للوحة الإدارة ───

export interface CsatTodayStats {
  available: boolean;
  sent: number;
  responded: number;
  avgScore: number | null;
  npsPromoters: number;
  npsPassives: number;
  npsDetractors: number;
  pendingResolutions: number;
}

export async function csatTodayStats(): Promise<CsatTodayStats> {
  const empty: CsatTodayStats = {
    available: false, sent: 0, responded: 0, avgScore: null,
    npsPromoters: 0, npsPassives: 0, npsDetractors: 0, pendingResolutions: 0,
  };
  try {
    const rows = await q<any>(
      `select
         (select count(*) from hub.csat_sends
           where status in ('sent','responded')
             and (created_at at time zone 'Asia/Damascus')::date = (now() at time zone 'Asia/Damascus')::date)::int as sent,
         (select count(*) from hub.csat_responses
           where (created_at at time zone 'Asia/Damascus')::date = (now() at time zone 'Asia/Damascus')::date)::int as responded,
         (select round(avg(score)::numeric, 2) from hub.csat_responses
           where score is not null
             and (created_at at time zone 'Asia/Damascus')::date = (now() at time zone 'Asia/Damascus')::date) as avg_score,
         (select count(*) from hub.csat_responses
           where nps_category = 'promoter'
             and (created_at at time zone 'Asia/Damascus')::date = (now() at time zone 'Asia/Damascus')::date)::int as promoters,
         (select count(*) from hub.csat_responses
           where nps_category = 'passive'
             and (created_at at time zone 'Asia/Damascus')::date = (now() at time zone 'Asia/Damascus')::date)::int as passives,
         (select count(*) from hub.csat_responses
           where nps_category = 'detractor'
             and (created_at at time zone 'Asia/Damascus')::date = (now() at time zone 'Asia/Damascus')::date)::int as detractors,
         (select count(*) from hub.resolution_requests
           where status = 'pending')::int as pending_resolutions`
    );
    const r = rows[0] || {};
    return {
      available: true,
      sent: Number(r.sent || 0),
      responded: Number(r.responded || 0),
      avgScore: r.avg_score === null || r.avg_score === undefined ? null : Number(r.avg_score),
      npsPromoters: Number(r.promoters || 0),
      npsPassives: Number(r.passives || 0),
      npsDetractors: Number(r.detractors || 0),
      pendingResolutions: Number(r.pending_resolutions || 0),
    };
  } catch {
    return empty;
  }
}
