/**
 * @task سجل المحوّلات الهجين: اختيار المحوّل لكل خط وتوحيد رموز الأخطاء (الحزمة 5)
 */
import { evolutionAdapter } from './evolutionAdapter';
import { wahaAdapter } from './wahaAdapter';
import { metaAdapter } from './metaAdapter';
import type { ProviderAdapter, ProviderEngine, ProviderErrorCode, ProviderErrorPayload } from './types';

const ADAPTERS: Record<ProviderEngine, ProviderAdapter> = {
  evolution: evolutionAdapter,
  waha: wahaAdapter,
  meta: metaAdapter,
};

export function getProviderAdapter(engine?: string | null): ProviderAdapter {
  const key = (engine || 'evolution').toLowerCase() as ProviderEngine;
  return ADAPTERS[key] || evolutionAdapter;
}

const ERROR_MESSAGES: Record<ProviderErrorCode, { msg: string; status: number; retryable: boolean }> = {
  CAPABILITY_UNAVAILABLE: { msg: 'هذه القدرة غير متاحة في محرك الخط الحالي', status: 400, retryable: false },
  FORBIDDEN: { msg: 'لا تملك صلاحية تنفيذ هذا الإجراء على هذا الخط', status: 403, retryable: false },
  CONFIRMATION_REQUIRED: { msg: 'يلزم تأكيد الإرسال عبر خط مختلف عن خط المحادثة', status: 409, retryable: false },
  DELETE_WINDOW_EXPIRED: { msg: 'انتهت مهلة حذف الرسالة لدى الجميع', status: 400, retryable: false },
  NOT_OWN_MESSAGE: { msg: 'لا يمكن تعديل أو حذف رسالة ليست مرسلة من هذا الحساب', status: 403, retryable: false },
  LINE_DISCONNECTED: { msg: 'الخط غير متصل حالياً — يلزم إعادة الإقران', status: 503, retryable: true },
  LINE_BANNED: { msg: 'الخط مقيد أو محظور لدى المزوّد', status: 403, retryable: false },
  RATE_LIMITED: { msg: 'تم بلوغ حد الإرسال المؤقت — يرجى المحاولة لاحقاً', status: 429, retryable: true },
  WINDOW_CLOSED: { msg: 'انتهت نافذة الـ 24 ساعة في المنصة الرسمية — أرسل قالباً معتمداً', status: 400, retryable: false },
  PROVIDER_ERROR: { msg: 'تعذّر تنفيذ الطلب عبر مزوّد الاتصال', status: 502, retryable: true },
};

export function normalizeProviderError(code: ProviderErrorCode, overrideMessage?: string): ProviderErrorPayload {
  const entry = ERROR_MESSAGES[code] || ERROR_MESSAGES.PROVIDER_ERROR;
  return {
    code,
    messageAr: overrideMessage || entry.msg,
    retryable: entry.retryable,
    httpStatus: entry.status,
  };
}
