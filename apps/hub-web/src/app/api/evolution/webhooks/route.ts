import { NextResponse } from 'next/server';
import { requirePermission } from '../../../../lib/serverAuth';
import {
  normalizeEvolutionMessage,
  storeMessageRecord,
  isIgnorableJid,
  type InboundMessage,
} from '../../../../lib/webhookHandlers/storeMessage';
import { insertNotification, getLineStaff } from '../../../../lib/webhookHandlers/notify';
import { tryAutoAssign } from '../../../../lib/webhookHandlers/autoAssign';
import { handleAfterHours } from '../../../../lib/webhookHandlers/afterHours';
import { tryCaptureCsatResponse } from '../../../../lib/csat/server';
import { broadcastInboxNudge, broadcastCustomerTyping } from '../../../../lib/inboxNudge';
import { recordMessageStatusEvent } from '../../../../lib/reports/messageStatusEvents';
import { messageStatusRank } from '../../../../lib/inbox/messageMapping';
import { recordLineConnectionEvent } from '../../../../lib/reports/lineEvents';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// مخزن تصحيح/مراقبة مؤقت لآخر الأحداث (يظل موجوداً للفحص اليدوي فقط)
const webhookEvents: any[] = [];

/**
 * نقطة استقبال ويب هوك Evolution API — نقطة الدخول الوحيدة للبيانات الحية.
 * تخزن الرسائل والمحادثات في القاعدة ثم تطلق:
 *   1) الإشعارات (الجرس الفوري)
 *   2) التوزيع التلقائي (دائري حسب تخصص الخط)
 *   3) الرد الآلي خارج الدوام + تمرير n8n
 */
