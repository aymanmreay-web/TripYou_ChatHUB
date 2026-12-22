import { NextResponse } from 'next/server';

import { requirePermission } from '../../../../../../lib/serverAuth';
import { denyLine } from '../../../../../../lib/access';
import { withheldJidsSafe } from '../../../../../../lib/inbox/locks';
import { classifyChat } from '../../../../../../lib/inbox/chatKind';
const EVOLUTION_URL = process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io';
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || 'bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db';

export async function GET(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  { const d = await denyLine(auth, params.name, 'read'); if (d) return d; }
  try {
    const { name } = params;
    const res = await fetch(`${EVOLUTION_URL}/chat/findChats/${name}`, {
      method: 'POST',
      headers: { 'apikey': EVOLUTION_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
      cache: 'no-store',
    });
    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json({ error: `Evolution API error: ${res.status}`, detail: text }, { status: res.status });
    }
    const data = await res.json();
    // LOCK-DB (Q-029): معاينة المحادثات التي قفلها المستدعي ولم يفكّها
    // تُنزع من الحمولة نفسها (لا نص آخر رسالة يغادر الخادم) وتُعلَّم
    // locked لترسم الواجهة «محادثة مقفلة» بدل المعاينة.
    if (Array.isArray(data)) {
      for (const chat of data) chat.chat_kind = classifyChat(chat);
      const withheld = await withheldJidsSafe(auth.staffId, name);
      if (withheld.size > 0) {
        for (const chat of data) {
          const jid = chat?.remoteJid || chat?.id || '';
          if (jid && withheld.has(jid)) {
            delete chat.lastMessage;
            chat.locked = true;
          }
        }
      }
    }
    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
