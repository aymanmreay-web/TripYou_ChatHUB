/**
 * صلاحيات سلة المحذوفات (HUB-103) — دوال نقية تُختبر في tests/trash/.
 * القاعدة (16-ز): السلة للمدير الأعلى فقط. الفحص الحقيقي في الخادم عبر
 * serverAuth (caller.isSuper ⇐ role_key='super_admin')؛ لاحظ أن can() في
 * serverAuth يعيد true للمدير الأعلى لأي صلاحية، لذلك لا يكفي فحص
 * trash.view وحده لمنع مدير عادي مُنحت له الصلاحية خطأً — نشترط isSuper نفسه.
 */
export interface TrashAccess {
  isSuper: boolean;
  permissions?: ReadonlySet<string> | readonly string[];
}

function has(access: TrashAccess, key: string): boolean {
  if (!access.permissions) return false;
  const perms = access.permissions as any;
  return typeof perms.has === 'function' ? perms.has(key) : (perms as string[]).includes(key);
}

/** عرض السلة: مدير أعلى فقط (trash.view مقترحة super_only في مقترح HUB-103) */
export function canViewTrash(access: TrashAccess): boolean {
  return access.isSuper === true;
}

/** الاستعادة: مدير أعلى فقط */
export function canRestoreTrash(access: TrashAccess): boolean {
  return access.isSuper === true;
}

/** الحذف النهائي: مدير أعلى فقط */
export function canPurgeTrash(access: TrashAccess): boolean {
  return access.isSuper === true;
}

/** هل يحمل الوصول صلاحية مقترحة بعينها؟ (للعرض/التوثيق فقط — لا يغني عن isSuper) */
export function declaresTrashPermission(access: TrashAccess, key: 'trash.view' | 'trash.restore' | 'trash.purge'): boolean {
  return access.isSuper === true || has(access, key);
}
