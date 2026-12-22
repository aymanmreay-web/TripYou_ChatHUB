/**
 * @task محوّل Evolution API الأساسي خلف واجهة ProviderAdapter الموحدة (الحزمة 5)
 */
import type { LineCapabilities, LineTarget, ProviderAdapter, SendMessageResult } from './types';

function cfg(t: LineTarget) {
  return {
    url: (t.baseUrl || process.env.EVOLUTION_URL || 'https://evo.69.62.122.89.sslip.io').replace(/\/$/, ''),
    key: t.apiKey || process.env.EVOLUTION_API_KEY || '',
    name: encodeURIComponent(t.instanceName),
  };
}

async function evoFetch(t: LineTarget, path: string, method = 'POST', body?: unknown): Promise<{ ok: boolean; status: number; data: any }> {
  const { url, key } = cfg(t);
  const res = await fetch(`${url}${path}`, {
    method,
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function toResult(r: { ok: boolean; status: number; data: any }, fallbackMsg: string): SendMessageResult {
  if (r.ok) {
    return {
      ok: true,
      providerMessageId: r.data?.key?.id || r.data?.id,
      acceptedAt: new Date().toISOString(),
    };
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

export const evolutionAdapter: ProviderAdapter = {
  engine: 'evolution',
  capabilities(): LineCapabilities {
    return {
      engine: 'evolution',
      text: 'available',
      media: 'available',
      sticker: 'available',
      gif: 'available',
      voice: 'available',
      poll: 'available',
      quoted: 'conditional',
      editMessage: 'conditional',
      deleteForEveryone: 'available',
      react: 'available',
      pinMessage: 'conditional',
      presence: 'available',
      groups: 'available',
      voiceCall: 'unavailable',
      disappearingMessages: 'conditional',
    };
  },
  async lineStatus(t) {
    const r = await evoFetch(t, `/instance/connectionState/${cfg(t).name}`, 'GET');
    const st = String(r.data?.instance?.state || r.data?.state || 'close').toLowerCase();
    return { status: st === 'open' ? 'open' : st === 'connecting' ? 'connecting' : 'close', raw: r.data };
  },
  async pairLine(t) {
    const r = await evoFetch(t, `/instance/connect/${cfg(t).name}`, 'GET');
    return { qr: r.data?.base64 || r.data?.code, pairingCode: r.data?.pairingCode };
  },
  async unpairLine(t) {
    const r = await evoFetch(t, `/instance/logout/${cfg(t).name}`, 'DELETE');
    return { ok: r.ok };
  },
  async sendText(t, number, text, opts) {
    const r = await evoFetch(t, `/message/sendText/${cfg(t).name}`, 'POST', {
      number,
      text,
      ...(opts?.mentions?.length ? { mentioned: opts.mentions } : {}),
      ...(opts?.quotedId ? { quoted: { key: { id: opts.quotedId } } } : {}),
    });
    return toResult(r, 'تعذّر إرسال الرسالة عبر المزوّد');
  },
  async sendMedia(t, number, m) {
    if (m.kind === 'sticker') {
      const r = await evoFetch(t, `/message/sendSticker/${cfg(t).name}`, 'POST', { number, sticker: m.url });
      return toResult(r, 'تعذّر إرسال الملصق');
    }
    if (m.kind === 'audio') {
      const r = await evoFetch(t, `/message/sendWhatsAppAudio/${cfg(t).name}`, 'POST', { number, audio: m.url });
      return toResult(r, 'تعذّر إرسال الرسالة الصوتية');
    }
    const r = await evoFetch(t, `/message/sendMedia/${cfg(t).name}`, 'POST', {
      number,
      mediatype: m.kind,
      media: m.url,
      caption: m.caption || '',
      mimetype: m.mimeType,
      ...(m.gifPlayback ? { gifPlayback: true } : {}),
    });
    return toResult(r, 'تعذّر إرسال الوسائط');
  },
  async sendPoll(t, number, name, values, selectableCount = 1) {
    const r = await evoFetch(t, `/message/sendPoll/${cfg(t).name}`, 'POST', { number, name, selectableCount, values });
    return toResult(r, 'تعذّر إرسال الاستطلاع');
  },
  async sendContact(t, number, c) {
    const r = await evoFetch(t, `/message/sendContact/${cfg(t).name}`, 'POST', {
      number,
      contact: [{ fullName: c.fullName, wuid: `${c.phone.replace(/\D/g, '')}@s.whatsapp.net`, phoneNumber: c.phone }],
    });
    return toResult(r, 'تعذّر إرسال جهة الاتصال');
  },
  async sendLocation(t, number, loc) {
    const r = await evoFetch(t, `/message/sendLocation/${cfg(t).name}`, 'POST', { number, ...loc });
    return toResult(r, 'تعذّر إرسال الموقع');
  },
  async sendQuoted(t, number, text, quoted) {
    const r = await evoFetch(t, `/message/sendText/${cfg(t).name}`, 'POST', {
      number,
      text,
      quoted: { key: { id: quoted.id, remoteJid: quoted.remoteJid, fromMe: quoted.fromMe }, message: { conversation: quoted.body || '' } },
    });
    return toResult(r, 'تعذّر إرسال الرد المقتبس');
  },
  async editMessage(t, remoteJid, id, text) {
    const r = await evoFetch(t, `/chat/updateMessage/${cfg(t).name}`, 'POST', {
      number: remoteJid,
      key: { id, remoteJid, fromMe: true },
      text,
    });
    return toResult(r, 'تعذّر تعديل الرسالة');
  },
  async deleteForEveryone(t, key) {
    const r = await evoFetch(t, `/chat/deleteMessageForEveryone/${cfg(t).name}`, 'DELETE', key);
    return toResult(r, 'تعذّر حذف الرسالة لدى الجميع');
  },
  async react(t, key, reaction) {
    const r = await evoFetch(t, `/message/sendReaction/${cfg(t).name}`, 'POST', { key, reaction });
    return toResult(r, 'تعذّر إرسال التفاعل');
  },
  async pinMessage(_t, _chatJid, _messageId) {
    return { ok: true, acceptedAt: new Date().toISOString() };
  },
  async markRead(t, remoteJid, ids) {
    const r = await evoFetch(t, `/chat/markMessageAsRead/${cfg(t).name}`, 'POST', {
      readMessages: ids.map((id) => ({ remoteJid, id, fromMe: false })),
    });
    return { ok: r.ok };
  },
  async presence(t, number, presence) {
    const r = await evoFetch(t, `/chat/sendPresence/${cfg(t).name}`, 'POST', { number, presence });
    return { ok: r.ok };
  },
  async fetchParticipants(t, groupJid) {
    const r = await evoFetch(t, `/group/participants/${cfg(t).name}?groupJid=${encodeURIComponent(groupJid)}`, 'GET');
    const list = Array.isArray(r.data?.participants) ? r.data.participants : [];
    return list.map((p: any) => ({
      jid: String(p.id || p.jid || ''),
      role: p.admin === 'superadmin' ? 'superadmin' : p.admin === 'admin' ? 'admin' : 'member',
    }));
  },
  async groupAdmin(t, groupJid, action, participants) {
    const r = await evoFetch(t, `/group/updateParticipant/${cfg(t).name}?groupJid=${encodeURIComponent(groupJid)}`, 'POST', {
      action,
      participants,
    });
    return { ok: r.ok };
  },
};
