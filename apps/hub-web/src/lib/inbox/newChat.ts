/**
 * WP9 (G29): بدء محادثة جديدة — منطق نقي مشترك بين نافذة المحادثة الجديدة
 * ومسارَي الفحص والبدء على الخادم.
 *
 * قاعدة «لا محادثة مختلقة»: الرقم يُطبَّع ويُتحقق من صيغته هنا، ووجوده على
 * واتساب يُفحص عبر Evolution على الخادم قبل إنشاء أي صف — رقم غير مسجّل
 * أو صيغة فاسدة لا يولّدان محادثة أبداً.
 */

/** تطبيع رقم هاتف مدخل حراً إلى أرقام دولية فقط (بلا + ولا مسافات). */
export function normalizePhoneDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '').replace(/^00/, '');
}

/**
 * تحويل إدخال رقم إلى معرّف واتساب فردي، أو خطأ عربي واضح.
 * يرفض: الفراغ، القصر/الطول غير المعقول، وأي إدخال يحمل معرّف مجموعة.
 */
export function phoneToJid(
  raw: string
): { ok: true; digits: string; jid: string } | { ok: false; error: string } {
  const input = String(raw || '').trim();
  if (!input) return { ok: false, error: 'أدخل رقم الهاتف أولاً' };
  if (input.includes('@g.us')) return { ok: false, error: 'هذا معرّف مجموعة — المحادثة الجديدة للأفراد فقط' };
  const digits = normalizePhoneDigits(input);
  if (digits.length < 7 || digits.length > 15) {
    return { ok: false, error: 'صيغة الرقم غير صالحة — أدخل الرقم بالصيغة الدولية (مثال: 9639xxxxxxxx)' };
  }
  return { ok: true, digits, jid: `${digits}@s.whatsapp.net` };
}

/** تحقق من جسم طلب بدء المحادثة { phone, instance, contact_name? } */
export function validateStartInput(
  body: any
): { ok: true; value: { digits: string; jid: string; instance: string; contactName?: string } } | { ok: false; error: string } {
  const instance = typeof body?.instance === 'string' ? body.instance.trim() : '';
  if (!instance) return { ok: false, error: 'اختر خط الإرسال أولاً' };
  const phone = phoneToJid(typeof body?.phone === 'string' ? body.phone : '');
  if (!phone.ok) return phone;
  const contactName =
    typeof body?.contact_name === 'string' && body.contact_name.trim()
      ? body.contact_name.trim().slice(0, 120)
      : undefined;
  return { ok: true, value: { digits: phone.digits, jid: phone.jid, instance, contactName } };
}

/**
 * رسم نتيجة Evolution ‏(POST /chat/whatsappNumbers) إلى حكم واحد نظيف.
 * أشكال الرد المتوقعة: مصفوفة [{ exists, jid, number }] (وقد تُغلَّف).
 * أي شكل غير مفهوم = «تعذّر الفحص» لا «غير موجود» — لا نختلق حكماً.
 */
export function mapWhatsAppCheck(
  data: any,
  digits: string
): { state: 'exists'; jid: string } | { state: 'missing' } | { state: 'unknown' } {
  const list: any[] = Array.isArray(data)
    ? data
    : Array.isArray(data?.response)
      ? data.response
      : Array.isArray(data?.data)
        ? data.data
        : [];
  if (list.length === 0) return { state: 'unknown' };
  const entry =
    list.find((e) => normalizePhoneDigits(String(e?.number || '')) === digits) || list[0];
  if (!entry || typeof entry.exists !== 'boolean') return { state: 'unknown' };
  if (!entry.exists) return { state: 'missing' };
  const jid = typeof entry.jid === 'string' && entry.jid.includes('@') ? entry.jid : `${digits}@s.whatsapp.net`;
  return { state: 'exists', jid };
}
