import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requireStaff } from '../../../../lib/serverAuth';
import {
  applyMuteEntries,
  mutesKeyFor,
  normalizeMuteMap,
  validateEntriesInput,
  type MuteMap,
} from '../../../../lib/inbox/personalLists';

export const dynamic = 'force-dynamic';

/**
 * WP9 (G27): كتم المحادثات بمدة لكل موظف — hub.app_settings بمفتاح خاص بكل
 * موظف (inbox_mutes:<staff_id> يُشتق من جلسة المتصل حصراً، نمط مسودات WP6).
 * الكتم شخصي: لا يغيّر بيانات المحادثة ولا يراه موظف آخر.
 */
async function loadMutes(staffId: string): Promise<MuteMap> {
  try {
    const rows = await q<{ value: any }>(
      `select value from hub.app_settings where key = $1`,
      [mutesKeyFor(staffId)]
    );
    return normalizeMuteMap(rows[0]?.value, Date.now());
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ data: await loadMutes(auth.staffId) });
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
  const valid = validateEntriesInput(body, 'mute');
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const current = await loadMutes(auth.staffId);
    const next = applyMuteEntries(current, valid.entries, Date.now());
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
      [mutesKeyFor(auth.staffId), JSON.stringify(next)]
    );
    return NextResponse.json({ data: next });
  } catch (err: any) {
    console.error('[inbox mutes PUT]', err?.message);
    return NextResponse.json({ error: 'تعذّر حفظ الكتم' }, { status: 500 });
  }
}
