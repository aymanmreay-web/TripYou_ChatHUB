import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, denyUnless, writeAudit, type Caller } from '../../../../lib/serverAuth';
import { loadProtection } from '../../../../lib/campaigns/server';
import { PROTECTION_KEY, validateProtectionInput } from '../../../../lib/campaigns/protection';
export const dynamic = 'force-dynamic';

/**
 * إعدادات حماية الحملات والخطوط (C-1): التخزين في hub.app_settings
 * بالمفتاح 'campaign_protection' (نمط HUB-103 نفسه). القراءة لحاملي
 * campaigns.view، والحفظ لحاملي campaigns.manage، وكل حفظ يُدقَّق.
 * عند غياب الجدول تُعاد الافتراضيات الآمنة للقراءة ويُرفض الحفظ بعربية واضحة.
 * استثناء (قرار المالك 2026-11-26): ساعات الهدوء لا تُعدَّل من هنا إطلاقاً —
 * تُدار من قسم «ساعات الهدوء» بيد المدير الأعلى فقط عبر
 * /api/settings/quiet-hours، وأي قيمة قادمة في جسم الحفظ تُتجاهل وتُحفَظ
 * القيمة المخزّنة كما هي.
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.view');
  if (auth instanceof NextResponse) return auth;
  const caller = auth as Caller;
  const canEdit = caller.isSuper || caller.permissions.has('campaigns.manage');
  return NextResponse.json({ data: await loadProtection(q), can_edit: canEdit });
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.view');
  if (auth instanceof NextResponse) return auth;
  const caller = auth as Caller;
  const denied = denyUnless(caller, 'campaigns.manage');
  if (denied) return denied;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateProtectionInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  // ساعات الهدوء للمدير الأعلى فقط (قسم «ساعات الهدوء»): تُثبَّت القيمة
  // المخزّنة الحالية مهما أرسلت الواجهة هنا، فلا يتغيّر الهدوء من هذا المسار.
  valid.value.quiet_hours = (await loadProtection(q)).quiet_hours;
  try {
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
      [PROTECTION_KEY, JSON.stringify(valid.value)]
    );
  } catch (err: any) {
    console.error('[campaign-protection POST]', err?.message);
    return NextResponse.json({ error: 'تعذر حفظ إعدادات الحماية' }, { status: 500 });
  }
  await writeAudit(caller.staffId, 'settings.campaign_protection.update', 'settings', PROTECTION_KEY, {
    approval_threshold: valid.value.approval_threshold,
    global_freq_per_day: valid.value.global_freq_per_day,
    global_freq_per_week: valid.value.global_freq_per_week,
  });
  return NextResponse.json({ data: valid.value });
}
