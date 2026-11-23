import { NextRequest, NextResponse } from 'next/server';
import { requireAny, requireStaff, writeAudit } from '../../../../lib/serverAuth';
import {
  FeatureOffError,
  createTemplate,
  listTemplates,
} from '../../../../lib/attendance/server';
import { validateTemplateInput } from '../../../../lib/attendance/templates';

export const dynamic = 'force-dynamic';

/**
 * قوالب الورديات (ATT-1) — التخزين hub.shift_templates (مقترح ATT-1).
 * قبل تطبيق المقترح: GET يعيد feature_off لتُظهر الواجهة حالة «غير
 * مفعّلة بعد» العربية، والحفظ يعيد 503 عربياً — لا انهيار (نمط HUB-103).
 * القراءة لأي موظف (المراقبة تحتاج أسماء الورديات)، والإدارة staff.manage.
 */
const FEATURE_OFF_BODY = {
  error: 'الورديات غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات ATT-1',
  feature_off: 'shifts',
};

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ data: await listTemplates() });
  } catch (err) {
    if (err instanceof FeatureOffError) {
      return NextResponse.json({ data: [], feature_off: 'shifts' });
    }
    console.error('[attendance templates GET]', (err as any)?.message);
    return NextResponse.json({ error: 'تعذر تحميل قوالب الورديات' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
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
    const created = await createTemplate(valid.value, auth.staffId);
    await writeAudit(auth.staffId, 'attendance.template.create', 'shift_template', created.id, {
      name: created.name,
      mode: created.mode,
    });
    return NextResponse.json({ data: created });
  } catch (err) {
    if (err instanceof FeatureOffError) return NextResponse.json(FEATURE_OFF_BODY, { status: 503 });
    console.error('[attendance templates POST]', (err as any)?.message);
    return NextResponse.json({ error: 'تعذر إنشاء القالب' }, { status: 500 });
  }
}
