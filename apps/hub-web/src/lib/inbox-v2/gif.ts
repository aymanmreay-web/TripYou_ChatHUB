/**
 * @task رسم نتائج بحث الصور المتحركة من مصدري Giphy وTenor لعقد موحد
 * دوال نقية: لا مفاتيح هنا ولا شبكة؛ المفاتيح بيئة خادمية في المسار وحده.
 */
export type GifSource = 'giphy' | 'tenor';

export interface GifItem {
  id: string;
  source: GifSource;
  title: string;
  previewUrl: string;
  sendUrl: string;
  width?: number;
  height?: number;
}

export interface GifProviderState {
  source: GifSource;
  configured: boolean;
}

export function gifProviderStates(env: Record<string, string | undefined>): GifProviderState[] {
  return [
    { source: 'giphy', configured: Boolean(env.GIPHY_API_KEY) },
    { source: 'tenor', configured: Boolean(env.TENOR_API_KEY) },
  ];
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function mapGiphyResults(json: unknown): GifItem[] {
  const data = (json as { data?: unknown[] })?.data;
  if (!Array.isArray(data)) return [];
  const out: GifItem[] = [];
  for (const row of data as any[]) {
    const images = row?.images || {};
    const preview = images.fixed_height_small?.url || images.fixed_height?.url || images.original?.url;
    const send = images.original?.mp4 || images.fixed_height?.mp4 || images.original?.url;
    if (!row?.id || !preview || !send) continue;
    out.push({
      id: String(row.id), source: 'giphy', title: String(row.title || 'GIF'),
      previewUrl: String(preview), sendUrl: String(send),
      width: num(images.original?.width), height: num(images.original?.height),
    });
  }
  return out;
}

export function mapTenorResults(json: unknown): GifItem[] {
  const results = (json as { results?: unknown[] })?.results;
  if (!Array.isArray(results)) return [];
  const out: GifItem[] = [];
  for (const row of results as any[]) {
    const formats = row?.media_formats || {};
    const preview = formats.tinygif?.url || formats.gif?.url;
    const send = formats.mp4?.url || formats.gif?.url;
    if (!row?.id || !preview || !send) continue;
    const dims = Array.isArray(formats.gif?.dims) ? formats.gif.dims : [];
    out.push({
      id: String(row.id), source: 'tenor', title: String(row.content_description || row.title || 'GIF'),
      previewUrl: String(preview), sendUrl: String(send),
      width: num(dims[0]), height: num(dims[1]),
    });
  }
  return out;
}

/** بحث واحد يجمع المصدرين المهيأين؛ غياب مفتاح مصدر لا يخفي الآخر. */
export function mergeGifResults(giphy: GifItem[], tenor: GifItem[]): GifItem[] {
  const out: GifItem[] = [];
  const max = Math.max(giphy.length, tenor.length);
  for (let i = 0; i < max; i++) {
    if (giphy[i]) out.push(giphy[i]);
    if (tenor[i]) out.push(tenor[i]);
  }
  return out;
}
