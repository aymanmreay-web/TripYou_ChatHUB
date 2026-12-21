/**
 * فصل التوقيع عن نص الرسالة لغرض العرض فقط (القسم 8 + 17-د من الخطة).
 *
 * مصدر النص: الحقل signature إن وُجد، وإلا استخراج من ذيل body بالنمط
 * المعتمد (extractSignatureFromBody)، لأن الرسائل المخزنة تحمل توقيعها
 * داخل النص. لا تُعدَّل أي رسالة ولا أي سجل مخزّن — دالة نقية للعرض،
 * فلا فرق بين رسالة حديثة (بحقل) وقديمة (باستخراج).
 */
import { extractSignatureFromBody } from '../signatures/composeSignature';
import { stripSignatureMarkup } from '../signatures/appearance';
import type { ChatMessage } from '../../types';

export interface DisplayMessage {
  body: string;
  signature?: string;
}

export interface SignatureParts {
  /** اسم الموقّع (الجزء الأول) */
  name: string;
  /** تسمية الخط إن وُجدت (آخر جزء يبدأ بـ«واتساب») */
  lineLabel?: string;
}

/**
 * يفكك سطر التوقيع المعتمد «الاسم · ● · واتساب الخط» إلى اسم وخط
 * لعرضه في سطر التعريف أسفل الفقاعة (WP5 — G14): الاسم أول جزء،
 * والخط آخر جزء إن بدأ بـ«واتساب»، ونقطة اللون الحرفية تُستبدل عند
 * العرض بنقطة ملوّنة بمتغير الثيم. دالة نقية.
 */
export function parseSignatureLine(signature?: string): SignatureParts | undefined {
  // مظهر التوقيع (2026-12-01): الشريحة المخزّنة قد تحمل سطر الفاصل
  // وتغليف واتساب (``` / * / _) — يُفكّ التغليف قبل التفكيك فتبقى
  // رقائق الاسم/الخط نظيفة كما كانت للتوقيعات العادية حرفياً.
  const raw = stripSignatureMarkup(signature);
  if (!raw) return undefined;
  const parts = raw
    .split(/\s·\s|\s—\s/)
    .map((p) => p.trim())
    .filter((p) => p && p !== '●');
  if (parts.length === 0) return undefined;
  const last = parts[parts.length - 1];
  const lineLabel = parts.length > 1 && last.startsWith('واتساب') ? last : undefined;
  return { name: parts[0], lineLabel };
}

export function resolveDisplayMessage(
  msg: Pick<ChatMessage, 'body' | 'signature'>
): DisplayMessage {
  const stored = msg.signature?.trim();
  if (stored) {
    return { body: msg.body, signature: msg.signature as string };
  }
  const extracted = extractSignatureFromBody(msg.body);
  if (extracted) {
    return { body: extracted.body, signature: extracted.signature };
  }
  return { body: msg.body, signature: undefined };
}
