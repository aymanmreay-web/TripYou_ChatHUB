// بديل serverAuth لاختبارات WP7: الصلاحية ممنوحة دائماً (موظف وهمي)،
// حتى تُختبَر منطقية الفحص نفسها لا بوابة الصلاحيات.
export async function requirePermission() {
  return { id: 'test-staff', full_name: 'مختبِر', role_key: 'super_admin' };
}
export async function requireSuper() {
  return { id: 'test-staff', full_name: 'مختبِر', role_key: 'super_admin' };
}
