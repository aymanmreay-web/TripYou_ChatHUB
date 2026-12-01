/**
 * تجميع ألبوم الصور — عرض بحت (تسليم ChatHUB v2، البند 1).
 *
 * واتساب يرسل كل صورة من الألبوم رسالة مستقلة؛ العرض المطلوب يجمع الصور
 * المتتالية من المرسل نفسه في فقاعة شبكة واحدة. شرط الضم لأي صورتين
 * متتاليتين: نفس الاتجاه ونفس هوية المرسل، و(نفس album_group_id غير
 * الفارغ — وهو المرجع الأقوى) أو (فاصل زمني ≤ 10 ثوانٍ عبر ts).
 * سلسلة من صورة واحدة تبقى رسالة مفردة كما هي. لا تعديل على البيانات:
 * كل صورة تحتفظ بمعرفها ووقتها، والتجميع للعرض فقط.
 */
import type { ChatMessage } from '../../types';
import { messageSenderKey } from './messageGroups';

/** أقصى فاصل زمني بين صورتين متتاليتين داخل الألبوم الواحد: 10 ثوانٍ */
export const ALBUM_MAX_GAP_MS = 10_000;

export type AlbumUnit =
  | { kind: 'single'; id: string; msg: ChatMessage }
  | { kind: 'album'; id: string; messages: ChatMessage[] };

/** هل تصلح الرسالة عضواً في ألبوم؟ صور فقط، غير محذوفة، بلا اقتباس قاطع، وليست متفائلة محلية */
function isAlbumEligible(msg: ChatMessage): boolean {
  return (
    msg.media_type === 'image' &&
    !msg.is_deleted &&
    !msg.reply_to &&
    !msg.id.startsWith('msg-')
  );
}

function canJoinAlbum(prev: ChatMessage, msg: ChatMessage): boolean {
  if (prev.direction !== msg.direction) return false;
  if (messageSenderKey(prev) !== messageSenderKey(msg)) return false;
  // معرّف الألبوم الصريح من قاعدة البيانات يحسم التجميع
  if (prev.album_group_id && msg.album_group_id) {
    return prev.album_group_id === msg.album_group_id;
  }
  if (prev.album_group_id || msg.album_group_id) return false;
  // بلا معرّف: النافذة الزمنية الضيقة وحدها
  if (prev.ts === undefined || msg.ts === undefined) return false;
  const gap = msg.ts - prev.ts;
  return gap >= 0 && gap <= ALBUM_MAX_GAP_MS;
}

/**
 * يحوّل قائمة رسائل إلى وحدات عرض: رسائل مفردة كما هي، وسلاسل الصور
 * المؤهلة إلى وحدة ألبوم واحدة. الترتيب محفوظ حرفياً.
 */
export function buildAlbumUnits(messages: ChatMessage[]): AlbumUnit[] {
  const units: AlbumUnit[] = [];
  let run: ChatMessage[] = [];

  const flush = () => {
    if (run.length >= 2) {
      units.push({ kind: 'album', id: run[0].id, messages: run });
    } else if (run.length === 1) {
      units.push({ kind: 'single', id: run[0].id, msg: run[0] });
    }
    run = [];
  };

  for (const msg of messages) {
    if (!isAlbumEligible(msg)) {
      flush();
      units.push({ kind: 'single', id: msg.id, msg });
      continue;
    }
    const prev = run.length > 0 ? run[run.length - 1] : null;
    if (prev && canJoinAlbum(prev, msg)) {
      run.push(msg);
    } else {
      flush();
      run = [msg];
    }
  }
  flush();
  return units;
}
