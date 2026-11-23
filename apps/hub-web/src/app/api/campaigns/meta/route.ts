import { NextRequest, NextResponse } from 'next/server';
import { q } from '../../../../lib/pg';

import { requirePermission } from '../../../../lib/serverAuth';
import { loadProtection, probeCapabilities, gatherAllDiagnostics } from '../../../../lib/campaigns/server';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * بيانات مساعدة لمعالج إنشاء الحملة:
 * GET /api/campaigns/meta?kind=templates → قوالب الرسائل النشطة
 * GET /api/campaigns/meta?kind=lists     → قوائم الجمهور المحفوظة مع عدد الأعضاء
 * GET /api/campaigns/meta?kind=lines     → الخطوط المتاحة + صحتها وسقوفها الفعّالة وحالة قواطعها (C-1)
 * GET /api/campaigns/meta?kind=caps      → قدرات المخطط الحي (جدولة كاملة؟ جماهير محفوظة؟)
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'campaigns.view');
  if (auth instanceof NextResponse) return auth;
  try {
    const { searchParams } = new URL(req.url);
    const kind = searchParams.get('kind') || 'templates';

    if (kind === 'templates') {
      const rows = await q(
        `select id, title, category, body, variables, media, usage_count
         from public.message_templates
         where is_active = true
         order by usage_count desc, created_at desc
         limit 100`
      );
      return NextResponse.json({ data: rows });
    }

    if (kind === 'lists') {
      const rows = await q(
        `select l.id, l.title, l.description, l.created_at,
                (select count(*)::int from public.contact_list_members m where m.list_id = l.id) as members_count
         from public.contact_lists l
         order by l.created_at desc
         limit 100`
      );
      return NextResponse.json({ data: rows });
    }

    if (kind === 'lines') {
      const settings = await loadProtection(q);
      const diags = await gatherAllDiagnostics(q, settings);
      const rows = diags
        .filter((d) => d.line.status === 'connected')
        .map((d) => ({
          instance_name: d.line.instance_name,
          title_ar: d.line.title_ar,
          status: d.line.status,
          kind: d.line.kind,
          daily_cap: d.line.daily_cap,
          effective_daily_cap: d.caps.effective_daily_cap,
          remaining_today: d.caps.remaining_today,
          health_score: d.health.score,
          health_band: d.health.band,
          health_label: d.health.band_label,
          eligible: d.health.eligible_for_campaign && !d.breaker.tripped,
          exclusion_reason: d.breaker.tripped
            ? `قاطع الحماية متعثّر: ${d.breaker.reason}`
            : d.health.exclusion_reason,
          in_warmup: d.warmup.in_warmup,
          breaker_tripped: d.breaker.tripped,
        }));
      return NextResponse.json({ data: rows });
    }

    if (kind === 'caps') {
      const caps = await probeCapabilities(q);
      return NextResponse.json({ data: caps });
    }

    return NextResponse.json({ error: 'kind must be templates|lists|lines|caps' }, { status: 400 });
  } catch (err: any) {
    console.error('[campaigns/meta GET]', err?.message);
    return NextResponse.json({ error: err.message, data: [] }, { status: 500 });
  }
}
