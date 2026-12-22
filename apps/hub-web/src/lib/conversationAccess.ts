import { q } from './pg';
import { Caller, can } from './serverAuth';
import { getPolicyDefaults } from './inboxPolicy';

/**
 * ASSIGN-FIX — نموذج الرؤية الواحد على الخادم (تدقيق الإسناد §10.2 + إصلاح 5).
 * ASSIGN-C1 (Q-024) — توسيع السلّم بدرجات سياسات الصندوق (§12.1/§12.5):
 * صفوف المشاركين الحقيقية في hub.conversation_participants، ووضع رؤية
 * الصندوق بعد الإسناد، ووضع التعلم للمتدرب — كلها تُحسب هنا من الجداول.
 *
 * قرار رؤية محتوى أي محادثة يُحسب هنا فقط، من الجداول مباشرة، وتستهلكه
 * كل الأسطح (قائمة المحادثات، بوابة المحتوى في الخادم denyConversation،
 * ونقطة الرسائل) — لا قرار رؤية يُبنى في الواجهة من دمج محلي بعد اليوم.
 *
 * السلّم (الأقوى أولاً — §12.1):
 *   full     — مدير أعلى / inbox.view_all / مشرف الصندوق المسجّل /
 *              المسند إليه / مشارك نشط بصف حقيقي can_send (مصدر request
 *              أو manual) / مشارك ASSIGN-B (طلب participate معتمد) /
 *              صاحب منح معتمد (read | read_write | line_reply | assignment) /
 *              مشارك قاعدة فتح آلي can_send (مصدر auto_rule).
 *   readonly — المحتوى ظاهر والإرسال ممنوع خادمياً: مشارك بصف can_send=false،
 *              أو وضع رؤية الصندوق «ظاهر قراءة فقط» لمحادثة مسندة لزميل.
 *   learning — وضع التعلم (§12.5): متدرب (بالدور أو بقائمة الصندوق أو بصف
 *              تعلم) يقرأ محادثات زملائه المسندة في صندوق مفعّل فيه الوضع —
 *              قراءة فقط والإرسال ممنوع خادمياً.
 *   shell    — هيكل فقط: عضو بخط المحادثة أو بصندوق يضم خطها.
 *   none     — لا علاقة له بالمحادثة.
 *
 * السلامة الافتراضية: غياب صف سياسة الصندوق = سلوك ما قبل ASSIGN-C حرفياً.
 */

export type ConversationAccessLevel = 'full' | 'readonly' | 'learning' | 'shell' | 'none';

export interface AccessFacts {
  /** هل يوجد صف محادثة أصلاً بهذا chat_jid (ضمن الخط إن حُدد) */
  exists: boolean;
  assignedStaffId: string | null;
  isAssignee: boolean;
  hasGrant: boolean;
  /**
   * ASSIGN-B: مشارك نشط — طلب «participate» معتمد على هذه المحادثة.
   * درجته في سلّم §12.1 فوق المنح العادية وتحت المسند إليه مباشرة،
   * ويبقى بعد أي إسناد يدوي لاحق (المنح صف مستقل عن assigned_staff_id).
   */
  isParticipant?: boolean;
  isSupervisor: boolean;
  lineRead: boolean;
  inboxMember: boolean;
  /* ─── ASSIGN-C1: حقائق سياسات الصندوق (§12) ─── */
  /** صف مشارك نشط بمصدر request/manual في hub.conversation_participants */
  partRow?: boolean;
  partCanSend?: boolean;
  /** صف مشارك نشط بمصدر auto_rule (قاعدة فتح آلي — C2) */
  partAutoRow?: boolean;
  partAutoCanSend?: boolean;
  /** صف تعلم نشط (source='learning') لهذا الموظف على هذه المحادثة */
  learningRow?: boolean;
  /** وضع رؤية صندوق المحادثة من صف سياسته — null عند غياب الصف */
  polMode?: 'hidden' | 'visible_readonly' | null;
  /** مفتاح إبقاء خيارات الطلبات في سياسة الصندوق (افتراضي true) */
  polKeepOptions?: boolean;
  /** وضع التعلم مفعّل فعلياً لصندوق المحادثة (صريحاً أو بالافتراضي العام) */
  polLearningOn?: boolean;
  /** المتصل مُدرج صراحة في قائمة متعلمي صندوق المحادثة */
  learningListed?: boolean;
}

export interface ConversationAccess {
  level: ConversationAccessLevel;
  via: 'super' | 'view_all' | 'supervisor' | 'assignee' | 'participant' | 'grant' | 'learning' | 'policy' | 'member' | 'none';
  assignedStaffId: string | null;
  /** هل يستطيع المتصل الإرسال في هذه المحادثة بهذا المستوى؟ (يُفرض خادمياً في denyConversation) */
  canSend: boolean;
  /** هل تبقى خيارات الطلبات الروتينية متاحة رغم مستوى الرؤية؟ (§12.5) */
  keepRequestOptions: boolean;
}