export async function POST(req: Request) {
  // فحص سر الويب هوك إن كان معيناً في البيئة
  const webhookSecret = process.env.EVOLUTION_WEBHOOK_SECRET;
  if (webhookSecret) {
    const incomingSecret =
      req.headers.get('apikey') ||
      req.headers.get('x-api-key') ||
      req.headers.get('x-webhook-secret') ||
      new URL(req.url).searchParams.get('secret') ||
      new URL(req.url).searchParams.get('token');
    if (incomingSecret !== webhookSecret) {
      return NextResponse.json({ ok: false, error: 'unauthorized webhook secret' }, { status: 401 });
    }
  }

  let event: any = null;
  try {
    event = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid json' }, { status: 400 });
  }

  try {
    const rawEventName: string = event?.event || '';
    const eventName: string = rawEventName.toLowerCase().replace(/_/g, '.');
    const instance: string = event?.instance || '';

    webhookEvents.push({ ...event, receivedAt: new Date().toISOString() });
    if (webhookEvents.length > 100) webhookEvents.splice(0, webhookEvents.length - 100);

    if (eventName === 'messages.upsert' && instance && event?.data) {
      // Evolution v2 قد يرسل data كائناً واحداً أو مصفوفة رسائل
      const dataList: any[] = Array.isArray(event.data) ? event.data : [event.data];
      const messages: InboundMessage[] = dataList
        .map((d) => normalizeEvolutionMessage(instance, d))
        .filter((m): m is InboundMessage => !!m && !isIgnorableJid(m.chatJid));

      for (const msg of messages) {
        await processOneInbound(instance, msg, event);
      }
    } else if ((eventName === 'contacts.update' || eventName === 'contacts.upsert') && instance && event?.data) {
      // ─── م8: تحديث فوري لبيانات وصورة جهة الاتصال عند تغييرها في واتساب ───
      const contactsList = Array.isArray(event.data) ? event.data : [event.data];
      const { q } = await import('../../../../lib/pg');
      for (const c of contactsList) {
        const jid = c?.id || c?.remoteJid || c?.jid;
        if (!jid) continue;
        const pushName = c?.pushName || c?.name || c?.verifiedName || null;
        const profilePicUrl = c?.profilePictureUrl || c?.profilePicUrl || null;
        
        try {
          if (profilePicUrl) {
            await q(
              `update hub.contacts 
               set avatar_url = $2, 
                   display_name = coalesce(nullif(display_name, ''), $3),
                   updated_at = now() 
               where wa_jid = $1`,
              [jid, profilePicUrl, pushName]
            );
            if (jid.endsWith('@g.us')) {
              await q(`update hub.whatsapp_groups set picture_url = $2, updated_at = now() where group_jid = $1`, [jid, profilePicUrl]);
            }
          } else if (pushName) {
            await q(
              `update hub.contacts 
               set display_name = coalesce(nullif(display_name, ''), $2),
                   updated_at = now() 
               where wa_jid = $1`,
              [jid, pushName]
            );
          }
        } catch { /* غير حرج */ }
      }
    } else if (eventName === 'presence.update' && instance && event?.data) {
      // WP6: «العميل يكتب الآن» — نبث الحالة فقط (بصمة المحادثة + علم كتابة)
      // لواجهات الصندوق المفتوحة؛ لا يُخزَّن شيء. شكل Evolution: data.id هو
      // chatJid وdata.presences خريطة مشارك → {lastKnownPresence}.
      try {
        const d: any = event.data;
        const chatJid: string = d?.id || d?.remoteJid || '';
        if (chatJid && !isIgnorableJid(chatJid)) {
          // wave-2.1/6.3: نجمع المشاركين الكاتبين/المسجّلين بهوياتهم من
          // خريطة الحضور (مفتاح الخريطة = JID المشارك) وحالة كلٍّ منهم،
          // حتى تعرض الواجهة الاسم والحالة (يكتب/يسجّل) لا علماً أعمى.
          const presencesMap =
            d?.presences && typeof d.presences === 'object' ? d.presences : {};
          const participants: { jid: string; state: 'composing' | 'recording' }[] = [];
          for (const [jid, p] of Object.entries<any>(presencesMap)) {
            const st = String(p?.lastKnownPresence || p?.presence || p?.status || '');
            if (st === 'composing' || st === 'recording') {
              participants.push({ jid, state: st });
            }
          }
          void broadcastCustomerTyping(chatJid, participants.length > 0, participants);
        }
      } catch { /* غير حرج */ }
    } else if (eventName === 'messages.update' && instance && Array.isArray(event?.data)) {
      // تحديث حالات التسليم — P3: قبول sent (SERVER_ACK) وdelivery_ack أيضاً،
      // بترقية أحادية الاتجاه فقط: التحديث لا يُنزل حالة أحدث مسجّلة أبداً.
      for (const d of event.data) {
        const rawStatus = String(d?.status || d?.update?.status || '').toLowerCase();
        const status =
          rawStatus === 'played' ? 'played'
          : rawStatus === 'read' ? 'read'
          : rawStatus === 'delivered' || rawStatus === 'delivery_ack' ? 'delivered'
          : rawStatus === 'sent' || rawStatus === 'server_ack' ? 'sent'
          : rawStatus === 'error' ? 'failed'
          : '';
        const id = d?.key?.id;
        if (!id || !status) continue;
        try {
          const { q } = await import('../../../../lib/pg');
          if (['sent', 'delivered', 'read', 'played', 'failed'].includes(status)) {
            // رتبة الحالة الجديدة: failed تُكتب فقط قبل أي تسليم محقّق (رتبة 99
            // تمرّ من فحص الرتبة ثم يحرسها شرط عدم وجود تسليم سابق).
            const newRank = status === 'failed' ? 99 : messageStatusRank(status);
            await q(
              `update hub.messages set status = $2
                where chat_jid = $3 and wa_message_id = $1 and direction = 'out'
                  and (case hub.messages.status
                         when 'queued' then 0 when 'sending' then 0 when 'sent' then 1
                         when 'delivered' then 2 when 'read' then 3 when 'played' then 4
                         when 'failed' then 5 else -1 end) < $4
                  and not ($2 = 'failed' and hub.messages.status in ('delivered', 'read', 'played'))`,
              [id, status, d.key.remoteJid || '', newRank]
            );
            if (status === 'delivered' || status === 'read') {
              await recordMessageStatusEvent(q, {
                waMessageId: id,
                chatJid: d.key.remoteJid || '',
                status: status as 'delivered' | 'read',
              });
            }
            if (d.key.remoteJid) void broadcastInboxNudge(d.key.remoteJid);
          }
        } catch (e: any) {
          // R-0: فكّ صمت هذا الـcatch — تحديث حالة ضائع يجب أن يُرى في السجل
          console.error('[Webhook] messages.update failed:', e?.message);
        }
      }
    } else if (eventName === 'connection.update' && instance) {
      // R-0/G-6: أحداث اتصال الخطوط → hub.line_events (لم يكن لها فرع قبلاً؛
      // الكاتب محروس حتى تطبيق مقترح Q-025 الذي يعيد إنشاء الجدول)
      try {
        const { q } = await import('../../../../lib/pg');
        const state = event?.data?.state ?? event?.data?.connection?.state ?? event?.data?.status;
        await recordLineConnectionEvent(q, { instanceName: instance, state });
        if (state === 'open') { const { syncLineNames } = await import('../../../../lib/contacts/lineNameSync'); void syncLineNames(instance).catch((e: any) => console.error('[lineNameSync]', instance, e?.message)); }
      } catch (e: any) {
        console.error('[Webhook] connection.update failed:', e?.message);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    // لا نعيد خطأ لـ Evolution — إعادة المحاولة قد تسبب ازدواج معالجة، والخطأ مسجل
    console.error('[Webhook] processing error:', err?.message);
    return NextResponse.json({ ok: true, warning: err?.message });
  }
}

/** معالجة رسالة واردة واحدة: تخزين + إشعار + إسناد + رد خارج الدوام */
async function processOneInbound(instance: string, msg: InboundMessage, originalEvent: any) {
  // معالجة بروتوكول حذف الرسالة للجميع (REVOKE = 0): إبقاء أثر الرسالة في القاعدة دون إرسال إشعار
  const proto = msg.raw?.message?.protocolMessage;
  if (proto && Number(proto.type) === 0 && proto.key?.id) {
    try {
      const { q } = await import('../../../../lib/pg');
      await q(
        `update hub.messages set is_revoked = true, revoked_at = now(), body = '' where chat_jid = $1 and wa_message_id = $2`,
        [msg.chatJid, proto.key.id]
      );
      void broadcastInboxNudge(msg.chatJid);
    } catch { /* غير حرج */ }
    return;
  }

  const stored = await storeMessageRecord(msg);
  // تنبيه لحظي للواجهات المفتوحة على هذه المحادثة (بلا انتظار — الفشل غير حرج)
  void broadcastInboxNudge(msg.chatJid);
  const displayName = msg.senderName || msg.chatJid.split('@')[0];

  // لا إشعارات/أتمتة لرسائلنا الصادرة
  if (msg.fromMe) return;

  // 0) التقاط ردّ رضا العملاء (CSAT-1): إن كانت الرسالة ضغطة زر/خيار من
  // نموذج تقييم معلّق تُسجَّل درجته وتُستكمل رسائل الشكر/الأسباب.
  // الفشل هنا (بما فيه غياب جداول المقترح) لا يعطّل أي مسار آخر أبداً.
  await tryCaptureCsatResponse(instance, msg).catch((e: any) =>
    console.warn('[csat capture] non-critical:', e?.message)
  );

  // 1) الإشعارات: للموظف المسند عند رسالة بعد انقطاع، أو للفريق عند أول غير مقروء لمحادثة غير مسندة
  if (stored.conversationId) {
    const gapCheck = await (await import('../../../../lib/pg')).q(
      `select cv.last_customer_message_at, now() - cv.last_customer_message_at as gap,
              coalesce(nullif(c.display_name, ''), nullif(cv.title, '')) as conv_name
       from hub.conversations cv
       left join hub.contacts c on c.id = cv.contact_id
       where cv.id = $1 limit 1`,
      [stored.conversationId]
    );
    const gapMin = gapCheck[0]?.gap ? Number(gapCheck[0].gap) / 60000 : 9999;
    const isNewConversation = !!gapCheck[0] && !gapCheck[0].last_customer_message_at;
    const meaningful = stored.firstUnread || isNewConversation || gapMin >= 5;
    // م8: اسم المحادثة من القاعدة (جهة الاتصال المسجلة) وإلا اسم المرسل وإلا الرقم
    const convName = gapCheck[0]?.conv_name;
    const displayName =
      convName && !/^[0-9+@ ]+$/.test(convName)
        ? convName
        : msg.senderName || msg.chatJid.split('@')[0];

    if (stored.assignedStaffId && meaningful) {
      await insertNotification({
        staffId: stored.assignedStaffId,
        kind: 'new_message',
        title: `💬 رسالة جديدة من ${displayName}`,
        body: msg.body ? msg.body.slice(0, 80) : `[${msg.mediaType}]`,
        link: `/inbox?chat=${encodeURIComponent(msg.chatJid)}`,
        chatJid: msg.chatJid,
        instanceName: instance,
      });
    } else if (!stored.assignedStaffId && stored.firstUnread && stored.lineId) {
      const staff = await getLineStaff(stored.lineId);
      for (const s of staff.slice(0, 10)) {
        await insertNotification({
          staffId: s.id,
          kind: 'new_message',
          title: `🔔 محادثة جديدة بانتظار الإسناد`,
          body: `${displayName} — ${msg.body ? msg.body.slice(0, 60) : `[${msg.mediaType}]`}`,
          link: `/inbox?chat=${encodeURIComponent(msg.chatJid)}`,
          chatJid: msg.chatJid,
          instanceName: instance,
        });
      }
    }
  }

  // 2) التوزيع التلقائي (للمحادثات غير المسندة)
  let assignedName: string | null = null;
  if (stored.conversationId && stored.lineId && !stored.assignedStaffId) {
    const assign = await tryAutoAssign({
      conversationId: stored.conversationId,
      lineId: stored.lineId,
      instanceName: instance,
      chatJid: msg.chatJid,
      contactName: displayName,
      isGroup: stored.isGroup,
    });
    assignedName = assign.staffName;
  }

  // 3) الرد الآلي خارج الدوام + n8n (يُنفذ للرسائل الواردة الحقيقية فقط)
  await handleAfterHours({
    lineId: stored.lineId,
    instanceName: instance,
    chatJid: msg.chatJid,
    contactName: displayName,
    isGroup: stored.isGroup,
    originalEvent: { ...originalEvent, assigned_to: assignedName },
  });

  console.log(
    `[Webhook] stored=${stored.stored} conv=${stored.conversationId?.slice(0, 8)} unread=${stored.unreadCount} assigned=${assignedName || stored.assignedStaffId || '-'}`
  );
}

export async function GET(req: Request) {
  const caller = await requirePermission(req, 'system.health');
  if (caller instanceof NextResponse) return caller;
  return NextResponse.json({ events: webhookEvents.slice(-50) });
}
