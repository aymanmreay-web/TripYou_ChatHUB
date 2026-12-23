/**
 * @task عميل مسارات واجهة المحادثات الجديدة: قائمة وخطوط ورسائل وإرسال وحذف وإجراءات صف
 * كل طلب لمسار خادمي قائم بصلاحياته؛ لا بيانات وهمية ولا حذف فيزيائي لصفوف رسائل.
 */
import { fetchConversationsBatch } from '../inbox/mergeBatch';
import { personalFlagKey } from '../inbox/displayGroups';
import type { LineScopeUser } from '../inbox/lineEligibility';
import type { V2ConvItem, V2LineOption, V2Message, V2RowAction } from '../../components/inbox-v2/types';
import { dedupeDisplay, groupMapOf, mapChat, mapEligibleLines, mergeDbAndPersonal, splitChannels } from './mapList';
import { mapMessages } from './mapMessages';
import { composeMediaCaption, resolveSendText } from '../inbox/signatureSend';
/** أعلام تأكيد الحارس الخادمي: ساعات الهدوء والرد عبر الخطوط. */
export interface SendConfirmFlags { overrideQuiet?: boolean; crossLineConfirmed?: boolean }
const confirmBody = (f?: SendConfirmFlags) => ({
  ...(f?.overrideQuiet ? { override_quiet: true } : {}),
  ...(f?.crossLineConfirmed ? { cross_line_confirmed: true } : {}),
});
/** رسالة الخادم ورمزه من رد فاشل — الحارس يسمي سببه فلا رسالة عامة. */
export async function sendErrorOf(res: Response): Promise<{ code?: string; error?: string }> {
  try { const j = await res.clone().json(); return { code: j?.code, error: j?.error }; }
  catch { return {}; }
}
const getJson = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(url);
  return res.json();
};
const postJson = async (url: string, body: unknown, method = 'POST') => {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return res;
};
export interface ListResult { regular: V2ConvItem[]; channels: V2ConvItem[]; lines: V2LineOption[]; ownDigits: Set<string>; warnings: string[] }
export async function fetchInboxList(user: LineScopeUser & { id?: string }): Promise<ListResult> {
  const [instJson, linesJson, inboxesJson] = await Promise.all([
    getJson('/api/evolution/instances'),
    getJson('/api/lines').catch(() => ({ lines: [] })),
    getJson('/api/inboxes').catch(() => ({})),
  ]);
  const titles: Record<string, string> = {};
  const ownDigits = new Set<string>();
  for (const l of (linesJson?.lines || []) as any[]) {
    if (l.instance_name && l.title_ar) titles[l.instance_name] = l.title_ar;
    const d = String(l.phone_e164 || '').replace(/\D/g, '');
    if (d) ownDigits.add(d);
  }
  const inboxRows = ((inboxesJson?.inboxes || inboxesJson?.data || []) as any[]);
  const inboxLineNames = inboxRows.flatMap((ib) => ib.line_ids || ib.line_names || []);
  const inboxTitleOf = (lineName?: string) => inboxRows.find((ib) =>
    (ib.line_ids || ib.line_names || []).includes(lineName))?.title_ar
    || inboxRows.find((ib) => (ib.line_ids || ib.line_names || []).includes(lineName))?.name;
  const warnings: string[] = [];
  const lines = mapEligibleLines(instJson, { ...user, inbox_line_names: inboxLineNames }, titles);
  const perLine = await Promise.all(lines.map(async (line) => {
    const name = encodeURIComponent(line.instanceName);
    const [chats, groups] = await Promise.all([
      getJson(`/api/evolution/instances/${name}/chats`).catch(() => { warnings.push(`تعذّر جلب محادثات خط ${line.title}`); return []; }),
      getJson(`/api/evolution/instances/${name}/groups?participants=false`).catch(() => { warnings.push(`تعذّر جلب مجموعات خط ${line.title}`); return []; }),
    ]);
    const gmap = groupMapOf(groups);
    return (Array.isArray(chats) ? chats : []).map((c: any) => mapChat(c, line.instanceName, gmap));
  }));
  const deduped = dedupeDisplay(perLine.flat());
  const [batch, pins, archives, mutes, favorites, locksJson, unreadJson] = await Promise.all([
    fetchConversationsBatch(deduped.map((c) => c.chatJid), lines.map((l) => l.instanceName)),
    getJson('/api/conversations/pins').catch(() => ({ data: [] })),
    getJson('/api/conversations/archives').catch(() => ({ data: [] })),
    getJson('/api/inbox/mutes').catch(() => ({ data: {} })),
    getJson('/api/favorites?category=conversation').catch(() => ({ data: [] })),
    getJson('/api/conversations/locks').catch(() => null),
    getJson('/api/inbox/unread-flags').catch(() => ({ data: {} })),
  ]);
  const lockSnap = locksJson?.data;
  const locks = lockSnap ? new Map<string, boolean>(
    (Array.isArray(lockSnap.locks) ? lockSnap.locks : [])
      .map((l: any) => [personalFlagKey(l.chat_jid, l.instance), Boolean(l.unlocked)]),
  ) : undefined;
  const unreadFlags = (unreadJson?.data && typeof unreadJson.data === 'object') ? unreadJson.data : {};
  const flagSet = (rows: any) => new Set<string>((Array.isArray(rows) ? rows : [])
    .map((p: any) => (p.chat_jid ? personalFlagKey(p.chat_jid, p.instance) : '')).filter(Boolean));
  const merged = mergeDbAndPersonal(deduped, batch.items, {
    pins: flagSet(pins?.data), archives: flagSet(archives?.data),
    mutes: (mutes?.data && typeof mutes.data === 'object') ? mutes.data : {},
    favorites: new Set<string>((Array.isArray(favorites?.data) ? favorites.data : [])
      .map((f: any) => String(f.item_id || f.chat_jid || '')).filter(Boolean)),
    locks, lockPinSet: Boolean(lockSnap?.pin_set),
    lockHasFingerprint: Array.isArray(lockSnap?.credentials) && lockSnap.credentials.length > 0,
  }).map((c) => ({ ...(unreadFlags[c.chatJid] && c.unreadCount === 0 ? { ...c, unreadCount: 1 } : c), lineTitle: titles[c.lineId || ''] || c.lineId, inboxTitle: inboxTitleOf(c.lineId) }));
  return { ...splitChannels(merged), lines, ownDigits, warnings };
}
export async function fetchMessages(conv: V2ConvItem, ownDigits: Set<string>): Promise<V2Message[]> {
  if (!conv.lineId) return [];
  const name = encodeURIComponent(conv.lineId);
  const [msgJson, hiddenJson] = await Promise.all([
    getJson(`/api/evolution/instances/${name}/messages?chatId=${encodeURIComponent(conv.chatJid)}&limit=80`),
    getJson(`/api/inbox/hidden-messages?chat_jid=${encodeURIComponent(conv.chatJid)}`).catch(() => ({ data: [] })),
  ]);
  const records = Array.isArray(msgJson?.messages?.records) ? msgJson.messages.records
    : Array.isArray(msgJson?.records) ? msgJson.records : Array.isArray(msgJson) ? msgJson : [];
  const hidden = new Set<string>(Array.isArray(hiddenJson?.data) ? hiddenJson.data : hiddenJson?.hidden || []);
  return mapMessages(records, conv, hidden, ownDigits);
}
export async function sendText(conv: V2ConvItem, line: string, text: string, flags?: SendConfirmFlags, quoted?: V2Message | null) {
  // التوقيع بسياسة قسم التواقيع: تركيب الخادم وحده يحسم (مجموعات/مفاتيح مدير)
  const resolved = await resolveSendText({ text, line, legacySignature: '', isGroup: conv.isGroup });
  return postJson(`/api/evolution/instances/${encodeURIComponent(line)}/messages`, {
    to: conv.chatJid, text: resolved.textToSend, conversation_instance: conv.lineId,
    ...(resolved.storedSignature ? { signature: resolved.storedSignature } : {}),
    ...(quoted?.keyId ? {
      quoted_message_id: quoted.keyId, quoted_from_me: quoted.fromMe,
      quoted_participant: quoted.participant, quoted_body: quoted.body,
    } : {}),
    ...confirmBody(flags),
  });
}
export async function sendMedia(conv: V2ConvItem, line: string, file: File, caption: string, flags?: SendConfirmFlags) {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(file);
  });
  const mediaType = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/')
    ? 'video' : file.type.startsWith('audio/') ? 'audio' : 'document';
  const signed = await composeMediaCaption({ caption, line, legacySignature: '', isGroup: conv.isGroup });
  return postJson(`/api/evolution/instances/${encodeURIComponent(line)}/media`, {
    to: conv.chatJid, mediaType, mimeType: file.type, media: base64,
    caption: signed.caption, fileName: file.name, conversation_instance: conv.lineId,
    ...(signed.signature ? { signature: signed.signature } : {}),
    ...confirmBody(flags),
  });
}
export async function sendSticker(conv: V2ConvItem, line: string, blob: Blob, flags?: SendConfirmFlags) {
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || '').split(';base64,')[1] || '');
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(blob);
  });
  return postJson(`/api/evolution/instances/${encodeURIComponent(line)}/rich`, {
    to: conv.chatJid, kind: 'sticker', sticker: base64, conversation_instance: conv.lineId,
    ...confirmBody(flags),
  });
}
export const sendReaction = (conv: V2ConvItem, msg: V2Message, emoji: string) =>
  postJson(`/api/evolution/instances/${encodeURIComponent(conv.lineId || '')}/reaction`,
    { key: { remoteJid: conv.chatJid, fromMe: msg.fromMe, id: msg.keyId, participant: msg.participant }, reaction: emoji });
