/**
 * P4: مصدر صورة مرسل المجموعة — دالة نقية واحدة لكل الأسطح.
 *
 * قبل P4 كان فرع أفاتار سطح المكتب في MessageBubble/AlbumBubble يُرسم بلا
 * `src` إطلاقاً فلا تظهر الصورة أبداً، بينما الجوال يبني المصدر بنفسه.
 * الترتيب: الرابط المباشر من الرسالة، ثم وكيل الصور بمشارك المجموعة.
 */
import type { ChatMessage } from '../../types';

export function senderAvatarSrc(
  msg: Pick<ChatMessage, 'sender_avatar_url' | 'key_participant' | 'line_id'>,
  convLineId?: string,
  fallbackInstance?: string
): string | undefined {
  if (msg.sender_avatar_url) return msg.sender_avatar_url;
  if (!msg.key_participant) return undefined;
  const instance = msg.line_id || convLineId || fallbackInstance || '';
  return `/api/avatars/${encodeURIComponent(msg.key_participant)}?instance=${encodeURIComponent(instance)}`;
}
