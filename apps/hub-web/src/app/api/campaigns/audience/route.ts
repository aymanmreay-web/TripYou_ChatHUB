import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';
import { requirePermission } from '../../../../lib/serverAuth';
import { loadProtection, probeCapabilities } from '../../../../lib/campaigns/server';
import {
  buildFilterWhere,
  buildMandatoryExclusions,
  stripUnavailableFilters,
  unavailableFilterNotes,
  validateAudienceFilter,
  SqlParams,
} from '../../../../lib/campaigns/audience';
import { estimateDuration, normalizePacing, windowHours } from '../../../../lib/campaigns/pacing';
import { gatherAllDiagnostics } from '../../../../lib/campaigns/server';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * معاينة الجمهور الحية (C-1): عدّ المطابقين مع تفكيك المستبعدين بحسب
 * سبب الحماية بالترتيب (منسحب ← رقم ميت ← تكرار/تبريد)، وحصة التفاعل
 * السابق (تقرر برودة الجمهور وموافقة الإطلاق)، وتقدير مدة الحملة
 * وقيدها الرابط بحسب الخطوط والإيقاع المختارين — قبل أي إنشاء.
 * POST /api/campaigns/audience { filter, line_instances?, pacing? }
 */
export async function POST(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const v = validateAudienceFilter(body.filter || {});
    if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
    const settings = await loadProtection(q);

    // قدرات المخطط مرة واحدة: مرشحات بلا أعمدة/جداول تُجرّد هنا ولا
    // تصل أبداً إلى SQL، وتُعلن للمستخدم صراحة في الاستجابة.
    const caps = await probeCapabilities(q);
    const unavailableFilters = unavailableFilterNotes(v.value, caps);
    const filter = stripUnavailableFilters(v.value, caps);

    // المطابقون للمرشح وحده (قبل استبعادات الحماية)
    const p0 = new SqlParams();
    const f0 = buildFilterWhere(filter, p0, caps);
    const q0 = await q<{ c: string }>(
      `select count(*)::text c from hub.contacts ct where ${f0.join(' and ') || 'true'}`,
      p0.list
    );
    const matched = Number(q0[0]?.c || 0);

    // تفكيك الاستبعادات بالترتيب المعلن
    const p1 = new SqlParams();
    const f1 = buildFilterWhere(filter, p1, caps);
    const ex1 = buildMandatoryExclusions(settings, p1);
    const q1 = await q<{ c: string }>(
      `select count(*)::text c from hub.contacts ct where ${[...f1, `not ${ex1.optout}`].join(' and ')}`,
      p1.list
    );
    const excludedOptout = Number(q1[0]?.c || 0);

    const p2 = new SqlParams();
    const f2 = buildFilterWhere(filter, p2, caps);
    const ex2 = buildMandatoryExclusions(settings, p2);
    const q2 = await q<{ c: string }>(
      `select count(*)::text c from hub.contacts ct where ${[...f2, ex2.optout, `(not ${ex2.noWa} or ct.primary_phone_e164 is null)`].join(' and ')}`,
      p2.list
    );
    const excludedNoWa = Number(q2[0]?.c || 0);

    const p3 = new SqlParams();
    const f3 = buildFilterWhere(filter, p3, caps);
    const ex3 = buildMandatoryExclusions(settings, p3);
    const q3 = await q<{ c: string }>(
      `select count(*)::text c from hub.contacts ct where ${[...f3, ex3.optout, ex3.noWa, ex3.phone].join(' and ')}`,
      p3.list
    );
    const netBeforeFreq = Number(q3[0]?.c || 0);

    const p4 = new SqlParams();
    const f4 = buildFilterWhere(filter, p4, caps);
    const ex4 = buildMandatoryExclusions(settings, p4);
    const q4 = await q<{ c: string }>(
      `select count(*)::text c from hub.contacts ct where ${[...f4, ex4.optout, ex4.phone, ex4.noWa, ...ex4.freq].join(' and ')}`,
      p4.list
    );
    const net = Number(q4[0]?.c || 0);
    const excludedFreq = Math.max(0, netBeforeFreq - net);

    // حصة التفاعل السابق داخل الجمهور الصافي (قرار البرودة والموافقة)
    let inboundShare = 0;
    if (net > 0) {
      const p5 = new SqlParams();
      const f5 = buildFilterWhere(filter, p5, caps);
      const ex5 = buildMandatoryExclusions(settings, p5);
      const q5 = await q<{ c: string }>(
        `select count(*)::text c from hub.contacts ct
         where ${[...f5, ex5.optout, ex5.phone, ex5.noWa, ...ex5.freq].join(' and ')}
           and exists (select 1 from hub.conversations cv join hub.messages m on m.conversation_id = cv.id
                       where cv.contact_id = ct.id and m.direction = 'in')`,
        p5.list
      );
      inboundShare = Number(q5[0]?.c || 0) / net;
    }

    // تقدير المدة عند اختيار خطوط وإيقاع
    let estimate = null;
    if (Array.isArray(body.line_instances) && body.line_instances.length > 0 && net > 0) {
      const diags = await gatherAllDiagnostics(q, settings);
      const caps = body.line_instances
        .map((inst: string) => diags.find((d) => d.line.instance_name === inst)?.caps.effective_daily_cap)
        .filter((c: any) => c != null) as number[];
      if (caps.length > 0) {
        const win = body.send_window;
        const hours = win && win.from != null && win.to != null
          ? windowHours(Number(win.from), Number(win.to))
          : 8;
        estimate = estimateDuration({
          recipients: net,
          line_daily_caps: caps,
          pacing: normalizePacing(body.pacing),
          window_hours_per_day: hours,
        });
      }
    }

    return NextResponse.json({
      data: {
        matched,
        excluded: { optout: excludedOptout, no_wa: excludedNoWa, freq_cooldown: excludedFreq },
        net,
        inbound_share: Math.round(inboundShare * 100) / 100,
        cold: inboundShare < 0.5,
        estimate,
        scheduling_full: caps.recipient_schedule,
        unavailable_filters: unavailableFilters,
      },
    });
  } catch (err: any) {
    console.error('[campaigns/audience POST]', err?.message);
    return NextResponse.json({ error: 'تعذّرت معاينة الجمهور — أعد المحاولة' }, { status: 500 });
  }
}
