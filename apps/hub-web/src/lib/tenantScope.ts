/**
 * @task منطق عزل المستأجر النقي (الحزمة الرابعة 2026-12-22)
 */
export interface TenantScope { tenantId: string | null; isDefault: boolean; }
export function tenantAllows(scope: TenantScope, rowTenantId: string | null | undefined): boolean {
  if (!scope.tenantId || !rowTenantId) return true;
  return scope.tenantId === rowTenantId;
}
export function assertSameTenant(scope: TenantScope, rowTenantId: string | null | undefined): void {
  if (!tenantAllows(scope, rowTenantId)) throw new Error('tenant isolation: cross-tenant access denied');
}
export function tenantClause(scope: TenantScope, column: string, paramIndex: number): { sql: string; params: string[] } {
  if (!scope.tenantId) return { sql: '', params: [] };
  return { sql: ` and (${column} is null or ${column} = $${paramIndex})`, params: [scope.tenantId] };
}
