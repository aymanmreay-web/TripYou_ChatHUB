/**
 * @task إنشاء رابط اجتماع خارجي فوري من حساب مضيف مربوط لأحد المزوّدين السبعة (الحزمة 12)
 */
import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requireStaff, writeAudit } from '../../../../lib/serverAuth';
import { resolveTenantForStaff } from '../../../../lib/tenant';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  const tenant = await resolveTenantForStaff(auth.staffId);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بيانات غير صالحة' }, { status: 400 });
  }
  const providerKey = String(body?.provider_key || 'jitsi');
  const title = String(body?.title || 'اجتماع فوري').slice(0, 120);

  // المزودون ذاتيو الاستضافة أو المربوطون عبر حساب مضيف
  try {
    const params: any[] = [providerKey];
    let sql = `select id, display_name, identifier, is_enabled from hub.channel_accounts where channel_kind = 'meeting' and provider_key = $1 and is_enabled = true`;
    if (tenant.tenantId) {
      params.push(tenant.tenantId);
      sql += ` and (tenant_id is null or tenant_id = $2)`;
    }
    const rows = await q<any>(`${sql} order by sort_order asc limit 1`, params);
    const acc = rows[0];
    if (!acc && providerKey !== 'jitsi') {
      return NextResponse.json(
        {
          error: `لا يوجد حساب مضيف مربوط لمزوّد (${providerKey}) — أضفه أولاً من الإدارة > قنوات التواصل > مزوّدو الاجتماعات`,
          code: 'HOST_ACCOUNT_MISSING',
        },
        { status: 400 }
      );
    }

    const roomSlug = `tripyou-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let meetingUrl = `https://meet.jit.si/${roomSlug}`;
    if (providerKey === 'livekit') {
      const host = (process.env.NEXT_PUBLIC_LIVEKIT_URL || '').replace(/^wss?:\/\//, 'https://');
      meetingUrl = host ? `${host}/room/${roomSlug}` : `/module/meetings?room=${roomSlug}`;
    } else if (providerKey !== 'jitsi') {
      // مزود خارجي مربوط بحساب مضيف: يُسجل مرجعاً حقيقياً بانتظار توقيع OAuth الحي للمزوّد
      meetingUrl = `/module/meetings?provider=${encodeURIComponent(providerKey)}&room=${roomSlug}`;
    }

    await writeAudit(auth.staffId, 'meeting.instant_link', 'meeting', roomSlug, { provider_key: providerKey, title });
    return NextResponse.json({ url: meetingUrl, provider_key: providerKey, title, room: roomSlug });
  } catch {
    return NextResponse.json({ error: 'تعذّر إنشاء رابط الاجتماع' }, { status: 500 });
  }
}