export const GRANT_TYPES = ['read', 'read_write', 'line_reply', 'assignment'] as const;

/** القرار النقي من الحقائق — نقطة الحقيقة الوحيدة لدلالة المستويات */
export function accessLevelFromFacts(
  caller: Pick<Caller, 'staffId' | 'isSuper' | 'permissions' | 'roleKey'>,
  f: AccessFacts
): ConversationAccess {
  const base = { assignedStaffId: f.assignedStaffId, keepRequestOptions: f.polKeepOptions !== false };
  if (caller.isSuper) return { level: 'full', via: 'super', canSend: true, ...base };
  if (can(caller as Caller, 'inbox.view_all')) return { level: 'full', via: 'view_all', canSend: true, ...base };
  if (f.isSupervisor) return { level: 'full', via: 'supervisor', canSend: true, ...base };
  if (f.isAssignee) return { level: 'full', via: 'assignee', canSend: true, ...base };
  // مشارك بصف حقيقي (طلب معتمد كتبه المحرك، أو منح يدوي) — فوق المنح (§12.1 درجة 2)
  if (f.partRow) {
    return f.partCanSend
      ? { level: 'full', via: 'participant', canSend: true, ...base }
      : { level: 'readonly', via: 'participant', canSend: false, ...base };
  }
  if (f.isParticipant) return { level: 'full', via: 'participant', canSend: true, ...base };
  if (f.hasGrant) return { level: 'full', via: 'grant', canSend: true, ...base };
  // مشارك قاعدة فتح آلي (§12.1 درجة 4 — تحت المنح الصريحة دائماً)
  if (f.partAutoRow) {
    return f.partAutoCanSend
      ? { level: 'full', via: 'participant', canSend: true, ...base }
      : { level: 'readonly', via: 'participant', canSend: false, ...base };
  }
  // وضع التعلم (§12.5): لمحادثات مسندة لزملاء فقط، قراءة فقط
  const isLearner =
    !!f.learningRow ||
    (!!f.polLearningOn && (caller.roleKey === 'trainee' || !!f.learningListed));
  if (isLearner && f.assignedStaffId && !f.isAssignee) {
    return { level: 'learning', via: 'learning', canSend: false, ...base };
  }
  // وضع رؤية الصندوق (§12.5 درجة 5): ظاهر قراءة فقط لمحادثة مسندة لزميل
  if (f.polMode === 'visible_readonly' && f.assignedStaffId && !f.isAssignee && (f.lineRead || f.inboxMember)) {
    return { level: 'readonly', via: 'policy', canSend: false, ...base };
  }
  if (f.lineRead || f.inboxMember) return { level: 'shell', via: 'member', canSend: false, ...base };
  return { level: 'none', via: 'none', canSend: false, ...base };
}

/**
 * تعبيرات سياسات الصندوق والمشاركين لقائمة حقائق المحادثة الواحدة —
 * كل تعبير مرتبط بصف المحادثة c يُغلَّف بدالة تجميع (bool_or/array_agg/max)
 * لأن الاستعلام تجميعي بلا GROUP BY (نمط FACTS_SQL القائم نفسه).
 * معرّف الموظف هو $2 دائماً في هذا المسار.
 */
const POLICY_FACTS_SQL = `
    coalesce(bool_or(exists(
      select 1 from hub.conversation_participants p
      where p.conversation_id = c.id and p.staff_id = $2
        and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
        and p.source in ('request','manual')
    )), false) as part_row,
    coalesce(bool_or(exists(
      select 1 from hub.conversation_participants p
      where p.conversation_id = c.id and p.staff_id = $2
        and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
        and p.source in ('request','manual') and p.can_send
    )), false) as part_can_send,
    coalesce(bool_or(exists(
      select 1 from hub.conversation_participants p
      where p.conversation_id = c.id and p.staff_id = $2
        and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
        and p.source = 'auto_rule'
    )), false) as part_auto_row,
    coalesce(bool_or(exists(
      select 1 from hub.conversation_participants p
      where p.conversation_id = c.id and p.staff_id = $2
        and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
        and p.source = 'auto_rule' and p.can_send
    )), false) as part_auto_can_send,
    coalesce(bool_or(exists(
      select 1 from hub.conversation_participants p
      where p.conversation_id = c.id and p.staff_id = $2
        and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
        and p.source = 'learning'
    )), false) as learning_row,
    (array_agg((
      select ip.visibility->>'mode'
        from hub.inbox_lines il join hub.inbox_policies ip on ip.inbox_id = il.inbox_id
       where il.line_id = c.line_id
       order by ip.updated_at desc limit 1
    )))[1] as pol_mode,
    coalesce(bool_or((
      select (ip.visibility->>'keep_request_options')::boolean
        from hub.inbox_lines il join hub.inbox_policies ip on ip.inbox_id = il.inbox_id
       where il.line_id = c.line_id
       order by ip.updated_at desc limit 1
    )), true) as pol_keep_options,
    max((
      select ip.visibility #>> '{learning,enabled}'
        from hub.inbox_lines il join hub.inbox_policies ip on ip.inbox_id = il.inbox_id
       where il.line_id = c.line_id order by ip.updated_at desc limit 1
    )) as pol_learning_explicit,
    coalesce(bool_or((
      select (ip.visibility #> '{learning,staff_ids}') @> jsonb_build_array($2::text)
        from hub.inbox_lines il join hub.inbox_policies ip on ip.inbox_id = il.inbox_id
       where il.line_id = c.line_id
       order by ip.updated_at desc limit 1
    )), false) as learning_listed
`;

