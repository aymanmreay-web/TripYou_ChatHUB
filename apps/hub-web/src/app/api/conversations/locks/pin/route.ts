import { NextRequest, NextResponse } from 'next/server';

import { requireStaff, writeAudit } from '../../../../../lib/serverAuth';
import { getPinRow, setStaffPin } from '../../../../../lib/inbox/locks';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB — تعيين/تغيير رمز قفل الموظف الشخصي. التغيير يتطلب الرمز
 * الحالي (يمرّ بحدّ المحاولات المركزي). الرد لا يحمل الرمز ولا تجزئته.
 */

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  try {
    const hadPin = !!(await getPinRow(auth.staffId));
    const result = await setStaffPin(auth.staffId, body?.pin, body?.current_pin);
    if (!result.ok) {
      switch (result.reason) {
        case 'invalid':
          return NextResponse.json({ error: result.error }, { status: 400 });
        case 'locked_out':
          return NextResponse.json(
            { error: `محاولات كثيرة خاطئة — أُوقفت محاولات الرمز ${result.lockoutMinutes} دقيقة` },
            { status: 429 }
          );
        default:
          return NextResponse.json({ error: 'الرمز الحالي غير صحيح' }, { status: 403 });
      }
    }
    await writeAudit(
      auth.staffId,
      hadPin ? 'lock.pin_change' : 'lock.pin_set',
      'staff',
      auth.staffId,
      {}
    );
    return NextResponse.json({ success: true, pin_set: true });
  } catch (err: any) {
    console.error('[locks pin POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر حفظ رمز القفل' }, { status: 500 });
  }
}
