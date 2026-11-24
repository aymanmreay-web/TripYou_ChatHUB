import { NextRequest, NextResponse } from 'next/server';

import { requireStaff } from '../../../../../../lib/serverAuth';
import { verifyManagementProof } from '../../../../../../lib/inbox/lockProof';
import { buildRegistrationOptions } from '../../../../../../lib/inbox/lockWebauthn';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB — بدء تسجيل جهاز بصمة: خيارات WebAuthn (تحدّي قصير يُخزَّن
 * ذاكرياً). تسجيل جهاز جديد إجراء إدارة: يتطلب إثباتاً متصاعداً متى
 * وُجدت هوية قفل قائمة (رمز أو اعتماد سابق).
 */

export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  try {
    const proof = await verifyManagementProof(auth.staffId, body);
    if (!proof.ok) {
      return NextResponse.json({ error: proof.error }, { status: proof.status });
    }
    const label = typeof body?.label === 'string' ? body.label.slice(0, 60) : '';
    const options = await buildRegistrationOptions(auth.staffId, auth.fullName, label);
    return NextResponse.json(options);
  } catch (err: any) {
    console.error('[locks webauthn register POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر بدء تسجيل البصمة' }, { status: 500 });
  }
}
