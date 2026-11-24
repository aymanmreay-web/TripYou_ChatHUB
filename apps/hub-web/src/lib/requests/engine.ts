import { q, withClient } from '../pg';
import { insertNotification } from '../webhookHandlers/notify';

/**
 * ASSIGN-FIX — محرك الطلبات الموحد (تدقيق الإسناد §9: إصلاحات 1،2،3،7،8،11).
 *
 * مسار قرار واحد فوق hub.line_send_requests تستخدمه كل الأسطح
 * (/api/permission-requests ووكيل /api/line-grants ولوحة الإدارة عبرهما).
 * قرار الاعتماد ذرّي: تحديث الطلب + تطبيق أثره (الإسناد وإعادة الفتح)
 * + سجل التاريخ في hub.audit_log — كلها في معاملة واحدة، أو لا شيء.
 */

export const TYPE_LABEL: Record<string, string> = {
  line_reply: 'رد من خط آخر (فردية)',
  group_join: 'انضمام خط لمجموعة',
  assignment: 'طلب إسناد محادثة',
  read: 'طلب قراءة محادثة زميل',
  read_write: 'طلب قراءة وكتابة (مشاركة)',
  // ASSIGN-B: مشاركة نشطة بالمحادثة — منح معتمد يعلو المنح العادية في سلّم
  // الرؤية (§12.1: مشارك نشط فوق منح الطلبات) ويبقى بعد أي إسناد يدوي لاحق.
  participate: 'طلب مشاركة بالمحادثة',
  // ملاحظة: نوع «transfer» (نقل الإسناد) غير مبني بعد — تخزين هدفه يحتاج
  // عمود target_staff_id المقترح فقط في Q-021؛ لا يُخترع له تخزين بديل.
};

/** أنواع يمنح اعتمادها وصولاً لمحتوى محادثة — تخضع لحارس المنح الأجوف */
const CONTENT_GRANT_TYPES = ['assignment', 'read', 'read_write', 'participate'];

/**
 * ASSIGN-B — انتهاء الطلبات المعلقة (الافتراضي المعتمد: 24 ساعة، تدقيق §10.3).
 * قيد CHECK الحي على hub.line_send_requests.status لا يقبل قيمة 'expired'
 * (pending/approved/rejected فقط)، فالانتهاء يُحسب قراءةً من created_at —
 * بلا أي كتابة مخترعة: الطلب المنتهي يبقى pending في التخزين، لكنه يُعرض
 * «منتهي» ولا يعود قابلاً للقرار (يفرضه decideRequest أدناه).
 * المرآة العميلة للثابت نفسه: lib/notifications/pendingRequests.ts.
 */
export const REQUEST_TTL_MS = 24 * 60 * 60 * 1000;

export function isRequestExpired(createdAt: string | Date | null | undefined, now: Date = new Date()): boolean {
  if (!createdAt) return false;
  const t = createdAt instanceof Date ? createdAt.getTime() : Date.parse(createdAt);
  if (Number.isNaN(t)) return false;
  return now.getTime() - t > REQUEST_TTL_MS;
}

/**
 * إشعار المعتمدين بطلب جديد: مشرف الصندوق المسجل أولاً (hub.inboxes.supervisor_id)،
 * وإلا بثّ للمديرين والمشرفين. لا يرمي أخطاء أبداً — فشل الإشعار لا يُفشل الطلب.
 */
export async function notifyApprovers(p: {
  requestId: string | undefined;
  type: string;
  staffId: string;
  lineId: string | null;
  chatJid: string | null;
  inboxId: string | null;
}): Promise<void> {
  try {
    const meta = await q<{ staff_name: string; line_title: string; chat_name: string }>(
      `select s.full_name as staff_name,
              coalesce(l.title_ar, l.instance_name, '') as line_title,
              coalesce(c.display_name, cv.title, $3::text) as chat_name
       from hub.staff s
       left join hub.lines l on l.id = $2::uuid
       left join hub.contacts c on c.wa_jid = $3::text
       left join hub.conversations cv on cv.chat_jid = $3::text
       where s.id = $1::uuid
       limit 1`,
      [p.staffId, p.lineId, p.chatJid]
    ).catch((e: Error) => {
      console.warn('[requests meta] non-critical:', e.message);
      return [] as any[];
    });
    const staffName = meta[0]?.staff_name || 'موظف';
    const lineTitle = meta[0]?.line_title || '';
    const chatName = meta[0]?.chat_name || p.chatJid || 'محادثة';
    const tLabel = TYPE_LABEL[p.type] || p.type;

    let supId: string | null = null;
    if (p.inboxId) {
      const rows = await q<{ supervisor_id: string | null }>(
        `select supervisor_id from hub.inboxes where id = $1::uuid`,
        [p.inboxId]
      ).catch((e: Error) => {
        console.warn('[requests supervisor] non-critical:', e.message);
        return [] as any[];
      });
      supId = rows[0]?.supervisor_id || null;
    }

    const notifLink = `/module/notifications?request_id=${p.requestId}&chat=${encodeURIComponent(p.chatJid || '')}`;
    const params: any[] = [
      `🔔 ${tLabel} — بانتظار الموافقة`,
      `${staffName}: ${chatName}${lineTitle ? ` • ${lineTitle}` : ''} — انقر للموافقة أو الرفض في الإشعارات`,
      notifLink,
      p.chatJid,
    ];
    let notifySql: string;
    if (supId) {
      notifySql = `insert into public.notifications (staff_id, kind, title, body, link, chat_jid)
                   select s.id, 'permission_request', $1, $2, $3, $4
                   from hub.staff s where s.id = $5::uuid and s.status = 'active'`;
      params.push(supId);
    } else {
      notifySql = `insert into public.notifications (staff_id, kind, title, body, link, chat_jid)
                   select s.id, 'permission_request', $1, $2, $3, $4
                   from hub.staff s join hub.roles r on r.id = s.role_id
                   where r.key in ('super_admin', 'admin', 'manager', 'sales_lead') and s.status = 'active'`;
    }
    await q(notifySql, params);
  } catch (e: any) {
    console.warn('[requests notify] non-critical:', e?.message);
  }
}

