/** منطق الاحتفاظ والتطهير (HUB-103) — دوال نقية تُختبر في tests/trash/. */
import { DEFAULT_RETENTION, type RetentionPolicy, type TrashItem } from './types';

/** تطبيع سياسة احتفاظ قادمة من التخزين/المدخلات: أي قيمة فاسدة ترجع للافتراضي الآمن */
export function normalizeRetention(raw: unknown): RetentionPolicy {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_RETENTION };
  const r = raw as Record<string, unknown>;
  const days = Number(r.retention_days);
  return {
    retention_days: [7, 30, 90].includes(days) ? days : DEFAULT_RETENTION.retention_days,
    // التطهير التلقائي لا يُفعَّل إلا بقيمة true صريحة
    auto_purge: r.auto_purge === true,
  };
}

/** لحظة أهلية التطهير = وقت الحذف + مدة الاحتفاظ */
export function computePurgeAfter(deletedAt: Date, retentionDays: number): Date {
  const days = [7, 30, 90].includes(retentionDays) ? retentionDays : DEFAULT_RETENTION.retention_days;
  return new Date(deletedAt.getTime() + days * 24 * 60 * 60 * 1000);
}

/** الأيام المتبقية حتى أهلية التطهير (0 عند الاستحقاق، وسالب بعده) */
export function daysUntilPurge(purgeAfter: string | null, now: Date = new Date()): number | null {
  if (!purgeAfter) return null;
  const t = new Date(purgeAfter).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - now.getTime()) / (24 * 60 * 60 * 1000));
}

/** هل أصبح العنصر مؤهلاً للتطهير زمنياً؟ (لا يعني أن التطهير تلقائي) */
export function isPurgeEligible(item: Pick<TrashItem, 'state' | 'purge_after'>, now: Date = new Date()): boolean {
  if (item.state !== 'trashed' || !item.purge_after) return false;
  const t = new Date(item.purge_after).getTime();
  return !Number.isNaN(t) && t <= now.getTime();
}

/**
 * هل يُنفَّذ تطهير تلقائي الآن؟ القاعدة الذهبية (16-و): معطّل افتراضياً،
 * ولا يعمل إلا إذا فعّله المدير الأعلى صراحة وكان العنصر مؤهلاً زمنياً.
 */
export function shouldAutoPurge(
  item: Pick<TrashItem, 'state' | 'purge_after'>,
  policy: RetentionPolicy,
  now: Date = new Date()
): boolean {
  return policy.auto_purge === true && isPurgeEligible(item, now);
}
