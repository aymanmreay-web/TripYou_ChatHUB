import { NextResponse } from 'next/server';

import { requirePermission, writeAudit } from '../../../../../../lib/serverAuth';
import { denyLine } from '../../../../../../lib/access';
export const dynamic = 'force-dynamic';

const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || 'bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db';

/** م8: حذف للجميع — إرسال رسالة النظام عبر Evolution message/revoke */
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.revoke');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'send'); if (d) return d; }
  try {
    const instanceName: string = params.name;
    const body = await req.json();
    const { key } = body;
    if (!key?.id || !key?.remoteJid) {
      return NextResponse.json({ error: 'key(remoteJid,id) required' }, { status: 400 });
    }
    const payload: Record<string, any> = {
      key: { remoteJid: key.remoteJid, fromMe: !!key.fromMe, id: key.id, ...(key.participant ? { participant: key.participant } : {}) },
    };
    // حذف رسائل الآخرين يتطلب fromMe=false عبر type=chat — Evolution يقبل الحذف من المجموعة
    const res = await fetch(`${EVOLUTION_URL}/message/revoke/${encodeURIComponent(instanceName)}`, {
      method: 'POST',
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
    // R-0: تدقيق حذف رسالة للجميع
    await writeAudit(auth.staffId, 'messages.revoke', 'message', key.id, { chat_jid: key.remoteJid, instance: instanceName, from_me: !!key.fromMe });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
