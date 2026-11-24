import { NextRequest, NextResponse } from 'next/server';

import { requireStaff } from '../../../../../lib/serverAuth';
import { MSG_PIN_WRONG, checkStaffPin } from '../../../../../lib/inbox/locks';
import { issueStepUpToken } from '../../../../../lib/inbox/lockWebauthn';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB — تصعيد بالرمز: تحقق ناجح يصدر رمز تصعيد قصيراً (5 دقائق،
 * أحادي الاستخدام) يخوّل إجراءات إدارة هوية القفل (تسجيل/إزالة جهاز
 * بصمة، إزالة قفل نهائياً) دون إعادة إدخال الرمز لكل إجراء.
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
    const check = await checkStaffPin(auth.staffId, body?.pin);
    if (!check.ok) {
      switch (check.reason) {
        case 'no_pin':
          return NextResponse.json({ error: 'لا يوجد رمز قفل معيّن لحسابك' }, { status: 412 });
        case 'locked_out':
          return NextResponse.json(
            { error: `محاولات كثيرة خاطئة — أُوقفت محاولات الرمز ${check.lockoutMinutes} دقيقة` },
            { status: 429 }
          );
        default:
          return NextResponse.json({ error: MSG_PIN_WRONG }, { status: 403 });
      }
    }
    return NextResponse.json({ success: true, stepup_token: issueStepUpToken(auth.staffId) });
  } catch (err: any) {
    console.error('[locks stepup POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر التحقق من الرمز' }, { status: 500 });
  }
}
