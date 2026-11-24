import { NextResponse } from 'next/server';
import { loadReportForRequest } from '../../../../lib/reports/routeHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/** GET /api/reports/[key] — نتيجة تقرير محسوبة عند الطلب بنطاق مفروض خادمياً */
export async function GET(req: Request, { params }: { params: { key: string } }) {
  const loaded = await loadReportForRequest(req, params.key);
  if (loaded instanceof NextResponse) return loaded;
  return NextResponse.json({ data: loaded.result });
}
