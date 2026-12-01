import { NextRequest, NextResponse } from 'next/server';

import { requireStaff, writeAudit } from '../../../../lib/serverAuth';
import {
  BACKFILL_AUDIT_ACTION,
  BACKFILL_INSTANCE,
  MSG_BACKFILL_SUPER_ONLY,
  backfillGate,
  runBackfillLive,
  type BackfillOptions,
} from '../../../../lib/inbox/backfill';

export const dynamic = 'force-dynamic';

/**
 * P15 — التعبئة الخلفية للوارد المفقود (Q-031، قرار المالك 2026-12-01):
 * تجلب رسائل نافذة الفجوة (2026-11-17 19:55:07Z → 2026-11-25 07:20:32Z)
 * من مخزن Evolution لخط Sells_2 وتُدخل الناقص فقط في hub.messages.
 * البوابة خادمية صلبة بنمط P12: requireStaff ثم backfillGate(isSuper) —
 * أي دور آخر يُرفض 403 قبل أي عمل. التشغيل آمن للتكرار (إزالة ازدواج
 * كاملة + ON CONFLICT DO NOTHING) ويُدقَّق بحدث messages.backfill_inbound.
 *
 * الجسم اختياري: { dry_run?: boolean, window_start?: number,
 * window_end?: number } — dry_run (أو ?dry_run=1) يجلب ويعدّ ما كان
 * سيُدخَل دون أي كتابة؛ تجاوز النافذة مقيد بأزواج epoch صالحة فقط.
 */
export async function POST(req: NextRequest) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  if (backfillGate(auth.isSuper) !== 'allowed') {
    return NextResponse.json({ error: MSG_BACKFILL_SUPER_ONLY }, { status: 403 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const dryRun =
    body?.dry_run === true || new URL(req.url).searchParams.get('dry_run') === '1';

  const opts: BackfillOptions = { dryRun };
  const ws = body?.window_start;
  const we = body?.window_end;
  if (ws !== undefined || we !== undefined) {
    if (
      typeof ws !== 'number' ||
      typeof we !== 'number' ||
      !Number.isFinite(ws) ||
      !Number.isFinite(we) ||
      ws >= we
    ) {
      return NextResponse.json(
        { error: 'نافذة غير صالحة: window_start/window_end رقما epoch وبداية < نهاية' },
        { status: 400 }
      );
    }
    opts.start = Math.floor(ws);
    opts.end = Math.floor(we);
  }

  try {
    const summary = await runBackfillLive(opts);
    await writeAudit(auth.staffId, BACKFILL_AUDIT_ACTION, 'line', BACKFILL_INSTANCE, {
      instance: summary.instance,
      window_start: summary.window.start,
      window_end: summary.window.end,
      dry_run: summary.dry_run,
      fetched: summary.fetched,
      inserted: summary.inserted,
      would_insert: summary.would_insert,
      skipped_duplicates: summary.skipped_duplicates,
      skipped_outbound: summary.skipped_outbound,
      skipped_out_of_window: summary.skipped_out_of_window,
      per_day: summary.per_day,
      pages_fetched: summary.pages_fetched,
      truncated: summary.truncated,
      pagination_suspect: summary.pagination_suspect,
    });
    return NextResponse.json({ success: true, ...summary });
  } catch (err: any) {
    console.error('[admin backfill-inbound POST]', err?.message);
    return NextResponse.json(
      { error: 'تعذّرت التعبئة الخلفية للرسائل الواردة' },
      { status: 500 }
    );
  }
}
