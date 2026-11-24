import { NextRequest, NextResponse } from 'next/server';

import { requireStaff } from '../../../../../../lib/serverAuth';
import {
  buildAssertionOptions,
  type AssertPurpose,
} from '../../../../../../lib/inbox/lockWebauthn';

export const dynamic = 'force-dynamic';

/**
 * LOCK-DB — بدء إثبات البصمة: purpose=unlock لفكّ قفل محادثة،
 * وpurpose=stepup لتصعيد إدارة الأجهزة. التحدّي يُربط بغرضه فلا
 * يُعاد استخدام تحدّي غرض في آخر.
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
  const purpose: AssertPurpose = body?.purpose === 'stepup' ? 'stepup' : 'unlock';
  try {
    const result = await buildAssertionOptions(auth.staffId, purpose);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json(result.options);
  } catch (err: any) {
    console.error('[locks webauthn assert POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر بدء التحقق بالبصمة' }, { status: 500 });
  }
}
