import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, requireStaff, writeAudit } from '../../../../lib/serverAuth';
import { loadCsatConfig, saveCsatConfig } from '../../../../lib/csat/server';
import {
  CSAT_TEMPLATE_DEFS,
  resolveTemplate,
  validateCsatConfigInput,
} from '../../../../lib/csat/templates';
import { PERM_MANAGE_TEMPLATES } from '../../../../lib/csat/validation';

export const dynamic = 'force-dynamic';

/**
 * مكتبة قوالب الرضا (CSAT-1): التخزين في hub.app_settings بالمفتاح
 * 'csat_templates' (موجود من 0008) — تعمل فوراً بلا انتظار المقترح.
 * GET: أي موظف مسجّل (للمعاينة داخل الإعدادات).
 * PUT: أصحاب csat.manage_templates (مقترحة؛ المدير الأعلى دائماً) —
 * تفعيل قالب واحد + تعديل نصوصه وتسمياته، و«استعادة الافتراضي» تكون
 * بحذف تعديل القالب من overrides في جسم الحفظ نفسه.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  const config = await loadCsatConfig();
  return NextResponse.json({
    data: config,
    templates: CSAT_TEMPLATE_DEFS.map((d) => resolveTemplate(config, d.key)),
  });
}

export async function PUT(req: NextRequest) {
  const auth = await requirePermission(req, PERM_MANAGE_TEMPLATES);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateCsatConfigInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    await saveCsatConfig(valid.value);
  } catch (err: any) {
    console.error('[csat-templates PUT]', err?.message);
    return NextResponse.json({ error: 'تعذر حفظ قوالب الرضا' }, { status: 500 });
  }
  await writeAudit(auth.staffId, 'settings.csat_templates.update', 'settings', 'csat_templates', {
    active: valid.value.active,
    overridden: Object.keys(valid.value.overrides),
  });
  return NextResponse.json({ data: valid.value });
}
