import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requireStaff, requirePermission, writeAudit } from '../../../../lib/serverAuth';
import {
  INBOX_APPEARANCE_KEY,
  normalizeInboxAppearance,
  validateInboxAppearanceInput,
  type InboxAppearanceSettings,
} from '../../../../lib/settings/inboxAppearance';

export const dynamic = 'force-dynamic';

/**
 * تخصيصات شاشة المحادثات (WP-IA-1): التخزين في hub.app_settings بالمفتاح
 * 'inbox_appearance' — نفس نمط إعدادات التحفيز. عند غياب الصف/الجدول
 * تُعاد الافتراضيات (رموز الخطة §3-ج) بأمان.
 */
async function loadInboxAppearance(): Promise<InboxAppearanceSettings> {
  try {
    const rows = await q<{ value: any }>(
      `select value from hub.app_settings where key = $1`,
      [INBOX_APPEARANCE_KEY]
    );
    return normalizeInboxAppearance(rows[0]?.value);
  } catch {
    return normalizeInboxAppearance(null);
  }
}

/** GET: أي موظف مسجّل — ليستهلكه محمّل المظهر عند بدء التطبيق */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ data: await loadInboxAppearance() });
}

/** POST: الحفظ لحاملي صلاحية إدارة الإعدادات (قاعدة قسم المظهر نفسها) */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.manage');
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateInboxAppearanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
      [INBOX_APPEARANCE_KEY, JSON.stringify(valid.value)]
    );
  } catch (err: any) {
    console.error('[inbox-appearance POST]', err?.message);
    return NextResponse.json({ error: 'تعذر حفظ تخصيصات شاشة المحادثات' }, { status: 500 });
  }
  await writeAudit(auth.staffId, 'settings.inbox_appearance.update', 'settings', INBOX_APPEARANCE_KEY, { ...valid.value });
  return NextResponse.json({ data: valid.value });
}
