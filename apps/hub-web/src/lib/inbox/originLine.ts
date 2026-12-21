/**
 * حسم خط الإرسال الأصلي لرسالة صادرة — نفس منطق مسار السحب
 * (revoke): في الخيط المدمج للمجموعات تجلس رسائل خطّينا معاً،
 * والتنفيذ (سحب/تعديل) يجب أن يمرّ عبر الخط الذي أرسل الرسالة
 * فعلياً. القرار النقي هنا قابل للاختبار، وغلاف القاعدة يجلب
 * الصفوف.
 */

export interface OriginMessageRow {
  direction: string;
  sender_jid: string | null;
  instance_name: string | null;
}

export interface LinePhoneRow {
  instance_name: string;
  phone_e164: string | null;
}

const digits = (v: string | null | undefined): string => String(v || '').replace(/\D/g, '');

/**
 * اختيار نسخة التنفيذ: مطابقة رقم المرسل مع أرقام خطوطنا أولاً،
 * ثم خط صف الرسالة الصادرة، وإلا نسخة الطلب كما هي.
 */
export function pickOriginInstance(
  row: OriginMessageRow | null | undefined,
  lines: LinePhoneRow[],
  requestedInstance: string
): string {
  if (!row) return requestedInstance;
  const senderDigits = digits(String(row.sender_jid || '').split('@')[0]);
  if (senderDigits) {
    const byPhone = lines.find((l) => digits(l.phone_e164) === senderDigits);
    if (byPhone) return byPhone.instance_name;
  }
  if (row.direction === 'out' && row.instance_name) return row.instance_name;
  return requestedInstance;
}
