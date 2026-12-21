import { NextResponse } from 'next/server';

import { requirePermission, writeAudit } from '../../../../../../lib/serverAuth';
import { denyLine } from '../../../../../../lib/access';
import { pickOriginInstance } from '../../../../../../lib/inbox/originLine';
export const dynamic = 'force-dynamic';

const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || '';

/**
 * تعديل رسالة (مطابقة واتساب — بند 10).
 *
 * الدعم مُتحقق حياً على Evolution المنشور (2.3.7): المسار
 * POST /chat/updateMessage موجود ويحرّر نص الرسائل النصية وتعليقات
 * الصور/الفيديو (formatUpdateMessage في بناء الخادم)، بشرط وجود
 * الرسالة في مخزن Evolution نفسه — ورسائلنا المرسلة عبره مخزّنة.
 * خط التنفيذ هو خط الإرسال الأصلي (حسم خادمي كمسار السحب)، والنص
 * الجديد يُحفَظ محلياً مع علم التعديل ووقته.
 */
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'send'); if (d) return d; }
  try {
    const requestedInstance: string = params.name;
    const body = await req.json();
    const { key, text } = body;
    if (!key?.id || !key?.remoteJid) {
      return NextResponse.json({ error: 'key(remoteJid,id) required' }, { status: 400 });
    }
    const newText = String(text ?? '').trim();
    if (!newText) {
      return NextResponse.json({ error: 'النص الجديد فارغ' }, { status: 400 });
    }

    // الرسالة يجب أن تكون صادرة منا (التعديل لرسائلنا فقط)
    const { q } = await import('../../../../../../lib/pg');
    const rows = await q<{ direction: string; sender_jid: string | null; instance_name: string | null; media_type: string | null }>(
      `select m.direction, m.sender_jid, m.media_type, l.instance_name
         from hub.messages m
         left join hub.lines l on l.id = m.line_id
        where m.chat_jid = $1 and m.wa_message_id = $2
        limit 1`,
      [String(key.remoteJid), String(key.id)]
    );
    const row = rows[0];
    if (!row) {
      return NextResponse.json({ error: 'الرسالة غير موجودة في السجل' }, { status: 404 });
    }
    if (row.direction !== 'out') {
      return NextResponse.json({ error: 'لا يمكن تعديل رسائل العملاء' }, { status: 403 });
    }
    const mediaType = row.media_type || 'text';
    if (!['text', 'image', 'video'].includes(mediaType)) {
      return NextResponse.json(
        { error: 'التعديل مدعوم للنصوص وتعليقات الصور والفيديو فقط' },
        { status: 400 }
      );
    }

    let instanceName = requestedInstance;
    try {
      const lines = await q<{ instance_name: string; phone_e164: string | null }>(
        `select instance_name, phone_e164 from hub.lines`
      );
      const resolved = pickOriginInstance(row, lines, requestedInstance);
      if (resolved !== requestedInstance) {
        const d2 = await denyLine(auth, resolved, 'send');
        if (!d2) instanceName = resolved;
      }
    } catch { /* تعذّر الحسم لا يعطّل التعديل — يبقى خط الطلب */ }

    const res = await fetch(`${EVOLUTION_URL}/chat/updateMessage/${encodeURIComponent(instanceName)}`, {
      method: 'POST',
      headers: { apikey: EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        number: String(key.remoteJid),
        key: { remoteJid: String(key.remoteJid), fromMe: true, id: String(key.id) },
        text: newText,
      }),
      cache: 'no-store',
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      let friendly = `Evolution ${res.status}`;
      if (/not compatible/i.test(detail)) {
        friendly = 'هذه الرسالة غير قابلة للتعديل (قديمة أو غير محفوظة لدى خادم واتساب)';
      } else if (/not found/i.test(detail)) {
        friendly = 'لم يجد خادم واتساب الرسالة الأصلية — التعديل غير ممكن';
      }
      return NextResponse.json({ error: friendly, detail: detail.slice(0, 200) }, { status: res.status });
    }

    await q(
      `update hub.messages set body = $3, is_edited = true, edited_at = now()
        where chat_jid = $1 and wa_message_id = $2`,
      [String(key.remoteJid), String(key.id), newText]
    );
    await writeAudit(auth.staffId, 'messages.edit', 'message', key.id, {
      chat_jid: key.remoteJid, instance: instanceName,
    });
    return NextResponse.json({ success: true, instance: instanceName });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
