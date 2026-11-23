import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, requireStaff, writeAudit } from '../../../../lib/serverAuth';
import { loadWorkTimeSettings, saveWorkTimeSettings } from '../../../../lib/attendance/server';
import { validateWorkTimeInput } from '../../../../lib/attendance/settings';

export const dynamic = 'force-dynamic';

/**
 * إعدادات «زمن العمل» (ATT-1): المنطقة الافتراضية للنظام + عتبة إيقاف
 * الخمول. التخزين hub.app_settings بالمفتاح 'work_time' (0008) — بلا
 * SQL. القراءة لأي موظف (تستهلكها الواجهات)، والحفظ بصلاحية
 * settings.manage ويُكتب في التدقيق لأنه إعداد يمسّ أرقام الناس.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ data: await loadWorkTimeSettings() });
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.manage');
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const current = await loadWorkTimeSettings();
  const valid = validateWorkTimeInput({ ...current, ...body });
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    await saveWorkTimeSettings(valid.value);
  } catch (err: any) {
    console.error('[attendance settings POST]', err?.message);
    return NextResponse.json({ error: 'تعذر حفظ إعدادات زمن العمل' }, { status: 500 });
  }
  await writeAudit(auth.staffId, 'settings.work_time.update', 'settings', 'work_time', { ...valid.value });
  return NextResponse.json({ data: valid.value });
}
