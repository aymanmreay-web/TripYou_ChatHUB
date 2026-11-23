import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { writeAudit, requireStaff } from '../../../../lib/serverAuth';
import { requireSuper, trashDbError } from '../../../../lib/trash/server';
import { normalizeRetention } from '../../../../lib/trash/retention';
import type { RetentionPolicy } from '../../../../lib/trash/types';

export const dynamic = 'force-dynamic';

const RETENTION_KEY = 'trash_retention';

/** سياسة الاحتفاظ من hub.app_settings (موجود في 0008) — الافتراضي عند الغياب: 30 يوماً، تطهير تلقائي معطّل */
async function loadRetention(): Promise<RetentionPolicy> {
  try {
    const rows = await q<{ value: any }>(`select value from hub.app_settings where key = $1`, [RETENTION_KEY]);
    return normalizeRetention(rows[0]?.value);
  } catch {
    return normalizeRetention(null);
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ data: await loadRetention() });
}

/** حفظ السياسة: للمدير الأعلى فقط */
export async function POST(req: NextRequest) {
  const auth = await requireSuper(req);
  if (auth instanceof NextResponse) return auth;
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'جسم الطلب غير صالح' }, { status: 400 });
  }
  const days = Number(body?.retention_days);
  if (![7, 30, 90].includes(days)) {
    return NextResponse.json({ error: 'مدة الاحتفاظ يجب أن تكون 7 أو 30 أو 90 يوماً' }, { status: 400 });
  }
  if ('auto_purge' in (body || {}) && typeof body.auto_purge !== 'boolean') {
    return NextResponse.json({ error: 'قيمة التطهير التلقائي يجب أن تكون منطقية' }, { status: 400 });
  }
  const value: RetentionPolicy = { retention_days: days, auto_purge: body?.auto_purge === true };
  try {
    await q(
      `insert into hub.app_settings (key, value) values ($1, $2::jsonb)
       on conflict (key) do update set value = $2::jsonb, updated_at = now()`,
      [RETENTION_KEY, JSON.stringify(value)]
    );
  } catch (err: any) {
    return trashDbError(err, 'تعذر حفظ سياسة الاحتفاظ');
  }
  await writeAudit(auth.staffId, 'settings.retention.update', 'settings', RETENTION_KEY, { ...value });
  return NextResponse.json({ data: value });
}
