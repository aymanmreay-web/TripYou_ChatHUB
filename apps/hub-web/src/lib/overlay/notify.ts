/**
 * تطبيع تنبيهات notify() النقي — نقطة الدخول الواحدة لردود الفعل
 * (القسم 6: Toast لنتيجة فعل، Banner لحالة نظام مستمرة، Dialog لقرار).
 * النقل الفعلي عبر Toaster المشروع القائم دون كسر أي موقع استدعاء.
 */
import type { NormalizedNotify, NotifyInput, NotifyKind } from './types';

export const NOTIFY_DEFAULT_DURATIONS: Record<NotifyKind, number> = {
  success: 4000,
  error: 6000,
  info: 5000,
  notification: 5000,
  banner: 0,
};

/** أقصى عدد تنبيهات مرئية معاً (يطابق سلوك Toaster القائم: آخر 5). */
export const MAX_VISIBLE_NOTIFICATIONS = 5;

/** مدة العرض الفعلية للتنبيه اللاصق في Toaster الحالي (لا يدعم اللانهاية). */
export const STICKY_DURATION_MS = 15000;

export function normalizeNotify(input: NotifyInput): NormalizedNotify {
  const kind: NotifyKind = input.kind || 'info';
  const sticky = kind === 'banner';
  const durationMs = sticky
    ? STICKY_DURATION_MS
    : Math.max(1000, input.durationMs ?? NOTIFY_DEFAULT_DURATIONS[kind]);
  const title = input.title.trim();
  const body = input.body?.trim() ? input.body.trim() : undefined;
  return {
    title,
    body,
    kind,
    toastKind: sticky ? 'info' : kind,
    durationMs,
    sticky,
    dedupeKey: `${kind}::${title}::${body || ''}`,
  };
}

/**
 * يضيف تنبيهاً إلى قائمة الانتظار: تكرار نفس التنبيه يحدّثه في مكانه
 * بدل تكديسه، والقائمة لا تتجاوز الحد الأقصى (الأقدم يسقط أولاً،
 * واللاصق يبقى ما أمكن).
 */
export function pushNotify(queue: NormalizedNotify[], next: NormalizedNotify): NormalizedNotify[] {
  const withoutDup = queue.filter((n) => n.dedupeKey !== next.dedupeKey);
  const merged = [...withoutDup, next];
  if (merged.length <= MAX_VISIBLE_NOTIFICATIONS) return merged;
  const overflow = merged.length - MAX_VISIBLE_NOTIFICATIONS;
  const droppable = merged.filter((n) => !n.sticky);
  const sticky = merged.filter((n) => n.sticky);
  const kept = [...droppable.slice(Math.min(overflow, droppable.length)), ...sticky];
  return kept.slice(-MAX_VISIBLE_NOTIFICATIONS);
}
