/**
 * @task محوّل المنصة الرسمية WhatsApp Business Platform (Cloud API + Calling API الصوتي) (الحزمة 5)
 */
import type { LineCapabilities, LineTarget, ProviderAdapter, SendMessageResult } from './types';

function unavail(msg = 'هذه الميزة غير مدعومة في منصة واتساب الرسمية'): SendMessageResult {
  return { ok: false, error: { code: 'CAPABILITY_UNAVAILABLE', messageAr: msg, retryable: false, httpStatus: 400 } };
}

async function metaFetch(t: LineTarget, path: string, body: unknown): Promise<SendMessageResult> {
  const pid = t.phoneNumberId || t.instanceName;
  const token = t.accessToken || t.apiKey || '';
  if (!pid || !token) return unavail('بيانات اعتماد منصة Meta غير مكتملة');
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(pid)}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return { ok: true, providerMessageId: data?.messages?.[0]?.id, acceptedAt: new Date().toISOString() };
  const codeNum = data?.error?.code;
  return {
    ok: false,
    error: {
      code: codeNum === 131047 ? 'WINDOW_CLOSED' : res.status === 429 ? 'RATE_LIMITED' : 'PROVIDER_ERROR',
      messageAr: codeNum === 131047 ? 'انتهت نافذة الـ 24 ساعة — يلزم إرسال قالب معتمد' : 'تعذّر الإرسال عبر منصة Meta الرسمية',
      retryable: res.status >= 500 || res.status === 429,
      httpStatus: res.status || 502,
    },
  };
}

export const metaAdapter: ProviderAdapter = {
  engine: 'meta',
  capabilities(): LineCapabilities {
    return {
      engine: 'meta',
      text: 'available',
      media: 'available',
      sticker: 'available',
      gif: 'conditional',
      voice: 'available',
      poll: 'unavailable',
      quoted: 'available',
      editMessage: 'unavailable',
      deleteForEveryone: 'unavailable',
      react: 'available',
      pinMessage: 'unavailable',
      presence: 'unavailable',
      groups: 'unavailable',
      voiceCall: 'conditional',
      disappearingMessages: 'unavailable',
    };
  },
  async lineStatus(t) {
    return { status: t.accessToken && t.phoneNumberId ? 'open' : 'close' };
  },
  async pairLine() {
    return {};
  },
  async unpairLine() {
    return { ok: true };
  },
  sendText(t, to, body, opts) {
    return metaFetch(t, '/messages', {
      messaging_product: 'whatsapp',
      to: to.replace(/@.*/, ''),
      type: 'text',
      text: { body },
      ...(opts?.quotedId ? { context: { message_id: opts.quotedId } } : {}),
    });
  },
  sendMedia(t, to, m) {
    const type = m.kind === 'sticker' ? 'sticker' : m.kind === 'audio' ? 'audio' : m.kind;
    return metaFetch(t, '/messages', {
      messaging_product: 'whatsapp',
      to: to.replace(/@.*/, ''),
      type,
      [type]: { link: m.url, ...(m.caption ? { caption: m.caption } : {}) },
    });
  },
  async sendPoll() { return unavail(); },
  sendContact(t, to, c) {
    return metaFetch(t, '/messages', {
      messaging_product: 'whatsapp',
      to: to.replace(/@.*/, ''),
      type: 'contacts',
      contacts: [{ name: { formatted_name: c.fullName }, phones: [{ phone: c.phone }] }],
    });
  },
  sendLocation(t, to, loc) {
    return metaFetch(t, '/messages', {
      messaging_product: 'whatsapp',
      to: to.replace(/@.*/, ''),
      type: 'location',
      location: { latitude: loc.latitude, longitude: loc.longitude, name: loc.name || '' },
    });
  },
  sendQuoted(t, to, body, quoted) {
    return metaFetch(t, '/messages', {
      messaging_product: 'whatsapp',
      to: to.replace(/@.*/, ''),
      type: 'text',
      text: { body },
      context: { message_id: quoted.id },
    });
  },
  async editMessage() { return unavail(); },
  async deleteForEveryone() { return unavail(); },
  react(t, key, emoji) {
    return metaFetch(t, '/messages', {
      messaging_product: 'whatsapp',
      to: key.remoteJid.replace(/@.*/, ''),
      type: 'reaction',
      reaction: { message_id: key.id, emoji },
    });
  },
  async pinMessage() { return unavail(); },
  async markRead() { return { ok: true }; },
  async presence() { return { ok: false }; },
  async fetchParticipants() { return []; },
  async groupAdmin() { return { ok: false }; },
};
