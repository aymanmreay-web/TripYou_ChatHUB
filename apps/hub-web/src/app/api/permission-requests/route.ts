import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';

import { requireStaff, can, denyUnless } from '../../../lib/serverAuth';
import { TYPE_LABEL, notifyApprovers, decideRequest, isRequestExpired } from '../../../lib/requests/engine';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * نظام الطلبات الموحد (بقرارات المالك):
 * types: line_reply (رد من خط آخر على فردية) | group_join (انضمام خط لمجموعة)
 *        | assignment (طلب إسناد — اقتناص) | read | read_write (قراءة/مشاركة بمحادثة زميل)
 *        | participate (مشاركة نشطة بالمحادثة — ASSIGN-B)
 *        | transfer (نقل الإسناد إلى زميل مُسمّى في target_staff_id — Q-021، بُني بعد تطبيق العمود حياً)
 * التوجيه: مشرف الصندوق (hub.inboxes.supervisor_id) — وبعد 10 دقائق بلا رد → المدير (escalated)
 * المنح: لهذه المحادثة فقط (status='approved' مع chat_jid) — لا منح دائم
 * القرار: محرك واحد (lib/requests/engine) تستخدمه كل الأسطح — ASSIGN-FIX.
 */

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(req.url);
    const pending = searchParams.get('pending');
    const isApprover = can(auth, 'inbox.approve_access');
    // غير المعتمِد لا يرى إلا طلباته هو
    const staffId = isApprover ? searchParams.get('staff_id') : auth.staffId;

    if (pending === '1') {
      { const d = denyUnless(auth, 'inbox.approve_access'); if (d) return d; }
      const rows = await q(
        `select r.id, r.type, r.chat_jid, r.reason, r.status, r.created_at, r.escalated,
                r.target_staff_id, ts.full_name as target_name,
                (select s2.full_name from hub.conversations cv2
                   join hub.staff s2 on s2.id = cv2.assigned_staff_id
                  where cv2.chat_jid = r.chat_jid and cv2.assigned_staff_id is not null
                  limit 1) as assignee_name,
                s.full_name as staff_name,
                coalesce(l.title_ar, l.instance_name) as line_title, l.instance_name,
                i.name_ar as inbox_name,
                coalesce(c.display_name, cv.title, r.chat_jid) as chat_name
         from hub.line_send_requests r
         join hub.staff s on s.id = r.staff_id
         left join hub.staff ts on ts.id = r.target_staff_id
         left join hub.lines l on l.id = r.line_id
         left join hub.inboxes i on i.id = r.inbox_id
         left join hub.conversations cv on cv.chat_jid = r.chat_jid
         left join hub.contacts c on c.wa_jid = r.chat_jid
         where r.status = 'pending'
         order by r.escalated desc, r.created_at asc
         limit 100`
      );
      return NextResponse.json({
        // ASSIGN-B: الانتهاء محسوب قراءةً من created_at (24 ساعة) — يُعلَّم
        // كل صف بـ expired لتعرضه الواجهة «منتهي» بلا أزرار قرار، بلا كتابة.
        requests: rows.map((r: any) => ({
          ...r,
          type_label: TYPE_LABEL[r.type] || r.type,
          expired: isRequestExpired(r.created_at),
        })),
      });
    }

    if (!staffId) {
      return NextResponse.json({ error: 'staff_id required' }, { status: 400 });
    }
    // المنح المفعّلة لهذا الموظف — لكل محادثة فقط.
    // ASSIGN-FIX (إصلاح 4): نوع assignment نفسه منح معترف به هنا أيضاً،
    // كما في نموذج الرؤية على الخادم (lib/conversationAccess).
    const rows = await q<{ chat_jid: string; line_id: string; instance_name: string; type: string }>(
      `select r.chat_jid, r.line_id, l.instance_name, r.type
       from hub.line_send_requests r
       join hub.lines l on l.id = r.line_id
       where r.staff_id = $1 and r.status = 'approved' and r.type in ('line_reply', 'read', 'read_write', 'assignment', 'participate')`,
      [staffId]
    );
    return NextResponse.json({
      grants: rows.map((r) => ({ chat_jid: r.chat_jid, line: r.instance_name, type: r.type })),
    });
  } catch (err: any) {
    console.error('[permission-requests GET]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();

    if (body.action === 'request') {
      { const d = denyUnless(auth, 'inbox.request_access'); if (d) return d; }
      const { type, line_id, chat_jid, inbox_id, reason, target_staff_id } = body;
      const staff_id = auth.staffId; // لا يُرفع طلب باسم موظف آخر
      if (!type || !TYPE_LABEL[type] || !staff_id) {
        return NextResponse.json({ error: 'نوع الطلب ومعرف الموظف مطلوبان' }, { status: 400 });
      }

      // حل معرف الخط إن لم يُمرر صراحة
      let resolvedLineId = line_id || null;
      if (!resolvedLineId && chat_jid) {
        const cLine = await q<{ line_id: string }>(
          `select line_id from hub.conversations where chat_jid = $1 limit 1`,
          [chat_jid]
        );
        if (cLine[0]?.line_id) {
          const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cLine[0].line_id);
          if (isUuid) {
            resolvedLineId = cLine[0].line_id;
          } else {
            const lRow = await q<{ id: string }>(
              `select id from hub.lines where instance_name = $1 or title_ar = $1 limit 1`,
              [cLine[0].line_id]
            );
            if (lRow[0]?.id) resolvedLineId = lRow[0].id;
          }
        }
      }
      // إن تعذر إيجاده وكان هناك خطوط في النظام، نأخذ أول خط كاحتياط
      if (!resolvedLineId) {
        const fallbackLine = await q<{ id: string }>(`select id from hub.lines order by created_at asc limit 1`);
        if (fallbackLine[0]?.id) resolvedLineId = fallbackLine[0].id;
      }

      // نقل الإسناد (transfer — Q-021): الهدف إلزامي ويُتحقق منه قبل التخزين —
      // موظف نشط حقيقي وعضو في خط هذه المحادثة أو صندوقها، وإلا كان الطلب
      // وعداً بنقلٍ إلى شخص لا علاقة له بالمحادثة.
      let transferTargetName: string | null = null;
      if (type === 'transfer') {
        if (!target_staff_id) {
          return NextResponse.json({ error: 'طلب نقل الإسناد يتطلب اختيار الموظف المستهدف بالنقل' }, { status: 400 });
        }
        const tRow = await q<{ id: string; full_name: string }>(
          `select id, full_name from hub.staff where id = $1::uuid and status = 'active'`,
          [target_staff_id]
        );
        if (!tRow[0]) {
          return NextResponse.json({ error: 'الموظف المستهدف بالنقل غير موجود أو غير نشط' }, { status: 400 });
        }
        transferTargetName = tRow[0].full_name;
        let isMember = false;
        if (resolvedLineId) {
          const la = await q(
            `select can_read from hub.line_access where staff_id = $1 and line_id = $2 limit 1`,
            [target_staff_id, resolvedLineId]
          );
          if (la.length > 0) isMember = true;
        }
        if (!isMember) {
          let ibId: string | null = inbox_id || null;
          if (!ibId && resolvedLineId) {
            const il = await q<{ inbox_id: string }>(
              `select inbox_id from hub.inbox_lines where line_id = $1 limit 1`,
              [resolvedLineId]
            );
            ibId = il[0]?.inbox_id || null;
          }
          if (ibId) {
            const ia = await q<{ inbox_id: string }>(
              `select inbox_id from hub.inbox_access where staff_id = $1`,
              [target_staff_id]
            );
            if (ia.some((r) => r.inbox_id === ibId)) isMember = true;
          }
        }
        if (!isMember) {
          return NextResponse.json({ error: 'الموظف المستهدف بالنقل ليس عضواً في خط هذه المحادثة أو صندوقها — اختر زميلاً من فريق المحادثة' }, { status: 400 });
        }
      }

      // طلب معلق مطابق؟ لا تكرر
      const dup = await q<{ id: string }>(
        `select id from hub.line_send_requests
         where staff_id = $1 and type = $2 and coalesce(line_id::text,'') = coalesce($3::text,'')
            and coalesce(chat_jid,'') = coalesce($4,'') and status = 'pending' limit 1`,
        [staff_id, type, resolvedLineId || null, chat_jid || null]
      );
      if (dup.length > 0) {
        // علاج ذاتي: إن لم يصل أي إشعار لهذا الطلب أصلاً (فشل سابق) أعد إرساله الآن مرة واحدة
        const alreadyNotified = await q(
          `select 1 from public.notifications where kind = 'permission_request' and link like $1 limit 1`,
          [`%request_id=${dup[0].id}%`]
        ).catch(() => [{}]);
        if (alreadyNotified.length === 0) {
          await notifyApprovers({
            requestId: dup[0].id,
            type,
            staffId: staff_id,
            lineId: resolvedLineId || null,
            chatJid: chat_jid || null,
            inboxId: inbox_id || null,
            targetName: transferTargetName,
          });
        }
        return NextResponse.json({ success: true, already_pending: true, request_id: dup[0].id });
      }

      const ins = await q<{ id: string }>(
        `insert into hub.line_send_requests (staff_id, type, line_id, chat_jid, inbox_id, reason, target_staff_id)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [staff_id, type, resolvedLineId || null, chat_jid || null, inbox_id || null, reason || null, type === 'transfer' ? target_staff_id : null]
      );

      await notifyApprovers({
        requestId: ins[0]?.id,
        type,
        staffId: staff_id,
        lineId: resolvedLineId || null,
        chatJid: chat_jid || null,
        inboxId: inbox_id || null,
        targetName: transferTargetName,
      });

      return NextResponse.json({ success: true, request_id: ins[0]?.id });
    }

    if (body.action === 'decide') {
      { const d = denyUnless(auth, 'inbox.approve_access'); if (d) return d; }
      const { request_id, decision } = body;
      if (!request_id || !['approved', 'rejected'].includes(decision)) {
        return NextResponse.json({ error: 'request_id and decision required' }, { status: 400 });
      }
      // المحرك الموحد (ASSIGN-FIX): ذرّي، يعيد فتح المحلولة عند الإسناد،
      // يرفض قرار group_join توجيهياً، ويحرس المنح الأجوف.
      const result = await decideRequest({
        requestId: request_id,
        decision,
        decidedBy: auth.staffId || null,
      });
      return NextResponse.json(result.body, { status: result.status });
    }

    return NextResponse.json({ error: 'action must be request|decide' }, { status: 400 });
  } catch (err: any) {
    console.error('[permission-requests POST]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
