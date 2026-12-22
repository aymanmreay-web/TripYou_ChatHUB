/**
 * @task أفعال واجهة المحادثات الإضافية فوق عقود خادمية قائمة وجديدة:
 * محادثة جديدة، إبلاغ، اعتماد حل، اجتماع عميل، إضافة مرسل لجهات
 * الاتصال، قوائم المحادثات، تحويل وتثبيت رسالة، بحث GIF، استطلاع
 * وجهة اتصال وموقع. لا حالة محلية ولا نجاح وهمي: رد الخادم هو الحكم.
 */
import type { V2ConvItem, V2Message } from '../../components/inbox-v2/types';
import type { GifItem } from './gif';

async function call(url: string, body?: unknown, method = 'POST'): Promise<{ ok: boolean; json: any }> {
  const res = await fetch(url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  }).catch(() => null);
  if (!res) return { ok: false, json: { error: 'تعذّر الاتصال بالخادم.' } };
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok, json };
}

export const startConversationApi = (phone: string, instance: string, name?: string) =>
  call('/api/conversations/start', { phone, instance, contact_name: name || undefined });

export const reportConversationApi = (conv: V2ConvItem, reason: string, note?: string) =>
  call('/api/conversations/report', { chat_jid: conv.chatJid, instance: conv.lineId, reason, note });

export const requestResolutionApi = (conv: V2ConvItem) =>
  call('/api/resolution-requests', { chat_jid: conv.chatJid, instance: conv.lineId });

export const fetchResolutionQueue = () => call('/api/resolution-requests', undefined, 'GET');
export const fetchMyResolutions = () => call('/api/resolution-requests?mine=1', undefined, 'GET');
export const decideResolutionApi = (id: string, decision: 'approve' | 'reject', note?: string) =>
  call(`/api/resolution-requests/${encodeURIComponent(id)}/decide`, { decision, note });

export const createClientMeetingApi = (conv: V2ConvItem, mode: 'audio' | 'video') =>
  call('/api/meetings/client', { conversation_id: conv.dbId, mode });
export const reportClientMeetingApi = (meetingId: string, ok: boolean, error?: string) =>
  call('/api/meetings/client/report', { meeting_id: meetingId, ok, error });

export const addSenderToContactsApi = (participantJid: string, name: string) =>
  call('/api/contacts', {
    display_name: name || undefined,
    wa_jid: participantJid,
    primary_phone: participantJid.endsWith('@s.whatsapp.net')
      ? `+${participantJid.replace(/@.*$/, '')}` : undefined,
    source: 'group_sender',
  });

export const fetchConversationLists = () => call('/api/conversation-lists', undefined, 'GET');
export const fetchListItems = (listId: string) =>
  call(`/api/conversation-lists?list_id=${encodeURIComponent(listId)}`, undefined, 'GET');
export const toggleListItemApi = (listId: string, chatJid: string, add: boolean) =>
  call('/api/conversation-lists', {
    action: add ? 'add_items' : 'remove_items', list_id: listId, chat_jids: [chatJid],
  });

export const forwardMessageApi = (conv: V2ConvItem, msg: V2Message, targetJid: string) =>
  call(`/api/evolution/instances/${encodeURIComponent(conv.lineId || '')}/forward`, {
    to: targetJid,
    key: { remoteJid: conv.chatJid, fromMe: msg.fromMe, id: msg.keyId, participant: msg.participant },
  });

export const fetchPinnedMessages = (conv: V2ConvItem) =>
  call(`/api/pins?chat_jid=${encodeURIComponent(conv.chatJid)}`, undefined, 'GET');
export const pinMessageApi = (conv: V2ConvItem, msg: V2Message, pin: boolean) =>
  pin
    ? call('/api/pins', { chat_jid: conv.chatJid, message_id: msg.keyId, body: msg.body, sender_name: msg.senderName })
    : call(`/api/pins?chat_jid=${encodeURIComponent(conv.chatJid)}&message_id=${encodeURIComponent(msg.keyId || '')}`, undefined, 'DELETE');

export async function searchGifApi(q: string): Promise<{ configured: boolean; items: GifItem[]; error?: string }> {
  const { ok, json } = await call(`/api/inbox/gif-search?q=${encodeURIComponent(q)}`, undefined, 'GET');
  if (!ok) return { configured: false, items: [], error: json?.error || 'تعذّر بحث الصور المتحركة.' };
  return { configured: Boolean(json.configured), items: Array.isArray(json.items) ? json.items : [], error: json.error };
}

export const sendRichApi = (conv: V2ConvItem, line: string, body: Record<string, unknown>) =>
  call(`/api/evolution/instances/${encodeURIComponent(line)}/rich`, {
    to: conv.chatJid, conversation_instance: conv.lineId, ...body,
  });

export const createPollApi = (conv: V2ConvItem, line: string, question: string, options: string[]) =>
  call('/api/polls', {
    action: 'create', instanceName: line, chat_jid: conv.chatJid, question, options,
  });

export const fetchTagCategories = () => call('/api/tags/categories', undefined, 'GET');
export const fetchInboxes = () => call('/api/inboxes', undefined, 'GET');
