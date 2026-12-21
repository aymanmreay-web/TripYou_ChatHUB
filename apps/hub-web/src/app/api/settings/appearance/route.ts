import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requireStaff, writeAudit } from '../../../../lib/serverAuth';
import {
  mergePreference,
  sanitizePreference,
  sanitizePreferencePatch,
  type AppearancePreference,
  type AppearancePreferencePatch,
  type AppearanceState,
} from '../../../../design-system/types/appearancePreference';

export const dynamic = 'force-dynamic';

/**
 * @task الحزمة الثانية — مسار تفضيلات المظهر في قاعدة البيانات.
 * المهمة: GET يعيد افتراضي الشركة وتفضيل المستخدم والفعّال، وPUT
 * بنطاق user يحفظ تفضيل المتصل وحده، وبنطاق company يحفظ افتراضي
 * الشركة للمدير الأعلى فقط. التخزين في hub.app_settings القائم
 * (ترحيل 0008: key/value jsonb) فلا جداول جديدة ولا ترحيل يلزم.
 * مفتاح المستخدم يُشتق من جلسة requireStaff حصراً (نمط mutes)
 * فلا يستطيع أحد قراءة تفضيل غيره أو الكتابة عليه.
 */
const COMPANY_KEY = 'appearance_company_default';
const userKeyFor = (staffId: string) => `appearance_user:${staffId}`;

async function loadState(staffId: string): Promise<AppearanceState> {
  const rows = await q<{ key: string; value: unknown }>(
    `select key, value from hub.app_settings where key in ($1, $2)`,
    [COMPANY_KEY, userKeyFor(staffId)],
  );
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const companyDefault = sanitizePreference(byKey.get(COMPANY_KEY));
  const user = sanitizePreferencePatch(byKey.get(userKeyFor(staffId)));
  return { companyDefault, user, effective: mergePreference(companyDefault, user) };
}

async function saveKey(key: string, value: unknown): Promise<void> {
  await q(
    `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
     on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
}

/**
 * حوكمة staffCan: ما منعه افتراضي الشركة عن الموظف يُحذف من رقعته
 * خادمياً (لا اعتماد على الواجهة). المدير الأعلى يتجاوز دائماً.
 */
function enforceStaffCan(
  patch: AppearancePreferencePatch,
  companyDefault: AppearancePreference,
): AppearancePreferencePatch {
  const can = companyDefault.config.staffCan;
  const out: AppearancePreferencePatch = { ...patch, config: { ...(patch.config ?? {}) } };
  if (!can.mode) delete out.mode;
  if (!can.preset) delete out.preset;
  if (!can.size) delete out.config!.size;
  if (!can.density) delete out.config!.density;
  if (!can.motion) delete out.config!.motion;
  if (!can.bubble) delete out.config!.bubble;
  // حقول الإدارة فقط (نص اللوحة): خطوط ولون مخصص وزجاج وأسطح.
  for (const k of ['fontUI','fontHead','primaryCustom','glass','radius','bg','speed','contrast','avatar','nav'] as const) delete out.config![k];
  // staffCan نفسه حوكمة شركة: لا يعدّله أحد من تفضيله الشخصي.
  delete out.config!.staffCan;
  if (out.config && Object.keys(out.config).length === 0) delete out.config;
  return out;
}

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ data: await loadState(auth.staffId) });
  } catch (err) {
    console.error('[settings/appearance GET]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'تعذّر تحميل تفضيلات المظهر' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: { scope?: unknown; preference?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const scope = body?.scope === 'company' ? 'company' : body?.scope === 'user' ? 'user' : null;
  if (!scope) return NextResponse.json({ error: 'نطاق الحفظ غير صالح' }, { status: 400 });

  try {
    const current = await loadState(auth.staffId);

    if (scope === 'company') {
      if (!auth.isSuper) {
        return NextResponse.json(
          { error: 'افتراضي مظهر الشركة للمدير الأعلى فقط' },
          { status: 403 },
        );
      }
      if (!sanitizePreferencePatch(body.preference)) {
        return NextResponse.json({ error: 'افتراضي مظهر الشركة غير صالح' }, { status: 400 });
      }
      // افتراضي الشركة كامل دائماً: الرقعة الواردة فوق الافتراضي الحالي.
      const next = sanitizePreference(body.preference, current.companyDefault);
      await saveKey(COMPANY_KEY, next);
      await writeAudit(auth.staffId, 'settings.appearance.company', 'app_settings', COMPANY_KEY, {
        mode: next.mode,
        preset: next.preset,
      });
      return NextResponse.json({ data: await loadState(auth.staffId) });
    }

    const patch = sanitizePreferencePatch(body.preference);
    if (!patch) return NextResponse.json({ error: 'تفضيل مظهر غير صالح' }, { status: 400 });
    // المدير الأعلى يتجاوز قيود staffCan لكن staffCan نفسه لا يدخل تفضيله.
    const governed = auth.isSuper
      ? { ...patch, config: patch.config ? { ...patch.config, staffCan: undefined } : undefined }
      : enforceStaffCan(patch, current.companyDefault);
    if (governed.config && governed.config.staffCan === undefined) delete governed.config.staffCan;
    if (Object.keys(governed).length === 0) {
      return NextResponse.json({ data: current });
    }
    // دمج ذري داخل SQL فوق المخزَّن: حفظان متزامنان لا يفقد أحدهما الآخر.
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set
         value = (hub.app_settings.value || $2::jsonb) || jsonb_build_object('config',
           coalesce(hub.app_settings.value->'config', '{}'::jsonb)
           || coalesce($2::jsonb->'config', '{}'::jsonb)),
         updated_at = now()`,
      [userKeyFor(auth.staffId), JSON.stringify(governed)],
    );
    return NextResponse.json({ data: await loadState(auth.staffId) });
  } catch (err) {
    console.error('[settings/appearance PUT]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'تعذّر حفظ تفضيلات المظهر' }, { status: 500 });
  }
}

/** حذف تفضيل المستخدم وحده: يعود تابعاً لافتراضي الشركة حياً. */
export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    await q(`delete from hub.app_settings where key = $1`, [userKeyFor(auth.staffId)]);
    return NextResponse.json({ data: await loadState(auth.staffId) });
  } catch (err) {
    console.error('[settings/appearance DELETE]', err instanceof Error ? err.message : err);
    return NextResponse.json({ error: 'تعذّر تصفير تفضيلات المظهر' }, { status: 500 });
  }
}
