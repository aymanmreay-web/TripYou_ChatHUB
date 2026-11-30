import { q, withClient } from '../pg';
import { insertNotification } from '../webhookHandlers/notify';
import {
  recordAssignmentConversationEvent,
  recordStatusConversationEvent,
} from '../reports/conversationEvents';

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
  // ASSIGN-B-TRANSFER (Q-021، معتمد ومطبّق حياً 2026-11-24): نقل إسناد
  // المحادثة إلى زميل مُسمّى يُخزَّن في hub.line_send_requests.target_staff_id.
  transfer: 'طلب نقل إسناد محادثة',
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
  /** نقل الإسناد: اسم الموظف المستهدف بالنقل (يُذكر في نص الإشعار) */
  targetName?: string | null;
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
    const transferDetail = p.type === 'transfer' && p.targetName ? ` — نقل الإسناد إلى ${p.targetName}` : '';
    const params: any[] = [
      `🔔 ${tLabel} — بانتظار الموافقة`,
      `${staffName}: ${chatName}${transferDetail}${lineTitle ? ` • ${lineTitle}` : ''} — انقر للموافقة أو الرفض في الإشعارات`,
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

  const found = await q<{ staff_id: string; type: string; chat_jid: string | null; line_id: string | null; status: string; staff_name: string | null; created_at: string | null; target_staff_id: string | null; target_name: string | null }>(
    `select r.staff_id, r.type, r.chat_jid, r.line_id, r.status, r.created_at, r.target_staff_id,
            s.full_name as staff_name, ts.full_name as target_name
     from hub.line_send_requests r
     left join hub.staff s on s.id = r.staff_id
     left join hub.staff ts on ts.id = r.target_staff_id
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

  // ASSIGN-B-TRANSFER (Q-021): المنع الذاتي من جهة الهدف — مستهدف النقل لا
  // يعتمد نقلاً وارداً إليه بنفسه؛ القرار لمعتمِد آخر والطلب يبقى معلقاً.
  if (req.type === 'transfer' && decidedBy && req.target_staff_id && decidedBy === req.target_staff_id) {
    return {
      status: 403,
      body: {
        error: 'لا يمكنك اعتماد نقل إسنادٍ واردٍ إليك بنفسك — القرار لمعتمِد آخر، وبقي الطلب معلقاً بانتظاره.',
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

  // ASSIGN-B-TRANSFER (Q-021): حارس النقل الأجوف يُفحص على الهدف لا الطالب —
  // نقل إسناد محادثة إلى زميل لا يملك تصريح قراءة على خطها نقلٌ بلا أثر:
  // سيستلم مسؤولية محادثة لا يستطيع رؤية محتواها. يُمنع ويبقى الطلب معلقاً.
  if (decision === 'approved' && req.type === 'transfer') {
    if (!req.target_staff_id) {
      return {
        status: 422,
        body: {
          error: 'لا يمكن اعتماد هذا الطلب: طلب النقل بلا موظف مستهدف مخزّن — بقي الطلب معلقاً، ويمكن للموظف إنشاء طلب نقل جديد بهدف محدد.',
        },
      };
    }
    if (req.line_id) {
      const la = await q<{ can_read: boolean }>(
        `select can_read from hub.line_access where staff_id = $1 and line_id = $2 limit 1`,
        [req.target_staff_id, req.line_id]
      );
      if (!la[0]?.can_read) {
        return {
          status: 422,
          body: {
            error: `لا يمكن اعتماد هذا النقل: الموظف المستهدف «${req.target_name || 'الزميل'}» لا يملك تصريح قراءة على خط هذه المحادثة، فسيكون النقل بلا أثر. امنحه تصريح الخط من إدارة الموظفين أولاً ثم أعد القرار — بقي الطلب معلقاً.`,
          },
        };
      }
    }
  }

  const tLabel = TYPE_LABEL[req.type] || req.type;

  // أثر نقل معتمد (يُملأ داخل المعاملة ويُستخدم لإشعارات الأطراف بعد التثبيت).
  // صندوق حامل لا متغير مباشر: الإسناد يحدث داخل إغلاق المعاملة، وقراءة
  // خاصية كائن بعدها لا تخضع لتضييق «null» التحليلي في TypeScript.
  const transferEffectBox: { value: { fromStaffId: string | null; toStaffId: string } | null } = { value: null };

  // R-0/G-2: صفوف المحادثات المتأثرة بأثر إسناد/نقل معتمد (تُلتقط داخل
  // المعاملة قراءةً فقط وبأفضل جهد) لتسجيل أحداث المحادثة بعد التثبيت —
  // التسجيل نفسه خارج المعاملة ومحروس، فلا يُسقط قراراً أبداً.
  const effectRowsBox: {
    value: { id: string; fromStaffId: string | null; prevStatus: string | null }[] | null;
  } = { value: null };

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
           returning staff_id, type, chat_jid, line_id, target_staff_id`,
          [requestId, decision, decidedBy]
        );
        if (rows.length === 0) {
          await cq('rollback');
          throw new DecideRaceError();
        }
        const r = rows[0];

        // الإسناد المباشر (assignment): الوجهة هي الطالب نفسه.
        // النقل (transfer — Q-021): الوجهة هي الهدف المخزّن target_staff_id،
        // والأثر والفتح والتاريخ بذات دلالات الإسناد (من ← إلى).
        const effectTo = r.type === 'assignment' ? r.staff_id : r.type === 'transfer' ? r.target_staff_id : null;
        if (decision === 'approved' && effectTo && r.chat_jid) {
          // R-0/G-2: لقطة الصفوف المتأثرة قبل التحديث (قراءة بأفضل جهد —
          // فشلها يلغي التسجيل اللاحق فقط، لا القرار)
          try {
            const affected = await cq(
              `select id, assigned_staff_id, status from hub.conversations where chat_jid = $1`,
              [r.chat_jid]
            );
            effectRowsBox.value = affected.map((row: any) => ({
              id: row.id,
              fromStaffId: row.assigned_staff_id ?? null,
              prevStatus: row.status ?? null,
            }));
          } catch {
            effectRowsBox.value = null;
          }
          const prev = await cq(
            `select distinct assigned_staff_id from hub.conversations where chat_jid = $1 and assigned_staff_id is not null`,
            [r.chat_jid]
          );
          const fromStaffId = prev.length === 1 ? prev[0].assigned_staff_id : null;
          // إعادة فتح المحلولة عند الإسناد (إصلاح 3): resolved → in_progress
          // وتصفير resolved_at — دون مساس بسجل CSAT/طلبات الحل إطلاقاً.
          const updatedConvs = await cq(
            `update hub.conversations
             set assigned_staff_id = $2,
                 status = case when status in ('open', 'resolved') then 'in_progress' else status end,
                 resolved_at = case when status = 'resolved' then null else resolved_at end
             where chat_jid = $1
             returning id`,
            [r.chat_jid, effectTo]
          );
          if (updatedConvs.length === 0 && r.line_id) {
            await cq(
              `insert into hub.conversations (line_id, chat_jid, status, assigned_staff_id)
               values ($1::uuid, $2, 'in_progress', $3::uuid)
               on conflict (line_id, chat_jid) do update
               set assigned_staff_id = excluded.assigned_staff_id,
                   status = case when hub.conversations.status in ('open', 'resolved') then 'in_progress' else hub.conversations.status end,
                   resolved_at = case when hub.conversations.status = 'resolved' then null else hub.conversations.resolved_at end`,
              [r.line_id, r.chat_jid, effectTo]
            );
          }
          await writeAssignmentHistory(cq, {
            actorId: decidedBy,
            chatJid: r.chat_jid,
            fromStaffId,
            toStaffId: effectTo,
            via: 'permission_request',
            requestId,
          });
          if (r.type === 'transfer') {
            transferEffectBox.value = { fromStaffId, toStaffId: effectTo };
          }
        }

        // ASSIGN-C1 (Q-024، §12.8-3): اعتماد «participate» يكتب صف مشارك
        // حقيقياً في hub.conversation_participants بمصدر 'request' ضمن
        // المعاملة نفسها — فالمشاركة أثر بصف في جدول لا حالة مشتقة فقط،
        // وتبقى بعد أي إسناد يدوي لاحق حتى تُزال أو تنتهي. منع التكرار:
        // لا صف نشط ثانٍ بنفس المصدر لنفس (محادثة، موظف).
        if (decision === 'approved' && r.type === 'participate' && r.chat_jid) {
          await cq(
            `insert into hub.conversation_participants
               (conversation_id, staff_id, granted_via_request_id, can_send, added_by, source)
             select c.id, $2::uuid, $1::uuid, true, $3::uuid, 'request'
             from hub.conversations c
             where c.chat_jid = $4
               and ($5::uuid is null or c.line_id = $5::uuid)
               and not exists (
                 select 1 from hub.conversation_participants p
                 where p.conversation_id = c.id and p.staff_id = $2::uuid
                   and p.source = 'request' and p.removed_at is null
               )`,
            [requestId, r.staff_id, decidedBy, r.chat_jid, r.line_id]
          );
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

  // R-0/G-2: أحداث المحادثة لأثر الإسناد/النقل المعتمد (بعد التثبيت،
  // محروسة بمقترح Q-025 — فشلها لا يلغي قراراً محفوظاً أبداً)
  const eventEffectTo =
    req.type === 'assignment' ? req.staff_id : req.type === 'transfer' ? req.target_staff_id : null;
  if (decision === 'approved' && eventEffectTo && req.chat_jid && effectRowsBox.value) {
    for (const row of effectRowsBox.value) {
      await recordAssignmentConversationEvent(q, {
        conversationId: row.id,
        chatJid: req.chat_jid,
        actorId: decidedBy,
        fromStaffId: row.fromStaffId,
        toStaffId: eventEffectTo,
        detail: { via: 'permission_request', request_id: requestId, request_type: req.type },
      });
      if (row.prevStatus && ['open', 'resolved'].includes(row.prevStatus)) {
        await recordStatusConversationEvent(q, {
          conversationId: row.id,
          chatJid: req.chat_jid,
          actorId: decidedBy,
          fromStatus: row.prevStatus,
          toStatus: 'in_progress',
          detail: { via: 'assign_side_effect', request_id: requestId },
        });
      }
    }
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

  // ASSIGN-B-TRANSFER (Q-021): إشعارا الطرفين الآخرين عند اعتماد نقل —
  // المسند إليه الجديد (الهدف) والمسند إليه السابق إن كان شخصاً ثالثاً
  // غير الطالب وغير الهدف. كلها بعد التثبيت وفشلها لا يلغي قراراً محفوظاً.
  const transferEffect = transferEffectBox.value;
  if (decision === 'approved' && transferEffect && req.chat_jid) {
    const link = `/inbox?chat=${encodeURIComponent(req.chat_jid)}`;
    const targetName = req.target_name || 'زميلك';
    if (transferEffect.toStaffId !== req.staff_id) {
      await insertNotification({
        staffId: transferEffect.toStaffId,
        kind: 'permission_result',
        title: '🔁 نُقلت إليك محادثة',
        body: `اعتمد المشرف طلب نقل إسناد محادثة إليك من «${req.staff_name || 'زميل'}» — أصبحت المسند إليه ويمكنك متابعتها الآن`,
        link,
        chatJid: req.chat_jid,
      }).catch(() => {});
    }
    const from = transferEffect.fromStaffId;
    if (from && from !== transferEffect.toStaffId && from !== req.staff_id) {
      await insertNotification({
        staffId: from,
        kind: 'permission_result',
        title: '🔁 نُقلت محادثة عنك',
        body: `نُقل إسناد محادثة كنت مسؤولاً عنها إلى «${targetName}» باعتماد طلب نقل الإسناد`,
        link,
        chatJid: req.chat_jid,
      }).catch(() => {});
    }
  }

  return { status: 200, body: { success: true, decision } };
}

class DecideRaceError extends Error {
  constructor() {
    super('request no longer pending');
  }
}
