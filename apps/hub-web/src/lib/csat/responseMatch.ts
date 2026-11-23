/**
 * مطابقة ردود الرضا الواردة (CSAT-1) — دوال نقية.
 *
 * كل زر/خيار يرسله النظام يحمل معرّفاً مشفّراً بالحالة لا بالتسمية:
 *   تقييم:  csat|<templateKey>|<state>     مثال: csat|tri_quick|excellent
 *   سبب:    csatr|<reasonKey>              مثال: csatr|slow
 * ردّ العميل يصل عبر ويب هوك Evolution كرسالة تفاعلية
 * (buttonsResponseMessage / listResponseMessage) فيُستخرج المعرّف من
 * الحمولة الخام، ويُطابَق في الخادم مع آخر إرسال معلّق لنفس المحادثة.
 * لأن المعرّف يحمل الحالة، تبقى الدرجة صحيحة مهما عدّل المدير التسميات.
 */
import { optionDef, reasonDef, templateDef } from './templates';

export type ParsedCsatReply =
  | { kind: 'rating'; templateKey: string; state: string }
  | { kind: 'reason'; reasonKey: string };

export function ratingReplyId(templateKey: string, state: string): string {
  return `csat|${templateKey}|${state}`;
}

export function reasonReplyId(reasonKey: string): string {
  return `csatr|${reasonKey}`;
}

/** تحليل معرّف ردّ — null لأي معرّف ليس من نظام الرضا أو يحمل حالة/قالباً غير معروف */
export function parseCsatReplyId(id: unknown): ParsedCsatReply | null {
  if (typeof id !== 'string') return null;
  const parts = id.split('|');
  if (parts[0] === 'csat' && parts.length === 3) {
    const [, templateKey, state] = parts;
    if (!templateDef(templateKey)) return null;
    if (!optionDef(templateKey, state)) return null;
    return { kind: 'rating', templateKey, state };
  }
  if (parts[0] === 'csatr' && parts.length === 2) {
    const reasonKey = parts[1];
    if (!reasonDef(reasonKey)) return null;
    return { kind: 'reason', reasonKey };
  }
  return null;
}

/**
 * استخراج معرّف الرد التفاعلي من كائن message في حمولة Evolution v2.
 * يدعم أزرار الرد وقوائم الاختيار وأزرار القوالب القديمة.
 */
export function extractInteractiveReplyId(message: any): string | null {
  if (!message || typeof message !== 'object') return null;
  const btn = message.buttonsResponseMessage;
  if (btn?.selectedButtonId) return String(btn.selectedButtonId);
  const list = message.listResponseMessage;
  const rowId = list?.singleSelectReply?.selectedRowId;
  if (rowId) return String(rowId);
  const tpl = message.templateButtonReplyMessage;
  if (tpl?.selectedId) return String(tpl.selectedId);
  return null;
}

/** النص المعروض الذي اختاره العميل (يُخزَّن خاماً بجانب الدرجة الموحّدة) */
export function extractInteractiveDisplayText(message: any): string | null {
  if (!message || typeof message !== 'object') return null;
  const btn = message.buttonsResponseMessage;
  if (btn?.selectedDisplayText) return String(btn.selectedDisplayText);
  const list = message.listResponseMessage;
  if (list?.title) return String(list.title);
  const tpl = message.templateButtonReplyMessage;
  if (tpl?.selectedDisplayText) return String(tpl.selectedDisplayText);
  return null;
}
