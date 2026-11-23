/**
 * تجميع الوسوم في تصنيفات (FIX-TAGS) — دوال نقية بلا أي اعتماد على React أو الشبكة،
 * تُستخدم في كل أسطح اختيار الوسوم: جهات الاتصال (فردي/جماعي)، صندوق الوارد،
 * وصفحة إدارة الوسوم — حتى يرى المستخدم نفس البنية المصنّفة في كل مكان.
 */

export interface TagCategoryDef {
  key: string;
  name_ar: string;
  color?: string | null;
  scope?: 'contact' | 'conversation' | 'both' | string;
  sort_order?: number;
  is_system?: boolean;
}

export interface CategorizedTag {
  id: string;
  name: string;
  color?: string | null;
  scope?: 'contact' | 'conversation' | 'both' | string | null;
  category_key?: string | null;
  sort_order?: number;
  count?: number;
}

export interface TagGroup<T extends CategorizedTag = CategorizedTag> {
  category: TagCategoryDef;
  tags: T[];
}

/** التصنيف الافتراضي — كل وسم بلا تصنيف صريح يعيش هنا (لا يُفقد أي وسم أبداً) */
export const DEFAULT_CATEGORY: TagCategoryDef = {
  key: 'general',
  name_ar: 'عام',
  sort_order: -1,
  is_system: true,
};

const byOrderThenName = <T extends { sort_order?: number; name_ar?: string; name?: string }>(
  a: T,
  b: T
): number => {
  const oa = a.sort_order ?? 0;
  const ob = b.sort_order ?? 0;
  if (oa !== ob) return oa - ob;
  return String(a.name_ar ?? a.name ?? '').localeCompare(String(b.name_ar ?? b.name ?? ''), 'ar');
};

/**
 * تجميع الوسوم تحت تصنيفاتها. تصنيف غير معروف أو غائب ⇒ «عام».
 * المجموعات الفارغة لا تظهر (عدا «عام» إن احتاجها وسم فعلي).
 */
export function groupTagsByCategory<T extends CategorizedTag>(
  tags: T[],
  categories: TagCategoryDef[]
): TagGroup<T>[] {
  const cats = new Map<string, TagCategoryDef>();
  for (const c of categories) cats.set(c.key, c);
  if (!cats.has(DEFAULT_CATEGORY.key)) cats.set(DEFAULT_CATEGORY.key, DEFAULT_CATEGORY);

  const grouped = new Map<string, T[]>();
  for (const t of tags) {
    const key = t.category_key && cats.has(t.category_key) ? t.category_key : DEFAULT_CATEGORY.key;
    const arr = grouped.get(key) ?? [];
    arr.push(t);
    grouped.set(key, arr);
  }

  return Array.from(grouped.entries())
    .map(([key, arr]) => ({
      category: cats.get(key) as TagCategoryDef,
      tags: [...arr].sort(byOrderThenName),
    }))
    .sort((a, b) => byOrderThenName(a.category, b.category));
}

/** فلترة المجموعات بنص بحث — يطابق اسم الوسم أو اسم التصنيف، ويُبقي بنية المجموعات */
export function filterTagGroups<T extends CategorizedTag>(groups: TagGroup<T>[], query: string): TagGroup<T>[] {
  const q = query.trim().toLowerCase();
  if (!q) return groups;
  const out: TagGroup<T>[] = [];
  for (const g of groups) {
    if (g.category.name_ar.toLowerCase().includes(q)) {
      out.push(g);
      continue;
    }
    const tags = g.tags.filter((t) => t.name.toLowerCase().includes(q));
    if (tags.length > 0) out.push({ category: g.category, tags });
  }
  return out;
}

/**
 * حصر الوسوم بنطاق تطبيقها: وسم contact لا يظهر في منتقي المحادثات والعكس.
 * النطاق 'all' (منشئ جمهور الحملات): لا حصر — الجمهور يُبنى على روابط وسوم
 * جهات الاتصال لأي وسم نشط، فتظهر كل النطاقات مجمّعة بتصنيفاتها كما هي.
 */
export function filterTagsByScope<T extends { scope?: string | null }>(
  tags: T[],
  scope: 'contact' | 'conversation' | 'all'
): T[] {
  if (scope === 'all') return tags;
  return tags.filter((t) => {
    const s = t.scope ?? 'both';
    return s === scope || s === 'both' || s === 'all';
  });
}
