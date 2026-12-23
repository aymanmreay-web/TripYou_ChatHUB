/**
 * @task رسم رسائل المحرك لعقد الواجهة الجديدة فوق mapEvolutionMessages القائمة
 * (إزالة تكرار الخطوط، وسائط، حالة إيصال حقيقية، تفاعلات، شواهد حذف) —
 * لا حالة ثابتة ولا نص فقط، والمحذوفة عندي شاهد بنوعها ووقتها.
 */
import { mapEvolutionMessages } from '../inbox/messageMapping';
import type { V2ConvItem, V2Message } from '../../components/inbox-v2/types';
import { fmtTime } from './mapList';

export function mapMessages(
  records: unknown[], conv: V2ConvItem, hiddenIds: Set<string>, ownPhoneDigits?: Set<string>,
): V2Message[] {
  const mapped = mapEvolutionMessages(records as any[], conv.chatJid, conv.lineId || '', ownPhoneDigits);
  return mapped.map((m) => {
    const keyId = m.msg_key_id || undefined;
    const hidden = Boolean(keyId && hiddenIds.has(keyId));
    const deleted = hidden || Boolean(m.is_deleted);
    return {
      id: m.id, keyId, participant: m.key_participant || undefined,
      fromMe: m.direction === 'out',
      senderName: m.direction === 'out' ? 'أنا' : (m.sender_name || conv.title),
      body: deleted ? '' : (m.body || ''),
      signature: m.signature || undefined,
      timeLabel: m.ts ? fmtTime(m.ts) : (m.created_at ? fmtTime(m.created_at) : '--:--'),
      ts: m.ts,
      status: m.status,
      mediaType: (m.media_type || 'text') as V2Message['mediaType'],
      // وسائط الرسالة عبر وكيل فك التشفير الخادمي بمفتاح الرسالة:
      // الرابط الخام منتهي ومشفر فلا يصل المتصفح أبداً (سبب «الصور لا تأتي»).
      mediaUrl: deleted || !keyId || (m.media_type || 'text') === 'text'
        ? undefined
        : `/api/evolution/instances/${encodeURIComponent(conv.lineId || '')}/media/proxy?id=${encodeURIComponent(keyId)}${m.file_name ? `&fileName=${encodeURIComponent(m.file_name)}` : ''}`,
      fileName: m.file_name || undefined,
      isDeleted: deleted,
      deletedKind: hidden ? 'for_me' : m.is_deleted ? (m.deleted_kind || 'for_everyone') : undefined,
      isEdited: Boolean(m.is_edited), isForwarded: Boolean(m.is_forwarded),
      reactions: m.reactions?.map((r) => ({ emoji: r.emoji, count: r.count, mine: r.mine, names: r.names })),
      quoted: !deleted && m.reply_to ? { id: m.reply_to.id, senderName: m.reply_to.sender_name, body: m.reply_to.body } : undefined,
    };
  }).sort((a, b) => (a.ts || 0) - (b.ts || 0));
}

/**
 * حذف لدى الجميع: رسالتي دائماً، ورسالة عضو إن كنت مشرف المجموعة —
 * والخادم (revoke بصلاحية inbox.revoke وحارس الخط) هو الحسم الأخير،
 * ورفضه يظهر برسالة منع موحدة لا بصمت.
 */
export function canDeleteForEveryone(
  msg: Pick<V2Message, 'fromMe' | 'keyId' | 'isDeleted'>,
  conv: Pick<V2ConvItem, 'isGroup'>,
  isGroupAdmin: boolean,
): boolean {
  if (!msg.keyId || msg.isDeleted) return false;
  if (msg.fromMe) return true;
  return Boolean(conv.isGroup && isGroupAdmin);
}

export const DELETE_DENIED_MESSAGE = 'لا يمكن حذف هذه الرسالة لدى الجميع وفق صلاحياتك أو مهلة واتساب.';
export const DELETE_FOR_ME_FAILED_MESSAGE = 'تعذّر حذف الرسالة عندك، أعد المحاولة.';
