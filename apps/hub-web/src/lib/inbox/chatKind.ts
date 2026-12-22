/**
 * @task تصنيف نوع المحادثة وفصل القنوات والمجتمعات عن قائمة المحادثات العادية (متطلبات المالك 2026-12-22)
 * القناة معرّفها @newsletter، والمجتمع مجموعة إعلان/أم تحمل علامات
 * المجتمع في بيانات المحرك. لا تظهر أي منهما في فلاتر القائمة العادية،
 * وتعيشان في قسم «القنوات والمجتمعات» المستقل وحده.
 */

export type ChatKind = 'direct' | 'group' | 'channel' | 'community';

export interface ChatKindLike {
  chat_jid?: string | null;
  remoteJid?: string | null;
  id?: string | null;
  chat_kind?: string | null;
  isCommunity?: boolean | null;
  is_community?: boolean | null;
  isCommunityAnnounce?: boolean | null;
  community?: boolean | null;
  linkedParent?: string | null;
  parentGroupJid?: string | null;
  metadata?: { isCommunity?: boolean; isCommunityAnnounce?: boolean } | null;
}

export function chatJidOf(chat: ChatKindLike): string {
  return String(chat?.chat_jid || chat?.remoteJid || chat?.id || '');
}

export function classifyChat(chat: ChatKindLike): ChatKind {
  const jid = chatJidOf(chat);
  if (jid.endsWith('@newsletter')) return 'channel';
  const community =
    chat?.isCommunity === true ||
    chat?.is_community === true ||
    chat?.isCommunityAnnounce === true ||
    chat?.community === true ||
    chat?.metadata?.isCommunity === true ||
    chat?.metadata?.isCommunityAnnounce === true;
  if (community) return 'community';
  if (chat?.chat_kind === 'channel' || chat?.chat_kind === 'community') return chat.chat_kind;
  return jid.endsWith('@g.us') ? 'group' : 'direct';
}

export function isChannelOrCommunity(chat: ChatKindLike): boolean {
  const kind = classifyChat(chat);
  return kind === 'channel' || kind === 'community';
}
