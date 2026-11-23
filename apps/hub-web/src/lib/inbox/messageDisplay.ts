/**
 * فصل التوقيع عن نص الرسالة لغرض العرض فقط (القسم 8 + 17-د من الخطة).
 *
 * مصدر النص: الحقل signature إن وُجد، وإلا استخراج من ذيل body بالنمط
 * المعتمد (extractSignatureFromBody)، لأن الرسائل المخزنة تحمل توقيعها
 * داخل النص. لا تُعدَّل أي رسالة ولا أي سجل مخزّن — دالة نقية للعرض،
 * فلا فرق بين رسالة حديثة (بحقل) وقديمة (باستخراج).
 */
import { extractSignatureFromBody } from '../signatures/composeSignature';
import type { ChatMessage } from '../../types';

export interface DisplayMessage {
  body: string;
  signature?: string;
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
