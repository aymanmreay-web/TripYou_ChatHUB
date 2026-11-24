import { NextResponse } from 'next/server';
import { can, getCaller, writeAudit } from '../../../../lib/serverAuth';
import { loadReportsSettings, saveReportsSettings } from '../../../../lib/reports/settingsServer';
import { validateReportsSettingsInput } from '../../../../lib/reports/settings';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * إعدادات التقارير (hub.app_settings 'reports'): حالياً هدف أول الرد
 * الافتراضي العام. القراءة لأي حامل صلاحية تقارير، والكتابة لـ
 * reports.view_all (قرار المنسق: الهدف الافتراضي 5 دقائق قابل للتحرير).
 */
export async function GET(req: Request) {
  const caller = await getCaller(req);
  if (!caller) return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً' }, { status: 401 });
  if (!can(caller, 'reports.view_own') && !can(caller, 'reports.view_team') && !can(caller, 'reports.view_all')) {
    return NextResponse.json({ error: 'لا تملك صلاحية تقارير' }, { status: 403 });
  }
  const settings = await loadReportsSettings();
  return NextResponse.json({ data: { ...settings, editable: can(caller, 'reports.view_all') } });
}

export async function PUT(req: Request) {
  const caller = await getCaller(req);
  if (!caller) return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً' }, { status: 401 });
  if (!can(caller, 'reports.view_all')) {
    return NextResponse.json({ error: 'تعديل إعدادات التقارير يتطلب reports.view_all' }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const validated = validateReportsSettingsInput(body);
  if (!validated.ok) return NextResponse.json({ error: validated.error }, { status: 400 });
  const current = await loadReportsSettings();
  const next = { ...current, ...validated.value };
  await saveReportsSettings(next);
  await writeAudit(caller.staffId, 'reports.settings_update', 'app_settings', 'reports', {
    first_response_target_sec: next.first_response_target_sec,
  }).catch(() => undefined);
  return NextResponse.json({ data: { ...next, editable: true } });
}
