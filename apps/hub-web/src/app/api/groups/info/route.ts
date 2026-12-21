import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * معلومات مجموعة لإدارة المحادثة من داخل الخيط (مطابقة واتساب —
 * بند 8): الاسم والوصف والإعدادات المحفوظة (إعلانات/مقيّدة/اختفاء)
 * ورابط الدعوة، وحالة خطوطنا (أي خط عضو وهل هو مشرف) — بلا أسماء
 * خطوط في واجهة القراءة: تُرجَع أعلام فقط واسم النسخة للتنفيذ.
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'groups.view');
  if (auth instanceof NextResponse) return auth;
  const jid = new URL(req.url).searchParams.get('group_jid') || '';
  if (!jid.endsWith('@g.us')) {
    return NextResponse.json({ error: 'group_jid لمجموعة مطلوب' }, { status: 400 });
  }
  try {
    const groups = await q<any>(
      `select group_jid, subject, description, announcement, restricted,
              invite_code, invite_url, ephemeral_expiration, participant_count
         from hub.whatsapp_groups where group_jid = $1 limit 1`,
      [jid]
    );
    const ours = await q<{ instance_name: string; is_admin: boolean; is_super_admin: boolean }>(
      `select distinct m.instance_name, m.is_admin, m.is_super_admin
         from hub.whatsapp_group_members m
         join hub.lines l on l.instance_name = m.instance_name
          and l.phone_e164 is not null
          and m.phone_number = regexp_replace(l.phone_e164, '[^0-9]', '', 'g')
        where m.group_jid = $1`,
      [jid]
    );
    const adminLine = ours.find((o) => o.is_admin || o.is_super_admin);
    return NextResponse.json({
      success: true,
      group: groups[0] || null,
      our_lines: ours.map((o) => ({
        instance_name: o.instance_name,
        is_admin: !!(o.is_admin || o.is_super_admin),
      })),
      manage_instance: (adminLine || ours[0])?.instance_name || null,
      we_are_admin: !!adminLine,
    });
  } catch (err: any) {
    console.error('[groups info]', err?.message);
    return NextResponse.json({ error: 'تعذّر تحميل معلومات المجموعة' }, { status: 500 });
  }
}
