/**
 * @task نطاق المستأجر خادمياً (الحزمة الرابعة 2026-12-22)
 * كل موظف ينتمي لشركة، وكل استعلام جوهرى يُقيَّد بمفتاحها فلا يعبر
 * الشركات. قبل تطبيق ترحيل الأساس على الحي يردّ المستأجر الافتراضي
 * بهدوء حتى لا تنكسر المسارات القائمة.
 */
import { q } from './pg';
import type { TenantScope } from './tenantScope';
export { tenantAllows, assertSameTenant, tenantClause, type TenantScope } from './tenantScope';


export async function resolveTenantForStaff(staffId: string | null | undefined): Promise<TenantScope> {
  if (!staffId) return { tenantId: null, isDefault: true };
  try {
    const rows = await q<{ tenant_id: string | null }>(
      `select tenant_id from hub.staff where id = $1 limit 1`,
      [staffId]
    );
    const tenantId = rows[0]?.tenant_id ?? null;
    return { tenantId, isDefault: !tenantId };
  } catch {
    return { tenantId: null, isDefault: true };
  }
}
