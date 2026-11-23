/**
 * C-1 — بوابة الإطلاق (دوال نقية): القرار الواحد الذي يراجعه كل من
 * مسار API (عند الإرسال/الاستئناف) ومحرك التشغيل (قبل أي إرسال فعلي)،
 * فلا طريق يلتفّ على الموافقة أو على حدود المحرك.
 */
import { ENGINE_SUPPORTED_MODES, type ApprovalState, type CampaignMode } from './types';

export function normalizeApproval(raw: unknown): ApprovalState {
  if (!raw || typeof raw !== 'object') return { status: 'not_required' };
  const r = raw as Record<string, any>;
  const status = ['not_required', 'pending', 'approved', 'rejected'].includes(r.status)
    ? (r.status as ApprovalState['status'])
    : 'not_required';
  return {
    status,
    by: typeof r.by === 'string' ? r.by : null,
    at: typeof r.at === 'string' ? r.at : null,
    note: typeof r.note === 'string' ? r.note : null,
    reasons: Array.isArray(r.reasons) ? r.reasons.filter((x) => typeof x === 'string') : [],
  };
}

export interface GateResult {
  allowed: boolean;
  reason: string | null;
  /** نوع الحظر لتصنيف الإشعارات والسجل */
  kind: 'approval_pending' | 'approval_rejected' | 'mode_not_supported' | null;
}

/** هل تستطيع هذه الحملة الإرسال الآن من جهة الموافقة والنمط؟ */
export function launchGate(campaign: { mode?: unknown; approval?: unknown }): GateResult {
  const mode = (typeof campaign.mode === 'string' ? campaign.mode : 'classic') as CampaignMode;
  if (!ENGINE_SUPPORTED_MODES.includes(mode)) {
    return {
      allowed: false,
      kind: 'mode_not_supported',
      reason: 'نمط هذه الحملة غير مدعوم في المحرك الحالي بعد (يصل مع حزمة التسلسلات C-2)',
    };
  }
  const approval = normalizeApproval(campaign.approval);
  if (approval.status === 'pending') {
    return { allowed: false, kind: 'approval_pending', reason: 'الحملة بانتظار موافقة الإطلاق من حامل صلاحية campaigns.approve' };
  }
  if (approval.status === 'rejected') {
    return { allowed: false, kind: 'approval_rejected', reason: `رُفض إطلاق هذه الحملة${approval.note ? `: ${approval.note}` : ''}` };
  }
  return { allowed: true, reason: null, kind: null };
}
