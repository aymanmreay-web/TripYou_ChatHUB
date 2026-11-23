import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requireStaff, writeAudit } from '../../../../lib/serverAuth';
import { requireSuper } from '../../../../lib/trash/server';
import {
  GAMIFICATION_KEY,
  normalizeGamification,
  validateGamificationInput,
  type GamificationSettings,
} from '../../../../lib/settings/gamification';

export const dynamic = 'force-dynamic';

/**
 * إعدادات التحفيز (HUB-103، القسم 9ب): التخزين في hub.app_settings
 * (جدول موجود في 0008) بالمفتاح 'gamification'. عند غياب الصف/الجدول
 * تُعاد القيم الافتراضية (الكل معطّل) بأمان — لا أرقام مختلقة أبداً.
 */
async function loadGamification(): Promise<GamificationSettings> {
  try {
    const rows = await q<{ value: any }>(
      `select value from hub.app_settings where key = $1`,
      [GAMIFICATION_KEY]
    );
    return normalizeGamification(rows[0]?.value);
  } catch {
    return normalizeGamification(null);
  }
}

/** GET: أي موظف مسجّل — لتستهلكه واجهات «مساحتي» وغيرها */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ data: await loadGamification() });
}

/** POST: الحفظ للمدير الأعلى فقط */
export async function POST(req: NextRequest) {
  const auth = await requireSuper(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateGamificationInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
      [GAMIFICATION_KEY, JSON.stringify(valid.value)]
    );
  } catch (err: any) {
    console.error('[gamification POST]', err?.message);
    return NextResponse.json({ error: 'تعذر حفظ إعدادات التحفيز' }, { status: 500 });
  }
  await writeAudit(auth.staffId, 'settings.gamification.update', 'settings', GAMIFICATION_KEY, { ...valid.value });
  return NextResponse.json({ data: valid.value });
}
