import { NextResponse } from 'next/server';

import { requirePermission } from '../../../../../../lib/serverAuth';
import { denyLine } from '../../../../../../lib/access';
export const dynamic = 'force-dynamic';

const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY: string = process.env['EVOLUTION_API_KEY'] || 'bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db';

/**
 * WP6 (G19): إرسال تفاعل على رسالة عبر Evolution message/sendReaction.
 * body: { key: { remoteJid, fromMe, id, participant? }, reaction: '❤️' }
 * سلسلة فارغة في reaction = إزالة تفاعلنا (سلوك واتساب نفسه).
 * يجب التنفيذ على خط يملك المحادثة — الاسم في المسار، مع denyLine كالبقية.
 */
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.reply');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'send'); if (d) return d; }
  try {
    const body = await req.json();
    const { key, reaction } = body || {};
    if (!key?.id || !key?.remoteJid || typeof reaction !== 'string') {
      return NextResponse.json({ error: 'key(remoteJid,id) and reaction required' }, { status: 400 });
    }
    const payload = {
      key: {
        remoteJid: key.remoteJid,
        fromMe: !!key.fromMe,
        id: key.id,
        ...(key.participant ? { participant: key.participant } : {}),
      },
      reaction,
    };
    const res = await fetch(`${EVOLUTION_URL}/message/sendReaction/${encodeURIComponent(params.name)}`, {
      method: 'POST',
      headers: { apikey: EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      cache: 'no-store',
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return NextResponse.json({ error: `Evolution ${res.status}`, detail: detail.slice(0, 200) }, { status: res.status });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