/** دمج حقائق السياسة الخام مع الافتراضي العام (وضع التعلم) */
function policyFactsFromRow(r: any, learningDefaultOn: boolean): Partial<AccessFacts> {
  const explicit = r.pol_learning_explicit;
  return {
    partRow: !!r.part_row,
    partCanSend: !!r.part_can_send,
    partAutoRow: !!r.part_auto_row,
    partAutoCanSend: !!r.part_auto_can_send,
    learningRow: !!r.learning_row,
    polMode: r.pol_mode === 'visible_readonly' ? 'visible_readonly' : r.pol_mode === 'hidden' ? 'hidden' : null,
    polKeepOptions: r.pol_keep_options !== false,
    polLearningOn: explicit === 'true' ? true : explicit === 'false' ? false : learningDefaultOn,
    learningListed: !!r.learning_listed,
  };
}

const FACTS_SQL = `
  select
    count(*)::int as rows_n,
    bool_or(c.assigned_staff_id = $2) as is_assignee,
    (array_agg(c.assigned_staff_id) filter (where c.assigned_staff_id is not null))[1] as assignee,
    exists(
      select 1 from hub.line_send_requests r
      where r.staff_id = $2 and r.chat_jid = $1 and r.status = 'approved'
        and r.type in ('read','read_write','line_reply','assignment')
    ) as has_grant,
    exists(
      select 1 from hub.line_send_requests r
      where r.staff_id = $2 and r.chat_jid = $1 and r.status = 'approved'
        and r.type = 'participate'
    ) as is_participant,
    coalesce(bool_or(exists(
      select 1 from hub.inboxes i
      join hub.inbox_lines il on il.inbox_id = i.id
      where il.line_id = c.line_id and i.supervisor_id = $2
    )), false) as is_supervisor,
    coalesce(bool_or(exists(
      select 1 from hub.line_access la
      where la.staff_id = $2 and la.line_id = c.line_id and la.can_read
    )), false) as line_read,
    coalesce(bool_or(exists(
      select 1 from hub.inbox_access ia
      join hub.inbox_lines il on il.inbox_id = ia.inbox_id
      where ia.staff_id = $2 and il.line_id = c.line_id
    )), false) as inbox_member,
    ${POLICY_FACTS_SQL}
  from hub.conversations c
`;

/** حقائق محادثة واحدة (كل صفوفها عبر الخطوط، أو صف خط instance محدد) */
export async function fetchAccessFacts(
  staffId: string,
  chatJid: string,
  instance?: string
): Promise<AccessFacts> {
  const rows = instance
    ? await q<any>(
        `${FACTS_SQL} join hub.lines l on l.id = c.line_id
         where c.chat_jid = $1 and l.instance_name = $3`,
        [chatJid, staffId, instance]
      )
    : await q<any>(`${FACTS_SQL} where c.chat_jid = $1`, [chatJid, staffId]);
  const r = rows[0] || {};
  const defaults = await getPolicyDefaults();
  return {
    exists: Number(r.rows_n || 0) > 0,
    assignedStaffId: r.assignee ?? null,
    isAssignee: !!r.is_assignee,
    hasGrant: !!r.has_grant,
    isParticipant: !!r.is_participant,
    isSupervisor: !!r.is_supervisor,
    lineRead: !!r.line_read,
    inboxMember: !!r.inbox_member,
    ...policyFactsFromRow(r, defaults.learning_enabled),
  };
}

/** وصول المتصل إلى محادثة واحدة — يُحسب على الخادم من الجداول */
export async function computeConversationAccess(
  caller: Caller,
  chatJid: string,
  instance?: string
): Promise<ConversationAccess> {
  const facts = await fetchAccessFacts(caller.staffId, chatJid, instance);
  return accessLevelFromFacts(caller, facts);
}

