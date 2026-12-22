/**
 * @task أنواع وعقود واجهة المحادثات الجديدة المطابقة للتصميم المعتمد (الحزم 8–15)
 */
export type V2FilterTab = 'all' | 'unread' | 'mine' | 'pinned' | 'channels';
export type V2InfoTab = 'chat' | 'group' | 'tasks' | 'activity';
export type V2MobileNav = 'chats' | 'contacts' | 'tasks' | 'more';

export interface V2ConvItem {
  id: string;
  chatJid: string;
  title: string;
  phone?: string;
  preview: string;
  timeLabel: string;
  unreadCount: number;
  isGroup: boolean;
  isPinned: boolean;
  isFavorite: boolean;
  isMuted: boolean;
  isLocked: boolean;
  lineId?: string;
  avatarUrl?: string;
  participantCount?: number;
  assigneeName?: string;
  statusLabel?: string;
  groupCategory?: string;
}

export interface V2Message {
  id: string;
  keyId?: string;
  fromMe: boolean;
  senderName: string;
  body: string;
  signature?: string;
  timeLabel: string;
  status?: 'sending' | 'sent' | 'delivered' | 'read' | 'played' | 'failed';
  mediaType?: 'text' | 'image' | 'video' | 'audio' | 'document' | 'sticker';
  mediaUrl?: string;
  isDeleted?: boolean;
  deletedKind?: 'for_me' | 'for_everyone';
  reactions?: Array<{ emoji: string; count: number; mine?: boolean }>;
}

export interface V2LineOption {
  instanceName: string;
  title: string;
  connected: boolean;
}
