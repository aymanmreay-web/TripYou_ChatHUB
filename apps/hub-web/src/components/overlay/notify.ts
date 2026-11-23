'use client';

/**
 * notify() — نقطة الدخول الوحيدة لردود الفعل (القسم 6 من الخطة):
 * Toast لنتيجة فعل وBanner لحالة نظام مستمرة. تنقل عبر Toaster
 * المشروع القائم (components/common/Toaster) دون كسر أي موقع استدعاء
 * لـtoast()؛ التطبيع والمدد والتكرار منطق نقي في lib/overlay/notify.
 */
import { toast } from '../common/Toaster';
import { normalizeNotify } from '../../lib/overlay/notify';
import type { NotifyInput } from '../../lib/overlay/types';

export function notify(input: NotifyInput): void {
  const n = normalizeNotify(input);
  toast({ title: n.title, body: n.body, kind: n.toastKind, durationMs: n.durationMs });
}

export type { NotifyInput, NotifyKind } from '../../lib/overlay/types';
