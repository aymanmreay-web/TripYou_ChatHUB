import { NextRequest, NextResponse } from 'next/server';
import { requirePermission, requireStaff, writeAudit } from '../../../../lib/serverAuth';
import {
  taxonomyAvailable,
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
} from '../../../../lib/tags/serverTaxonomy';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * تصنيفات الوسوم (FIX-TAGS)
 * GET    → { available, categories } — available=false قبل تطبيق مقترح القاعدة
 * POST   → إنشاء تصنيف { name_ar, color?, scope? }        (tags.manage)
 * PATCH  → تعديل تصنيف { key, name_ar?, color?, ... }     (tags.manage)
 * DELETE → حذف تصنيف ?key= (وسومه تعود إلى «عام»)          (tags.manage)
 */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const available = await taxonomyAvailable();
    const categories = await listCategories();
    return NextResponse.json({ available, categories });
  } catch (err: any) {
    console.error('[GET /api/tags/categories]', err.message);
    return NextResponse.json({ available: false, categories: [], error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'tags.manage');
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    if (!body?.name_ar?.trim()) {
      return NextResponse.json({ error: 'اسم التصنيف مطلوب' }, { status: 400 });
    }
    const category = await createCategory({
      name_ar: body.name_ar,
      color: body.color ?? null,
      scope: body.scope || 'both',
    });
    // R-0: تدقيق إنشاء تصنيف وسوم
    await writeAudit(auth.staffId, 'tags.category_create', 'tag_category', category.key, { name_ar: category.name_ar });
    return NextResponse.json({ category }, { status: 201 });
  } catch (err: any) {
    console.error('[POST /api/tags/categories]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requirePermission(req, 'tags.manage');
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    if (!body?.key) {
      return NextResponse.json({ error: 'مفتاح التصنيف مطلوب' }, { status: 400 });
    }
    await updateCategory(body.key, body);
    // R-0: تدقيق تحديث تصنيف وسوم
    await writeAudit(auth.staffId, 'tags.category_update', 'tag_category', body.key, { fields: Object.keys(body) });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[PATCH /api/tags/categories]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requirePermission(req, 'tags.manage');
  if (auth instanceof NextResponse) return auth;
  try {
    const key = new URL(req.url).searchParams.get('key') || '';
    if (!key) {
      return NextResponse.json({ error: 'مفتاح التصنيف مطلوب' }, { status: 400 });
    }
    await deleteCategory(key);
    // R-0: تدقيق حذف تصنيف وسوم
    await writeAudit(auth.staffId, 'tags.category_delete', 'tag_category', key, {});
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[DELETE /api/tags/categories]', err.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
