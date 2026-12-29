/**
 * مظهر التوقيع — التحويلات النصية النقية (قرار المالك 2026-12-01 21:57،
 * لوحة signature-options-v4). آليات المالك حرفياً:
 *   عريض        → تغليف سطر التوقيع بـ *…*
 *   مائل        → تغليف سطر التوقيع بـ _…_
 *   عريض + مائل → *_…_*
 *   مونوسبيس    → تغليف بـ ```…``` (يُلغي أثر العريض/المائل داخل واتساب)
 *   خط فاصل     → سطر أفقي من «─» فوق سطر التوقيع
 * أسلوبا «داخل مربع» و«في مربع أخضر» أسلوبا عرض في المنصة (كتلة التوقيع
 * أسفل الفقاعة) — نص واتساب لا يحمل مربعاً مرسوماً، فيخرج السطر كما هو
 * (مع الفاصل/العريض/المائل إن اختارها المدير). الخط كذلك عرضٌ منصّي فقط.
 *
 * كل الخيارات مطفأة/عادية ⇒ الناتج هو سطر التوقيع الخام حرفياً —
 * توافق كامل مع سلوك ما قبل الحزمة.
 */
import { SignaturePolicy, SignatureStyle } from './types';

export interface SignatureAppearance {
  separator: boolean;
  style: SignatureStyle;
  bold: boolean;
  italic: boolean;
  /** خط العرض داخل المنصة فقط ('' = خط التطبيق الافتراضي) */
  font: string;
}

export const DEFAULT_APPEARANCE: SignatureAppearance = {
  separator: false,
  style: 'plain',
  bold: false,
  italic: false,
  font: '',
};

/** سطر الفاصل الأفقي فوق التوقيع — أحرف رسم صناديق متصلة العرض */
export const SIGNATURE_SEPARATOR_LINE = '─'.repeat(20);

const STYLES: SignatureStyle[] = ['plain', 'box', 'greenBox', 'mono'];

export function normalizeSignatureStyle(v: unknown): SignatureStyle {
  return STYLES.includes(v as SignatureStyle) ? (v as SignatureStyle) : 'plain';
}

/** اشتقاق المظهر من سياسة (كاملة أو جزئية) — غياب الحقول = الافتراضات */
export function appearanceFromPolicy(
  policy?: Partial<SignaturePolicy> | null
): SignatureAppearance {
  if (!policy) return { ...DEFAULT_APPEARANCE };
  return {
    separator: policy.sigSeparator === true,
    style: normalizeSignatureStyle(policy.sigStyle),
    bold: policy.sigBold === true,
    italic: policy.sigItalic === true,
    font: typeof policy.sigFont === 'string' ? policy.sigFont : '',
  };
}

/** هل أي تحويل نصي مُفعَّل؟ (الفاصل أو المونو أو العريض أو المائل) */
export function hasTextStyling(a: SignatureAppearance): boolean {
  return a.separator || a.style === 'mono' || a.bold || a.italic;
}

/**
 * تطبيق المظهر على سطر التوقيع الخام فينتج شريحة التوقيع كما تُرسَل
 * في نص الرسالة/التعليق باستخدام رموز واتساب الأصلية:
 *   box      → تغليف بـ `…` (يظهر داخل مستطيل رمادي في واتساب)
 *   greenBox → اقتباس واتساب `> …` (كتلة بارزة بحد جانبي داخل واتساب)
 *   mono     → تغليف بـ ```…``` (خط أحادي داخل مستطيل)
 */
export function styleSignatureText(plain: string, a: SignatureAppearance): string {
  const sig = (plain || '').trim();
  if (!sig) return '';
  let wrapped = sig;
  if (a.style === 'mono') {
    wrapped = '```' + sig + '```';
  } else if (a.style === 'box') {
    const inner = a.bold && a.italic ? '*_' + sig + '_*' : a.bold ? '*' + sig + '*' : a.italic ? '_' + sig + '_' : sig;
    wrapped = '`' + inner + '`';
  } else if (a.style === 'greenBox') {
    const inner = a.bold && a.italic ? '*_' + sig + '_*' : a.bold ? '*' + sig + '*' : a.italic ? '_' + sig + '_' : sig;
    wrapped = '> ' + inner;
  } else if (a.bold && a.italic) {
    wrapped = '*_' + sig + '_*';
  } else if (a.bold) {
    wrapped = '*' + sig + '*';
  } else if (a.italic) {
    wrapped = '_' + sig + '_';
  }
  return a.separator ? SIGNATURE_SEPARATOR_LINE + '\n' + wrapped : wrapped;
}

/** هل السطر سطر فاصل أفقي فقط؟ (للعرض/الفك — لا يُعدّ محتوى توقيع) */
export function isSeparatorLine(line: string): boolean {
  return /^[─—―-]{3,}$/.test((line || '').trim());
}

/**
 * فكّ تغليف المظهر عن شريحة توقيع مخزّنة/مستخرجة لغرض العرض فقط:
 * يسقط سطر الفاصل ويزيل أغلفة ``` و* و_ الخارجية فيعيد السطر الخام.
 * نص بلا تغليف يعود كما هو حرفياً.
 */
export function stripSignatureMarkup(signature?: string | null): string {
  const raw = (signature || '').trim();
  if (!raw) return '';
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !isSeparatorLine(l));
  const line = lines.length ? lines[lines.length - 1] : '';
  return line.replace(/^>\s*/, '').replace(/^[*_`]+/, '').replace(/[*_`]+$/, '').trim();
}
