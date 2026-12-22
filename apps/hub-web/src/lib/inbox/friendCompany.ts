/**
 * @task قواعد مجموعة «شركة صديقة»: تعطيل الإسناد والحالة وطلب الحل وSLA وعدّاد غير المجابة (الحزمة 4)
 */
export const FRIEND_COMPANY_CATEGORY = 'friend_company';

export function isFriendCompanyGroup(category: string | null | undefined): boolean {
  return (category || '').trim() === FRIEND_COMPANY_CATEGORY;
}

export function assertWorkflowAllowedForGroup(
  category: string | null | undefined,
  action: 'assign' | 'status' | 'resolution_request' | 'sla'
): { allowed: boolean; reason?: string } {
  if (!isFriendCompanyGroup(category)) return { allowed: true };
  const map: Record<typeof action, string> = {
    assign: 'الإسناد معطّل تلقائياً لمجموعات «شركة صديقة»',
    status: 'تغيير الحالة معطّل تلقائياً لمجموعات «شركة صديقة»',
    resolution_request: 'طلب الحل معطّل تلقائياً لمجموعات «شركة صديقة»',
    sla: 'مؤقت الاستجابة معطّل تلقائياً لمجموعات «شركة صديقة»',
  };
  return { allowed: false, reason: map[action] };
}