export const deleteForMeApi = (conv: V2ConvItem, msg: V2Message) =>
  postJson('/api/inbox/hidden-messages',
    { chat_jid: conv.chatJid, message_id: msg.keyId, snapshot: { body: msg.body } });
export const deleteForEveryoneApi = (conv: V2ConvItem, msg: V2Message) =>
  postJson(`/api/evolution/instances/${encodeURIComponent(conv.lineId || '')}/revoke`,
    { key: { remoteJid: conv.chatJid, fromMe: msg.fromMe, id: msg.keyId, participant: msg.participant } });
export async function rowActionApi(conv: V2ConvItem, action: V2RowAction): Promise<boolean> {
  const body = { chat_jid: conv.chatJid, instance: conv.lineId };
  if (action === 'pin') return (await postJson('/api/conversations/pins', body, conv.isPinned ? 'DELETE' : 'POST')).ok;
  if (action === 'archive') return (await postJson('/api/conversations/archives', body, conv.isArchived ? 'DELETE' : 'POST')).ok;
  if (action === 'mute' || action === 'mute8h' || action === 'muteWeek') {
    const until = conv.isMuted && action === 'mute' ? null
      : action === 'mute8h' ? new Date(Date.now() + 8 * 3600e3).toISOString()
      : action === 'muteWeek' ? new Date(Date.now() + 7 * 24 * 3600e3).toISOString() : 'always';
    return (await postJson('/api/inbox/mutes',
      { entries: { [conv.chatJid]: until } }, 'PUT')).ok;
  }
  if (action === 'favorite') {
    if (conv.isFavorite) {
      const res = await fetch(`/api/favorites?category=conversation&item_id=${encodeURIComponent(conv.chatJid)}`, { method: 'DELETE' });
      return res.ok;
    }
    return (await postJson('/api/favorites', { category: 'conversation', item_id: conv.chatJid, title: conv.title })).ok;
  }
  if (action === 'unread') {
    return (await postJson('/api/inbox/unread-flags',
      { entries: { [conv.chatJid]: new Date().toISOString() } }, 'PUT')).ok;
  }
  if (action === 'leave') {
    return (await postJson('/api/groups/manage',
      { action: 'leave', group_jid: conv.chatJid, instance: conv.lineId })).ok;
  }
  if (action === 'trash') {
    // سلة المحذوفات: تسجيل فقط بصلاحية inbox.delete خادمياً، لا حذف صفوف
    const res = await postJson('/api/conversations/trash',
      { items: [{ chat_jid: conv.chatJid, instance: conv.lineId, title: conv.title }] });
    if (!res.ok) return false;
    const j = await res.json().catch(() => null);
    return Array.isArray(j?.results) ? j.results.some((r: any) => r.ok) : true;
  }
  const ok = (await postJson('/api/conversations', { ...body, mark_read: true }, 'PATCH')).ok;
  void postJson('/api/inbox/unread-flags', { entries: { [conv.chatJid]: null } }, 'PUT').catch(() => null);
  return ok;
}
