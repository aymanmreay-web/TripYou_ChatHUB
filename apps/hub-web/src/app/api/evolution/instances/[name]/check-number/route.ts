import { NextResponse } from 'next/server';

import { requirePermission } from '../../../../../../lib/serverAuth';
import { denyLine } from '../../../../../../lib/access';
import { evoFetch, EvolutionError } from '../../../../../../lib/evolution';
import { mapWhatsAppCheck, phoneToJid } from '../../../../../../lib/inbox/newChat';

export const dynamic = 'force-dynamic';

/**
 * WP9 (G29): فحص وجود رقم على واتساب عبر نسخة خطّ (خطوة الفحص في نافذة
 * المحادثة الجديدة). قراءة فقط: لا يُنشئ محادثة ولا يرسل شيئاً — الحكم
 * الملزم قبل الإنشاء يعيد مسار البدء فحصه خادمياً بنفسه.
 */
export async function POST(req: Request, { params }: { params: { name: string } }) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;
  const lineDeny = await denyLine(auth, params.name, 'read');
  if (lineDeny) return lineDeny;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const phone = phoneToJid(typeof body?.number === 'string' ? body.number : '');
  if (!phone.ok) return NextResponse.json({ error: phone.error }, { status: 400 });

  try {
    const data = await evoFetch(`/chat/whatsappNumbers/${encodeURIComponent(params.name)}`, {
      method: 'POST',
      body: { numbers: [phone.digits] },
    });
    const check = mapWhatsAppCheck(data, phone.digits);
    if (check.state === 'unknown') {
      return NextResponse.json(
        { error: 'تعذّر فحص الرقم على واتساب الآن — حاول مرة أخرى' },
        { status: 502 }
      );
    }
    return NextResponse.json({
      exists: check.state === 'exists',
      jid: check.state === 'exists' ? check.jid : null,
      number: phone.digits,
    });
  } catch (err: any) {
    if (err instanceof EvolutionError) {
      return NextResponse.json(
        { error: 'تعذّر فحص الرقم على واتساب الآن — حاول مرة أخرى' },
        { status: 502 }
      );
    }
    console.error('[check-number POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر فحص الرقم' }, { status: 500 });
  }
}
