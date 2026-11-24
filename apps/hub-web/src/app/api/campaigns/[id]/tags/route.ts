import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../../lib/pg';
import { requirePermission, requireStaff, writeAudit } from '../../../../../lib/serverAuth';
import { isUuidLike, sanitizeTagIds } from '../../../../../lib/tags/entityTags';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * وسوم الحملة (TAGS-V3) — مرتبطة فعلياً عبر hub.campaign_tags
 * (FK إلى public.campaigns وhub.hub_tags).
 * GET: أي موظف مصادَق — قائمة وسوم الحملة.
 * PUT: campaigns.manage — استبدال كامل لمجموعة الوسوم (حمولة المنتقي).
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  if (!isUuidLike(params.id)) {
    return NextResponse.json({ error: 'معرّف الحملة غير صالح' }, { status: 400 });
  }
  try {
    const rows = await q<{ tag_id: string }>(
      `select tag_id from hub.campaign_tags where campaign_id = $1 order by created_at asc`,
      [params.id]
    );
    return NextResponse.json({ tag_ids: rows.map((r) => r.tag_id) });
  } catch (err: any) {
    console.error('[GET /api/campaigns/[id]/tags]', err.message);
    return NextResponse.json({ error: 'تعذّر جلب وسوم الحملة' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requirePermission(req, 'campaigns.manage');
  if (auth instanceof NextResponse) return auth;
  if (!isUuidLike(params.id)) {
    return NextResponse.json({ error: 'معرّف الحملة غير صالح' }, { status: 400 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const tagIds = sanitizeTagIds(body?.tag_ids).filter(isUuidLike);
  try {
    const camp = await q<{ id: string }>(`select id from public.campaigns where id = $1`, [params.id]);
    if (!camp[0]) return NextResponse.json({ error: 'الحملة غير موجودة' }, { status: 404 });
    if (tagIds.length > 0) {
      const valid = await q<{ id: string }>(
        `select id from hub.hub_tags where id = any($1::uuid[]) and kind is distinct from 'whatsapp' and is_active is distinct from false`,
        [tagIds]
      );
      if (valid.length !== tagIds.length) {
        return NextResponse.json({ error: 'بعض الوسوم غير موجودة أو غير نشطة' }, { status: 400 });
      }
    }
    await q(`delete from hub.campaign_tags where campaign_id = $1`, [params.id]);
    for (const tagId of tagIds) {
      await q(
        `insert into hub.campaign_tags (campaign_id, tag_id, created_by) values ($1, $2, $3) on conflict do nothing`,
        [params.id, tagId, auth.staffId]
      );
    }
    // R-0: تدقيق تحديث وسوم حملة
    await writeAudit(auth.staffId, 'campaigns.tags_update', 'campaign', params.id, { tag_ids: tagIds });
    return NextResponse.json({ tag_ids: tagIds });
  } catch (err: any) {
    console.error('[PUT /api/campaigns/[id]/tags]', err.message);
    return NextResponse.json({ error: 'تعذّر حفظ وسوم الحملة' }, { status: 500 });
  }
}
