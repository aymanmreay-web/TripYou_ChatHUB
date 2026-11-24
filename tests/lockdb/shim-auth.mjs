// بديل serverAuth لاختبارات WP9: المستدعي من globalThis.__AUTH
// ({ staffId, permissions: [], isSuper } أو null لغير المسجّل)،
// والتدقيق يُجمَع في globalThis.__AUDITS للتحقق.
import { NextResponse } from 'next/server';

export async function requireStaff() {
  const a = globalThis.__AUTH;
  if (!a) return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً' }, { status: 401 });
  return {
    staffId: a.staffId,
    fullName: 'مختبِر',
    roleKey: a.roleKey || 'support_agent',
    isSuper: !!a.isSuper,
    permissions: new Set(a.permissions || []),
  };
}
export async function requirePermission(req, permission) {
  const c = await requireStaff();
  if (c instanceof NextResponse) return c;
  if (!c.isSuper && !c.permissions.has(permission)) {
    return NextResponse.json({ error: 'لا تملك صلاحية تنفيذ هذا الإجراء' }, { status: 403 });
  }
  return c;
}
export function can(c, permission) { return c.isSuper || c.permissions.has(permission); }
export function denyUnless(c, permission) {
  return can(c, permission)
    ? null
    : NextResponse.json({ error: 'لا تملك صلاحية تنفيذ هذا الإجراء' }, { status: 403 });
}
export async function writeAudit(actorId, action, targetType, targetId, detail) {
  (globalThis.__AUDITS ||= []).push({ actorId, action, targetType, targetId, detail });
}
