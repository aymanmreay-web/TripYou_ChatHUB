import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit, type Caller } from '../../../../lib/serverAuth';
import { probeCapabilities } from '../../../../lib/campaigns/server';
import { validateAudienceFilter } from '../../../../lib/campaigns/audience';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * الجماهير المحفوظة (C-1): كيانات مسماة قابلة لإعادة الاستخدام بمرشحات
 * حية (تتحدث تلقائياً لأنها تُقيَّم عند كل استعمال — «جمهور ذكي»).
 * الجدول public.saved_audiences ضمن مقترح C-1؛ عند غيابه تعود الواجهة
 * بحالة «غير متاح» عربية صريحة ولا يتعطل أي شيء آخر (نمط HUB-103).
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.view');
  if (auth instanceof NextResponse) return auth;
  const caps = await probeCapabilities(q);
  if (!caps.saved_audiences) {
    return NextResponse.json({ data: [], available: false });
  }
  try {
    const rows = await q(
      `select id, title, description, filter, created_by, created_at
       from public.saved_audiences order by created_at desc limit 100`
    );
    return NextResponse.json({ data: rows, available: true });
  } catch (err: any) {
    return NextResponse.json({ data: [], available: false, error: err.message });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.create');
  if (auth instanceof NextResponse) return auth;
  const caller = auth as Caller;
  const caps = await probeCapabilities(q);
  if (!caps.saved_audiences) {
    return NextResponse.json(
      { error: 'حفظ الجماهير غير متاح بعد — بانتظار تطبيق مقترح قاعدة البيانات C-1' },
      { status: 503 }
    );
  }
  try {
    const body = await req.json();
    if (!body.title || !String(body.title).trim()) {
      return NextResponse.json({ error: 'اسم الجمهور مطلوب' }, { status: 400 });
    }
    const v = validateAudienceFilter(body.filter || {});
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const rows = await q<{ id: string }>(
      `insert into public.saved_audiences (title, description, filter, created_by)
       values ($1, $2, $3::jsonb, $4) returning id`,
      [String(body.title).trim(), body.description || null, JSON.stringify(v.value), caller.staffId]
    );
    await writeAudit(caller.staffId, 'campaign.audience.save', 'saved_audience', rows[0].id, { title: body.title });
    return NextResponse.json({ success: true, id: rows[0].id });
  } catch (err: any) {
    console.error('[campaigns/audiences POST]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.create');
  if (auth instanceof NextResponse) return auth;
  const caller = auth as Caller;
  const caps = await probeCapabilities(q);
  if (!caps.saved_audiences) {
    return NextResponse.json({ error: 'الجماهير المحفوظة غير متاحة بعد' }, { status: 503 });
  }
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });
    await q(`delete from public.saved_audiences where id = $1`, [id]);
    await writeAudit(caller.staffId, 'campaign.audience.delete', 'saved_audience', id, {});
    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
