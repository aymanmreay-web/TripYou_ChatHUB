import { NextRequest, NextResponse } from 'next/server';
import { requireStaff, writeAudit } from '../../../../lib/serverAuth';
import { buildTodayReport } from '../../../../lib/attendance/report';
import {
  loadStaffTimezone,
  loadWorkTimeSettings,
  saveStaffTimezone,
} from '../../../../lib/attendance/server';
import { isValidTimeZone, resolveEffectiveTimezone } from '../../../../lib/attendance/settings';

export const dynamic = 'force-dynamic';

/**
 * «ملفي» (ATT-1): عدّاد الموظف نفسه اليوم (يرى رقمه كما يراه مديره —
 * لا أرقام سرية عن أحد) + منطقته الزمنية الفعّالة وتجاوزه الشخصي.
 * التجاوز يعيش في hub.staff.timezone (مقترح ATT-1)؛ قبل تطبيقه تعيد
 * الواجهة حالة «غير مفعّلة بعد» لهذا الحقل وحده، والعدّاد يعمل.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  const [settings, personal, report] = await Promise.all([
    loadWorkTimeSettings(),
    loadStaffTimezone(auth.staffId),
    buildTodayReport().catch(() => null),
  ]);
  const mine = report?.staff.find((s) => s.staff_id === auth.staffId) || null;
  return NextResponse.json({
    data: {
      system_timezone: settings.timezone,
      idle_pause_minutes: settings.idle_pause_minutes,
      personal_timezone: personal.timezone,
      personal_available: personal.available,
      effective_timezone: resolveEffectiveTimezone(personal.timezone, settings.timezone),
      today: mine,
    },
  });
}

/** POST { timezone: string | null } — ضبط التجاوز الشخصي أو مسحه (null = افتراضي النظام) */
export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const tz = body?.timezone ?? null;
  if (tz !== null && !isValidTimeZone(tz)) {
    return NextResponse.json({ error: 'المنطقة الزمنية غير صالحة — اختر منطقة من القائمة' }, { status: 400 });
  }
  const saved = await saveStaffTimezone(auth.staffId, tz);
  if (!saved) {
    return NextResponse.json(
      {
        error: 'التجاوز الشخصي للمنطقة غير مفعّل بعد — بانتظار تطبيق مقترح قاعدة البيانات ATT-1',
        feature_off: 'staff_timezone',
      },
      { status: 503 }
    );
  }
  await writeAudit(auth.staffId, 'attendance.timezone.update', 'staff', auth.staffId, { timezone: tz });
  const settings = await loadWorkTimeSettings();
  return NextResponse.json({
    data: {
      personal_timezone: tz,
      effective_timezone: resolveEffectiveTimezone(tz, settings.timezone),
    },
  });
}
