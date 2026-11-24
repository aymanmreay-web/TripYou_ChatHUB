/**
 * وسوم الكيانات (TAGS-V3) — ربط الوسوم بالحملات والمهام عبر جدولَي
 * hub.campaign_tags / hub.task_tags (FK حقيقية إلى public.campaigns
 * وhub.tasks وhub.hub_tags). دوال نقية لحساب فروق التحديد تُستخدم في
 * العميل والاختبارات؛ القراءة/الكتابة الفعلية في مسارات API.
 */

export interface TagSelectionDiff {
  toAdd: string[];
  toRemove: string[];
}

/** فرق التحديد: ما يُضاف وما يُزال للانتقال من الحالي إلى المطلوب */
export function diffTagSelection(current: string[], next: string[]): TagSelectionDiff {
  const cur = new Set(current);
  const nxt = new Set(next);
  return {
    toAdd: next.filter((id) => !cur.has(id)),
    toRemove: current.filter((id) => !nxt.has(id)),
  };
}

/** تنظيف قائمة معرّفات: نصوص فقط، بلا تكرار، بلا فراغات */
export function sanitizeTagIds(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of input) {
    if (typeof v !== 'string') continue;
    const s = v.trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuidLike(v: string): boolean {
  return UUID_RE.test(v);
}
