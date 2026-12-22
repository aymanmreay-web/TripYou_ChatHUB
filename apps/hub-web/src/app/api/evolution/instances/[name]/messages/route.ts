import { NextResponse } from 'next/server';

import { requirePermission } from '../../../../../../lib/serverAuth';
import { denyLine, denyConversation } from '../../../../../../lib/access';
import { MSG_LOCKED_SEND, withheldByJidSafe } from '../../../../../../lib/inbox/locks';
import { crossLineSendDeny } from '../../../../../../lib/inbox/crossLineGuardServer';
const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || 'bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db';

// GET: fetch messages for a chat
export async function GET(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'read'); if (d) return d; }
  const { searchParams } = new URL(req.url);
  const chatId = searchParams.get('chatId');
  const limit = searchParams.get('limit') || '50';
  
  if (!chatId) {
    return NextResponse.json({ error: 'chatId is required' }, { status: 400 });
  }

  // ASSIGN-FIX: قراءة محتوى محادثة بعينها تخضع لنموذج الرؤية الواحد —
  // محادثة زميل بلا منح لا تُقرأ رسائلها من هنا أيضاً (الإرسال لم يُلمس).
  { const d = await denyConversation(auth, chatId, params.name, 'read'); if (d) return d; }

  // LOCK-DB (Q-029): محادثة قفلها المستدعي نفسه ولم يفكّها بعد — يُحجب
  // محتواها خادمياً بعقد المحظور ولا يُقرَّب Evolution أصلاً. عقد الرد
  // آمن لكل مستهلك قائم (قائمة رسائل فارغة) وصريح للواجهات.
  if (await withheldByJidSafe(auth.staffId, chatId, params.name)) {
    return NextResponse.json({ locked: true, messages: { records: [] } });
  }

  try {
    const { name } = params;
    const res = await fetch(`${EVOLUTION_URL}/chat/findMessages/${name}`, {
      method: 'POST',
      headers: { 'apikey': EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ 
        where: { key: { remoteJid: chatId } },
        limit: parseInt(limit)
      }),
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json({ error: `Evolution API error: ${res.status}`, detail: text }, { status: res.status });
    }
    const data = await res.json();
    const { markDbRevokedRecords } = await import('../../../../../../lib/inbox/revokedHelper');
    await markDbRevokedRecords(chatId, data);
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// POST: send a message
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.reply');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'send'); if (d) return d; }
  try {
    const { name } = params;
    const body = await req.json();
    const { to, text, type = 'text', staff_id, signature, quoted_message_id } = body;

    if (!to || !text) {
      return NextResponse.json({ error: 'to and text are required' }, { status: 400 });
    }

    // ASSIGN-FIX/C1: فحص المحادثة عند طبقة الـAPI الحالية (لا داخل منطق
    // الإرسال): محادثة زميل بلا منح، ووضعا القراءة فقط والتعلم، تُرفض
    // هنا قبل أي إرسال. غير المسندة تمرّ — باب الاقتناص أدناه.
    { const d = await denyConversation(auth, to, name, 'send'); if (d) return d; }

    // LOCK-DB (Q-029): الإرسال إلى محادثة قفلها المرسل نفسه ولم يفكّها —
    // رفض في طبقة الـAPI قبل أي إرسال (منطق الإرسال نفسه لم يُمسّ).
    if (await withheldByJidSafe(auth.staffId, to, name)) {
      return NextResponse.json({ error: MSG_LOCKED_SEND }, { status: 423 });
    }

    // حارس الرد عبر الخطوط (أمر المالك 2026-12-01 21:14): الفردية لا
    // يُردّ عليها من غير خطّها بصمت — منع للموظف، وتنبيه صارم مؤكَّد
    // لحامل صلاحية inbox.cross_line_send، والمجموعات معفاة.
    { const d = await crossLineSendDeny(auth, body, name, String(to)); if (d) return d; }

    // P8: حارس الإرسال الخادمي — كان تجاوز الـAPI المباشر ممكناً لأن الفحص
    // كله كان في الواجهة. (1) ساعات الهدوء الموحّدة من سياسة الحماية
    // المخزّنة (loadQuietHours — افتراضيها الآمن عند أي غياب)، ولا يمرّ
    // الإرسال داخلها إلا بتجاوز صريح override_quiet بعد ورقة التأكيد.
    {
      const { q } = await import('../../../../../../lib/pg');
      const { loadQuietHours } = await import('../../../../../../lib/campaigns/server');
      const { quietHoursBlock, decideMembership, digitsOnly } = await import('../../../../../../lib/inbox/sendGuard');
      const policy = await loadQuietHours(q);
      if (quietHoursBlock(policy, new Date(), body.override_quiet === true)) {
        return NextResponse.json(
          { error: 'ساعات الهدوء الموحّدة نشطة — الإرسال متوقف حتى انتهائها، أو أكّد التجاوز من ورقة التأكيد في الواجهة', code: 'quiet_hours' },
          { status: 423 }
        );
      }
      // (2) عضوية المجموعة: خطّنا يجب أن يكون عضواً فعلياً في المجموعة
      // الهدف. تساهل LID الموثّق: تعذّر التحقق (سجل أعضاء غير متزامن أو
      // بلا أرقام) ⇒ سماح مسجّل؛ ثبوت عدم العضوية وحدها ⇒ رفض.
      if (to.endsWith('@g.us')) {
        try {
          const lineRows = await q<{ phone_e164: string | null }>(
            `select phone_e164 from hub.lines where instance_name = $1 limit 1`,
            [name]
          );
          const roster = await q<{ phone_number: string | null }>(
            `select phone_number from hub.whatsapp_group_members where group_jid = $1 and instance_name = $2`,
            [to, name]
          );
          const verdict = decideMembership({
            rosterRowCount: roster.length,
            linePhoneDigits: digitsOnly(lineRows[0]?.phone_e164) || null,
            memberPhoneDigits: roster.map((r) => digitsOnly(r.phone_number)).filter(Boolean),
          });
          if (verdict === 'not_member') {
            return NextResponse.json(
              { error: 'هذا الخط ليس عضواً في هذه المجموعة — لا يمكن الإرسال إليها منه', code: 'not_group_member' },
              { status: 403 }
            );
          }
          if (verdict === 'unknown') {
            console.warn(`[sendGuard] group membership unverifiable (allow): group=${to} instance=${name}`);
          }
        } catch (e: any) {
          // فشل فحص العضوية نفسه ⇒ سماح مسجّل (لا تعطيل للإرسال على فشل فحص)
          console.warn('[sendGuard] membership check failed (allow):', e?.message);
        }
      }
    }

    // ASSIGN-C2 (§12.4): المستجيب الأول — اقتناص ذرّي (CAS) لمحادثة
    // فردية غير مسندة تغطيها قاعدة/سياسة، قبل الإرسال؛ ردود الرقابة
    // (مشرف/مدير) لا تقتنص. خسارة السباق تعيد الفحص فتُرفض بالقواعد
    // العادية، وفشل الإرسال بعد فوز الاقتناص يحرّره.
    let claimOutcome: string | null = null;
    try {
      const { tryFirstResponderClaim } = await import('../../../../../../lib/autoOpen');
      const claim = await tryFirstResponderClaim(auth, to, name);
      claimOutcome = claim.outcome;
      if (claim.outcome === 'lost') {
        const d = await denyConversation(auth, to, name, 'send');
        if (d) return d;
      }
    } catch { /* فشل فحص الاقتناص لا يعطّل الإرسال العادي */ }

    // م8: الرد المقتبس — صياغة كائن الاقتباس الرسمي لـ Evolution API v2 وBaileys
    const payload: Record<string, any> = { number: to, text };
    if (quoted_message_id) {
      payload.quotedMessageId = quoted_message_id;
      payload.quoted = {
        key: {
          id: quoted_message_id,
          remoteJid: to,
          fromMe: Boolean(body.quoted_from_me),
          ...(body.quoted_participant ? { participant: body.quoted_participant } : {}),
        },
        message: {
          conversation: body.quoted_body || '',
        },
      };
    }

    // إشارات @ داخل المجموعات: «@رقم» في النص يُطابَق مع أعضاء
    // المجموعة المخزّنين ويُمرَّر mentioned لـ Evolution فيُعرض
    // كإشارة واتساب حقيقية (قائمة عضو المجموعة «إشارة @ في المؤلّف»).
    if (to.endsWith('@g.us') && typeof text === 'string' && text.includes('@')) {
      try {
        const digits = Array.from(new Set(Array.from(text.matchAll(/@(\d{7,15})/g)).map((m) => m[1])));
        if (digits.length > 0) {
          const { q } = await import('../../../../../../lib/pg');
          const members = await q<{ participant_jid: string }>(
            `select participant_jid from hub.whatsapp_group_members
              where group_jid = $1 and phone_number = any($2::text[])`,
            [to, digits]
          );
          if (members.length > 0) payload.mentioned = members.map((m) => m.participant_jid);
        }
      } catch { /* الإشارات تحسين — لا تُفشل الإرسال */ }
    }

    const res = await fetch(`${EVOLUTION_URL}/message/sendText/${name}`, {
      method: 'POST',
      headers: { 'apikey': EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const text2 = await res.text();
      // اقتناص فائز + إرسال فاشل = تحرير فوري، تعود المحادثة للتجمع
      if (claimOutcome === 'claimed') {
        try {
          const { releaseClaim } = await import('../../../../../../lib/autoOpen');
          await releaseClaim(auth, to, name);
        } catch { /* التحرير لا يعطّل إرجاع خطأ الإرسال */ }
      }
      return NextResponse.json({ error: `Evolution API error: ${res.status}`, detail: text2 }, { status: res.status });
    }
    const data = await res.json();

    // تخزين الرسالة الصادرة في القاعدة (للمؤشرات والتاريخ) — لا يعطل الإرسال أبداً
    const waId = data?.key?.id;
    if (waId) {
      const { storeOutboundStaffMessage } = await import('../../../../../../lib/webhookHandlers/storeMessage');
      await storeOutboundStaffMessage({
        instance: name,
        chatJid: to,
        waMessageId: waId,
        staffId: staff_id || null,
        body: text,
        mediaType: 'text',
        signature: signature || null,
      });
    }

    // P7: إشعار الإشارة @للزملاء — في المجموعات فقط، بعد نجاح الإرسال،
    // وبمعزل فشل كامل (أي خطأ هنا لا يمسّ نتيجة الإرسال أبداً).
    if (to.endsWith('@g.us') && text.includes('@')) {
      try {
        const { q } = await import('../../../../../../lib/pg');
        const { extractMentionedStaff } = await import('../../../../../../lib/inbox/mentions');
        const { notifyStaffIds } = await import('../../../../../../lib/webhookHandlers/notify');
        const staffRows = await q<{ id: string; full_name: string }>(
          `select id, full_name from hub.staff where status = 'active'`
        );
        const mentioned = extractMentionedStaff(text, staffRows, auth.staffId);
        if (mentioned.length > 0) {
          await notifyStaffIds(
            mentioned.map((s) => s.id),
            {
              kind: 'mention',
              title: `أشار إليك ${auth.fullName || 'زميل'} في محادثة مجموعة`,
              body: text.slice(0, 140),
              chatJid: to,
              instanceName: name,
            }
          );
        }
      } catch { /* الإشارات زينة على الإرسال — فشلها صامت بالتصميم */ }
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
