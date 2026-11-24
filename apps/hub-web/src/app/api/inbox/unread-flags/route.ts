import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requireStaff } from '../../../../lib/serverAuth';
import {
  applyUnreadEntries,
  normalizeUnreadFlagMap,
  unreadKeyFor,
  validateEntriesInput,
  type UnreadFlagMap,
} from '../../../../lib/inbox/personalLists';

export const dynamic = 'force-dynamic';

/**
 * WP9 (G27): أعلام «غير مقروء» اليدوية لكل موظف — hub.app_settings بمفتاح
 * خاص بكل موظف (inbox_unread:<staff_id> من الجلسة حصراً، نمط مسودات WP6).
 * العلم يعيد المحادثة إلى غير المقروءة لهذا الموظف وحده حتى يفتحها
 * (الفتح يمسحه عبر نفس المسار)، ولا يمسّ عدّادات واتساب ولا موظفاً آخر.
 */
async function loadFlags(staffId: string): Promise<UnreadFlagMap> {
  try {
    const rows = await q<{ value: any }>(
      `select value from hub.app_settings where key = $1`,
      [unreadKeyFor(staffId)]
    );
    return normalizeUnreadFlagMap(rows[0]?.value);
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ data: await loadFlags(auth.staffId) });
}

export async function PUT(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const valid = validateEntriesInput(body, 'unread');
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const current = await loadFlags(auth.staffId);
    const next = applyUnreadEntries(current, valid.entries);
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
      [unreadKeyFor(auth.staffId), JSON.stringify(next)]
    );
    return NextResponse.json({ data: next });
  } catch (err: any) {
    console.error('[inbox unread-flags PUT]', err?.message);
    return NextResponse.json({ error: 'تعذّر حفظ علم غير المقروء' }, { status: 500 });
  }
}
