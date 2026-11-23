import { NextRequest, NextResponse } from 'next/server';
import { requireAny, writeAudit } from '../../../../../lib/serverAuth';
import {
  FeatureOffError,
  deleteTemplate,
  updateTemplate,
} from '../../../../../lib/attendance/server';
import { validateTemplateInput } from '../../../../../lib/attendance/templates';

export const dynamic = 'force-dynamic';

const FEATURE_OFF_BODY = {
  error: 'الورديات غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات ATT-1',
  feature_off: 'shifts',
};

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAny(req, ['staff.manage']);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateTemplateInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const updated = await updateTemplate(params.id, valid.value);
    if (!updated) return NextResponse.json({ error: 'القالب غير موجود' }, { status: 404 });
    await writeAudit(auth.staffId, 'attendance.template.update', 'shift_template', params.id, {
      name: updated.name,
      mode: updated.mode,
    });
    return NextResponse.json({ data: updated });
  } catch (err) {
    if (err instanceof FeatureOffError) return NextResponse.json(FEATURE_OFF_BODY, { status: 503 });
    console.error('[attendance templates PATCH]', (err as any)?.message);
    return NextResponse.json({ error: 'تعذر تحديث القالب' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireAny(req, ['staff.manage']);
  if (auth instanceof NextResponse) return auth;
  try {
    const removed = await deleteTemplate(params.id);
    if (!removed) {
      return NextResponse.json(
        { error: 'القالب غير موجود أو قالب نظام لا يُحذف' },
        { status: 404 }
      );
    }
    await writeAudit(auth.staffId, 'attendance.template.delete', 'shift_template', params.id, {});
    return NextResponse.json({ data: { ok: true } });
  } catch (err) {
    if (err instanceof FeatureOffError) return NextResponse.json(FEATURE_OFF_BODY, { status: 503 });
    console.error('[attendance templates DELETE]', (err as any)?.message);
    return NextResponse.json({ error: 'تعذر حذف القالب' }, { status: 500 });
  }
}
