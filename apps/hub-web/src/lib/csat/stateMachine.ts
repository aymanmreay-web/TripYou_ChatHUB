/**
 * آلة حالات طلب اعتماد الحلّ (CSAT-1) — دوال نقية.
 *
 * سير العمل المعتمد من المالك (2026-11-23): «محلولة» لا تُنفَّذ مباشرة؛
 * الموظف يضغط «طلب حلّ» فينشأ طلب pending، والمشرف يعتمد أو يرفض:
 *   pending --approve--> approved  (المحادثة تُحلّ، وعندها فقط يُرسل CSAT)
 *   pending --reject-->  rejected  (المحادثة تعود للعمل المفتوح)
 * أي قرار على طلب غير pending باطل — الاعتماد المزدوج مستحيل بنيوياً
 * (وفي الخادم يُفرض أيضاً بتحديث ذرّي مشروط بـ status='pending' +
 * فهرس فريد جزئي في مقترح قاعدة البيانات).
 */

export type ResolutionRequestStatus = 'pending' | 'approved' | 'rejected';
export type ResolutionDecision = 'approve' | 'reject';

export const RESOLUTION_STATUSES: ResolutionRequestStatus[] = ['pending', 'approved', 'rejected'];

/** هل يمكن إنشاء طلب حلّ جديد لهذه المحادثة؟ */
export function canRequestResolution(input: {
  conversationStatus: string;
  hasPendingRequest: boolean;
}): { ok: true } | { ok: false; error: string } {
  if (input.conversationStatus === 'resolved') {
    return { ok: false, error: 'المحادثة محلولة أصلاً' };
  }
  if (input.hasPendingRequest) {
    return { ok: false, error: 'يوجد طلب حلّ قيد الانتظار لهذه المحادثة' };
  }
  return { ok: true };
}

/** هل يمكن البتّ في الطلب؟ القرار لمرة واحدة فقط من pending */
export function canDecide(status: string): boolean {
  return status === 'pending';
}

/** الحالة التالية بعد قرار — null تعني انتقالاً باطلاً (قرار مكرر/متأخر) */
export function nextStatusAfterDecision(
  status: string,
  decision: ResolutionDecision
): ResolutionRequestStatus | null {
  if (!canDecide(status)) return null;
  return decision === 'approve' ? 'approved' : 'rejected';
}

/** حالة المحادثة بعد القرار: اعتماد ⇒ resolved؛ رفض ⇒ تعود للعمل (in_progress) */
export function conversationStatusAfterDecision(decision: ResolutionDecision): 'resolved' | 'in_progress' {
  return decision === 'approve' ? 'resolved' : 'in_progress';
}

export const RESOLUTION_STATUS_LABELS: Record<ResolutionRequestStatus, string> = {
  pending: 'بانتظار الاعتماد',
  approved: 'معتمد — حُلّت المحادثة',
  rejected: 'مرفوض — عادت للعمل',
};
