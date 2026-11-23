import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission, denyUnless, writeAudit, type Caller } from '../../../../lib/serverAuth';
import { loadProtection, gatherAllDiagnostics, loadBreakers, saveBreakers } from '../../../../lib/campaigns/server';
import { resetBreaker } from '../../../../lib/campaigns/breaker';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * تشخيص الخطوط (C-1): لكل خط — درجة الصحة ومكوناتها، المُرسل اليوم مقابل
 * السقف الفعّال (بعد التسخين)، مرحلة التسخين، معدلات الفشل/الانسحاب/
 * الردود، حالة قاطع الدائرة، وأحدث أحداث الخط. الهدف: أن يرى المدير
 * لماذا الخط محمي أو متوقف، لا أن يخمّن.
 * GET  /api/lines/diagnostics            → كل الخطوط
 * POST /api/lines/diagnostics {instance} → إعادة ضبط قاطع خط (campaigns.manage، تُدقَّق)
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const settings = await loadProtection(q);
    const data = await gatherAllDiagnostics(q, settings);
    return NextResponse.json({
      data: data.map((d) => ({
        instance_name: d.line.instance_name,
        title_ar: d.line.title_ar,
        kind: d.line.kind,
        status: d.line.status,
        health: d.health,
        caps: d.caps,
        warmup: d.warmup,
        rates: d.rates,
        breaker: d.breaker,
        recent_events: d.recent_events,
      })),
    });
  } catch (err: any) {
    console.error('[lines/diagnostics GET]', err?.message);
    return NextResponse.json({ error: err.message, data: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.view');
  if (auth instanceof NextResponse) return auth;
  const caller = auth as Caller;
  const denied = denyUnless(caller, 'campaigns.manage');
  if (denied) return denied;
  try {
    const body = await req.json();
    const instance = String(body.instance || '');
    if (!instance) return NextResponse.json({ error: 'instance required' }, { status: 400 });
    const breakers = await loadBreakers(q);
    const was = breakers[instance];
    breakers[instance] = resetBreaker();
    await saveBreakers(q, breakers);
    await writeAudit(caller.staffId, 'campaign.breaker.reset', 'line', instance, {
      was_tripped: was?.tripped ?? false,
      reason: was?.reason ?? null,
    });
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('[lines/diagnostics POST]', err?.message);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
