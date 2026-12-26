import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';
import { requirePermission, denyUnless, can } from '../../../lib/serverAuth';
import { insertNotification } from '../../../lib/webhookHandlers/notify';

import { denyConversation, readableInstances } from '../../../lib/access'; import { resolveTenantForStaff, tenantClause } from '../../../lib/tenant';
import { computeAccessForJids } from '../../../lib/conversationAccess';
import { writeAssignmentHistory } from '../../../lib/requests/engine';
import {
  recordAssignmentConversationEvent,
  recordStatusConversationEvent,
} from '../../../lib/reports/conversationEvents';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
/**
 * م3 — وسيط المحادثات: الحالة والإسناد والوسوم من قاعدة البيانات الحقيقية.
 * (hub.* جداول حقيقية — public.* واجهات عرض)
 *
 * GET  /api/conversations?chat_jid=&instance=
 *        → { conversation, tags: [...] }
 *
 * PATCH /api/conversations
 *   { chat_jid, instance, status? }                    → تغيير الحالة (مع أوقات التصعيد/الحل)
 *   { chat_jid, instance, staff_id: uuid | null }      → إسناد / إلغاء إسناد (يفتح in_progress)
 *   { chat_jid, instance, mark_read: true }            → تصفير عدّاد غير المقروء
 *
 * POST /api/conversations
 *   { chat_jid, instance, tag_id, action: 'add' | 'remove' }  → وسم/إزالة وسم
 */

