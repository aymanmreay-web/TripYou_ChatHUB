/**
 * معرض وسائط المحادثة (مطابقة واتساب — بند 1): تصنيف رسائل المحادثة
 * المخزّنة إلى وسائط (صور/فيديو) ومستندات وروابط وصوتيات، واستخراج
 * الروابط من نصوص الرسائل. دوال نقية تُختبَر وتُستخدَم خادمياً في
 * مسار المعرض وواجهته.
 */

export type GalleryKind = 'media' | 'docs' | 'links' | 'audio';

export interface GalleryMessageRow {
  id: string;
  body: string | null;
  media_type: string | null;
  media_url: string | null;
  sender_name: string | null;
  direction: string;
  created_at: string;
}

export interface GalleryMediaItem {
  id: string;
  kind: 'image' | 'video' | 'document' | 'audio';
  url: string;
  caption: string | null;
  senderName: string | null;
  direction: string;
  createdAt: string;
}

export interface GalleryLinkItem {
  id: string;
  url: string;
  host: string;
  body: string | null;
  senderName: string | null;
  direction: string;
  createdAt: string;
}

export interface ConversationGallery {
  media: GalleryMediaItem[];
  docs: GalleryMediaItem[];
  links: GalleryLinkItem[];
  audio: GalleryMediaItem[];
  counts: { media: number; docs: number; links: number; audio: number; total: number };
}

const URL_RE = /https?:\/\/[^\s<>"'»]+/gi;

/** استخراج الروابط من نص رسالة — تُنظَّف علامات الترقيم الختامية العربية/اللاتينية */
export function extractLinks(body: string | null | undefined): string[] {
  if (!body) return [];
  const found = body.match(URL_RE) || [];
  const cleaned = found
    .map((u) => u.replace(/[)\].,;:!?،؛»]+$/, ''))
    .filter((u) => u.length > 8);
  return Array.from(new Set(cleaned));
}

export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** تصنيف صفوف رسائل إلى أقسام المعرض الأربع بعدّاداتها */
export function buildConversationGallery(rows: GalleryMessageRow[]): ConversationGallery {
  const media: GalleryMediaItem[] = [];
  const docs: GalleryMediaItem[] = [];
  const audio: GalleryMediaItem[] = [];
  const links: GalleryLinkItem[] = [];

  for (const r of rows) {
    const type = (r.media_type || 'text').toLowerCase();
    if ((type === 'image' || type === 'video') && r.media_url) {
      media.push({
        id: r.id, kind: type, url: r.media_url, caption: r.body,
        senderName: r.sender_name, direction: r.direction, createdAt: r.created_at,
      });
    } else if (type === 'document' && r.media_url) {
      docs.push({
        id: r.id, kind: 'document', url: r.media_url, caption: r.body,
        senderName: r.sender_name, direction: r.direction, createdAt: r.created_at,
      });
    } else if (type === 'audio' && r.media_url) {
      audio.push({
        id: r.id, kind: 'audio', url: r.media_url, caption: r.body,
        senderName: r.sender_name, direction: r.direction, createdAt: r.created_at,
      });
    }
    for (const url of extractLinks(r.body)) {
      links.push({
        id: `${r.id}:${url}`, url, host: linkHost(url), body: r.body,
        senderName: r.sender_name, direction: r.direction, createdAt: r.created_at,
      });
    }
  }

  return {
    media, docs, links, audio,
    counts: {
      media: media.length, docs: docs.length, links: links.length, audio: audio.length,
      total: media.length + docs.length + links.length + audio.length,
    },
  };
}

/** اسم ملف مقروء من رابط وسائط/مستند (للعرض في قائمة المستندات) */
export function mediaFileName(url: string | null | undefined, fallback = 'ملف'): string {
  if (!url) return fallback;
  try {
    const path = new URL(url).pathname;
    const last = decodeURIComponent(path.split('/').filter(Boolean).pop() || '');
    return last || fallback;
  } catch {
    const last = url.split('/').filter(Boolean).pop() || '';
    return last.split('?')[0] || fallback;
  }
}
