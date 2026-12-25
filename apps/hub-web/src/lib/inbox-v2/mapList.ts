/**
 * @task رسم قائمة المحادثات والخطوط لعقود الواجهة الجديدة (دوال نقية قابلة للاختبار)
 * المصادر الصحيحة: GET /api/evolution/instances يعيد مصفوفة مباشرة،
 * ولكل خط مؤهل chats+groups، ثم دمج القاعدة resolved_title/وسوم/حالة/وصول.
 * الخطوط بقاعدة eligibleLines كاملة: open فقط وبصلاحيات الموظف/المدير الأعلى.
 */
import { classifyChat, isChannelOrCommunity } from '../inbox/chatKind';
import { eligibleLines, type LineScopeUser } from '../inbox/lineEligibility';
import { pickDbId, pickDbRow, type DbConversationBatchItem } from '../inbox/mergeBatch';
import { personalFlagKey } from '../inbox/displayGroups';
import { isMuteActive } from '../inbox/personalLists';
import { safeChatName } from '../contacts/nameSyncPlan';
import { realPhoneDigitsFromChat } from '../contacts/phoneMatch';
import { stripWhatsAppFormatting } from '../inbox/whatsappPlainText';
import { cleanDisplayName } from './waText';
import type { V2ConvItem, V2LineOption } from '../../components/inbox-v2/types';

export const fmtTime = (v: string | number) =>
  new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export interface RawInstance { name: string; connectionStatus?: string; status?: string; profileName?: string | null; id?: string }

/** مصفوفة مباشرة من المسار، مع تحمل شكل {instances:[...]} احتياطاً فقط */
export function rawInstances(json: unknown): RawInstance[] {
  if (Array.isArray(json)) return json as RawInstance[];
  const list = (json as { instances?: unknown })?.instances;
  return Array.isArray(list) ? (list as RawInstance[]) : [];
}

export function mapEligibleLines(
  json: unknown,
  user: LineScopeUser | null | undefined,
  titles: Record<string, string> = {},
): V2LineOption[] {
  return eligibleLines(rawInstances(json), user).map((l) => ({
    instanceName: l.name,
    title: titles[l.name] || l.profileName || l.name,
    connected: true,
  }));
}

export interface GroupInfo { subject: string; size?: number; pictureUrl?: string; isCommunity?: boolean }

export function groupMapOf(rawGroups: unknown): Map<string, GroupInfo> {
  const map = new Map<string, GroupInfo>();
  if (!Array.isArray(rawGroups)) return map;
  for (const g of rawGroups as any[]) {
    const id = g?.id || g?.jid;
    if (!id) continue;
    map.set(String(id), {
      subject: String(g.subject || g.name || ''),
      size: g.size || (Array.isArray(g.participants) ? g.participants.length : undefined),
      pictureUrl: g.pictureUrl || g.picture_url || undefined,
      isCommunity: Boolean(g.isCommunity || g.is_community || g.isCommunityAnnounce),
    });
  }
  return map;
}

function previewOf(c: any): { text: string; kind?: string; fromMe?: boolean } {
  const msg = c?.lastMessage?.message;
  const fromMe = typeof c?.lastMessage?.key?.fromMe === 'boolean' ? c.lastMessage.key.fromMe : undefined;
  if (!msg) return { text: c?.locked ? 'محادثة مقفلة' : 'بدء المحادثة', fromMe };
  const kind = msg.audioMessage ? 'audio' : msg.imageMessage ? 'image' : msg.documentMessage
    ? 'document' : msg.videoMessage ? 'video' : msg.stickerMessage ? 'sticker'
    : (msg.pollCreationMessage || msg.pollCreationMessageV2 || msg.pollCreationMessageV3) ? 'poll' : 'text';
  const text = msg.conversation || msg.extendedTextMessage?.text || msg.imageMessage?.caption
    || msg.videoMessage?.caption || msg.documentMessage?.caption
    || (msg.documentMessage ? 'مستند' : '') || (msg.imageMessage ? 'صورة' : '')
    || (msg.audioMessage ? 'تسجيل صوتي' : '') || (msg.videoMessage ? 'مقطع فيديو' : '')
    || (msg.stickerMessage ? 'ملصق' : '') || (kind === 'poll' ? 'استطلاع رأي' : '') || 'بدء المحادثة';
  return { text: c?.locked ? 'محادثة مقفلة' : stripWhatsAppFormatting(String(text)), kind, fromMe };
}