/** ضمان وجود صف المحادثة قبل أي كتابة (للمحادثات التي لم تُخزَّن رسائلها بعد) */
async function ensureConversation(chatJid: string, instance: string, title?: string): Promise<string | null> {
  const rows = await q<{ id: string }>(
    `with line as (
       select id from hub.lines where instance_name = $2 limit 1
     ), ins as (
       insert into hub.conversations (chat_jid, line_id, title, is_group)
       select $1, line.id, coalesce($3, split_part($1, '@', 1)), $1 like '%@g.us'
       from line
       on conflict (chat_jid, line_id) do nothing
       returning id
     )
     select id from ins
     union all
     select c.id from hub.conversations c
     join hub.lines l on l.id = c.line_id
     where c.chat_jid = $1 and l.instance_name = $2
     limit 1`,
    [chatJid, instance, title || null]
  );
  return rows[0]?.id ?? null;
}

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(req.url);
    const chatJid = searchParams.get('chat_jid') || '';
    const instance = searchParams.get('instance') || '';
    // قراءة محادثة واحدة: تصريح الخط + ملكية المحادثة
    if (chatJid && instance && !searchParams.get('jids')) {
      const d = await denyConversation(auth, chatJid, instance, 'read');
      if (d) return d;
    }

    // وضع دفعات: ?jids=a,b,c&instances=Master,Sells_2 → وسوم وحالات عدة محادثات للقائمة
    const jidsParam = searchParams.get('jids');
    if (jidsParam) {
      const jids = jidsParam.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 300);
      let instances = (searchParams.get('instances') || '').split(',').map((s) => s.trim()).filter(Boolean);
      // لا تُكشف وسوم وحالات خطوط غير مصرّح بها
      const allowed = await readableInstances(auth);
      if (allowed !== 'all') instances = instances.filter((i) => allowed.includes(i));
      if (jids.length === 0 || instances.length === 0) {
        return NextResponse.json({ items: [] });
      }
      // FIX-INBOX-2: كل عنصر يحمل db_id (معرّف صف المحادثة) وinstance_name
      // حتى تربط الواجهة بطاقة المهام بالصف الحقيقي على خطّ المحادثة نفسه.
      const tenant = tenantClause(await resolveTenantForStaff(auth.staffId), 'c.tenant_id', 3);
      const items = await q(
        `select c.id as db_id, l.instance_name, c.chat_jid, c.status, c.updated_at, s.full_name as assigned_staff_name, c.assigned_staff_id,
                case when c.is_group then coalesce(nullif(g.subject, ''), case when c.title like '%@%' or c.title = 'مجموعة' then null else nullif(c.title, '') end) else coalesce(nullif(k.display_name, ''), nullif(k.full_name, ''), case when c.title like '%@%' then null else nullif(c.title, '') end) end as resolved_title,
                coalesce(
                  case 
                    when k.wa_jid is not null and (k.avatar_url is not null and k.avatar_url <> '') then '/api/avatars/' || replace(replace(replace(k.wa_jid, '@', '%40'), ':', '%3A'), '+', '%2B')
                    when g.group_jid is not null and (g.picture_url is not null and g.picture_url <> '') then '/api/avatars/' || replace(replace(replace(g.group_jid, '@', '%40'), ':', '%3A'), '+', '%2B')
                    else null
                  end,
                  k.avatar_url,
                  g.picture_url
                ) as avatar_url,
                coalesce(
                  json_agg(json_build_object('id', t.id, 'name', t.name_ar, 'color', t.color, 'kind', t.kind)
                    order by t.sort_order nulls last, t.name_ar)
                  filter (where t.id is not null), '[]'
                ) as tags,
                exists(
                  select 1 from hub.trash_registry tr
                   where tr.entity_type = 'conversation' and tr.state = 'trashed'
                     and (tr.entity_id = c.id::text
                          -- مجموعة العرض (2026-12-01): حذف/سلة مجموعة يسري
                          -- على نسخها كلها بمفتاح chat_jid حتى لا تعود من
                          -- خطها التوأم (الفردية تبقى بمعرّف الصف فقط —
                          -- نفس العميل على خطين محادثتان منفصلتان أصلاً)
                          or (c.chat_jid like '%@g.us' and tr.chat_jid = c.chat_jid))
                ) as trashed
         from hub.conversations c
         join hub.lines l on l.id = c.line_id
         left join hub.staff s on s.id = c.assigned_staff_id
         left join lateral (select * from hub.contacts kk where kk.id = c.contact_id or kk.wa_jid = c.chat_jid order by (kk.id = c.contact_id) desc limit 1) k on true
         left join lateral (select * from hub.whatsapp_groups gg where gg.group_jid = c.chat_jid or gg.id = c.group_id order by (gg.group_jid = c.chat_jid) desc limit 1) g on true
         left join hub.conversation_tags ct on ct.conversation_id = c.id
         left join hub.hub_tags t on t.id = ct.tag_id
         where c.chat_jid = any($1::text[]) and l.instance_name = any($2::text[])${tenant.sql}
         group by c.id, l.instance_name, c.chat_jid, c.status, c.updated_at, s.full_name, c.assigned_staff_id, k.display_name, k.full_name, g.subject, k.wa_jid, g.group_jid, k.avatar_url, g.picture_url`,
        [jids, instances, ...tenant.params]
      );
      // ASSIGN-FIX: مستوى الوصول لكل محادثة من نموذج الرؤية الواحد على
      // الخادم — الواجهة تستهلكه ولا تعيد حساب الرؤية محلياً.
      // ASSIGN-C1: تُمرَّر أيضاً درجة الوصول (via) وقابلية الإرسال وخيار
      // إبقاء الطلبات — لتعرض الواجهة شارة وضع التعلم/القراءة فقط بصدق.
      const accessMap = await computeAccessForJids(auth, jids, instances);
      const withAccess = (items as any[]).map((it) => {
        const acc = accessMap.get(it.chat_jid);
        const level = acc?.level || 'none';
        if (level === 'none') {
          return {
            id: it.id,
            chat_jid: it.chat_jid,
            instance_name: it.instance_name,
            status: it.status,
            access_level: 'none',
            access_via: 'none',
            access_can_send: false,
            access_keep_options: false,
            tags: [],
            assigned_staff_name: null,
            assigned_staff_id: null,
            resolved_title: null,
            avatar_url: null,
            trashed: false,
          };
        }
        return {
          ...it,
          access_level: level,
          access_via: acc?.via || 'none',
          access_can_send: acc?.canSend ?? false,
          access_keep_options: acc?.keepRequestOptions ?? true,
        };
      });
      return NextResponse.json({ items: withAccess });
    }

    const convRows = await q<any>(
      `select c.id, c.chat_jid, c.status, c.assigned_staff_id, s.full_name as assigned_staff_name,
              c.unread_count, c.is_group, c.title, l.instance_name
       from hub.conversations c
       join hub.lines l on l.id = c.line_id
       left join hub.staff s on s.id = c.assigned_staff_id
       where c.chat_jid = $1 and l.instance_name = $2
       limit 1`,
      [chatJid, instance]
    );

    const conversation = convRows[0] || null;
    const tags = conversation
      ? await q(
          `select t.id, t.key, t.name_ar, t.color, t.kind
           from hub.conversation_tags ct
           join hub.hub_tags t on t.id = ct.tag_id
           where ct.conversation_id = $1
           order by t.sort_order nulls last, t.name_ar`,
          [conversation.id]
        )
      : [];

    // م8: الرسائل المثبتة — محفوظة في metadata حتى تصمد بعد الخروج والعودة
    const pinned = conversation
      ? (await q<{ meta: any }>(
          `select metadata as meta from hub.conversations where id = $1`,
          [conversation.id]
        ))[0]?.meta?.pinned || []
      : [];

    return NextResponse.json({ conversation, tags, pinned });
  } catch (err: any) {
    console.error('[conversations GET]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.reply');
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const { chat_jid, instance, tag_id, action } = body;
    if (chat_jid && instance) {
      const d = await denyConversation(auth, chat_jid, instance, 'send');
      if (d) return d;
    }
    if (!chat_jid || !instance || !tag_id || !['add', 'remove'].includes(action)) {
      return NextResponse.json({ error: 'chat_jid, instance, tag_id, action(add|remove) required' }, { status: 400 });
    }

    const convId = await ensureConversation(chat_jid, instance);
    if (!convId) {
      return NextResponse.json({ error: 'line not found for instance' }, { status: 404 });
    }

    if (action === 'add') {
      await q(
        `insert into hub.conversation_tags (conversation_id, tag_id)
         select c.id, $2
         from hub.conversations c
         where c.chat_jid = $1
         ${body.all_lines ? '' : 'and c.line_id = (select id from hub.lines where instance_name = $3 limit 1)'}
         on conflict (conversation_id, tag_id) do nothing`,
        body.all_lines ? [chat_jid, tag_id] : [chat_jid, tag_id, instance]
      );
    } else {
      await q(
        `delete from hub.conversation_tags ct
         using hub.conversations c
         where ct.conversation_id = c.id and c.chat_jid = $1 and ct.tag_id = $2
         ${body.all_lines ? '' : 'and c.line_id = (select id from hub.lines where instance_name = $3 limit 1)'}`,
        body.all_lines ? [chat_jid, tag_id] : [chat_jid, tag_id, instance]
      );
    }

    // ASSIGN-C2: الوسوم مدخل مرشحات قواعد الفتح — أي تغيير وسم يعيد
    // تقييم المحادثة فوراً (تجسيد المنح صفوفاً) دون تعطيل رد الوسم.
    try {
      const { evaluateConversation } = await import('../../../lib/autoOpen');
      await evaluateConversation(convId);
    } catch { /* فشل التقييم لا يعطّل عملية الوسم */ }

    const tags = await q(
      `select t.id, t.key, t.name_ar, t.color, t.kind
       from hub.conversation_tags ct
       join hub.hub_tags t on t.id = ct.tag_id
       where ct.conversation_id = $1
       order by t.sort_order nulls last, t.name_ar`,
      [convId]
    );
    return NextResponse.json({ success: true, tags });
  } catch (err: any) {
    console.error('[conversations POST]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const { chat_jid, instance } = body;
    if (!chat_jid || !instance) {
      return NextResponse.json({ error: 'chat_jid and instance required' }, { status: 400 });
    }

    // تصريح الخط + ملكية المحادثة، ثم صلاحية كل نوع تعديل على حدة
    {
      const d = await denyConversation(auth, chat_jid, instance, 'read');
      if (d) return d;
      const cur = await q<{ assigned_staff_id: string | null }>(
        `select c.assigned_staff_id from hub.conversations c join hub.lines l on l.id = c.line_id
          where c.chat_jid = $1 and l.instance_name = $2 limit 1`,
        [chat_jid, instance]
      );
      const owner = cur[0]?.assigned_staff_id ?? null;
      const isMine = owner === auth.staffId;
      if (body.pin || body.unpin_message_id) {
        const e = denyUnless(auth, 'inbox.reply'); if (e) return e;
      }
      if ('staff_id' in body) {
        // اقتناص محادثة غير مسندة لنفسه يكفيه الرد؛ غير ذلك يحتاج صلاحية الإسناد
        const claimOwn = body.staff_id === auth.staffId && !owner && can(auth, 'inbox.reply');
        if (!claimOwn) { const e = denyUnless(auth, 'inbox.assign'); if (e) return e; }
      }
      if (body.status && !(isMine && can(auth, 'inbox.reply'))) {
        const e = denyUnless(auth, 'inbox.change_status'); if (e) return e;
      }
    }

    const convId = await ensureConversation(chat_jid, instance);
    if (!convId) {
      return NextResponse.json({ error: 'line not found for instance' }, { status: 404 });
    }

    // ─── تصفير غير المقروء ───
    if (body.mark_read) {
      await q(`update hub.conversations set unread_count = 0 where id = $1`, [convId]);
    }

    // ─── م8: تثبيت/إزالة رسالة — محفوظ في metadata.pinned (حتى 5) ويصمد بعد الخروج ───
    if (body.pin || body.unpin_message_id) {
      const cur = (await q<{ meta: any }>(`select metadata as meta from hub.conversations where id = $1`, [convId]))[0]?.meta || {};
      let pinned: any[] = Array.isArray(cur.pinned) ? cur.pinned : [];

      if (body.pin && body.pin.message_id) {
        pinned = [
          {
            id: String(body.pin.message_id),
            body: String(body.pin.body || '').slice(0, 160),
            sender: body.pin.sender || null,
            duration: body.pin.duration || '7d',
            pinned_at: new Date().toISOString(),
          },
          ...pinned.filter((p) => p.id !== body.pin.message_id),
        ].slice(0, 5); // حد واتساب: 5 رسائل مثبتة كحد أقصى
      }

      if (body.unpin_message_id) {
        pinned = pinned.filter((p) => p.id !== body.unpin_message_id);
      }

      await q(
        `update hub.conversations set metadata = jsonb_set(coalesce(metadata, '{}'::jsonb), '{pinned}', $2::jsonb, true), updated_at = now() where id = $1`,
        [convId, JSON.stringify(pinned)]
      );
    }

    // ─── الإسناد / إلغاء الإسناد ───
    if ('staff_id' in body) {
      const staffId = body.staff_id || null;
      const prevRow = await q<{ assigned_staff_id: string | null }>(
        `select assigned_staff_id from hub.conversations where id = $1`,
        [convId]
      );
      const prevStaffId = prevRow[0]?.assigned_staff_id ?? null;
      // R-0/G-2: حالة المحادثة قبل الإسناد (استعلام مستقل بأفضل جهد —
      // لحدث إعادة الفتح/البدء الضمني فقط، لا يمسّ مسار الإسناد القائم)
      const prevStatusRow = await q<{ status: string }>(
        `select status from hub.conversations where id = $1`,
        [convId]
      ).catch(() => [] as { status: string }[]);
      const prevConvStatus = prevStatusRow[0]?.status ?? null;
      // ASSIGN-FIX (إصلاح 3): إسناد محادثة محلولة يعيد فتحها (in_progress
      // وتصفير resolved_at) — دون مساس بسجل CSAT/طلبات الحل.
      await q(
        `update hub.conversations
         set assigned_staff_id = $2,
             status = case when $2::uuid is not null and status in ('open', 'resolved') then 'in_progress' else status end,
             resolved_at = case when $2::uuid is not null and status = 'resolved' then null else resolved_at end
         where id = $1`,
        [convId, staffId]
      );
      // سجل تاريخ الإسناد (إصلاح 7) — فشله يُسجَّل ولا يُسقط عملية ناجحة
      await writeAssignmentHistory(q, {
        actorId: auth.staffId || null,
        chatJid: chat_jid,
        fromStaffId: prevStaffId,
        toStaffId: staffId,
        via: 'inbox_patch',
      }).catch((e: Error) => console.error('[assignment history] failed:', e.message));
      // R-0/G-2: حدث الإسناد في سجل أحداث المحادثة + حدث إعادة الفتح/البدء
      // عند قلب الحالة ضمنياً بالإسناد (محروس — مقترح Q-025)
      await recordAssignmentConversationEvent(q, {
        conversationId: convId,
        chatJid: chat_jid,
        actorId: auth.staffId || null,
        fromStaffId: prevStaffId,
        toStaffId: staffId,
        detail: { via: 'inbox_patch' },
      });
      if (staffId && prevConvStatus && ['open', 'resolved'].includes(prevConvStatus)) {
        await recordStatusConversationEvent(q, {
          conversationId: convId,
          chatJid: chat_jid,
          actorId: auth.staffId || null,
          fromStatus: prevConvStatus,
          toStatus: 'in_progress',
          detail: { via: 'assign_side_effect' },
        });
      }

      if (staffId) {
        // اسم المحادثة (جهة الاتصال) للإشعار — لا نذكر اسم الموظف المُسند إليه هنا (C11)
        const st = await q<{ full_name: string }>(`select full_name from hub.staff where id = $1`, [staffId]);
        const line = await q<{ title_ar: string }>(`select title_ar from hub.lines where instance_name = $1`, [instance]);
        const convName = await q<{ name: string | null }>(
          `select coalesce(nullif(c.display_name, ''), nullif(cv.title, '')) as name
           from hub.conversations cv
           left join hub.contacts c on c.id = cv.contact_id
           where cv.id = $1 limit 1`,
          [convId]
        );
        const who = convName[0]?.name || 'عميل';
        await insertNotification({
          staffId,
          kind: 'assignment',
          title: '📌 أُسندت إليك محادثة',
          body: `${who} — ${line[0]?.title_ar || instance}`,
          link: `/inbox?chat=${encodeURIComponent(chat_jid)}`,
          chatJid: chat_jid,
          instanceName: instance,
        });
      }
    }

    // ─── تغيير الحالة ───
    if (body.status) {
      const st = String(body.status);
      // R-0/G-2: التقط الحالات السابقة للصفوف المتأثرة قبل التحديث
      // لتسجيل أحداث الحالة بعد نجاحه (محروس — مقترح Q-025)
      const prevStatusRows = body.all_lines
        ? await q<{ id: string; status: string }>(
            `select id, status from hub.conversations where chat_jid = $1`,
            [chat_jid]
          )
        : await q<{ id: string; status: string }>(
            `select id, status from hub.conversations where id = $1`,
            [convId]
          );
      // all_lines: نفس العميل عبر كل خطوطه = نفس المحادثة — الحالة موحدة (لا يبقى خط open وآخر in_progress)
      if (body.all_lines) {
        await q(
          `update hub.conversations
           set status = $2,
               escalated_at = case when $2 = 'escalated' then now() else escalated_at end,
               resolved_at  = case when $2 = 'resolved'  then now() else resolved_at  end,
               updated_at = now()
           where chat_jid = $1`,
          [chat_jid, st]
        );
      } else {
        await q(
          `update hub.conversations
           set status = $2,
               escalated_at = case when $2 = 'escalated' then now() else escalated_at end,
               resolved_at  = case when $2 = 'resolved'  then now() else resolved_at  end,
               updated_at = now()
           where id = $1`,
          [convId, st]
        );
      }

      // R-0/G-2: أحداث الحالة لكل صف تغيّر فعلاً
      for (const row of prevStatusRows) {
        await recordStatusConversationEvent(q, {
          conversationId: row.id,
          chatJid: chat_jid,
          actorId: auth.staffId || null,
          fromStatus: row.status,
          toStatus: st,
          detail: { via: body.all_lines ? 'inbox_patch_all_lines' : 'inbox_patch' },
        });
      }

      // التصعيد يستدعي المشرفين — إشعار فوري عبر البنية العامة
      if (st === 'escalated') {
        await q(
          `insert into public.notifications (staff_id, kind, title, body, link, chat_jid, instance_name)
           select s.id, 'escalation', '🚨 محادثة مصعدة للإشراف', $2, $3, $4, $5
           from hub.staff s
           join hub.roles r on r.id = s.role_id
           where r.key in ('super_admin', 'sales_lead') and s.status = 'active'`,
          [
            body.escalation_note || 'مصعدة يدوياً من صندوق المحادثات',
            `/inbox?chat=${encodeURIComponent(chat_jid)}`,
            chat_jid,
            instance,
          ]
        ).catch((e: Error) => console.warn('[escalation notify] non-critical:', e.message));
      }
    }

    // رد موحّد بالحالة النهائية
    const convRows = await q<any>(
      `select c.id, c.chat_jid, c.status, c.assigned_staff_id, s.full_name as assigned_staff_name,
              c.unread_count, l.instance_name
       from hub.conversations c
       join hub.lines l on l.id = c.line_id
       left join hub.staff s on s.id = c.assigned_staff_id
       where c.id = $1 limit 1`,
      [convId]
    );
    return NextResponse.json({ success: true, conversation: convRows[0] || null });
  } catch (err: any) {
    console.error('[conversations PATCH]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
