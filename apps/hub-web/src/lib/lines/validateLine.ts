/**
 * @task تحقق إدخال خط واتس جديد (طارئ 2026-12-22): اسم تقني لاتيني
 * آمن، مسمّى داخلي، ورقم دولي بصيغة E.164 — قواعد واحدة للواجهة
 * (تحقق فوري) والخادم (الحكم النهائي)، وأحداث خطاف الويب المعتمدة.
 */

export interface CreateLineInput {
  instanceName: string;
  titleAr: string;
  phone: string;
}

export interface ValidLine {
  instanceName: string;
  titleAr: string;
  phoneE164: string;
  phoneDigits: string;
}

export type ValidateResult =
  | { ok: true; value: ValidLine }
  | { ok: false; field: 'instanceName' | 'titleAr' | 'phone'; error: string };

const INSTANCE_RE = /^[A-Za-z][A-Za-z0-9_-]{1,63}$/;
const E164_RE = /^\+[1-9][0-9]{7,14}$/;

/** تحقق فوري مشترك بين الواجهة والخادم؛ الخادم هو الحكم النهائي. */
export function validateCreateLine(input: Partial<CreateLineInput>): ValidateResult {
  const instanceName = String(input.instanceName ?? '').trim();
  if (!INSTANCE_RE.test(instanceName)) {
    return {
      ok: false,
      field: 'instanceName',
      error: 'الاسم التقني: حروف لاتينية وأرقام وشرطة أو شرطة سفلية، يبدأ بحرف، من 2 إلى 64 محرفاً',
    };
  }
  const titleAr = String(input.titleAr ?? '').trim().replace(/\s+/g, ' ');
  if (titleAr.length < 2 || titleAr.length > 80 || /[\u0000-\u001f\u007f]/.test(titleAr)) {
    return { ok: false, field: 'titleAr', error: 'المسمّى الداخلي مطلوب، من 2 إلى 80 محرفاً' };
  }
  let phone = String(input.phone ?? '').trim().replace(/[\s\-()]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (!E164_RE.test(phone)) {
    return {
      ok: false,
      field: 'phone',
      error: 'الرقم بصيغة دولية كاملة تبدأ بـ + ثم رمز الدولة والرقم، أرقام غربية فقط',
    };
  }
  return {
    ok: true,
    value: { instanceName, titleAr, phoneE164: phone, phoneDigits: phone.slice(1) },
  };
}

/** أحداث خطاف الويب التي يعالجها مسار الاستقبال القائم فعلاً. */
export const LINE_WEBHOOK_EVENTS = [
  'MESSAGES_UPSERT',
  'MESSAGES_UPDATE',
  'CONNECTION_UPDATE',
  'CONTACTS_UPSERT',
  'CONTACTS_UPDATE',
  'PRESENCE_UPDATE',
  'QRCODE_UPDATED',
] as const;

