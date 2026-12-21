/**
 * تنبيه لحظي خفيف (nudge) لواجهة الصندوق عبر Supabase Realtime Broadcast.
 *
 * الفكرة: عند وصول/تغيّر رسالة في الـ Webhook نرسل إشارة صغيرة جداً (بصمة قصيرة لـ chat_jid فقط،
 * بلا نص ولا أرقام)، فتقوم الواجهة المفتوحة على هذه المحادثة بجلب صامت فوري بدل انتظار الاستطلاع.
 * لا تُكشف أي بيانات رسائل ولا تحتاج الطريقة إلى تعديل قاعدة البيانات أو سياسات RLS.
 * فشل البث لا يؤثر أبداً على معالجة الـ Webhook (الاستطلاع الاحتياطي في الواجهة يغطي).
 */

export const INBOX_NUDGE_CHANNEL = 'inbox-nudges';
export const INBOX_NUDGE_EVENT = 'msg';

/** WP6: قناة حضور الكتابة (عميل عبر presence.update، وزملاء عبر Presence) */
export const INBOX_TYPING_CHANNEL = 'inbox-typing';
export const INBOX_TYPING_EVENT = 'cust';

/** WP6+: مشارك واحد في حالة حضور (كتابة/تسجيل) — يُبثّ مع إشارة الكتابة */
export interface TypingParticipant {
  jid: string;
  state: 'composing' | 'recording';
}

/** WP6: بث حالة «العميل يكتب الآن» لمحادثة — خادم فقط، لا يرمي أخطاء.
 *  الحمولة الموسّعة (wave-2.1/6.3): p = المشاركون الكاتبون/المسجّلون
 *  بهوياتهم وحالة كلٍّ منهم، وs = الحالة الغالبة ('recording' إن وُجد
 *  تسجيل وإلا 'composing'). العملاء القدامى يتجاهلون الحقول الجديدة. */
export async function broadcastCustomerTyping(
  chatJid: string,
  composing: boolean,
  participants: TypingParticipant[] = []
): Promise<void> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aypnxljvudjtasofiuhp.supabase.co';
    const key =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      'sb_publishable_ngMlkZ_wEUDOMwN91L54hw_70Er1jdo';
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          {
            topic: INBOX_TYPING_CHANNEL,
            event: INBOX_TYPING_EVENT,
            payload: {
              k: jidKey(chatJid),
              c: composing ? 1 : 0,
              p: composing ? participants : [],
              s: participants.some((x) => x.state === 'recording') ? 'recording' : 'composing',
            },
            private: false,
          },
        ],
      }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* غير حرج */
  }
}

/** بصمة FNV-1a 32-بت (غير تشفيرية) — متطابقة في الخادم والمتصفح. */
export function jidKey(jid: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < jid.length; i++) {
    h ^= jid.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** بث إشارة «تغيّرت هذه المحادثة» — للاستخدام من جهة الخادم فقط. لا يرمي أخطاء. */
export async function broadcastInboxNudge(chatJid: string): Promise<void> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://aypnxljvudjtasofiuhp.supabase.co';
    const key =
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      'sb_publishable_ngMlkZ_wEUDOMwN91L54hw_70Er1jdo';
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [
          { topic: INBOX_NUDGE_CHANNEL, event: INBOX_NUDGE_EVENT, payload: { k: jidKey(chatJid) }, private: false },
        ],
      }),
      signal: AbortSignal.timeout(2000),
    });
  } catch {
    /* غير حرج */
  }
}
