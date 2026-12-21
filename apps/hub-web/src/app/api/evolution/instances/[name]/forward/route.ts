import { NextResponse } from 'next/server';

import { requirePermission } from '../../../../../../lib/serverAuth';
import { denyLine } from '../../../../../../lib/access';
import { MSG_LOCKED_FORWARD, withheldByJidSafe } from '../../../../../../lib/inbox/locks';
import { planForwardContent } from '../../../../../../lib/inbox/forwardPlan';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || '';

/**
 * تحويل رسالة (إعادة إرسال من خط المصدر نفسه).
 *
 * إصلاح 2026-12-01 (عيب «إعادة التوجيه لا تعمل»): خادم Evolution المنشور
 * (v2.3.7) لا يملك أي مسار تحويل أصلاً — POST /message/forward يعيد 404
 * (مُتحقق حياً)، فكانت كل محاولة تحويل تفشل بصمت. التنفيذ الآن إعادة
 * إرسال خادمية على خط المصدر: جلب سجل الرسالة الأصلي من Evolution
 * (findMessages)، تصنيفه (planForwardContent)، ثم إرساله للهدف بالأدوات
 * القائمة المُثبتة (sendText / sendMedia / sendWhatsAppAudio)، وتخزين
 * النسخة الصادرة كأي إرسال موظفين. النص يُعاد كما هو حرفياً.
 *
 * POST /api/evolution/instances/[name]/forward
 * body: { to: <target chat jid>, key: { remoteJid, fromMe, id, participant? },
 *         staff_id? }
 * ⚠️ التنفيذ على خط المصدر نفسه (النسخة الأصلية في ذاكرته) — الاسم في المسار.
 */
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.forward');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'send'); if (d) return d; }
  try {
    const instanceName: string = params.name;
    const body = await req.json();
    const { to, key, staff_id } = body;

    if (!to || !key?.id || !key?.remoteJid) {
      return NextResponse.json({ error: 'to and key(remoteJid,id) required' }, { status: 400 });
    }

    // LOCK-DB (Q-029): التحويل إخراج محتوى — محادثة مصدر قفلها المستدعي
    // ولم يفكّها تُرفض قبل أي تحويل.
    if (await withheldByJidSafe(auth.staffId, String(key.remoteJid), instanceName)) {
      return NextResponse.json({ error: MSG_LOCKED_FORWARD }, { status: 423 });
    }

    const evoHeaders = { apikey: EVOLUTION_API_KEY, 'Content-Type': 'application/json' };

    // 1) جلب سجل الرسالة الأصلي من ذاكرة الخط
    const findRes = await fetch(`${EVOLUTION_URL}/chat/findMessages/${encodeURIComponent(instanceName)}`, {
      method: 'POST',
      headers: evoHeaders,
      body: JSON.stringify({ where: { key: { id: String(key.id), remoteJid: String(key.remoteJid) } }, limit: 1 }),
      cache: 'no-store',
    });
    if (!findRes.ok) {
      const detail = await findRes.text().catch(() => '');
      return NextResponse.json(
        { error: `Evolution findMessages error: ${findRes.status}`, detail: detail.slice(0, 300) },
        { status: 502 }
      );
    }
    const found: any = await findRes.json().catch(() => ({}));
    const records: any[] = found?.messages?.records || found?.records || [];
    const record = records.find((r) => r?.key?.id === String(key.id)) || records[0];
    if (!record?.message) {
      return NextResponse.json({ error: 'original message not found on source line' }, { status: 404 });
    }

    const plan = planForwardContent(record);

    // 2) الإرسال حسب النوع + التخزين المحلي الموحّد
    const storeCopy = async (waId: string | undefined, storedBody: string, mediaType: string) => {
      if (!waId) return;
      try {
        const { storeOutboundStaffMessage } = await import('../../../../../../lib/webhookHandlers/storeMessage');
        await storeOutboundStaffMessage({
          instance: instanceName,
          chatJid: String(to),
          waMessageId: waId,
          staffId: staff_id || auth.staffId || null,
          body: storedBody,
          mediaType,
          signature: null,
        });
      } catch (e: any) {
        console.warn('[forward store] non-critical:', e?.message);
      }
    };

    if (plan.kind === 'text') {
      const res = await fetch(`${EVOLUTION_URL}/message/sendText/${encodeURIComponent(instanceName)}`, {
        method: 'POST',
        headers: evoHeaders,
        body: JSON.stringify({ number: String(to), text: plan.text }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        return NextResponse.json(
          { error: `Evolution sendText error: ${res.status}`, detail: detail.slice(0, 300) },
          { status: res.status }
        );
      }
      const data = await res.json().catch(() => ({}));
      await storeCopy(data?.key?.id, plan.text || '', 'text');
      return NextResponse.json({ success: true, data });
    }

    if (plan.kind === 'media' || plan.kind === 'audio' || plan.kind === 'sticker') {
      // جلب بايتات الوسيط الأصلي من Evolution (نفس عقد مسار الوسائط القائم)
      const b64Res = await fetch(`${EVOLUTION_URL}/chat/getBase64FromMediaMessage/${encodeURIComponent(instanceName)}`, {
        method: 'POST',
        headers: evoHeaders,
        body: JSON.stringify({ message: { key: { id: String(key.id) } }, convertToMp4: false }),
        cache: 'no-store',
      });
      if (!b64Res.ok) {
        const detail = await b64Res.text().catch(() => '');
        return NextResponse.json(
          { error: `Evolution media fetch error: ${b64Res.status}`, detail: detail.slice(0, 300) },
          { status: 502 }
        );
      }
      const b64Data: any = await b64Res.json().catch(() => ({}));
      const base64: string = b64Data?.base64 || '';
      if (!base64) {
        return NextResponse.json({ error: 'media bytes unavailable for forward' }, { status: 502 });
      }
      const mimetype: string = b64Data?.mimetype || (plan.kind === 'media' ? plan.mimetype : '') || 'application/octet-stream';

      if (plan.kind === 'audio') {
        const res = await fetch(`${EVOLUTION_URL}/message/sendWhatsAppAudio/${encodeURIComponent(instanceName)}`, {
          method: 'POST',
          headers: evoHeaders,
          body: JSON.stringify({ number: String(to), audio: base64, delay: 1000 }),
        });
        if (!res.ok) {
          const detail = await res.text().catch(() => '');
          return NextResponse.json(
            { error: `Evolution sendWhatsAppAudio error: ${res.status}`, detail: detail.slice(0, 300) },
            { status: res.status }
          );
        }
        const data = await res.json().catch(() => ({}));
        await storeCopy(data?.key?.id, '', 'audio');
        return NextResponse.json({ success: true, data });
      }

      const mediaType = plan.kind === 'sticker' ? 'image' : plan.mediaType || 'document';
      const res = await fetch(`${EVOLUTION_URL}/message/sendMedia/${encodeURIComponent(instanceName)}`, {
        method: 'POST',
        headers: evoHeaders,
        body: JSON.stringify({
          number: String(to),
          mediatype: mediaType,
          mimetype,
          caption: plan.kind === 'media' ? plan.caption || '' : '',
          media: base64,
          fileName: (plan.kind === 'media' ? plan.fileName : '') || (mediaType === 'image' ? 'image.jpg' : 'file'),
        }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        return NextResponse.json(
          { error: `Evolution sendMedia error: ${res.status}`, detail: detail.slice(0, 300) },
          { status: res.status }
        );
      }
      const data = await res.json().catch(() => ({}));
      await storeCopy(data?.key?.id, plan.kind === 'media' ? plan.caption || '' : '', plan.kind === 'sticker' ? 'sticker' : mediaType);
      return NextResponse.json({ success: true, data });
    }

    return NextResponse.json(
      { error: 'هذا النوع من الرسائل لا يمكن تحويله', code: 'forward_unsupported' },
      { status: 422 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
