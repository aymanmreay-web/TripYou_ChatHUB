/**
 * WP6 (G22): توحيد عربي لبحث داخل المحادثة — يعمل على الرسائل المجلوبة
 * دون أي ترحيل قاعدة (العمود الموحّد وفهرس pg_trgm مقترح Q-022 للتوسّع).
 *
 * التوحيد: إزالة التشكيل والتطويل، توحيد الألف (أ إ آ ٱ → ا)، الياء
 * (ى ئ → ي)، التاء المربوطة (ة → ه)، الواو (ؤ → و)، والأرقام العربية
 * المشرقية (0-9) والفارسية (۰-۹) إلى لاتينية، وحروف لاتينية صغيرة.
 * تُبنى خريطة فهارس من النص الموحّد إلى النص الأصلي حتى تبقى التظليلات
 * على مواضعها الصحيحة رغم حذف التشكيل.
 */

export interface NormalizedText {
  text: string;
  /** map[i] = فهرس الحرف الأصلي المقابل لحرف النص الموحّد رقم i */
  map: number[];
}

const DIACRITICS = /[ً-ٰٟ]/;

function normalizeChar(ch: string): string {
  if (DIACRITICS.test(ch) || ch === 'ـ') return '';
  switch (ch) {
    case 'أ':
    case 'إ':
    case 'آ':
    case 'ٱ':
      return 'ا';
    case 'ى':
    case 'ئ':
      return 'ي';
    case 'ة':
      return 'ه';
    case 'ؤ':
      return 'و';
    default:
      break;
  }
  const code = ch.charCodeAt(0);
  if (code >= 0x660 && code <= 0x669) return String(code - 0x660); // 0-9
  if (code >= 0x6f0 && code <= 0x6f9) return String(code - 0x6f0); // ۰-۹
  return ch.toLowerCase();
}

export function normalizeArabicWithMap(input: string): NormalizedText {
  const out: string[] = [];
  const map: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const n = normalizeChar(input[i]);
    if (n) {
      out.push(n);
      map.push(i);
    }
  }
  return { text: out.join(''), map };
}

export function normalizeArabic(input: string): string {
  return normalizeArabicWithMap(input).text;
}

export interface TextMatch {
  /** بداية التطابق في النص الأصلي */
  start: number;
  /** نهاية التطابق (غير شاملة) في النص الأصلي */
  end: number;
}

/** كل تطابقات الاستعلام داخل نص واحد — بمواضع النص الأصلي جاهزة للتظليل */
export function findMatchesInText(body: string, query: string): TextMatch[] {
  const q = normalizeArabic(query).trim();
  if (!q || !body) return [];
  const { text, map } = normalizeArabicWithMap(body);
  const matches: TextMatch[] = [];
  let from = 0;
  for (;;) {
    const idx = text.indexOf(q, from);
    if (idx < 0) break;
    const start = map[idx];
    const lastNorm = idx + q.length - 1;
    const end = (map[lastNorm] ?? start) + 1;
    matches.push({ start, end });
    from = idx + Math.max(1, q.length);
  }
  return matches;
}

export interface MessageMatch {
  messageId: string;
  /** رقم التطابق داخل الرسالة (0-based) */
  ordinalInMessage: number;
  match: TextMatch;
}

/** تطابقات مرتبة عبر قائمة رسائل — لعدّاد البحث والتنقل بالأسهم.
 *  spec E: الرسائل المحذوفة للجميع (is_deleted) مستثناة من البحث
 *  داخل المحادثة دائماً — شاهدة الحذف ليست محتوى قابلاً للبحث. */
export function findMatchesInMessages<T extends { id: string; body: string; is_deleted?: boolean }>(
  messages: T[],
  query: string
): MessageMatch[] {
  const out: MessageMatch[] = [];
  for (const m of messages) {
    if (m.is_deleted) continue;
    const ms = findMatchesInText(m.body || '', query);
    ms.forEach((match, i) => out.push({ messageId: m.id, ordinalInMessage: i, match }));
  }
  return out;
}
