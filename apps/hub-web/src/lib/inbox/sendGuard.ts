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