/** فعل التاريخ المناسب لانتقال إسناد */
export function assignmentHistoryAction(fromStaffId: string | null, toStaffId: string | null): string {
  if (fromStaffId && toStaffId && fromStaffId !== toStaffId) return 'conversation.transfer';
  if (!fromStaffId && toStaffId) return 'conversation.assign';
  if (fromStaffId && !toStaffId) return 'conversation.unassign';
  return 'conversation.assign';
}

/**
 * سجل تاريخ الإسناد في hub.audit_log (مخططه يناسب تماماً: actor/action/target/detail).
 * queryFn قابلة للحقن: داخل معاملة القرار تُمرَّر دالة العميل، وخارجها q.
 */
export async function writeAssignmentHistory(
  queryFn: (sql: string, params?: any[]) => Promise<any[]>,
  p: {
    actorId: string | null;
    chatJid: string;
    fromStaffId: string | null;
    toStaffId: string | null;
    via: string;
    requestId?: string | null;
  }
): Promise<void> {
  if (p.fromStaffId === p.toStaffId) return;
  await queryFn(
    `insert into hub.audit_log (actor_id, action, target_type, target_id, detail)
     values ($1, $2, 'conversation', $3, $4::jsonb)`,
    [
      p.actorId,
      assignmentHistoryAction(p.fromStaffId, p.toStaffId),
      p.chatJid,
      JSON.stringify({
        from_staff_id: p.fromStaffId,
        to_staff_id: p.toStaffId,
        via: p.via,
        request_id: p.requestId ?? null,
      }),
    ]
  );
}

export interface DecideResult {
  status: number;
  body: Record<string, any>;
}

/**
 * القرار الموحد. يفترض أن المستدعي تحقق من صلاحية inbox.approve_access.
 * يعيد {status, body} جاهزين للتحويل إلى NextResponse.
 */
