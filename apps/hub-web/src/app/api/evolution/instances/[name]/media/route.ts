import { NextResponse } from 'next/server';

import { requirePermission } from '../../../../../../lib/serverAuth';
import { denyLine } from '../../../../../../lib/access';
import { MSG_LOCKED_SEND, withheldByJidSafe } from '../../../../../../lib/inbox/locks';
import { crossLineSendDeny } from '../../../../../../lib/inbox/crossLineGuardServer';
const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || 'bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db';

// POST: Send media (image, document, audio, video) via Evolution API
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.send_media');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'send'); if (d) return d; }
  try {
    const { name } = params;
    const body = await req.json();
    const { to, mediaType, mimeType, media, caption, fileName, signature, staff_id } = body;

    if (!to || !media) {
      return NextResponse.json({ error: 'to and media are required' }, { status: 400 });
    }

    // LOCK-DB (Q-029): إرسال وسائط إلى محادثة قفلها المرسل ولم يفكّها —
    // رفض في طبقة الـAPI قبل أي إرسال (كمسار النص).
    if (await withheldByJidSafe(auth.staffId, String(to), name)) {
      return NextResponse.json({ error: MSG_LOCKED_SEND }, { status: 423 });
    }

    // حارس الرد عبر الخطوط (أمر المالك 2026-12-01 21:14) — كمسار النص تماماً.
    { const d = await crossLineSendDeny(auth, body, name, String(to)); if (d) return d; }

    const cleanNumber = String(to).trim();

    // إزالة بادئة data:...;base64, إذا كانت موجودة لأن Evolution API يتطلب Base64 خاماً فقط
    let cleanMedia = media;
    if (typeof cleanMedia === 'string' && cleanMedia.includes(';base64,')) {
      cleanMedia = cleanMedia.split(';base64,')[1];
    }

    // إذا كان المرفق تسجيلاً صوتياً (Voice Note): أرسله عبر sendWhatsAppAudio كبصمة صوتية رسمية
    if (mediaType === 'audio') {
      try {
        const audioRes = await fetch(`${EVOLUTION_URL}/message/sendWhatsAppAudio/${name}`, {
          method: 'POST',
          headers: {
            apikey: EVOLUTION_API_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            number: cleanNumber,
            audio: cleanMedia,
            delay: 1000,
          }),
        });

        if (audioRes.ok) {
          const audioData = await audioRes.json();
          // حفظ التوقيع مع الرسالة الصوتية — يظهر في الفقاعة حتى بعد إعادة تحميل المحادثة
          const waId = audioData?.key?.id;
          if (waId) {
            try {
              const { storeOutboundStaffMessage } = await import('../../../../../../lib/webhookHandlers/storeMessage');
              await storeOutboundStaffMessage({
                instance: name,
                chatJid: cleanNumber,
                waMessageId: waId,
                staffId: staff_id || null,
                body: '',
                mediaType: 'audio',
                signature: signature || null,
              });
            } catch (e: any) {
              console.warn('[media store] non-critical:', e?.message);
            }
          }
          return NextResponse.json(audioData);
        }
      } catch (err: any) {
        console.warn('[sendWhatsAppAudio] failed, falling back to sendMedia:', err?.message);
      }
    }

    // إرسال عبر sendMedia العام (صور، مقاطع فيديو، مستندات)
    // ✅ Evolution API v2.3.7 يستخدم mediatype (lowercase)
    const payload = {
      number: cleanNumber,
      mediatype: mediaType || 'document',
      mimetype: mimeType || 'application/octet-stream',
      caption: caption || '',
      media: cleanMedia,
      fileName: fileName || (mediaType === 'image' ? 'image.jpg' : 'file'),
    };

    const res = await fetch(`${EVOLUTION_URL}/message/sendMedia/${name}`, {
      method: 'POST',
      headers: {
        apikey: EVOLUTION_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errDetail = await res.text();
      return NextResponse.json(
        { error: `Evolution sendMedia error: ${res.status}`, detail: errDetail },
        { status: res.status }
      );
    }

    const data = await res.json();

    // حفظ التوقيع مع الرسالة الوسائطية (صور/ملفات/فيديو) — يظهر في الفقاعة بعد إعادة التحميل
    const waId = data?.key?.id;
    if (waId) {
      try {
        const { storeOutboundStaffMessage } = await import('../../../../../../lib/webhookHandlers/storeMessage');
        await storeOutboundStaffMessage({
          instance: name,
          chatJid: cleanNumber,
          waMessageId: waId,
          staffId: staff_id || null,
          body: caption || '',
          mediaType: mediaType || 'document',
          signature: signature || null,
        });
      } catch (e: any) {
        console.warn('[media store] non-critical:', e?.message);
      }
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
