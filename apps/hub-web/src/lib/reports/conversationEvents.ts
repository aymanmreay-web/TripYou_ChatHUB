/**
 * R-0 / G-2 — أحداث المحادثة (إسناد/حالة) عبر الزمن.
 *
 * قبل R-0: `hub.conversations` يعرف الحاضر فقط — المسنَد الحالي و`resolved_at`
 * الحالي؛ لا سجل لتنقّلات الإسناد اليدوية/القرارية ولا لتغيّرات الحالة أصلاً
 * (الإسناد الآلي وحده له تاريخه في hub.conversation_assignment_history من
 * ASSIGN-C، وقرارات الطلبات وإسناد PATCH في hub.audit_log من ASSIGN-FIX).
 *
 * هذا الكاتب يغذّي `hub.conversation_events` (مقترح Q-025) من نقاط الكتابة
 * الخادمية: PATCH /api/conversations (حالة + إسناد)، محرك الطلبات بعد نجاح
 * المعاملة (إسناد/نقل)، قرار CSAT (حلّ)، والإسناد الآلي بجانب تاريخه القائم.
 * محروس بـProposalLatch: حتى تطبيق الـSQL لا يكتب شيئاً ولا يُفشل أي مسار.
 * ما قبل التفعيل غير قابل للاسترجاع — العدّ يبدأ من يوم التطبيق.
 */
import { ProposalLatch, type QueryFn } from './guarded';

export type ConversationEventKind =
  | 'assigned'
  | 'reassigned'
  | 'unassigned'
  | 'status_changed'
  | 'resolved'
  | 'reopened';

/** اشتقاق حدث الإسناد من (من ← إلى) — null عند عدم التغيّر */
export function deriveAssignmentEvent(
  fromStaffId: string | null | undefined,
  toStaffId: string | null | undefined
): ConversationEventKind | null {
  const from = fromStaffId || null;
  const to = toStaffId || null;
  if (from === to) return null;
  if (from === null) return 'assigned';
  if (to === null) return 'unassigned';
  return 'reassigned';
}

/** اشتقاق حدث الحالة: الحلّ وإعادة الفتح حدثان مستقلان، وما عداهما تغيّر حالة */
export function deriveStatusEvent(
  fromStatus: string | null | undefined,
  toStatus: string | null | undefined
): ConversationEventKind | null {
  const from = fromStatus || null;
  const to = toStatus || null;
  if (!to || from === to) return null;
  if (to === 'resolved') return 'resolved';
  if (from === 'resolved') return 'reopened';
  return 'status_changed';
}

export interface ConversationEventInput {
  conversationId: string;
  chatJid?: string | null;
  event: ConversationEventKind;
  actorId?: string | null;
  fromValue?: string | null;
  toValue?: string | null;
  detail?: Record<string, unknown> | null;
}

const latch = new ProposalLatch('conversation-events');

/** تسجيل حدث محادثة — لا يرمي أبداً */
export async function recordConversationEvent(
  query: QueryFn,
  input: ConversationEventInput
): Promise<void> {
  if (!input.conversationId || !input.event) return;
  await latch.run(async () => {
    await query(
      `insert into hub.conversation_events
         (conversation_id, chat_jid, event, actor_id, from_value, to_value, detail)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        input.conversationId,
        input.chatJid ?? null,
        input.event,
        input.actorId ?? null,
        input.fromValue ?? null,
        input.toValue ?? null,
        JSON.stringify(input.detail ?? {}),
      ]
    );
  });
}

/** اختصار: سجّل تغيّر إسناد إن حدث فعلاً (يشتق نوع الحدث) */
export async function recordAssignmentConversationEvent(
  query: QueryFn,
  input: {
    conversationId: string;
    chatJid?: string | null;
    actorId?: string | null;
    fromStaffId: string | null | undefined;
    toStaffId: string | null | undefined;
    detail?: Record<string, unknown> | null;
  }
): Promise<void> {
  const event = deriveAssignmentEvent(input.fromStaffId, input.toStaffId);
  if (!event) return;
  await recordConversationEvent(query, {
    conversationId: input.conversationId,
    chatJid: input.chatJid,
    event,
    actorId: input.actorId,
    fromValue: input.fromStaffId ?? null,
    toValue: input.toStaffId ?? null,
    detail: input.detail,
  });
}

/** اختصار: سجّل تغيّر حالة إن حدث فعلاً (يشتق نوع الحدث) */
export async function recordStatusConversationEvent(
  query: QueryFn,
  input: {
    conversationId: string;
    chatJid?: string | null;
    actorId?: string | null;
    fromStatus: string | null | undefined;
    toStatus: string | null | undefined;
    detail?: Record<string, unknown> | null;
  }
): Promise<void> {
  const event = deriveStatusEvent(input.fromStatus, input.toStatus);
  if (!event) return;
  await recordConversationEvent(query, {
    conversationId: input.conversationId,
    chatJid: input.chatJid,
    event,
    actorId: input.actorId,
    fromValue: input.fromStatus ?? null,
    toValue: input.toStatus ?? null,
    detail: input.detail,
  });
}
