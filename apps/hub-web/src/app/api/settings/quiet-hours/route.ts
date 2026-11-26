import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requireStaff, writeAudit, type Caller } from '../../../../lib/serverAuth';
import { loadQuietHours, saveQuietHours } from '../../../../lib/campaigns/server';
import { validateQuietHoursInput } from '../../../../lib/campaigns/protection';
export const dynamic = 'force-dynamic';

/**
 * سياسة ساعات الهدوء الموحّدة (قرار المالك 2026-11-26): قسم «ساعات الهدوء»
 * في الإعدادات للمدير الأعلى فقط — القراءة والحفظ هنا مرفوضان خادمياً لأي
 * دور آخر (403)، لا اعتماد على إخفاء الواجهة. التخزين داخل إعدادات الحماية
 * نفسها (hub.app_settings بالمفتاح 'campaign_protection'، حقل quiet_hours)
 * فيقرأها محرك الحملات عبر loadProtection كما هي اليوم، والافتراضي عند
 * غياب أي قيمة مخزّنة هو 22:00–08:00 Asia/Damascus. كل حفظ يُدقَّق.
 */
const SUPER_ONLY = () =>
  NextResponse.json({ error: 'قسم «ساعات الهدوء» للمدير الأعلى فقط' }, { status: 403 });

async function requireSuper(req: NextRequest): Promise<Caller | NextResponse> {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  return auth.isSuper ? auth : SUPER_ONLY();
}

export async function GET(req: NextRequest) {
  const caller = await requireSuper(req);
  if (caller instanceof NextResponse) return caller;
  return NextResponse.json({ data: await loadQuietHours(q) });
}

export async function POST(req: NextRequest) {
  const caller = await requireSuper(req);
  if (caller instanceof NextResponse) return caller;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateQuietHoursInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const saved = await saveQuietHours(q, valid.value);
    await writeAudit(caller.staffId, 'settings.quiet_hours.update', 'settings', 'quiet_hours', {
      enabled: saved.quiet_hours.enabled,
      from_hour: saved.quiet_hours.from_hour,
      to_hour: saved.quiet_hours.to_hour,
      timezone: saved.quiet_hours.timezone,
    });
    return NextResponse.json({ data: saved.quiet_hours });
  } catch (err: any) {
    console.error('[quiet-hours POST]', err?.message);
    return NextResponse.json({ error: 'تعذر حفظ ساعات الهدوء' }, { status: 500 });
  }
}
