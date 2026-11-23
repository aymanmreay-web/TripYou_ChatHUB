/**
 * C-1 — درجة صحة الخط v1 (دراسة الحملات §7-ج): درجة 0–100 محسوبة من
 * مكونات حقيقية قابلة للعرض والتشخيص، بأوزان إشراف يدوي موثّقة هنا.
 * التغذية الآلية المضبوطة بالبيانات وضبط العتبات من الميدان = C-3.
 * الدرجة تغذي: التدوير المرجّح، شارات منتقي الخطوط، وبطاقة التشخيص.
 */
import type { LineHealth, LineHealthInputs } from './types';

export const HEALTH_BAND_LABELS: Record<LineHealth['band'], string> = {
  healthy: 'سليمة',
  good: 'جيدة',
  fragile: 'هشّة',
  risky: 'خطر',
};

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

/**
 * حساب الدرجة:
 * - حالة الحظر = 0 نهائياً؛ الانقطاع يحدّها بـ20؛ الانتظار/QR بـ40.
 * - معدل الفشل 7 أيام: حتى −40 (10% فشل = −40).
 * - معدل الانسحاب 7 أيام: حتى −25 (2% انسحاب = −25).
 * - أحداث سلبية (حظر/انقطاع): −7 لكل حدث حتى −21.
 * - التسخين الجاري: −10 (حذر تشغيلي لا عيب).
 * - نسبة الردود: مكافأة حتى +10 عند ≥30% (إشارة تفاعل عكسية إيجابية).
 */
export function computeLineHealth(input: LineHealthInputs, minForCampaign = 30): LineHealth {
  const components: LineHealth['components'] = [];
  let score = 100;

  const failRate = clamp01(input.failure_rate_7d);
  const failPenalty = Math.min(40, failRate * 400);
  if (failPenalty > 0) {
    components.push({
      key: 'failure_rate',
      label: 'معدل فشل الإرسال (7 أيام)',
      effect: -Math.round(failPenalty),
      detail: `${(failRate * 100).toFixed(1)}% من محاولات الإرسال فشلت`,
    });
    score -= failPenalty;
  }

  const optRate = clamp01(input.optout_rate_7d);
  const optPenalty = Math.min(25, optRate * 1250);
  if (optPenalty > 0) {
    components.push({
      key: 'optout_rate',
      label: 'معدل الانسحاب (7 أيام)',
      effect: -Math.round(optPenalty),
      detail: `${(optRate * 100).toFixed(2)}% من المستلمين انسحبوا`,
    });
    score -= optPenalty;
  }

  const evPenalty = Math.min(21, Math.max(0, input.negative_events_7d) * 7);
  if (evPenalty > 0) {
    components.push({
      key: 'negative_events',
      label: 'أحداث سلبية على الخط (7 أيام)',
      effect: -evPenalty,
      detail: `${input.negative_events_7d} حدث حظر/انقطاع مسجل`,
    });
    score -= evPenalty;
  }

  if (input.in_warmup) {
    components.push({
      key: 'warmup',
      label: 'الخط في فترة التسخين',
      effect: -10,
      detail: 'سقوف مخفّضة حتى اكتمال التسخين',
    });
    score -= 10;
  }

  const replyBonus = Math.min(10, clamp01(input.reply_ratio_7d) * 33);
  if (replyBonus >= 1) {
    components.push({
      key: 'reply_ratio',
      label: 'نسبة الردود (إشارة تفاعل)',
      effect: Math.round(replyBonus),
      detail: `الوارد يعادل ${(clamp01(input.reply_ratio_7d) * 100).toFixed(0)}% من الصادر`,
    });
    score += replyBonus;
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  // حدود الحالة الصلبة
  let statusCap = 100;
  let statusNote: string | null = null;
  if (input.status === 'banned') {
    statusCap = 0;
    statusNote = 'الخط محظور — خارج أي حملة';
  } else if (input.status === 'disconnected' || input.status === 'retired') {
    statusCap = 20;
    statusNote = 'الخط غير متصل حالياً';
  } else if (input.status !== 'connected') {
    statusCap = 40;
    statusNote = 'الخط ليس في حالة اتصال مستقرة';
  }
  if (statusNote) {
    components.push({ key: 'status', label: 'حالة الاتصال', effect: 0, detail: statusNote });
    score = Math.min(score, statusCap);
  }

  const band: LineHealth['band'] = score >= 75 ? 'healthy' : score >= 50 ? 'good' : score >= 30 ? 'fragile' : 'risky';
  const eligible = input.status === 'connected' && score >= minForCampaign;
  return {
    score,
    band,
    band_label: HEALTH_BAND_LABELS[band],
    components,
    eligible_for_campaign: eligible,
    exclusion_reason: eligible
      ? null
      : input.status !== 'connected'
        ? statusNote || 'الخط غير متصل'
        : `درجة الصحة ${score} دون الحد الأدنى للحملات ${minForCampaign}`,
  };
}
