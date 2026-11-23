/**
 * تصنيفات الوسوم — طبقة الخادم (FIX-TAGS).
 *
 * البنية الإضافية (hub.tag_categories + hub.hub_tags.category_key) تأتي من
 * مقترح قاعدة البيانات coordination/proposals/FIX-TAGS.md. قبل تطبيقه تعمل
 * كل الأسطح بتصنيف افتراضي وحيد «عام» — تدهور رشيق على نمط HUB-103:
 * لا انهيار، والوسوم كلها مرئية وقابلة للإسناد، وإدارة التصنيفات وحدها
 * هي ما ينتظر تطبيق المقترح.
 */
import { q } from '../pg';
import { DEFAULT_CATEGORY, type TagCategoryDef } from './grouping';

let availableCache: boolean | null = null;

/** هل طُبّق مقترح التصنيفات على القاعدة؟ (يُخزَّن مؤقتاً لكل عملية) */
export async function taxonomyAvailable(): Promise<boolean> {
  if (availableCache !== null) return availableCache;
  try {
    const rows = await q<{ ok: boolean }>(
      `select (
         to_regclass('hub.tag_categories') is not null
         and exists (
           select 1 from information_schema.columns
           where table_schema = 'hub' and table_name = 'hub_tags' and column_name = 'category_key'
         )
       ) as ok`
    );
    availableCache = !!rows[0]?.ok;
  } catch {
    availableCache = false;
  }
  return availableCache;
}

export async function listCategories(): Promise<TagCategoryDef[]> {
  if (!(await taxonomyAvailable())) return [DEFAULT_CATEGORY];
  const rows = await q<any>(
    `select key, name_ar, color, scope, sort_order, is_system
     from hub.tag_categories
     where coalesce(is_active, true)
     order by sort_order asc, name_ar asc`
  );
  const cats: TagCategoryDef[] = rows.map((r) => ({
    key: r.key,
    name_ar: r.name_ar,
    color: r.color,
    scope: r.scope || 'both',
    sort_order: r.sort_order ?? 0,
    is_system: !!r.is_system,
  }));
  if (!cats.some((c) => c.key === DEFAULT_CATEGORY.key)) cats.unshift(DEFAULT_CATEGORY);
  return cats;
}

export async function createCategory(input: {
  name_ar: string;
  color?: string | null;
  scope?: string;
}): Promise<TagCategoryDef> {
  if (!(await taxonomyAvailable())) {
    throw new Error('تصنيفات الوسوم غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات FIX-TAGS');
  }
  const key = `cat_${Date.now().toString(36)}`;
  const rows = await q<any>(
    `insert into hub.tag_categories (key, name_ar, color, scope, sort_order)
     values ($1, $2, $3, $4, (select coalesce(max(sort_order), 0) + 1 from hub.tag_categories))
     returning key, name_ar, color, scope, sort_order, is_system`,
    [key, input.name_ar.trim(), input.color ?? null, input.scope || 'both']
  );
  return rows[0];
}

export async function updateCategory(
  key: string,
  patch: { name_ar?: string; color?: string | null; scope?: string; sort_order?: number; is_active?: boolean }
): Promise<void> {
  if (!(await taxonomyAvailable())) {
    throw new Error('تصنيفات الوسوم غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات FIX-TAGS');
  }
  const sets: string[] = [];
  const vals: any[] = [];
  if (patch.name_ar !== undefined) { vals.push(patch.name_ar.trim()); sets.push(`name_ar = $${vals.length}`); }
  if (patch.color !== undefined) { vals.push(patch.color); sets.push(`color = $${vals.length}`); }
  if (patch.scope !== undefined) { vals.push(patch.scope); sets.push(`scope = $${vals.length}`); }
  if (patch.sort_order !== undefined) { vals.push(patch.sort_order); sets.push(`sort_order = $${vals.length}`); }
  if (patch.is_active !== undefined) { vals.push(patch.is_active); sets.push(`is_active = $${vals.length}`); }
  if (sets.length === 0) throw new Error('لا توجد حقول للتحديث');
  vals.push(key);
  const rows = await q<{ key: string }>(
    `update hub.tag_categories set ${sets.join(', ')} where key = $${vals.length} returning key`,
    vals
  );
  if (!rows[0]) throw new Error('التصنيف غير موجود');
}

/** حذف تصنيف: وسومه تعود إلى «عام» (category_key = null) — لا يُفقد أي وسم */
export async function deleteCategory(key: string): Promise<void> {
  if (!(await taxonomyAvailable())) {
    throw new Error('تصنيفات الوسوم غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات FIX-TAGS');
  }
  if (key === DEFAULT_CATEGORY.key) throw new Error('لا يمكن حذف التصنيف الافتراضي «عام»');
  const sys = await q<{ is_system: boolean }>(
    `select is_system from hub.tag_categories where key = $1`,
    [key]
  );
  if (!sys[0]) throw new Error('التصنيف غير موجود');
  if (sys[0].is_system) throw new Error('لا يمكن حذف تصنيف نظام');
  await q(`update hub.hub_tags set category_key = null where category_key = $1`, [key]);
  await q(`delete from hub.tag_categories where key = $1`, [key]);
}
