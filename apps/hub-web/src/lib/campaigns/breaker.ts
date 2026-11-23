/**
 * C-1 — قواطع الدائرة (دوال نقية): ترث مفهوم حارس المخاطر البشري في
 * NativeChatInbox (3 أخطاء إرسال متتالية توقف الإرسال حتى إعادة ضبط يدوية)
 * وتعمّمه: قاطع لكل خط داخل الحملات + قاطع على مستوى الحملة لمعدل
 * الانسحاب. كل تعثّر يُسجَّل في hub.line_events ويُشعَر به المديرون،
 * وإعادة الضبط يدوية واعية كما في الحارس البشري — لا استئناف صامت.
 */
import type { ProtectionSettings } from './types';

export interface BreakerState {
  tripped: boolean;
  tripped_at: string | null;
  reason: string | null;
  consecutive_failures: number;
  /** نافذة المعدلات الحالية (تُصفَّر عند إعادة الضبط أو بدء حملة جديدة) */
  window_sent: number;
  window_failed: number;
  window_optouts: number;
}

export const FRESH_BREAKER: BreakerState = {
  tripped: false,
  tripped_at: null,
  reason: null,
  consecutive_failures: 0,
  window_sent: 0,
  window_failed: 0,
  window_optouts: 0,
};

export function normalizeBreaker(raw: unknown): BreakerState {
  if (!raw || typeof raw !== 'object') return { ...FRESH_BREAKER };
  const r = raw as Record<string, any>;
  const n = (v: any, d: number) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : d);
  return {
    tripped: r.tripped === true,
    tripped_at: typeof r.tripped_at === 'string' ? r.tripped_at : null,
    reason: typeof r.reason === 'string' ? r.reason : null,
    consecutive_failures: n(r.consecutive_failures, 0),
    window_sent: n(r.window_sent, 0),
    window_failed: n(r.window_failed, 0),
    window_optouts: n(r.window_optouts, 0),
  };
}

export type SendOutcome = 'sent' | 'failed' | 'optout';

/**
 * تسجيل نتيجة إرسال في حالة القاطع وتقييم التعثّر.
 * يعيد الحالة الجديدة وهل تعثّر القاطع بهذه النتيجة تحديداً (لحظة التعثّر
 * هي ما يُسجَّل ويُشعَر به — لا كل نتيجة لاحقة).
 */
export function recordOutcome(
  state: BreakerState,
  outcome: SendOutcome,
  settings: ProtectionSettings,
  now: Date
): { state: BreakerState; just_tripped: boolean; trip_reason: string | null } {
  const s: BreakerState = { ...state };
  if (outcome === 'sent') {
    s.consecutive_failures = 0;
    s.window_sent += 1;
  } else if (outcome === 'failed') {
    s.consecutive_failures += 1;
    s.window_failed += 1;
  } else if (outcome === 'optout') {
    // الانسحاب رسالة وصلت واختار صاحبها الخروج: ليست فشلاً تقنياً،
    // لكنها تدخل نافذة معدل الانسحاب وتُصفّر سلسلة الأخطاء التقنية
    s.consecutive_failures = 0;
    s.window_sent += 1;
    s.window_optouts += 1;
  }
  if (s.tripped) return { state: s, just_tripped: false, trip_reason: null };

  const cfg = settings.breaker;
  let reason: string | null = null;
  if (s.consecutive_failures >= cfg.consecutive_failures) {
    reason = `${s.consecutive_failures} أخطاء إرسال متتالية (حد الحارس ${cfg.consecutive_failures})`;
  } else {
    const attempts = s.window_sent + s.window_failed;
    if (attempts >= cfg.failure_rate_window) {
      const rate = s.window_failed / attempts;
      if (rate > cfg.failure_rate_max) {
        reason = `معدل فشل ${(rate * 100).toFixed(1)}% في آخر ${attempts} محاولة يتجاوز الحد ${(cfg.failure_rate_max * 100).toFixed(0)}%`;
      }
    }
  }
  if (reason) {
    s.tripped = true;
    s.tripped_at = now.toISOString();
    s.reason = reason;
    return { state: s, just_tripped: true, trip_reason: reason };
  }
  return { state: s, just_tripped: false, trip_reason: null };
}

/** قاطع مستوى الحملة: معدل انسحاب مرتفع يوقف الحملة كلها للمراجعة البشرية */
export function campaignBreakerCheck(
  sent: number,
  optouts: number,
  settings: ProtectionSettings
): { tripped: boolean; reason: string | null } {
  const cfg = settings.breaker;
  if (sent >= cfg.optout_min_sample && sent > 0) {
    const rate = optouts / sent;
    if (rate > cfg.optout_rate_max) {
      return {
        tripped: true,
        reason: `معدل انسحاب ${(rate * 100).toFixed(2)}% من ${sent} رسالة يتجاوز حد الحملة ${(cfg.optout_rate_max * 100).toFixed(0)}% — أُوقفت للمراجعة`,
      };
    }
  }
  return { tripped: false, reason: null };
}

/** إعادة ضبط يدوية من المدير: حالة نظيفة بلا تعثّر (تُدقَّق في سجل التدقيق) */
export function resetBreaker(): BreakerState {
  return { ...FRESH_BREAKER };
}
