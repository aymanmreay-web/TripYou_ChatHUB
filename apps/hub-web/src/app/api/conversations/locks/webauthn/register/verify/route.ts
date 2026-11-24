import { NextRequest, NextResponse } from 'next/server';

import { requireStaff, writeAudit } from '../../../../../../../lib/serverAuth';
import { verifyAndStoreRegistration } from '../../../../../../../lib/inbox/lockWebauthn';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB — إتمام تسجيل جهاز البصمة: التحقق التشفيري الكامل من الردّ
 * (challenge/origin/RP ID) ثم حفظ المفتاح العمومي فقط.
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
  if (!body?.response) {
    return NextResponse.json({ error: 'ردّ البصمة مفقود' }, { status: 400 });
  }
  try {
    const label = typeof body?.label === 'string' ? body.label : '';
    const result = await verifyAndStoreRegistration(auth.staffId, body.response, label);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    await writeAudit(auth.staffId, 'lock.webauthn_register', 'staff', auth.staffId, {
      credential_row: result.credentialRowId,
      device_label: label || undefined,
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[locks webauthn register verify]', err?.message);
    return NextResponse.json({ error: 'تعذّر إتمام تسجيل البصمة' }, { status: 500 });
  }
}
