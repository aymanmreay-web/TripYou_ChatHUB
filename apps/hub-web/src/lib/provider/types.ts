/**
 * @task واجهة محوّل المزوّد الهجين الموحّدة وقدرات الخط ورموز الأخطاء (الحزمة 5)
 */
export type ProviderEngine = 'evolution' | 'waha' | 'meta';
export type WahaSubEngine = 'WEBJS' | 'WPP' | 'NOWEB' | 'GOWS';
export type CapabilityState = 'available' | 'conditional' | 'unavailable';

export type ProviderErrorCode =
  | 'CAPABILITY_UNAVAILABLE'
  | 'FORBIDDEN'
  | 'CONFIRMATION_REQUIRED'
  | 'DELETE_WINDOW_EXPIRED'
  | 'NOT_OWN_MESSAGE'
  | 'LINE_DISCONNECTED'
  | 'LINE_BANNED'
  | 'RATE_LIMITED'
  | 'WINDOW_CLOSED'
  | 'PROVIDER_ERROR';

export interface ProviderErrorPayload {
  code: ProviderErrorCode;
  messageAr: string;
  retryable: boolean;
  httpStatus: number;
}

export interface LineCapabilities {
  engine: ProviderEngine;
  text: CapabilityState;
  media: CapabilityState;
  sticker: CapabilityState;
  gif: CapabilityState;
  voice: CapabilityState;
  poll: CapabilityState;
  quoted: CapabilityState;
  editMessage: CapabilityState;
  deleteForEveryone: CapabilityState;
  react: CapabilityState;
  pinMessage: CapabilityState;
  presence: CapabilityState;
  groups: CapabilityState;
  voiceCall: CapabilityState;
  disappearingMessages: CapabilityState;
}

export interface LineTarget {
  instanceName: string;
  baseUrl?: string;
  apiKey?: string;
  phoneNumberId?: string;
  accessToken?: string;
  subEngine?: WahaSubEngine;
}

export interface SendMessageResult {
  ok: boolean;
  providerMessageId?: string;
  acceptedAt?: string;
  error?: ProviderErrorPayload;
}

export interface ProviderAdapter {
  readonly engine: ProviderEngine;
  capabilities(target: LineTarget): LineCapabilities;
  lineStatus(target: LineTarget): Promise<{ status: 'open' | 'close' | 'connecting'; raw?: unknown }>;
  pairLine(target: LineTarget): Promise<{ qr?: string; pairingCode?: string }>;
  unpairLine(target: LineTarget): Promise<{ ok: boolean }>;
  sendText(target: LineTarget, to: string, text: string, opts?: { quotedId?: string; mentions?: string[] }): Promise<SendMessageResult>;
  sendMedia(target: LineTarget, to: string, media: { kind: 'image' | 'video' | 'audio' | 'document' | 'sticker'; url: string; caption?: string; mimeType?: string; gifPlayback?: boolean; viewOnce?: boolean }): Promise<SendMessageResult>;
  sendPoll(target: LineTarget, to: string, question: string, options: string[], selectableCount?: number): Promise<SendMessageResult>;
  sendContact(target: LineTarget, to: string, contact: { fullName: string; phone: string }): Promise<SendMessageResult>;
  sendLocation(target: LineTarget, to: string, loc: { latitude: number; longitude: number; name?: string }): Promise<SendMessageResult>;
  sendQuoted(target: LineTarget, to: string, text: string, quoted: { id: string; remoteJid: string; fromMe: boolean; body?: string }): Promise<SendMessageResult>;
  editMessage(target: LineTarget, chatJid: string, messageId: string, newText: string): Promise<SendMessageResult>;
  deleteForEveryone(target: LineTarget, key: { id: string; remoteJid: string; fromMe: boolean; participant?: string }): Promise<SendMessageResult>;
  react(target: LineTarget, key: { id: string; remoteJid: string; fromMe: boolean }, emoji: string): Promise<SendMessageResult>;
  pinMessage(target: LineTarget, chatJid: string, messageId: string, unpin?: boolean): Promise<SendMessageResult>;
  markRead(target: LineTarget, chatJid: string, messageIds: string[]): Promise<{ ok: boolean }>;
  presence(target: LineTarget, chatJid: string, state: 'composing' | 'recording' | 'paused'): Promise<{ ok: boolean }>;
  fetchParticipants(target: LineTarget, groupJid: string): Promise<Array<{ jid: string; role: 'admin' | 'superadmin' | 'member' }>>;
  groupAdmin(target: LineTarget, groupJid: string, action: 'promote' | 'demote' | 'add' | 'remove', participants: string[]): Promise<{ ok: boolean }>;
}
