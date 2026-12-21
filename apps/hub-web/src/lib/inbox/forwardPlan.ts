/**
 * خطة إعادة إرسال رسالة (تحويل) من سجلّ findMessages الخام.
 *
 * خلفية (تشخيص 2026-12-01 21:32): خادم Evolution المنشور (2.3.7) لا
 * يملك مسار تحويل أصلياً أصلاً — POST /message/forward/{instance}
 * يردّ 404 «Cannot POST» بينما مسارات الإرسال العادية تعمل، فكان كل
 * تحويل من الواجهة يفشل. التحويل إذن يُنفَّذ إعادةَ إرسالٍ للمحتوى
 * نفسه على خط المصدر: نصاً عبر sendText، ووسائط عبر جلب Base64
 * (getBase64FromMediaMessage) ثم sendMedia / sendWhatsAppAudio.
 *
 * هذه الدالة نقية: تصنّف سجلّ الرسالة الخام إلى خطة إرسال، والمسار
 * الخادمي ينفّذ الخطة. الأنواع غير القابلة لإعادة الإرسال (موقع،
 * جهة اتصال، استطلاع…) تعود «unsupported» برسالة واضحة للمستخدم.
 */
export type ForwardPlan =
  | { kind: 'text'; text: string }
  | {
      kind: 'media';
      mediaType: 'image' | 'video' | 'document';
      mimetype: string;
      caption: string;
      fileName: string;
    }
  | { kind: 'audio' }
  | { kind: 'sticker' }
  | { kind: 'unsupported' };

export function planForwardContent(record: any): ForwardPlan {
  const msg = record?.message || record || {};
  const docWrap = msg.documentWithCaptionMessage?.message || null;

  const text: string =
    msg.conversation || msg.extendedTextMessage?.text || '';
  if (text) return { kind: 'text', text };

  const image = msg.imageMessage;
  if (image) {
    return {
      kind: 'media',
      mediaType: 'image',
      mimetype: image.mimetype || 'image/jpeg',
      caption: image.caption || '',
      fileName: 'image.jpg',
    };
  }
  const video = msg.videoMessage;
  if (video) {
    return {
      kind: 'media',
      mediaType: 'video',
      mimetype: video.mimetype || 'video/mp4',
      caption: video.caption || '',
      fileName: 'video.mp4',
    };
  }
  const doc = msg.documentMessage || docWrap?.documentMessage;
  if (doc) {
    return {
      kind: 'media',
      mediaType: 'document',
      mimetype: doc.mimetype || 'application/octet-stream',
      caption: doc.caption || '',
      fileName: doc.fileName || 'file',
    };
  }
  if (msg.audioMessage) return { kind: 'audio' };
  if (msg.stickerMessage) return { kind: 'sticker' };
  return { kind: 'unsupported' };
}
