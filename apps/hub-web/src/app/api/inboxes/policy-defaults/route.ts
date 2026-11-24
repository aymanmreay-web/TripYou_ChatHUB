import { NextRequest, NextResponse } from 'next/server';
import { requireStaff, can } from '../../../../lib/serverAuth';
import { getPolicyDefaults, setPolicyDefaults } from '../../../../lib/inboxPolicy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * ASSIGN-C1 (Q-024) — الافتراضيات العامة لسياسات الصناديق (§12.5/§12.7).
 * حالياً: وضع التعلم العام (مطفأ افتراضياً — قرار المالك المعتمد §12.10-3).
 * القراءة لأي موظف مسجّل (تستهلكها شاشات الإدارة)، والكتابة للمدير
 * الأعلى وحده: هو من يضبط الافتراضي العام ولا يفرض التفعيل على الصناديق.
 */

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  const defaults = await getPolicyDefaults();
  return NextResponse.json({ success: true, defaults, can_write: auth.isSuper });
}

export async function PUT(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  if (!auth.isSuper && !can(auth, 'inbox.manage_supervisors')) {
    return NextResponse.json({ error: 'ضبط الافتراضيات العامة بيد المدير الأعلى فقط' }, { status: 403 });
  }
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || typeof body.learning_enabled !== 'boolean') {
      return NextResponse.json({ error: 'القيمة المطلوبة: { learning_enabled: boolean }' }, { status: 400 });
    }
    const defaults = { learning_enabled: body.learning_enabled };
    await setPolicyDefaults(auth, defaults);
    return NextResponse.json({ success: true, defaults });
  } catch (err: any) {
    console.error('[policy defaults PUT]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
