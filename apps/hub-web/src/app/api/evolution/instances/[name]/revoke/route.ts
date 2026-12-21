import { NextResponse } from 'next/server';

import { requirePermission, writeAudit } from '../../../../../../lib/serverAuth';
import { denyLine } from '../../../../../../lib/access';
export const dynamic = 'force-dynamic';

const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || '';

/**
 * حذف للجميع — سحب واتساب حقيقي عند المستلمين.
 *
 * إصلاح 2026-12-01 (عيب «حذف الرسائل لا يعمل» + دلالات المالك 21:43):
 * المسار القديم POST /message/revoke غير موجود على خادم Evolution
 * المنشور (v2.3.7) — يعيد 404 (مُتحقق حياً)، فكان كل حذف يفشل.
 * المسار الحقيقي: DELETE /chat/deleteMessageForEveryone.
 *
 * خط التنفيذ: رسائلنا تُسحب عبر الخط الذي أرسلها فعلياً — في الخيط
 * المدمج للمجموعات تجلس رسائل خطّينا معاً، والنسخة المخزّنة قد تحمل
 * خط الاستقبال لا خط الإرسال. الحسم خادمياً: سطر الرسالة في
 * hub.messages (اتجاهه ومرسله) + مطابقة رقم المرسل مع أرقام خطوطنا؛
 * عند التعذّر يبقى خط الطلب كما أرسله العميل (msg.line_id).
 */
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.revoke');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'send'); if (d) return d; }
  try {
    const requestedInstance: string = params.name;
    const body = await req.json();
    const { key } = body;
    if (!key?.id || !key?.remoteJid) {
      return NextResponse.json({ error: 'key(remoteJid,id) required' }, { status: 400 });
    }

    // حسم خط الإرسال الأصلي من سجل الرسالة المخزّن (لرسائلنا فقط)
    let instanceName = requestedInstance;
    if (key.fromMe) {
      try {
        const { q } = await import('../../../../../../lib/pg');
        const rows = await q<{ direction: string; sender_jid: string | null; instance_name: string | null }>(
          `select m.direction, m.sender_jid, l.instance_name
             from hub.messages m
             left join hub.lines l on l.id = m.line_id
            where m.chat_jid = $1 and m.wa_message_id = $2
            limit 1`,
          [String(key.remoteJid), String(key.id)]
        );
        const row = rows[0];
        if (row) {
          let resolved: string | null = null;
          const senderDigits = String(row.sender_jid || '').split('@')[0].replace(/\D/g, '');
          if (senderDigits) {
            const lines = await q<{ instance_name: string; phone_e164: string | null }>(
              `select instance_name, phone_e164 from hub.lines`
            );
            const byPhone = lines.find(
              (l) => String(l.phone_e164 || '').replace(/\D/g, '') === senderDigits
            );
            if (byPhone) resolved = byPhone.instance_name;
          }
          if (!resolved && row.direction === 'out' && row.instance_name) {
            resolved = row.instance_name;
          }
          if (resolved && resolved !== requestedInstance) {
            const d2 = await denyLine(auth, resolved, 'send');
            if (!d2) instanceName = resolved;
          }
        }
      } catch { /* تعذّر الحسم لا يعطّل الحذف — يبقى خط الطلب */ }
    }

    const payload: Record<string, any> = {
      id: key.id,
      remoteJid: key.remoteJid,
      fromMe: !!key.fromMe,
      ...(key.participant ? { participant: key.participant } : {}),
    };
    const res = await fetch(`${EVOLUTION_URL}/chat/deleteMessageForEveryone/${encodeURIComponent(instanceName)}`, {
      method: 'DELETE',
      headers: { apikey: EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return NextResponse.json({ error: `Evolution ${res.status}`, detail: detail.slice(0, 200) }, { status: res.status });
    }
    // تحديث أثر الحذف للجميع في قاعدة البيانات (تبقى فقاعة «حُذفت هذه الرسالة» ولا يختفي السجل)
    try {
      const { q } = await import('../../../../../../lib/pg');
      await q(
        `update hub.messages set is_revoked = true, revoked_at = now(), body = '' where chat_jid = $1 and wa_message_id = $2`,
        [key.remoteJid, key.id]
      );
    } catch { /* غير حرج */ }
    // R-0: تدقيق حذف رسالة للجميع — بخط التنفيذ الفعلي
    await writeAudit(auth.staffId, 'messages.revoke', 'message', key.id, { chat_jid: key.remoteJid, instance: instanceName, from_me: !!key.fromMe });
    return NextResponse.json({ success: true, instance: instanceName });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
