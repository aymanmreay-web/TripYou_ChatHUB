/**
 * @task أنواع وعقود واجهة المحادثات الجديدة المطابقة للتصميم المعتمد (الجولة 15)
 * كل حقل مصدره عقد خادمي قائم: محادثات المحرك، دمج قاعدة البيانات
 * (resolved_title والوسوم والحالة والإسناد والوصول)، والقوائم الشخصية.
 */
import type { ChatKind } from '../../lib/inbox/chatKind';

export type V2FilterTab = 'all' | 'unread' | 'mine' | 'unassigned' | 'pinned' | 'archived' | 'channels';
export type V2InfoTab = 'chat' | 'group' | 'tasks' | 'activity';
export type V2RowAction = 'pin' | 'archive' | 'mute' | 'favorite' | 'read' | 'unread' | 'trash' | 'leave' | 'mute8h' | 'muteWeek';

export interface V2Tag { id: string; name: string; color?: string; kind?: string; category_key?: string | null }

export interface V2ConvItem {
  id: string;
  dbId?: string;
  chatJid: string;
  title: string;
  resolvedTitle?: string | null;
  phone?: string;
  preview: string;
  previewKind?: string;
  previewFromMe?: boolean;
  timeLabel: string;
  lastTs: number;
  unreadCount: number;
  isGroup: boolean;
  chatKind: ChatKind;
  isCommunity: boolean;
  isPinned: boolean;
  isArchived: boolean;
  isFavorite: boolean;
  isMuted: boolean;
  isLocked: boolean;
  lockUnlocked?: boolean;
  lockPinSet?: boolean;
  lockHasFingerprint?: boolean;
  isTrashed?: boolean;
  lineId?: string;
  lineTitle?: string;
  inboxTitle?: string;
  avatarUrl?: string;
  participantCount?: number;
  assigneeName?: string;
  assigneeId?: string;
  statusLabel?: string;
  tags: V2Tag[];
  accessLevel?: string;
  accessCanSend?: boolean;
  groupCategory?: string;
}

export interface V2Message {
  id: string;
  keyId?: string;
  participant?: string;
  fromMe: boolean;
  senderName: string;
  body: string;
  signature?: string;
  timeLabel: string;
  ts?: number;
  status?: 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'played' | 'failed';
  mediaType?: 'text' | 'image' | 'video' | 'audio' | 'document' | 'sticker' | 'location' | 'contact' | 'poll';
  mediaUrl?: string;
  fileName?: string;
  contactName?: string;
  contactPhone?: string;
  isDeleted?: boolean;
  deletedKind?: 'for_me' | 'for_everyone';
  isEdited?: boolean;
  isForwarded?: boolean;
  reactions?: Array<{ emoji: string; count: number; mine?: boolean; names?: string[] }>;
  quoted?: { id: string; senderName: string; body: string };
}

export interface V2LineOption {
  instanceName: string;
  title: string;
  connected: boolean;
}
