import { NextRequest, NextResponse } from 'next/server';

import { requireStaff, writeAudit } from '../../../../../../lib/serverAuth';
import { verifyManagementProof } from '../../../../../../lib/inbox/lockProof';
import { removeCredential } from '../../../../../../lib/inbox/lockWebauthn';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB — إزالة جهاز بصمة مسجّل: إجراء إدارة يتطلب إثباتاً متصاعداً
 * (رمز القفل أو تصعيد بصمة)، والحذف مقيد بصاحب الاعتماد حصراً.
 */

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const rowId = typeof body?.id === 'string' ? body.id : '';
  if (!rowId) {
    return NextResponse.json({ error: 'معرّف الجهاز مطلوب' }, { status: 400 });
  }
  try {
    const proof = await verifyManagementProof(auth.staffId, body);
    if (!proof.ok) {
      return NextResponse.json({ error: proof.error }, { status: proof.status });
    }
    const removed = await removeCredential(auth.staffId, rowId);
    if (!removed) {
      return NextResponse.json({ error: 'لم يُعثر على هذا الجهاز' }, { status: 404 });
    }
    await writeAudit(auth.staffId, 'lock.webauthn_remove', 'staff', auth.staffId, {
      credential_row: rowId,
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[locks webauthn credentials DELETE]', err?.message);
    return NextResponse.json({ error: 'تعذّرت إزالة الجهاز' }, { status: 500 });
  }
}
