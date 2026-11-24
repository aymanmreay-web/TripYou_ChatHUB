import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requireStaff, requirePermission, writeAudit } from '../../../../lib/serverAuth';

export const dynamic = 'force-dynamic';

/**
 * إعدادات الشركة (قسم «عام») — FIX-INBOX-2 (البند ١٢).
 *
 * لماذا خادمي؟ عميل المتصفح في lib/hubDb يعمل بمفتاح anon، وسياسات RLS
 * على hub.company_settings تمنح anon القراءة فقط (التحديث محفوظ
 * لـ authenticated/service_role) — فكان حفظ «عام» من المتصفح يصيب
 * صفر صفوف دائماً ولا يصل أي تغيير (شعاراً كان أو اسماً) إلى القاعدة،
 * بينما القراءة تعمل فيبدو كل شيء سليماً. الحفظ هنا عبر الخادم
 * (lib/pg) بصلاحية settings.manage وتدقيق، والقراءة تبقى كما هي.
 */

interface CompanyShape {
  company_name: string;
  platform_title: string;
  logo_url: string | null;
  support_email: string;
  support_phone: string;
}

function toShape(r: any): CompanyShape {
  return {
    company_name: r.company_name || '',
    platform_title: r.platform_name || '',
    logo_url: r.logo_url || null,
    support_email: r.contact_email || '',
    support_phone: r.contact_phone || '',
  };
}

async function loadCompany(): Promise<CompanyShape | null> {
  const rows = await q<any>(`select * from hub.company_settings where id = 1`);
  return rows[0] ? toShape(rows[0]) : null;
}

/** GET: أي موظف مسجّل — نفس بيانات fetchCompany لكن من الخادم */
export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ data: await loadCompany() });
  } catch (err: any) {
    console.error('[settings/company GET]', err?.message);
    return NextResponse.json({ error: 'تعذر تحميل إعدادات الشركة' }, { status: 500 });
  }
}

/** POST: الحفظ لحاملي صلاحية إدارة الإعدادات */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'settings.manage');
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const str = (v: unknown, max: number): string =>
    typeof v === 'string' ? v.trim().slice(0, max) : '';
  const company_name = str(body?.company_name, 200);
  const platform_name = str(body?.platform_title, 200);
  const support_email = str(body?.support_email, 200);
  const support_phone = str(body?.support_phone, 50);
  const logo_url =
    body?.logo_url === null || body?.logo_url === undefined || body?.logo_url === ''
      ? null
      : str(body.logo_url, 1000) || null;
  if (!company_name) {
    return NextResponse.json({ error: 'اسم الشركة مطلوب' }, { status: 400 });
  }
  try {
    const prev = await loadCompany();
    const rows = await q<any>(
      `update hub.company_settings
       set company_name = $1, platform_name = $2, logo_url = $3,
           contact_email = $4, contact_phone = $5, updated_at = now()
       where id = 1
       returning *`,
      [company_name, platform_name, logo_url, support_email, support_phone]
    );
    if (!rows[0]) {
      return NextResponse.json({ error: 'تعذّر حفظ إعدادات الشركة' }, { status: 500 });
    }
    const saved = toShape(rows[0]);
    await writeAudit(auth.staffId, 'settings.company.update', 'settings', 'company', {
      company_name: saved.company_name,
      logo_changed: (prev?.logo_url || null) !== saved.logo_url,
    });
    return NextResponse.json({ data: saved });
  } catch (err: any) {
    console.error('[settings/company POST]', err?.message);
    return NextResponse.json({ error: 'تعذر حفظ إعدادات الشركة' }, { status: 500 });
  }
}
