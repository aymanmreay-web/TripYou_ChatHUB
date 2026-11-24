import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * رمز رابط ضيف اجتماع العميل (VO-2) — خادمي فقط (node:crypto).
 *
 * الرمز نفسه لا يُخزَّن أبداً: يُشتق بـHMAC-SHA256 من سرّ LiveKit
 * (بيئة الخادم فقط) ومعرّف الاجتماع، وتُخزَّن تجزئته SHA-256 في
 * hub.meetings.guest_token_hash؛ التحقق بإعادة الاشتقاق ومقارنة
 * التجزئة بزمن ثابت. الرابط بلا انتهاء زمني خاص: صلاحيته هي حالة
 * الاجتماع نفسها (يُرفض بعد إلغائه أو انتهائه — يُفحص عند التبادل).
 */

export function guestTokenFor(apiSecret: string, meetingId: string): string {
  return createHmac('sha256', apiSecret).update(`vo2-guest:${meetingId}`).digest('base64url');
}

export function guestTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function verifyGuestToken(apiSecret: string, meetingId: string, token: unknown, storedHash: unknown): boolean {
  if (typeof token !== 'string' || !token || typeof storedHash !== 'string' || !storedHash) return false;
  const expected = guestTokenFor(apiSecret, meetingId);
  const a = Buffer.from(guestTokenHash(token));
  const b = Buffer.from(storedHash);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b) && token === expected;
}
