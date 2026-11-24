import { NextRequest, NextResponse } from 'next/server';

import { q } from '../../../../lib/pg';
import { requireStaff } from '../../../../lib/serverAuth';
import {
  applyDraft,
  draftsKeyFor,
  normalizeDraftMap,
  validateDraftInput,
  type DraftMap,
} from '../../../../lib/inbox/drafts';

export const dynamic = 'force-dynamic';

/**
 * WP6: مسودات المؤلّف لكل محادثة — hub.app_settings بمفتاح خاص بكل موظف
 * (inbox_drafts:<staff_id> يُشتق من جلسة المتصل حصراً). قراءة/كتابة
 * المسودات الشخصية لا تتطلب صلاحية إعدادات: كل موظف يرى مسوداته وحده.
 */
async function loadDrafts(staffId: string): Promise<DraftMap> {
  try {
    const rows = await q<{ value: any }>(
      `select value from hub.app_settings where key = $1`,
      [draftsKeyFor(staffId)]
    );
    return normalizeDraftMap(rows[0]?.value);
  } catch {
    return {};
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ data: await loadDrafts(auth.staffId) });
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
  const valid = validateDraftInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const current = await loadDrafts(auth.staffId);
    const next = applyDraft(current, valid.chatJid, valid.text);
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
      [draftsKeyFor(auth.staffId), JSON.stringify(next)]
    );
    return NextResponse.json({ data: next });
  } catch (err: any) {
    console.error('[inbox drafts PUT]', err?.message);
    return NextResponse.json({ error: 'تعذّر حفظ المسودة' }, { status: 500 });
  }
}
