/**
 * تحقق مدخلات CSAT-1 ورسائل التدهور الرشيق — على نمط HUB-103 حرفياً:
 * ما دامت جداول المقترح غير مطبّقة، تعيد المسارات 503 عربية واضحة
 * ولا تنهار أبداً.
 */
import { isMissingRelationError } from '../trash/validation';

export { isMissingRelationError };

export const CSAT_NOT_APPLIED_ERROR =
  'رضا العملاء واعتماد الحلّ غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات CSAT-1 من المنسق';

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

/** صلاحيات CSAT-1 المقترحة في coordination/proposals/CSAT-1.md (Q-011) */
export const PERM_APPROVE_RESOLUTION = 'inbox.approve_resolution';
export const PERM_MANAGE_TEMPLATES = 'csat.manage_templates';
export const PERM_VIEW_CSAT = 'csat.view';
