import { NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';

import { requirePermission } from '../../../../lib/serverAuth';
import { taxonomyAvailable } from '../../../../lib/tags/serverTaxonomy';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/contacts/tags
 * إرجاع قائمة الوسوم المتاحة لجهات الاتصال مع إحصاءات الاستخدام
 * FIX-TAGS: وسوم نشطة فقط، ومع category_key بعد تطبيق مقترح التصنيفات
 * حتى يبني منتقي جهات الاتصال نفس التجميع المصنّف في كل الأسطح.
 */
export async function GET(req: Request) {
  const auth = await requirePermission(req, 'contacts.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const hasTaxonomy = await taxonomyAvailable();
    const categoryCol = hasTaxonomy ? 't.category_key,' : 'NULL::text AS category_key,';
    // وسوم قاعدة البيانات (scope: contact | both | all) مع عداد الاستخدام
    const tags = await q<{
      id: string;
      key: string;
      name_ar: string;
      color: string;
      kind: string;
      scope: string;
      category_key: string | null;
      usage_count: number;
    }>(`
      SELECT
        t.id,
        t.key,
        t.name_ar,
        t.color,
        t.kind,
        t.scope,
        ${categoryCol}
        COUNT(DISTINCT ct.contact_id)::int AS usage_count
      FROM hub.hub_tags t
      LEFT JOIN hub.contact_tags ct ON ct.tag_id = t.id
      WHERE t.kind != 'whatsapp'
        AND COALESCE(t.is_active, true)
        AND (t.scope IN ('contact', 'both', 'all') OR t.scope IS NULL)
      GROUP BY t.id, t.key, t.name_ar, t.color, t.kind, t.scope${hasTaxonomy ? ', t.category_key' : ''}
      ORDER BY t.sort_order ASC NULLS LAST, t.name_ar ASC
    `);

    // استخراج الوسوم النصية الفريدة من العمود القديم hub.contacts.tags (للتوافق العكسي)
    let custom_tags: string[] = [];
    try {
      const distinctTags = await q<{ tag: string }>(`
        SELECT DISTINCT unnest(tags) as tag
        FROM hub.contacts
        WHERE tags IS NOT NULL AND cardinality(tags) > 0
        LIMIT 100
      `);
      custom_tags = distinctTags.map((r) => r.tag).filter(Boolean);
    } catch {
      // العمود tags قد لا يكون موجوداً — صامت
    }

    return NextResponse.json({
      tags: tags || [],
      custom_tags,
      taxonomy_available: hasTaxonomy,
    });
  } catch (err: any) {
    console.error('[contacts/tags]', err.message);
    return NextResponse.json({ tags: [], custom_tags: [] });
  }
}
