/**
 * بحث عربي موحّد (spec D) — مكتبة نقية بلا أي اعتماديات:
 * تُستخدَم في تصفية قائمة المحادثات (العنوان + معاينة آخر رسالة + الهاتف)
 * وفي البحث داخل المحادثة، حتى يطابق «احمد» كلمةَ «أحمد» ويطابق الرقم
 * اللاتيني نظيره العربي المشرقي.
 *
 * قواعد التوحيد:
 *  - الهمزات: أ إ آ ٱ → ا
 *  - التاء المربوطة: ة → ه
 *  - الياء: ى → ي (وئ → ي، ؤ → و لاتساق بحث الأسماء)
 *  - حذف التشكيل (U+064B–U+065F وU+0670) والتطويل (ـ U+0640)
 *  - الأرقام العربية المشرقية ٠-٩ (U+0660–U+0669) والفارسية ۰-۹
 *    (U+06F0–U+06F9) → لاتينية 0-9
 *  - الحروف اللاتينية إلى صغيرة (lowercase)
 */

const DIACRITICS = /[ً-ٰٟ]/;
const TATWEEL = 'ـ';

function normalizeChar(ch: string): string {
  if (DIACRITICS.test(ch) || ch === TATWEEL) return '';
  switch (ch) {
    case 'أ':
    case 'إ':
    case 'آ':
    case 'ٱ':
      return 'ا';
    case 'ة':
      return 'ه';
    case 'ى':
    case 'ئ':
      return 'ي';
    case 'ؤ':
      return 'و';
    default:
      break;
  }
  const code = ch.charCodeAt(0);
  if (code >= 0x660 && code <= 0x669) return String(code - 0x660); // ٠-٩
  if (code >= 0x6f0 && code <= 0x6f9) return String(code - 0x6f0); // ۰-۹
  return ch.toLowerCase();
}

/** توحيد نص عربي/مختلط لمقارنة البحث — يرجع '' للنصوص الفارغة/الغائبة */
export function normalizeArabic(text: string | null | undefined): string {
  if (!text) return '';
  let out = '';
  for (let i = 0; i < text.length; i++) out += normalizeChar(text[i]);
  return out;
}

/**
 * هل يحتوي النص على الاستعلام بعد توحيد الطرفين؟
 * استعلام فارغ (أو يذوب كله في التوحيد) يطابق كل شيء — سلوك «بلا بحث».
 */
export function arabicIncludes(
  haystack: string | null | undefined,
  needle: string | null | undefined
): boolean {
  const q = normalizeArabic(needle).trim();
  if (!q) return true;
  if (!haystack) return false;
  return normalizeArabic(haystack).includes(q);
}
