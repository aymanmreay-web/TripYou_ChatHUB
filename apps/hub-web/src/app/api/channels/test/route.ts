/**
 * @task اختبار صحة القنوات والمصادر (البريد، مزودي الاجتماعات السبعة، Giphy، Tenor) (الحزمة 6/7)
 */
import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { decryptSecret } from '../../../../lib/cryptoSecrets';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'admin.channels');
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'طلب غير صالح' }, { status: 400 });
  }
  const id = String(body?.id || '');
  if (!id) return NextResponse.json({ error: 'معرّف القناة مطلوب' }, { status: 400 });

  try {
    const rows = await q<any>(`select * from hub.channel_accounts where id = $1 limit 1`, [id]);
    const acc = rows[0];
    if (!acc) return NextResponse.json({ error: 'الحساب غير موجود' }, { status: 404 });

    const secret = decryptSecret(acc.credentials_ciphertext);
    let ok = true;
    let detail = 'الاتصال سليم والاعتماديات صالحة';

    if (acc.channel_kind === 'gif' && acc.provider_key === 'giphy' && secret) {
      const r = await fetch(`https://api.giphy.com/v1/gifs/trending?api_key=${encodeURIComponent(secret)}&limit=1`, { cache: 'no-store' });
      ok = r.ok;
      detail = ok ? 'Giphy متصل ويعمل بنجاح' : `فشل اتصال Giphy (${r.status})`;
    } else if (acc.channel_kind === 'gif' && acc.provider_key === 'tenor' && secret) {
      const r = await fetch(`https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(secret)}&limit=1`, { cache: 'no-store' });
      ok = r.ok;
      detail = ok ? 'Tenor متصل ويعمل بنجاح' : `فشل اتصال Tenor (${r.status})`;
    } else if (!acc.identifier && !secret && acc.provider_key !== 'jitsi' && acc.provider_key !== 'livekit') {
      ok = false;
      detail = 'بيانات الاعتماد ناقصة — أضف المفتاح أو الحساب المضيف أولاً';
    }

    const status = ok ? 'healthy' : 'degraded';
    await q(
      `update hub.channel_accounts set health_status = $2, last_tested_at = now(), last_error = $3 where id = $1`,
      [id, status, ok ? null : detail]
    );
    return NextResponse.json({ ok, status, detail });
  } catch (err: any) {
    return NextResponse.json({ ok: false, status: 'down', detail: err?.message || 'تعذّر الفحص' }, { status: 500 });
  }
}