/**
 * وصول دفعة محادثات (لقائمة الصندوق): قرار واحد لكل chat_jid مجمّعاً عبر
 * صفوفه، بنفس الدالة النقية — القائمة لا تحسب شيئاً بنفسها بعد اليوم.
 */
export async function computeAccessForJids(
  caller: Caller,
  chatJids: string[],
  instances: string[]
): Promise<Map<string, ConversationAccess>> {
  const out = new Map<string, ConversationAccess>();
  if (chatJids.length === 0) return out;
  const defaults = await getPolicyDefaults();
  const rows = await q<any>(
    `select c.chat_jid,
            bool_or(c.assigned_staff_id = $3) as is_assignee,
            (array_agg(c.assigned_staff_id) filter (where c.assigned_staff_id is not null))[1] as assignee,
            exists(
              select 1 from hub.line_send_requests r
              where r.staff_id = $3 and r.chat_jid = c.chat_jid and r.status = 'approved'
                and r.type in ('read','read_write','line_reply','assignment')
            ) as has_grant,
            exists(
              select 1 from hub.line_send_requests r
              where r.staff_id = $3 and r.chat_jid = c.chat_jid and r.status = 'approved'
                and r.type = 'participate'
            ) as is_participant,
            coalesce(bool_or(exists(
              select 1 from hub.inboxes i
              join hub.inbox_lines il on il.inbox_id = i.id
              where il.line_id = c.line_id and i.supervisor_id = $3
            )), false) as is_supervisor,
            coalesce(bool_or(exists(
              select 1 from hub.line_access la
              where la.staff_id = $3 and la.line_id = c.line_id and la.can_read
            )), false) as line_read,
            coalesce(bool_or(exists(
              select 1 from hub.inbox_access ia
              join hub.inbox_lines il on il.inbox_id = ia.inbox_id
              where ia.staff_id = $3 and il.line_id = c.line_id
            )), false) as inbox_member,
            bool_or(exists(
              select 1 from hub.conversation_participants p
              where p.conversation_id = c.id and p.staff_id = $3
                and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
                and p.source in ('request','manual')
            )) as part_row,
            coalesce(bool_or(exists(
              select 1 from hub.conversation_participants p
              where p.conversation_id = c.id and p.staff_id = $3
                and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
                and p.source in ('request','manual') and p.can_send
            )), false) as part_can_send,
            bool_or(exists(
              select 1 from hub.conversation_participants p
              where p.conversation_id = c.id and p.staff_id = $3
                and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
                and p.source = 'auto_rule'
            )) as part_auto_row,
            coalesce(bool_or(exists(
              select 1 from hub.conversation_participants p
              where p.conversation_id = c.id and p.staff_id = $3
                and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
                and p.source = 'auto_rule' and p.can_send
            )), false) as part_auto_can_send,
            bool_or(exists(
              select 1 from hub.conversation_participants p
              where p.conversation_id = c.id and p.staff_id = $3
                and p.removed_at is null and (p.expires_at is null or p.expires_at > now())
                and p.source = 'learning'
            )) as learning_row,
            (array_agg(ip.visibility->>'mode') filter (where ip.visibility->>'mode' is not null))[1] as pol_mode,
            coalesce(bool_or(coalesce((ip.visibility->>'keep_request_options')::boolean, true)), true) as pol_keep_options,
            (array_agg(ip.visibility #>> '{learning,enabled}') filter (where ip.visibility #>> '{learning,enabled}' is not null))[1] as pol_learning_explicit,
            coalesce(bool_or(coalesce((ip.visibility #> '{learning,staff_ids}') @> jsonb_build_array($3::text), false)), false) as learning_listed
     from hub.conversations c
     join hub.lines l on l.id = c.line_id
     left join hub.inbox_lines il on il.line_id = c.line_id
     left join hub.inbox_policies ip on ip.inbox_id = il.inbox_id
     where c.chat_jid = any($1::text[]) and l.instance_name = any($2::text[])
     group by c.chat_jid`,
    [chatJids, instances, caller.staffId]
  );
  for (const r of rows) {
    out.set(
      r.chat_jid,
      accessLevelFromFacts(caller, {
        exists: true,
        assignedStaffId: r.assignee ?? null,
        isAssignee: !!r.is_assignee,
        hasGrant: !!r.has_grant,
        isParticipant: !!r.is_participant,
        isSupervisor: !!r.is_supervisor,
        lineRead: !!r.line_read,
        inboxMember: !!r.inbox_member,
        ...policyFactsFromRow(r, defaults.learning_enabled),
      })
    );
  }
  return out;
}
