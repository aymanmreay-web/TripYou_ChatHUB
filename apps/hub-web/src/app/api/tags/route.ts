import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../lib/pg';

import { requirePermission, requireStaff, writeAudit } from '../../../lib/serverAuth';
import { taxonomyAvailable } from '../../../lib/tags/serverTaxonomy';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/tags
 * جلب قائمة الوسوم من قاعدة البيانات مع إحصاءات الاستخدام
 * ?scope=conversation|contact|both — فلترة حسب النطاق
 * ?kind=custom|system — فلترة حسب النوع
 * FIX-TAGS: يعيد أيضاً category_key + description + is_active — حقول
 * التصنيف تُقرأ فقط بعد تطبيق مقترح القاعدة (فحص قدرة)؛ قبلها null.
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get('scope') || '';
    const kind = searchParams.get('kind') || '';

    const where: string[] = ["t.kind != 'whatsapp'"];
    const params: any[] = [];

    if (scope && scope !== 'all') {
      params.push(scope);
      where.push(`(t.scope = $${params.length} OR t.scope = 'both' OR t.scope = 'all')`);
    }

    if (kind && kind !== 'all') {
      params.push(kind);
      where.push(`t.kind = $${params.length}`);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const hasTaxonomy = await taxonomyAvailable();
    const categoryCol = hasTaxonomy ? 't.category_key,' : 'NULL::text AS category_key,';
    const descriptionCol = hasTaxonomy ? 't.description,' : 'NULL::text AS description,';

    const tags = await q<{
      id: string;
      key: string;
      name_ar: string;
      color: string;
      kind: string;
      scope: string;
      sort_order: number;
      is_active: boolean;
      category_key: string | null;
      description: string | null;
      conv_count: number;
      contact_count: number;
    }>(
      `SELECT
        t.id,
        t.key,
        t.name_ar,
        t.color,
        t.kind,
        t.scope,
        t.sort_order,
        t.is_active,
        ${categoryCol}
        ${descriptionCol}
        COUNT(DISTINCT ct.conversation_id)::int AS conv_count,
        COUNT(DISTINCT cot.contact_id)::int AS contact_count
      FROM hub.hub_tags t
      LEFT JOIN hub.conversation_tags ct ON ct.tag_id = t.id
      LEFT JOIN hub.contact_tags cot ON cot.tag_id = t.id
      ${whereClause}
      GROUP BY t.id, t.key, t.name_ar, t.color, t.kind, t.scope, t.sort_order, t.is_active${hasTaxonomy ? ', t.category_key, t.description' : ''}
      ORDER BY t.sort_order ASC NULLS LAST, t.name_ar ASC`,
      params
    );

    return NextResponse.json({ tags: tags || [], taxonomy_available: hasTaxonomy });
  } catch (err: any) {
    console.error('[GET /api/tags]', err.message);
    return NextResponse.json({ tags: [], error: err.message }, { status: 500 });
  }
}

/**
 * POST /api/tags
 * إنشاء وسم جديد
 * Body: { name, color, scope?, kind?, category_key?, description? }
 * حقول التصنيف تُحفظ فقط إن كان مقترح القاعدة مطبقاً (فحص قدرة).
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'tags.manage');
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const { name, color = '#8b5cf6', scope = 'both', kind = 'custom' } = body;

    if (!name?.trim()) {
      return NextResponse.json({ error: 'اسم الوسم مطلوب' }, { status: 400 });
    }

    const key = `tag_${Date.now().toString(36)}`;
    const hasTaxonomy = await taxonomyAvailable();

    const cols = ['key', 'name_ar', 'color', 'kind', 'scope', 'sort_order'];
    const vals: any[] = [key, name.trim(), color, kind, scope];
    let sortExpr = '(SELECT COALESCE(MAX(sort_order), 0) + 1 FROM hub.hub_tags)';
    if (hasTaxonomy && body.category_key !== undefined) {
      cols.push('category_key');
      vals.push(body.category_key || null);
      sortExpr = sortExpr; // الترتيب عام — الفرز داخل التصنيف يتم على sort_order نفسه
    }
    if (hasTaxonomy && body.description !== undefined) {
      cols.push('description');
      vals.push(body.description || null);
    }
    const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');

    const rows = await q<{ id: string; key: string; name_ar: string }>(
      `INSERT INTO hub.hub_tags (${cols.join(', ')})
       VALUES (${placeholders}, ${sortExpr})
       RETURNING id, key, name_ar`,
      vals
    );

    if (!rows[0]) {
      return NextResponse.json({ error: 'تعذّر إنشاء الوسم' }, { status: 500 });
    }

    // R-0: تدقيق إنشاء وسم
    await writeAudit(auth.staffId, 'tags.create', 'tag', rows[0].id, { key: rows[0].key, name: rows[0].name_ar });
    return NextResponse.json({ tag: rows[0] }, { status: 201 });
  } catch (err: any) {
    console.error('[POST /api/tags]', err.message);
    if (err.message?.includes('unique') || err.message?.includes('duplicate')) {
      return NextResponse.json({ error: 'وسم بهذا الاسم موجود مسبقاً' }, { status: 409 });
    }
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
