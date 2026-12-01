/**
 * P9: قرار تصعيد SLA — دالة نقية يستهلكها مسار /api/conversations/sla-breach
 * (التحقق والادّعاء الذرّي في المسار نفسه؛ القرار هنا).
 *
 * التجاوز = حالة ينطبق عليها العدّاد + آخر رسالة عميل أقدم من العتبة
 * الحرجة (10د — نفس SLA_CRITICAL_MIN الذي يلوّن العدّاد أحمر) + لم يردّ
 * موظف بعدها + لم يُبلَّغ عن نافذة الانتظار هذه بعد. رسالة عميل أحدث من
 * لحظة الإبلاغ تفتح نافذة جديدة تلقائياً (إعادة تسلّح بالمقارنة الزمنية).
 */
import { slaAppliesTo, SLA_CRITICAL_MIN } from './uiMaps';
import type { ConversationStatus } from '../../types';

export const SLA_BREACH_THRESHOLD_MIN = SLA_CRITICAL_MIN;

export interface SlaBreachInput {
  status: ConversationStatus;
  /** آخر رسالة عميل (epoch ms أو ISO) — غيابها = لا انتظار أصلاً */
  lastCustomerMessageAt: string | number | null | undefined;
  /** اتجاه أحدث رسالة في المحادثة — 'out' تعني أن موظفاً ردّ فأُغلقت النافذة */
  lastDirection: 'in' | 'out' | null;
  /** لحظة إبلاغ النافذة الحالية (من hub.conversations.sla_breach_notified_at) */
  notifiedAt: string | null | undefined;
}

function toMs(v: string | number | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : new Date(v).getTime();
  return Number.isFinite(n) ? n : null;
}

export function isSlaBreached(input: SlaBreachInput, now: Date = new Date()): boolean {
  if (!slaAppliesTo(input.status)) return false;
  if (input.lastDirection === 'out') return false;
  const lastCustomer = toMs(input.lastCustomerMessageAt);
  if (lastCustomer == null) return false;
  const ageMin = (now.getTime() - lastCustomer) / 60000;
  if (ageMin < SLA_BREACH_THRESHOLD_MIN) return false;
  const notified = toMs(input.notifiedAt);
  if (notified != null && notified >= lastCustomer) return false; // أُبلغ عن هذه النافذة
  return true;
}