export async function decideRequest(p: {
  requestId: string;
  decision: 'approved' | 'rejected';
  decidedBy: string | null;
  /** ساعة قابلة للحقن للاختبارات — الافتراضي وقت الخادم الحقيقي */
  now?: Date;
}): Promise<DecideResult> {
  const { requestId, decision, decidedBy } = p;

  const found = await q<{ staff_id: string; type: string; chat_jid: string | null; line_id: string | null; status: string; staff_name: string | null; created_at: string | null }>(
    `select r.staff_id, r.type, r.chat_jid, r.line_id, r.status, r.created_at, s.full_name as staff_name
     from hub.line_send_requests r
     left join hub.staff s on s.id = r.staff_id
     where r.id = $1
     limit 1`,
    [requestId]
  );
  const req = found[0];
  if (!req || req.status !== 'pending') {
    return { status: 404, body: { error: 'الطلب غير موجود أو مقرر سابقاً' } };
  }

  // ASSIGN-B — المنع الذاتي (تدقيق §10.3): لا أحد يقرر طلباً أنشأه بنفسه،
  // لأي نوع من الأنواع وعلى أي سطح قرار (الكل يمر بهذا المحرك). القرار
  // لمعتمِد آخر — والطلب يبقى معلقاً.
  if (decidedBy && decidedBy === req.staff_id) {
    return {
      status: 403,
      body: {
        error: 'لا يمكنك اتخاذ القرار على طلب أنشأته بنفسك — القرار لمعتمِد آخر، وبقي الطلب معلقاً بانتظاره.',
      },
    };
  }

  // ASSIGN-B — الانتهاء (24 ساعة، محسوب قراءةً من created_at): طلب انتهت
  // مهلته لا يُعتمد ولا يُرفض؛ يُشجع الطالب على إنشاء طلب جديد.
  if (isRequestExpired(req.created_at, p.now)) {
    return {
      status: 410,
      body: {
        error: 'انتهت صلاحية هذا الطلب — مرّت أكثر من 24 ساعة دون قرار، فلم يعد قابلاً للاعتماد أو الرفض. يمكن للموظف إنشاء طلب جديد.',
      },
    };
  }

  // انضمام المجموعات له مساره التنفيذي الخاص (join-decide يضم فعلياً) —
  // اعتماد هنا كان سيصبح موافقة بلا أثر (تدقيق §9 إصلاح 8).
  if (req.type === 'group_join') {
    return {
      status: 400,
      body: {
        error:
          'طلبات انضمام المجموعات تُقرَّر من شاشة إدارة المجموعات — الاعتماد هناك ينفّذ الضم فعلياً في واتساب، ولا يُعتمد من هنا حتى لا تكون موافقة بلا أثر',
      },
    };
  }

  // حارس المنح الأجوف (تدقيق §9 إصلاح 11): اعتماد وصول لمحتوى محادثة
  // لموظف لا يملك تصريح قراءة على خطها منحٌ بلا أثر — يُمنع برسالة واضحة
  // ويبقى الطلب معلقاً حتى يُمنح تصريح الخط من إدارة الموظفين.
  // (line_reply مستثنى: المنح نفسه هو إذن الرد على هذه المحادثة بعينها.)
  if (decision === 'approved' && CONTENT_GRANT_TYPES.includes(req.type) && req.line_id) {
    const la = await q<{ can_read: boolean }>(
      `select can_read from hub.line_access where staff_id = $1 and line_id = $2 limit 1`,
      [req.staff_id, req.line_id]
    );
    if (!la[0]?.can_read) {
      return {
        status: 422,
        body: {
          error: `لا يمكن اعتماد هذا الطلب: الموظف «${req.staff_name || 'الطالب'}» لا يملك تصريح قراءة على خط هذه المحادثة، فسيكون المنح بلا أثر. امنحه تصريح الخط من إدارة الموظفين أولاً ثم أعد القرار — بقي الطلب معلقاً.`,
        },
      };
    }
  }

  const tLabel = TYPE_LABEL[req.type] || req.type;

  // ─── المعاملة الذرّية: القرار + الإسناد/إعادة الفتح + سجل التاريخ ───
  try {
    await withClient(async (client) => {
      const cq = (sql: string, params: any[] = []) =>
        client.query(sql, params).then((r: any) => r.rows);
      await cq('begin');
      try {
        const rows = await cq(
          `update hub.line_send_requests
           set status = $2, decided_by = $3, decided_at = now()
           where id = $1 and status = 'pending'
           returning staff_id, type, chat_jid, line_id`,
          [requestId, decision, decidedBy]
        );
        if (rows.length === 0) {
          await cq('rollback');
          throw new DecideRaceError();
        }
        const r = rows[0];

        if (decision === 'approved' && r.type === 'assignment' && r.chat_jid) {
          const prev = await cq(
            `select distinct assigned_staff_id from hub.conversations where chat_jid = $1 and assigned_staff_id is not null`,
            [r.chat_jid]
          );
          const fromStaffId = prev.length === 1 ? prev[0].assigned_staff_id : null;
          // إعادة فتح المحلولة عند الإسناد (إصلاح 3): resolved → in_progress
          // وتصفير resolved_at — دون مساس بسجل CSAT/طلبات الحل إطلاقاً.
          await cq(
            `update hub.conversations
             set assigned_staff_id = $2,
                 status = case when status in ('open', 'resolved') then 'in_progress' else status end,
                 resolved_at = case when status = 'resolved' then null else resolved_at end
             where chat_jid = $1`,
            [r.chat_jid, r.staff_id]
          );
          await writeAssignmentHistory(cq, {
            actorId: decidedBy,
            chatJid: r.chat_jid,
            fromStaffId,
            toStaffId: r.staff_id,
            via: 'permission_request',
            requestId,
          });
        }
        await cq('commit');
      } catch (e) {
        if (!(e instanceof DecideRaceError)) {
          await cq('rollback').catch(() => {});
        }
        throw e;
      }
    });
  } catch (e: any) {
    if (e instanceof DecideRaceError) {
      return { status: 404, body: { error: 'الطلب غير موجود أو مقرر سابقاً' } };
    }
    console.error('[requests decide] transaction failed:', e?.message);
    return {
      status: 500,
      body: { error: 'تعذّر تطبيق القرار — لم يُحفظ شيء وبقي الطلب معلقاً؛ أعد المحاولة' },
    };
  }

  // إشعار الطالب بالنتيجة (بعد التثبيت — فشله لا يلغي قراراً محفوظاً)
  await insertNotification({
    staffId: req.staff_id,
    kind: 'permission_result',
    title: decision === 'approved' ? `✅ وُافق: ${tLabel}` : `⛔ رُفض: ${tLabel}`,
    body:
      decision === 'approved'
        ? 'الموافقة سارية لهذه المحادثة فقط — يمكنك المتابعة الآن'
        : 'بانتظارك الرد وفق القواعد المعتمدة',
    link: req.chat_jid ? `/inbox?chat=${encodeURIComponent(req.chat_jid)}` : '/inbox',
    chatJid: req.chat_jid || undefined,
  }).catch(() => {});

  return { status: 200, body: { success: true, decision } };
}

class DecideRaceError extends Error {
  constructor() {
    super('request no longer pending');
  }
}
