import { NextResponse } from 'next/server';
import { writeAudit } from '../../../../../lib/serverAuth';
import { q } from '../../../../../lib/pg';
import { loadReportForRequest } from '../../../../../lib/reports/routeHelpers';
import { exportFilename, resultToCsv, resultToXlsx } from '../../../../../lib/reports/export';
import { buildReportPdfHtml } from '../../../../../lib/reports/pdfTemplate';
import { fetchLogoDataUri, renderHtmlToPdf } from '../../../../../lib/reports/pdf';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/reports/[key]/export?format=csv|xlsx|pdf (+ نفس معاملات التقرير)
 * التصدير يُحسب بنفس المحرك والنطاق ثم يُكتب في سجل التدقيق (فاعل،
 * تقرير، نطاق، عدد صفوف) — بيانات الأداء والعملاء لا تغادر بصمت.
 */
export async function GET(req: Request, { params }: { params: { key: string } }) {
  const loaded = await loadReportForRequest(req, params.key);
  if (loaded instanceof NextResponse) return loaded;
  const { caller, result } = loaded;
  const format = (new URL(req.url).searchParams.get('format') || 'csv').toLowerCase();

  const audit = () =>
    writeAudit(caller.staffId, 'reports.export', 'report', params.key, {
      format,
      scope: result.scope,
      range: result.rangeLabel,
      rows: result.rows.length,
    }).catch((e: any) => console.error('[reports] export audit failed:', e?.message || e));

  if (format === 'csv') {
    await audit();
    return new NextResponse(resultToCsv(result), {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="${exportFilename(result, 'csv')}"`,
      },
    });
  }
  if (format === 'xlsx') {
    await audit();
    return new NextResponse(resultToXlsx(result) as any, {
      headers: {
        'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'content-disposition': `attachment; filename="${exportFilename(result, 'xlsx')}"`,
      },
    });
  }
  if (format === 'pdf') {
    try {
      const [company] = await q<any>(
        `select company_name, tagline, logo_url, primary_color from hub.company_settings limit 1`,
      ).catch(() => [null]);
      const logoDataUri = await fetchLogoDataUri(company?.logo_url);
      const html = buildReportPdfHtml(result, {
        companyName: company?.company_name || 'TripYou',
        tagline: company?.tagline,
        logoDataUri,
        primaryColor: company?.primary_color,
      });
      const pdf = await renderHtmlToPdf(html);
      await audit();
      return new NextResponse(pdf as any, {
        headers: {
          'content-type': 'application/pdf',
          'content-disposition': `attachment; filename="${exportFilename(result, 'pdf')}"`,
        },
      });
    } catch (err: any) {
      console.error('[reports] pdf failed:', err?.message || err);
      return NextResponse.json(
        { error: 'تعذّر توليد PDF على الخادم — جرّب التصدير الرقمي أو الطباعة من المتصفح' },
        { status: 500 },
      );
    }
  }
  return NextResponse.json({ error: 'صيغة تصدير غير معروفة (csv/xlsx/pdf)' }, { status: 400 });
}
