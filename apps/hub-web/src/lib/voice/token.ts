import { createHmac } from 'node:crypto';

/**
 * سكّ رموز انضمام LiveKit من الخادم (VO-1).
 *
 * رمز LiveKit هو JWT قياسي بتوقيع HS256 بمفتاح API Secret، يحمل منحة
 * فيديو (video grant) داخل المطالبات. يُسكّ هنا بـ node:crypto مباشرة
 * دون أي مكتبة إضافية، والمفاتيح تأتي من بيئة الخادم فقط:
 *   LIVEKIT_URL       عنوان الاتصال الآمن (wss://livekit.69.62.122.89.sslip.io)
 *   LIVEKIT_API_KEY   مفتاح API (يُنشأ جديداً عند التهيئة — مفاتيح التجربة لا تُعاد)
 *   LIVEKIT_API_SECRET سرّ التوقيع — لا يغادر الخادم أبداً
 */

export interface LiveKitEnv {
  url: string;
  apiKey: string;
  apiSecret: string;
}

/** قراءة إعدادات LiveKit من البيئة؛ null إن لم تُهيّأ الخدمة على الخادم بعد. */
export function liveKitEnv(): LiveKitEnv | null {
  const url = process.env.LIVEKIT_URL || '';
  const apiKey = process.env.LIVEKIT_API_KEY || '';
  const apiSecret = process.env.LIVEKIT_API_SECRET || '';
  if (!url || !apiKey || !apiSecret) return null;
  return { url, apiKey, apiSecret };
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export interface MintOptions {
  identity: string;
  name: string;
  room: string;
  /** مدة صلاحية الرمز بالثواني */
  ttlSeconds: number;
  nowSeconds?: number;
}

/**
 * سكّ رمز انضمام لغرفة واحدة: نشر + اشتراك صوتي، بلا نشر بيانات وبلا
 * أي قدرة إدارية على الغرفة. لا تسجيل من أي نوع في VO-1.
 */
export function mintLiveKitToken(env: LiveKitEnv, opts: MintOptions): string {
  const now = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = {
    iss: env.apiKey,
    sub: opts.identity,
    name: opts.name,
    iat: now,
    nbf: now,
    exp: now + opts.ttlSeconds,
    video: {
      roomJoin: true,
      room: opts.room,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    },
  };
  const head = base64url(JSON.stringify(header));
  const body = base64url(JSON.stringify(payload));
  const sig = createHmac('sha256', env.apiSecret).update(`${head}.${body}`).digest();
  return `${head}.${body}.${base64url(sig)}`;
}
