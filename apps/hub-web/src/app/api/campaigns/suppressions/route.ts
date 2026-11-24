import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, writeAudit, type Caller } from '../../../../lib/serverAuth';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * إدارة استثناءات الحملات (CAMPAIGNS-ADMIN): مخزن الاستبعاد الحقيقي الوحيد
 * هو علم hub.contacts.opt_out — يقرأه منشئ الجمهور كاستبعاد قسري ويتخطّاه
 * محرك الإرسال. لا يوجد في المخطط الحالي تاريخ/سبب/مصدر للانسحاب، فلا
 * يُخترع هنا: القائمة تعرض ما هو مخزّن فقط.
 *
 * GET  /api/campaigns/suppressions                → المنسحبون (opt_out = true)
 * GET  /api/campaigns/suppressions?scope=search&q= → بحث جهات اتصال لإضافة استثناء
 * POST /api/campaigns/suppressions {contact_id, suppressed} → ضبط/رفع العلم
 *
 * الانسحاب سجلّ رضا (consent): رفعه لا يتم صامتاً — الواجهة تؤكّده بحوار
 * ask() وكل ضبط/رفع يُكتب في سجل التدقيق هنا خادمياً.
 * الصلاحية: campaigns.manage للقراءة والكتابة معاً (قسم إدارة).
 */

const COLS = `id, full_name, display_name, primary_phone_e164, (opt_out is true) as opt_out, created_at`;

export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.manage');
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get('scope') || 'suppressed';
    const query = (searchParams.get('q') || '').trim();
    const like = `%${query}%`;
    const digits = query.replace(/[^\d]/g, '');

    if (scope === 'search') {
      if (query.length < 2) {
        return NextResponse.json({ error: 'اكتب حرفين على الأقل للبحث بالاسم أو الرقم' }, { status: 400 });
      }
      const rows = await q(
        `select ${COLS}
         from hub.contacts
         where full_name ilike $1 or display_name ilike $1
            or ($2 <> '' and regexp_replace(coalesce(primary_phone_e164, ''), '[^0-9]', '', 'g') like '%' || $2 || '%')
         order by (opt_out is true) desc, full_name asc nulls last
         limit 25`,
        [like, digits]
      );
      return NextResponse.json({ data: rows });
    }

    const rows = await q(
      `select ${COLS}
       from hub.contacts
       where opt_out is true
         and ($1 = '' or full_name ilike $2 or display_name ilike $2
              or ($3 <> '' and regexp_replace(coalesce(primary_phone_e164, ''), '[^0-9]', '', 'g') like '%' || $3 || '%'))
       order by full_name asc nulls last, created_at desc
       limit 300`,
      [query, like, digits]
    );
    return NextResponse.json({ data: rows, total: rows.length });
  } catch (err: any) {
    console.error('[campaigns/suppressions GET]', err?.message);
    return NextResponse.json({ error: 'تعذّر تحميل قائمة الاستثناءات' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.manage');
  if (auth instanceof NextResponse) return auth;
  const caller = auth as Caller;
  try {
    const body = await req.json();
    const contactId = String(body.contact_id || '');
    const suppressed = body.suppressed === true;
    if (!contactId) {
      return NextResponse.json({ error: 'contact_id مطلوب' }, { status: 400 });
    }
    const existing = await q<{ id: string; primary_phone_e164: string | null; opt_out: boolean | null }>(
      `select id, primary_phone_e164, opt_out from hub.contacts where id = $1::uuid`,
      [contactId]
    );
    if (existing.length === 0) {
      return NextResponse.json({ error: 'جهة الاتصال غير موجودة' }, { status: 404 });
    }
    const was = existing[0].opt_out === true;
    if (was === suppressed) {
      return NextResponse.json({ success: true, unchanged: true });
    }
    const rows = await q(
      `update hub.contacts set opt_out = $2, updated_at = now() where id = $1::uuid
       returning ${COLS}`,
      [contactId, suppressed]
    );
    await writeAudit(
      caller.staffId,
      suppressed ? 'campaign.suppression.add' : 'campaign.suppression.release',
      'contact',
      contactId,
      { phone: existing[0].primary_phone_e164 }
    );
    return NextResponse.json({ success: true, data: rows[0] });
  } catch (err: any) {
    console.error('[campaigns/suppressions POST]', err?.message);
    return NextResponse.json({ error: 'تعذّر تحديث الاستثناء' }, { status: 500 });
  }
}
