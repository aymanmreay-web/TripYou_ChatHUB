/**
 * P8: قرارات حارس الإرسال الخادمي — دوال نقية يستهلكها مسار إرسال النص
 * (الفحص الفعلي بالبيانات الحية يتم في المسار نفسه؛ القرار هنا).
 */
import { inSendWindow } from '../campaigns/pacing';
import type { QuietHours } from '../campaigns/protection';

/** هل يُرفض الإرسال الآن بسبب الهدوء؟ التجاوز الصريح وحده يمرّر */
export function quietHoursBlock(
  policy: QuietHours,
  now: Date,
  overrideQuiet: boolean
): boolean {
  if (overrideQuiet) return false;
  if (!policy.enabled) return false;
  return inSendWindow(now, policy.from_hour, policy.to_hour, policy.timezone || 'Asia/Damascus');
}

export type MembershipVerdict = 'member' | 'not_member' | 'unknown';

/**
 * حكم عضوية خطّنا في مجموعة من سجل الأعضاء (hub.whatsapp_group_members):
 * - لا صفوف للخط في هذه المجموعة أصلاً ⇒ unknown (السجل غير متزامن —
 *   ومنها حالات LID حيث لا تُخزَّن أرقام) ⇒ سماح مسجّل، لا رفض أعمى.
 * - رقم الخط بين أرقام الأعضاء على هذا الخط ⇒ member.
 * - صفوف موجودة ورقم الخط غائب عنها ⇒ not_member ⇒ رفض.
 */
export function decideMembership(input: {
  rosterRowCount: number;
  linePhoneDigits: string | null;
  memberPhoneDigits: string[];
}): MembershipVerdict {
  if (!input.linePhoneDigits) return 'unknown';
  if (input.rosterRowCount === 0) return 'unknown';
  return input.memberPhoneDigits.includes(input.linePhoneDigits) ? 'member' : 'not_member';
}

/** أرقام فقط من أي صيغة هاتف مخزّنة */
export function digitsOnly(v: string | null | undefined): string {
  return String(v || '').replace(/[^0-9]/g, '');
}

export type CrossLineVerdict =
  | 'same-line' // خط الإرسال هو خط المحادثة نفسه — لا حارس
  | 'group-exempt' // مجموعة: الإرسال من أي خط عضو سلوك معتمد بلا تنبيه
  | 'undeclared' // العميل لم يصرّح بخط المحادثة (مسار إنشاء/قديم) — لا حسم
  | 'allow' // عبور مصرح ومؤكَّد — يُسمح ويُسجَّل
  | 'confirm-required' // مصرح لكن بلا تأكيد التنبيه الصارم — يُرفض حتى يؤكّد
  | 'block'; // بلا صلاحية inbox.cross_line_send — يُرفض نهائياً

/**
 * حارس الرد عبر الخطوط للمحادثات الفردية (أمر المالك 2026-12-01 21:14):
 * المحادثة الفردية ملك خطّها وحده — الرد عليها من خط آخر لا يحدث
 * بصمت أبداً. موظف بلا صلاحية يُمنع؛ حامل الصلاحية (افتراضياً المدير
 * الأعلى — inbox.cross_line_send ‏super_only) لا يمرّ إلا بعد تأكيد
 * التنبيه الصارم صراحةً (cross_line_confirmed). المجموعات مستثناة
 * كلياً: خيطها مدمج والإرسال من أي خط عضو هو السلوك المعتمد.
 * القرار نقي: المسارات الخادمية تطبّقه بالبيانات الحية، والواجهات
 * تطبّق المرآة نفسها قبل الإرسال.
 */
export function decideCrossLineSend(input: {
  chatJid: string | null | undefined;
  conversationInstance: string | null | undefined;
  sendInstance: string | null | undefined;
  hasPermission: boolean;
  confirmed: boolean;
}): CrossLineVerdict {
  const jid = String(input.chatJid || '');
  if (jid.endsWith('@g.us')) return 'group-exempt';
  const conv = String(input.conversationInstance || '').trim();
  const send = String(input.sendInstance || '').trim();
  if (!conv || !send) return 'undeclared';
  if (conv === send) return 'same-line';
  if (!input.hasPermission) return 'block';
  return input.confirmed ? 'allow' : 'confirm-required';
}

/** هل هذا الـjid مجموعة واتساب؟ (نطاق الدمج وأعلام النسخ كلها) */
export function isGroupJid(jid: string | null | undefined): boolean {
  return String(jid || '').endsWith('@g.us');
}
