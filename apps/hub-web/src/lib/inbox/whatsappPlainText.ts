/**
 * نصّ عادي من تنسيق واتساب — لنطاقات العرض المضغوطة (معاينة قائمة
 * المحادثات في الجوال). يعكس قواعد المحلّل المحافظ في whatsappText.tsx
 * بحذافيرها (نفس isWordChar وfindClosing): أزواج العلامات المغلقة
 * (*عريض* _مائل_ ~مشطوب~ وكتل ```) تُزال علاماتها ويبقى محتواها،
 * والعلامات غير المغلقة أو الملاصقة لحروف الكلمات تبقى حرفية كما هي —
 * فلا يظهر للمستخدم أيّ marker خام من رسالة مهيّأة، ولا يُشوَّه نصّ
 * عاديّ يحمل نجمة عرضية.
 */

function isWordChar(ch: string): boolean {
  if (!ch) return false;
  const c = ch.codePointAt(0) ?? 0;
  return (
    (c >= 0x30 && c <= 0x39) || // 0-9
    (c >= 0x41 && c <= 0x5a) || // A-Z
    (c >= 0x61 && c <= 0x7a) || // a-z
    c === 0x5f || // _
    (c >= 0x00c0 && c <= 0x024f) || // لاتينية موسّعة
    (c >= 0x0400 && c <= 0x04ff) || // كيريلية
    (c >= 0x0590 && c <= 0x05ff) || // عبرية
    (c >= 0x0600 && c <= 0x06ff) || // عربية
    (c >= 0x0750 && c <= 0x077f) || // عربية مكمّلة
    (c >= 0x08a0 && c <= 0x08ff) || // عربية موسّعة
    (c >= 0x4e00 && c <= 0x9fff) // صينية موحّدة
  );
}

/** نفس قاعدة الإغلاق في whatsappText.tsx: الفتح لا يلاصق حرف كلمة قبله
 *  ولا فراغاً بعده، والإغلاق لا يسبقه فراغ ولا يلاصقه حرف كلمة بعده. */
function findClosing(text: string, open: number, marker: string): number {
  const prev = open > 0 ? text[open - 1] : '';
  if (prev && isWordChar(prev)) return -1;
  const next = text[open + 1];
  if (!next || /\s/.test(next) || next === marker) return -1;
  for (let j = open + 2; j < text.length; j++) {
    if (text[j] !== marker) continue;
    const before = text[j - 1];
    if (/\s/.test(before)) continue;
    const after = j + 1 < text.length ? text[j + 1] : '';
    if (after && isWordChar(after)) continue;
    return j;
  }
  return -1;
}

function stripInline(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '*' || ch === '_' || ch === '~') {
      const close = findClosing(text, i, ch);
      if (close > i) {
        out += stripInline(text.slice(i + 1, close));
        i = close + 1;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

/**
 * يحوّل نصّ رسالة بتنسيق واتساب إلى نصّ عاديّ بسطر واحد صالح للمعاينة:
 * كتل ``` تُفكّ ويُحتفظ بمحتواها، والعلامات المزدوجة تُزال، والأسطر
 * والمسافات المتتالية تُضغط إلى فراغ واحد.
 */
export function stripWhatsAppFormatting(raw: string): string {
  if (!raw) return '';
  let text = raw;
  // كتل الشيفرة ```...``` — يُحتفظ بالمحتوى وتُزال الأسوار
  text = text.replace(/```([\s\S]*?)```/g, ' $1 ');
  // سور أخير غير مغلق: تُزال علامته ويبقى ما بعده نصاً
  text = text.replace(/```/g, ' ');
  text = stripInline(text);
  return text.replace(/\s+/g, ' ').trim();
}
