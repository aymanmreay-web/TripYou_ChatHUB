/**
 * تحويل رسائل Evolution الخام إلى ChatMessage — دالة نقية مستخرجة حرفياً من
 * fetchMessagesForChat داخل NativeChatInbox (المرحلة 8 — القسم 14 من الخطة:
 * النقل الحرفي أولاً، بنفس السلوك تماماً، وسلوكها مثبّت في tests/inbox).
 *
 * المدخل: قائمة الرسائل الخام المدمجة من كل الخطوط المشتركة، كل عنصر موسوم
 * بـ _originInstance (الخط الذي جُلب منه). المخرج: رسائل مفرّدة (بمفتاح
 * واتساب)، مرتبة زمنياً تصاعدياً، ومحوّلة إلى شكل العرض.
 */
import type { ChatMessage } from '../../types';

export function mapEvolutionMessages(
  allRawList: any[],
  chatJid: string,
  instanceName: string
): ChatMessage[] {
  // منع تكرار الرسائل بين الخطوط
  const seenMsgKeys = new Set<string>();
  const uniqueRawMsgs: any[] = [];
  for (const m of allRawList) {
    const k = m.key?.id || m.id;
    if (k && seenMsgKeys.has(k)) continue;
    if (k) seenMsgKeys.add(k);
    uniqueRawMsgs.push(m);
  }

  // ترتيب الرسائل زمنياً تصاعدياً
  uniqueRawMsgs.sort((a, b) => (a.messageTimestamp || 0) - (b.messageTimestamp || 0));

  return uniqueRawMsgs.map((m: any, msgIdx: number) => {
    const fromMe = m.key?.fromMe ?? false;
    let text = ``;
    let mediaType: any = `text`;
    const msgKeyId: string | undefined = m.key?.id || undefined;
    let docFileName: string | undefined = undefined;

    if (m.message) {
      // م8: فتح أغلفة واتساب — الملصقات و"عرض لمرة واحدة" والرسائل المؤقتة مغلفة
      const msgObj =
        m.message.viewOnceMessageV2?.message ||
        m.message.viewOnceMessageV2Extension?.message ||
        m.message.viewOnceMessage?.message ||
        m.message.ephemeralMessage?.message ||
        m.message.documentWithCaptionMessage?.message ||
        m.message;
      if (msgObj.conversation) {
        text = msgObj.conversation;
      } else if (msgObj.extendedTextMessage?.text) {
        text = msgObj.extendedTextMessage.text;
      } else if (msgObj.imageMessage) {
        mediaType = `image`;
        text = msgObj.imageMessage.caption || ``;
      } else if (msgObj.documentMessage) {
        mediaType = `document`;
        docFileName = msgObj.documentMessage.fileName || msgObj.documentMessage.title || undefined;
        text = docFileName || msgObj.documentMessage.caption || `مستند`;
      } else if (msgObj.audioMessage) {
        mediaType = `audio`;
        text = ``;
      } else if (msgObj.videoMessage) {
        mediaType = `video`;
        text = msgObj.videoMessage.caption || ``;
      } else if (msgObj.stickerMessage) {
        mediaType = `sticker`;
        text = ``;
      } else if (msgObj.reactionMessage) {
        text = msgObj.reactionMessage.text || ``;
      } else if (msgObj.pollCreationMessage || msgObj.pollCreationMessageV2 || msgObj.pollCreationMessageV3) {
        mediaType = `poll`;
        const pollObj = msgObj.pollCreationMessage || msgObj.pollCreationMessageV2 || msgObj.pollCreationMessageV3;
        text = pollObj?.name || `استطلاع رأي`;
      } else if (msgObj.pollUpdateMessage) {
        mediaType = `poll`;
        text = `استطلاع رأي تفاعلي`;
      } else if (m.messageType) {
        text = m.messageType.includes(`poll`) ? `استطلاع رأي` : ``;
      }
    }

    let timeStr = ``;
    if (m.messageTimestamp) {
      const date = new Date(m.messageTimestamp * 1000);
      timeStr = date.toLocaleTimeString(`en-GB`, { hour: `2-digit`, minute: `2-digit` });
    }

    return {
      id: msgKeyId || m.id || `msg-${chatJid}-${m.messageTimestamp || 0}-${msgIdx}`, // معرّف ثابت — العشوائي كان يغيّر البصمة فيُعاد الرسم
      msg_key_id: msgKeyId,
      key_from_me: fromMe,
      key_participant: m.key?.participant || undefined,
      key_participant_alt: (m.key as any)?.participantAlt || (m.key as any)?.remoteJidAlt || undefined,
      conversation_id: chatJid,
      chat_jid: chatJid,
      direction: fromMe ? `out` : `in`,
      body: text || (mediaType !== `text` ? `` : `(رسالة)`),
      media_type: mediaType,
      media_url: undefined,
      file_name: docFileName,
      sender_name: fromMe ? `أنا` : (m.pushName || `العميل`),
      status: fromMe ? (m.status === `READ` ? `read` : `delivered`) : `delivered`,
      line_id: m._originInstance || instanceName,
      created_at: timeStr || `الآن`,
      // طابع زمني رقمي (مللي ثانية) — إضافي اختياري لدالة التجميع groupMessages (القسم 8)
      ts: m.messageTimestamp ? m.messageTimestamp * 1000 : undefined,
    } as ChatMessage;
  });
}
