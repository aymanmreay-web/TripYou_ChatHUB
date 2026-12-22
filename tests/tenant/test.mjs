/** @task اختبارات عزل الشركات والصلاحيات (الحزمة الرابعة) */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const R = fileURLToPath(new URL('../..', import.meta.url));
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error('FAIL', n); } };
const { tenantAllows, assertSameTenant, tenantClause } = await import(join(R, 'apps/hub-web/src/lib/tenantScope.ts'));
const a = { tenantId: 'tenant-a', isDefault: false };
const b = { tenantId: 'tenant-b', isDefault: false };
ok(tenantAllows(a, 'tenant-a'), 'same tenant allowed');
ok(!tenantAllows(a, 'tenant-b') && !tenantAllows(b, 'tenant-a'), 'cross tenant denied both ways');
ok(tenantAllows({ tenantId: null, isDefault: true }, 'tenant-a'), 'pre-migration default scope passes');
let threw = false; try { assertSameTenant(a, 'tenant-b'); } catch { threw = true; }
ok(threw, 'assertSameTenant throws cross-tenant');
ok(tenantClause(a, 'c.tenant_id', 3).sql.includes('$3'), 'tenant clause binds param');
ok(tenantClause({ tenantId: null, isDefault: true }, 'c.tenant_id', 3).sql === '', 'no clause before activation');
const mig = readFileSync(join(R, 'db/migrations/0026_tenant_foundation.sql'), 'utf8');
ok(mig.includes('create table if not exists hub.tenants'), 'tenants table');
ok(mig.includes('tenant_isolation') && mig.includes('enable row level security'), 'RLS tenant policy');
ok(!/drop column|drop table/i.test(mig), 'additive migration, no drops');
ok(mig.includes('idx_conversations_tenant_updated'), 'large list index');
console.log(`tenant: pass ${pass} fail ${fail}`);
process.exit(fail ? 1 : 0);
