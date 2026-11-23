/** قواعد الاستعادة (HUB-103، القسم 16-د) — دوال نقية تُختبر في tests/trash/. */
import type { TrashItem } from './types';

export type RestoreCheck = { ok: true } | { ok: false; error: string };

/**
 * لا تُستعاد إلا العناصر التي ما زالت في السلة:
 * - restored: سبق استعادتها (تعارض).
 * - purged: حُذفت نهائياً ولا رجعة (تعارض نهائي).
 */
export function canRestore(item: Pick<TrashItem, 'state'>): RestoreCheck {
  if (item.state === 'restored') return { ok: false, error: 'سبق استعادة هذا العنصر' };
  if (item.state === 'purged') return { ok: false, error: 'حُذف هذا العنصر نهائياً ولا يمكن استعادته' };
  if (item.state !== 'trashed') return { ok: false, error: 'حالة العنصر لا تسمح بالاستعادة' };
  return { ok: true };
}

export type PurgeStateCheck = { ok: true } | { ok: false; error: string };

/** التطهير لا يحدث إلا لعنصر ما زال في السلة */
export function canPurgeState(item: Pick<TrashItem, 'state'>): PurgeStateCheck {
  if (item.state === 'purged') return { ok: false, error: 'سبق حذف هذا العنصر نهائياً' };
  if (item.state === 'restored') return { ok: false, error: 'هذا العنصر مُستعاد وليس في السلة' };
  if (item.state !== 'trashed') return { ok: false, error: 'حالة العنصر لا تسمح بالحذف النهائي' };
  return { ok: true };
}
