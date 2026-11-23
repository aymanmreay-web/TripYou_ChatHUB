/**
 * أسماء الأدوار للتواقيع (SIG-FIX) — منطق نقي قابل للاختبار.
 *
 * تاريخ العطل: صفحة سياسة التواقيع كانت تطلب عمود roles.name_ar غير
 * الموجود فانهارت بقراءة الأدوار كلها. أمر المالك إصلاحاً مزدوجاً:
 * وكيل DB-FIX يضيف العمود حياً في hub.roles معبّأً بالأسماء العربية
 * الرسمية، وهذا الكود يقرأه كمصدر أول — مع سلسلة سقوط دفاعية حتى يعمل
 * قبل وصول العمود وبعده دون أي انهيار:
 *   1) name_ar من القاعدة (المصدر الرسمي بعد DB-FIX).
 *   2) title_ar من القاعدة (العمود الحيّ الأصلي، اصطلاح بقية التطبيق).
 *   3) خريطة AR.roles في lib/i18n/ar.ts بحسب مفتاح الدور.
 *   4) مفتاح الدور نفسه (ملاذ أخير — لا يحدث مع الأدوار الحية).
 */
import { AR } from '../i18n/ar';

export interface SignatureRole {
  id: string;
  key: string;
  /** الاسم العربي المعروض */
  name: string;
}

/** صف دور كما يأتي من قاعدة البيانات (name_ar قد يغيب قبل هبوط DB-FIX) */
export interface RoleDbRow {
  id: string;
  key: string;
  name_ar?: string | null;
  title_ar?: string | null;
}

/** الاسم العربي للدور بحسب سلسلة السقوط الموثّقة أعلاه */
export function roleDisplayName(
  key: string,
  nameAr?: string | null,
  titleAr?: string | null,
): string {
  const fromNameAr = (nameAr ?? '').trim();
  if (fromNameAr) return fromNameAr;
  const fromTitleAr = (titleAr ?? '').trim();
  if (fromTitleAr) return fromTitleAr;
  const fromMap = (AR.roles as Record<string, string>)[key];
  return fromMap || key;
}

/** تحويل صفوف الأدوار الخام إلى شكل العرض، مرتّبة بحسب المفتاح لثبات الواجهة */
export function mapRoleRows(rows: RoleDbRow[] | null | undefined): SignatureRole[] {
  return (rows ?? [])
    .map((r) => ({ id: r.id, key: r.key, name: roleDisplayName(r.key, r.name_ar, r.title_ar) }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * هل الخطأ هو «عمود name_ar غير موجود» تحديداً؟ عندها تعيد طبقة الخدمة
 * المحاولة بدونه (سلسلة السقوط) بدل إسقاط القراءة كلها — الدرس المباشر
 * من العطل الأصلي: غياب عمود اختياري لا يُسقط شاشة كاملة.
 */
export function isMissingNameArColumn(error: any): boolean {
  const msg = String(error?.message || '');
  return msg.includes('name_ar') && (msg.includes('does not exist') || error?.code === '42703');
}
