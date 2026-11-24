import { NextRequest, NextResponse } from 'next/server';
import { requireStaff } from '../../../../lib/serverAuth';
import { q } from '../../../../lib/pg';
import { loadGlobalAutoAssign } from '../../../../lib/webhookHandlers/autoAssign';
import { logPolicyEvent } from '../../../../lib/inboxPolicy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * ASSIGN-C3 (Q-024) — الافتراضي العام للإسناد التلقائي ومفتاح الإيقاف
 * العام (§12.2-ح): public.app_settings.auto_assignment. القراءة لأي
 * موظف (تستهلكها شاشات الإدارة)، والكتابة للمدير الأعلى وحده — هو
 * وحده من يجمّد كل الإسناد التلقائي أو يضبط الافتراضي العام.
 */

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  const global = await loadGlobalAutoAssign();
  return NextResponse.json({ success: true, global, can_write: auth.isSuper });
}

export async function PUT(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  if (!auth.isSuper) {
    return NextResponse.json({ error: 'الافتراضي العام ومفتاح الإيقاف بيد المدير الأعلى فقط' }, { status: 403 });
  }
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: 'قيمة الإعدادات يجب أن تكون كائناً' }, { status: 400 });
    }
    const before = await loadGlobalAutoAssign();
    const after = { ...before, ...body };
    await q(
      `insert into public.app_settings (key, value) values ('auto_assignment', $1::jsonb)
       on conflict (key) do update set value = $1::jsonb, updated_at = now()`,
      [JSON.stringify(after)]
    );
    await logPolicyEvent({
      inboxId: null,
      actor: auth.staffId,
      action: 'policy_change',
      details: { section: 'auto_assign_global', before, after },
    });
    return NextResponse.json({ success: true, global: after });
  } catch (err: any) {
    console.error('[auto-assign global PUT]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
