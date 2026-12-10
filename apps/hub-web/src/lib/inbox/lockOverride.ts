/**
 * P12 — تجاوز المدير الأعلى لقفل المحادثات (قرار المالك 2026-12-01):
 * آلية بضغطة زر تفتح أي محادثة مقفلة للمدير الأعلى وحده، بدل حذف صفّ
 * رمز موظف بعينه. هذا الملف قرارات نقية فقط (لا قاعدة بيانات) كي
 * تُختبَر وحدوياً؛ التنفيذ الفعلي في lib/inbox/locks.ts والمسار
 * app/api/conversations/locks/force-unlock.
 *
 * حدود الآلية (ثابتة بالتصميم):
 * - البوابة: isSuper (role_key = 'super_admin') فقط — المشرف والموظف
 *   مرفوضان خادمياً (403)، وإخفاء الزر في الواجهة ليس هو الحماية.
 * - النطاق: محادثة واحدة بعينها — لا يمنح التجاوز أي وصول لأقفال
 *   صاحب القفل على محادثات أخرى.
 * - لا يمسّ hub.staff_lock_pins إطلاقاً: رمز كل موظف يبقى كما هو،
 *   والمحادثة المفتوحة يمكن قفلها مجدداً بعد الفتح.
 */

/** حدث التدقيق المميِّز للتجاوز — منفصل عن conversation.unlock العادي */
export const LOCK_ADMIN_OVERRIDE_ACTION = 'lock.admin_override';

/** رسالة الرفض الخادمية لأي مستدعٍ غير المدير الأعلى */
export const MSG_FORCE_UNLOCK_SUPER_ONLY =
  'فتح القفل بصلاحية المدير الأعلى متاح للمدير الأعلى فقط';

export type ForceUnlockGate = 'allowed' | 'forbidden';

/** قرار البوابة النقي: المدير الأعلى وحده يُسمح له بالتجاوز */
export function forceUnlockGate(isSuper: boolean): ForceUnlockGate {
  return isSuper ? 'allowed' : 'forbidden';
}

export interface AdminOverrideAuditInput {
  chatJid: string;
  instance: string;
  lockedByStaffId: string;
  lockedByName: string | null;
  lockedAt: string;
}

/**
 * تفاصيل حدث التدقيق: تسمّي المحادثة وصاحب القفل الأصلي (الفاعل نفسه
 * هو actor_id في hub.audit_log — المدير الأعلى المنفِّذ للتجاوز).
 */
export function adminOverrideAuditDetail(input: AdminOverrideAuditInput) {
  return {
    chat_jid: input.chatJid,
    instance: input.instance,
    locked_by_staff_id: input.lockedByStaffId,
    locked_by_name: input.lockedByName,
    locked_at: input.lockedAt,
    method: 'admin_override',
  };
}
