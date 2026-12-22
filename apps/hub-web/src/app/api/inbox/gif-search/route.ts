import { NextRequest, NextResponse } from 'next/server';
import { requirePermission } from '../../../../lib/serverAuth';
import {
  gifProviderStates, mapGiphyResults, mapTenorResults, mergeGifResults, type GifItem,
} from '../../../../lib/inbox-v2/gif';

export const dynamic = 'force-dynamic';

/**
 * بحث الصور المتحركة (قرار المالك: المصدران معاً Giphy وTenor).
 * المفاتيح بيئة خادمية فقط (GIPHY_API_KEY / TENOR_API_KEY) ولا تصل
 * المتصفح أبداً. غياب المفتاحين يعيد حالة إعداد صريحة configured=false
 * بلا نتائج مختلقة، وغياب أحدهما يبقي الآخر يعمل وحده.
 * GET /api/inbox/gif-search?q=...&source=all|giphy|tenor
 */
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, 'inbox.view');
  if (auth instanceof NextResponse) return auth;

  const params = new URL(req.url).searchParams;
  const q = String(params.get('q') || '').trim().slice(0, 80);
  const source = params.get('source') || 'all';
  const providers = gifProviderStates(process.env);
  const wanted = providers.filter((p) => source === 'all' || p.source === source);
  const configured = wanted.filter((p) => p.configured);

  if (configured.length === 0) {
    return NextResponse.json({
      configured: false,
      providers,
      items: [],
      error: 'بحث الصور المتحركة غير مهيأ على الخادم بعد: أضف مفاتيح Giphy وTenor في بيئة الخادم.',
    });
  }
  if (!q) return NextResponse.json({ configured: true, providers, items: [] });

  const jobs: Array<Promise<GifItem[]>> = configured.map(async (p) => {
    try {
      if (p.source === 'giphy') {
        const url = new URL('https://api.giphy.com/v1/gifs/search');
        url.searchParams.set('api_key', process.env.GIPHY_API_KEY || '');
        url.searchParams.set('q', q);
        url.searchParams.set('limit', '24');
        url.searchParams.set('rating', 'pg-13');
        url.searchParams.set('lang', 'ar');
        const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return [];
        return mapGiphyResults(await res.json());
      }
      const url = new URL('https://tenor.googleapis.com/v2/search');
      url.searchParams.set('key', process.env.TENOR_API_KEY || '');
      url.searchParams.set('q', q);
      url.searchParams.set('limit', '24');
      url.searchParams.set('media_filter', 'tinygif,gif,mp4');
      url.searchParams.set('contentfilter', 'medium');
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) return [];
      return mapTenorResults(await res.json());
    } catch {
      return [];
    }
  });

  const [first, second] = await Promise.all(jobs);
  const bySource = new Map(configured.map((p, i) => [p.source, [first, second][i] || []]));
  const items = mergeGifResults(bySource.get('giphy') || [], bySource.get('tenor') || []);
  return NextResponse.json({ configured: true, providers, items });
}
