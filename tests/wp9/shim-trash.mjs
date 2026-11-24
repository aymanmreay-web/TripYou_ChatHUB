// بديل lib/trash/server لاختبارات WP9: requireSuper من __AUTH نفسه
// (401 بلا جلسة، 403 لغير المدير الأعلى) و trashDbError يبني 500 نظيفاً.
import { NextResponse } from 'next/server';

export async function requireSuper() {
  const a = globalThis.__AUTH;
  if (!a) return NextResponse.json({ error: 'يجب تسجيل الدخول أولاً' }, { status: 401 });
  if (!a.isSuper) {
    return NextResponse.json({ error: 'هذا الإجراء للمدير الأعلى فقط' }, { status: 403 });
  }
  return {
    staffId: a.staffId,
    fullName: 'مختبِر',
    roleKey: 'super_admin',
    isSuper: true,
    permissions: new Set(a.permissions || []),
  };
}
export function trashDbError(err, message) {
  return NextResponse.json({ error: message || 'خطأ في قاعدة البيانات' }, { status: 500 });
}
