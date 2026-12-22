/**
 * @task محوّل WAHA الاحتياطي (WEBJS / WPP / NOWEB / GOWS) المعزول لكل خط على حدة (الحزمة 5)
 */
import type { LineCapabilities, LineTarget, ProviderAdapter, SendMessageResult } from './types';

function cfg(t: LineTarget) {
  return {
    url: (t.baseUrl || process.env.WAHA_URL || 'http://127.0.0.1:3005').replace(/\/$/, ''),
    key: t.apiKey || process.env.WAHA_API_KEY || '',
    session: t.instanceName,
  };
}

async function wahaFetch(t: LineTarget, path: string, method = 'POST', body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const { url, key } = cfg(t);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers['X-Api-Key'] = key;
  const res = await fetch(`${url}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function toResult(r: { ok: boolean; status: number; data: any }, fallbackMsg: string): SendMessageResult {
  if (r.ok) {
    return { ok: true, providerMessageId: r.data?.id?._serialized || r.data?.id, acceptedAt: new Date().toISOString() };
  }
  return {
    ok: false,
    error: {
      code: r.status === 429 ? 'RATE_LIMITED' : 'PROVIDER_ERROR',
      messageAr: fallbackMsg,
      retryable: r.status >= 500 || r.status === 429,
      httpStatus: r.status || 502,
    },
  };
}

export const wahaAdapter: ProviderAdapter = {
  engine: 'waha',
  capabilities(): LineCapabilities {
    return {
      engine: 'waha',
      text: 'available',
      media: 'available',
      sticker: 'available',
      gif: 'available',
      voice: 'available',
      poll: 'available',
      quoted: 'available',
      editMessage: 'available',
      deleteForEveryone: 'available',
      react: 'available',
      pinMessage: 'available',
      presence: 'available',
      groups: 'available',
      voiceCall: 'unavailable',
      disappearingMessages: 'available',
    };
  },
  async lineStatus(t) {
    const r = await wahaFetch(t, `/api/sessions/${encodeURIComponent(cfg(t).session)}`, 'GET');
    const st = String(r.data?.status || '').toUpperCase();
    return { status: st === 'WORKING' ? 'open' : st === 'STARTING' || st === 'SCAN_QR_CODE' ? 'connecting' : 'close', raw: r.data };
  },
  async pairLine(t) {
    const r = await wahaFetch(t, `/api/${encodeURIComponent(cfg(t).session)}/auth/qr?format=raw`, 'GET');
    return { qr: r.data?.value || r.data?.data };
  },
  async unpairLine(t) {
    const r = await wahaFetch(t, `/api/sessions/${encodeURIComponent(cfg(t).session)}/logout`, 'POST');
    return { ok: r.ok };
  },
  async sendText(t, chatId, text, opts) {
    const r = await wahaFetch(t, `/api/sendText`, 'POST', {
      session: cfg(t).session,
      chatId,
      text,
      ...(opts?.quotedId ? { reply_to: opts.quotedId } : {}),
    });
    return toResult(r, 'تعذّر إرسال الرسالة عبر WAHA');
  },
  async sendMedia(t, chatId, m) {
    const endpoint = m.kind === 'sticker' ? '/api/sendSticker' : m.kind === 'audio' ? '/api/sendVoice' : m.kind === 'image' ? '/api/sendImage' : '/api/sendFile';
    const r = await wahaFetch(t, endpoint, 'POST', {
      session: cfg(t).session,
      chatId,
      file: { url: m.url, mimetype: m.mimeType },
      caption: m.caption || '',
    });
    return toResult(r, 'تعذّر إرسال الوسائط عبر WAHA');
  },
  async sendPoll(t, chatId, name, options, selectableCount = 1) {
    const r = await wahaFetch(t, `/api/sendPoll`, 'POST', {
      session: cfg(t).session,
      chatId,
      poll: { name, options, multipleAnswers: selectableCount > 1 },
    });
    return toResult(r, 'تعذّر إرسال الاستطلاع عبر WAHA');
  },
  async sendContact(t, chatId, contact) {
    const r = await wahaFetch(t, `/api/sendContactVcard`, 'POST', {
      session: cfg(t).session,
      chatId,
      contacts: [{ fullName: contact.fullName, whatsappNumber: contact.phone }],
    });
    return toResult(r, 'تعذّر إرسال جهة الاتصال');
  },
  async sendLocation(t, chatId, loc) {
    const r = await wahaFetch(t, `/api/sendLocation`, 'POST', {
      session: cfg(t).session,
      chatId,
      latitude: loc.latitude,
      longitude: loc.longitude,
      title: loc.name || '',
    });
    return toResult(r, 'تعذّر إرسال الموقع');
  },
  async sendQuoted(t, chatId, text, quoted) {
    const r = await wahaFetch(t, `/api/sendText`, 'POST', {
      session: cfg(t).session,
      chatId,
      text,
      reply_to: quoted.id,
    });
    return toResult(r, 'تعذّر إرسال الرد المقتبس');
  },
  async editMessage(t, chatId, messageId, text) {
    const r = await wahaFetch(t, `/api/${encodeURIComponent(cfg(t).session)}/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}`, 'PUT', { text });
    return toResult(r, 'تعذّر تعديل الرسالة');
  },
  async deleteForEveryone(t, key) {
    const r = await wahaFetch(t, `/api/${encodeURIComponent(cfg(t).session)}/chats/${encodeURIComponent(key.remoteJid)}/messages/${encodeURIComponent(key.id)}`, 'DELETE');
    return toResult(r, 'تعذّر حذف الرسالة لدى الجميع');
  },
  async react(t, key, reaction) {
    const r = await wahaFetch(t, `/api/reaction`, 'PUT', { session: cfg(t).session, messageId: key.id, reaction });
    return toResult(r, 'تعذّر إرسال التفاعل');
  },
  async pinMessage(t, chatId, messageId, unpin) {
    const r = await wahaFetch(t, `/api/${encodeURIComponent(cfg(t).session)}/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/${unpin ? 'unpin' : 'pin'}`, 'POST');
    return toResult(r, 'تعذّر تثبيت الرسالة');
  },
  async markRead(t, chatId) {
    const r = await wahaFetch(t, `/api/sendSeen`, 'POST', { session: cfg(t).session, chatId });
    return { ok: r.ok };
  },
  async presence(t, chatId, state) {
    const ep = state === 'composing' ? '/api/startTyping' : '/api/stopTyping';
    const r = await wahaFetch(t, ep, 'POST', { session: cfg(t).session, chatId });
    return { ok: r.ok };
  },
  async fetchParticipants(t, groupJid) {
    const r = await wahaFetch(t, `/api/${encodeURIComponent(cfg(t).session)}/groups/${encodeURIComponent(groupJid)}/participants`, 'GET');
    const list = Array.isArray(r.data) ? r.data : [];
    return list.map((p: any) => ({
      jid: String(p.id || ''),
      role: p.isSuperAdmin ? 'superadmin' : p.isAdmin ? 'admin' : 'member',
    }));
  },
  async groupAdmin(t, groupJid, action, participants) {
    const r = await wahaFetch(t, `/api/${encodeURIComponent(cfg(t).session)}/groups/${encodeURIComponent(groupJid)}/participants/${action}`, 'POST', { participants });
    return { ok: r.ok };
  },
};