export function mapChat(c: any, lineName: string, groups: Map<string, GroupInfo>): V2ConvItem {
  const jid = String(c?.remoteJid || c?.id || '');
  const group = groups.get(jid);
  const kind = classifyChat({ ...c, chat_jid: jid, isCommunity: c?.isCommunity ?? group?.isCommunity });
  const isGroup = jid.endsWith('@g.us');
  const alt = c?.lastMessage?.key?.remoteJidAlt || c?.lastMessage?.key?.participantAlt || '';
  const phoneDigits = realPhoneDigitsFromChat(jid, alt) || '';
  const title = isGroup
    ? group?.subject || c?.subject || c?.name || 'مجموعة واتساب'
    : safeChatName(c) || (phoneDigits ? `+${phoneDigits}` : 'محادثة عميل');
  const ts = c?.updatedAt ? new Date(c.updatedAt).getTime() : 0;
  const preview = previewOf(c);
  return {
    id: `${lineName}__${jid}`, chatJid: jid, title, resolvedTitle: null,
    phone: !isGroup && phoneDigits ? `+${phoneDigits}` : undefined,
    preview: preview.text, previewKind: preview.kind, previewFromMe: preview.fromMe,
    timeLabel: ts ? fmtTime(ts) : '--:--', lastTs: ts || 0,
    unreadCount: Number(c?.unreadCount || 0), isGroup, chatKind: kind,
    isCommunity: kind === 'community',
    isPinned: false, isArchived: false, isFavorite: false, isMuted: false,
    isLocked: Boolean(c?.locked), lineId: lineName,
    // الصورة عبر وكيل الخادم وحده: روابط واتساب المباشرة تنتهي فتظهر مكسورة،
    // والوكيل يجلب طازجاً ويخزن محلياً. مصدر واحد للقائمة والتفاصيل والترويسة.
    avatarUrl: `/api/avatars/${encodeURIComponent(jid)}?instance=${encodeURIComponent(lineName)}`,
    participantCount: group?.size ? Number(group.size) : undefined, tags: [],
  };
}

/** مجموعة واحدة بمعرفها مهما تعددت خطوطها؛ الفردية لكل خط على حدة */
export function dedupeDisplay(items: V2ConvItem[]): V2ConvItem[] {
  const byKey = new Map<string, V2ConvItem>();
  for (const item of items) {
    const key = item.isGroup || item.chatKind === 'channel' ? item.chatJid : item.id;
    const prev = byKey.get(key);
    if (!prev || item.lastTs > prev.lastTs) byKey.set(key, item);
  }
  return Array.from(byKey.values()).sort((a, b) => b.lastTs - a.lastTs);
}

export interface PersonalLists {
  pins: Set<string>; archives: Set<string>;
  mutes: Record<string, string>; favorites: Set<string>;
  /** أقفال قاعدة البيانات لكل موظف: مفتاح العلم الشخصي -> منحة فك سارية */
  locks?: Map<string, boolean>;
  lockPinSet?: boolean;
  lockHasFingerprint?: boolean;
}

export function mergeDbAndPersonal(
  items: V2ConvItem[], dbItems: DbConversationBatchItem[], personal: PersonalLists,
): V2ConvItem[] {
  return items.map((item) => {
    const db: any = pickDbRow(dbItems, item.chatJid, item.lineId);
    const flagKey = personalFlagKey(item.chatJid, item.lineId);
    const muteUntil = personal.mutes[item.chatJid];
    return {
      ...item,
      dbId: pickDbId(dbItems, item.chatJid, item.lineId) || item.dbId,
      resolvedTitle: db?.resolved_title ?? null,
      title: db?.resolved_title ? cleanDisplayName(db.resolved_title, item.title) : item.title,
      avatarUrl: item.avatarUrl,
      statusLabel: db?.status ?? item.statusLabel,
      assigneeName: db?.assigned_staff_name || item.assigneeName,
      assigneeId: db?.assigned_staff_id || item.assigneeId,
      tags: Array.isArray(db?.tags) ? db.tags : item.tags,
      accessLevel: db?.access_level, accessCanSend: db?.access_can_send,
      isTrashed: Boolean(db?.trashed),
      isPinned: personal.pins.has(flagKey),
      isArchived: personal.archives.has(flagKey),
      isMuted: muteUntil ? isMuteActive(muteUntil, Date.now()) : false,
      isFavorite: personal.favorites.has(item.chatJid),
      isLocked: personal.locks ? personal.locks.has(flagKey) : item.isLocked,
      lockUnlocked: personal.locks?.get(flagKey) === true,
      lockPinSet: personal.lockPinSet,
      lockHasFingerprint: personal.lockHasFingerprint,
    };
  }).filter((i) => !i.isTrashed);
}

/** القنوات والمجتمعات في قسمها وحده، ولا تتسرب لأي فلتر عادي */
export function splitChannels(items: V2ConvItem[]): { regular: V2ConvItem[]; channels: V2ConvItem[] } {
  const regular: V2ConvItem[] = []; const channels: V2ConvItem[] = [];
  for (const item of items) {
    if (isChannelOrCommunity({ chat_jid: item.chatJid, chat_kind: item.chatKind, is_community: item.isCommunity })) channels.push(item);
    else regular.push(item);
  }
  return { regular, channels };
}

/** عدد الأعضاء من مصدر واحد فقط: participantCount، وإلا لا رقم */
export function memberCountLabel(conv: Pick<V2ConvItem, 'isGroup' | 'participantCount'>): string | null {
  if (!conv.isGroup || !conv.participantCount) return null;
  return `${conv.participantCount} عضو`;
}
