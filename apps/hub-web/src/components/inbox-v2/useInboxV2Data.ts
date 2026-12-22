/**
 * @task خطاف بيانات المحادثات الحية لواجهة inbox-v2 (جلب، رسائل، إرسال، حذف، مكالمات)
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import type { V2ConvItem, V2LineOption, V2Message } from './types';
import { isChannelOrCommunity } from '../../lib/inbox/chatKind';

const fmtTime = (v: string | number) => new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function useInboxV2Data() {
  const [conversations, setConversations] = useState<V2ConvItem[]>([]);
  const [lines, setLines] = useState<V2LineOption[]>([]);
  const [selectedJid, setSelectedJid] = useState<string | null>(null);
  const [messages, setMessages] = useState<V2Message[]>([]);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [loadingList, setLoadingList] = useState(true);
  const [loadingChat, setLoadingChat] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const [cRes, lRes] = await Promise.all([
        fetch('/api/conversations?limit=60', { cache: 'no-store' }),
        fetch('/api/evolution/instances', { cache: 'no-store' }),
      ]);
      const cJson = await cRes.json().catch(() => ({}));
      const lJson = await lRes.json().catch(() => ({}));
      const rawConvs = Array.isArray(cJson.data) ? cJson.data : Array.isArray(cJson.conversations) ? cJson.conversations : [];
      const mappedConvs: V2ConvItem[] = rawConvs.map((c: any) => ({
        id: String(c.id || c.chat_jid),
        chatJid: String(c.chat_jid || c.id || ''),
        title: String(c.title || c.contact_name || c.chat_jid || 'محادثة'),
        phone: c.phone || (String(c.chat_jid || '').endsWith('@s.whatsapp.net') ? `+${String(c.chat_jid).split('@')[0]}` : undefined),
        preview: String(c.last_message || c.preview || '—'),
        timeLabel: c.last_message_at ? fmtTime(c.last_message_at) : '--:--',
        unreadCount: Number(c.unread_count || 0),
        isGroup: Boolean(c.is_group || String(c.chat_jid || '').endsWith('@g.us')),
        isPinned: Boolean(c.is_pinned),
        isFavorite: Boolean(c.is_favorite),
        isMuted: Boolean(c.is_muted),
        isLocked: Boolean(c.is_locked),
        lineId: c.instance_name || c.line_id || undefined,
        avatarUrl: c.avatar_url || undefined,
        participantCount: c.participant_count ? Number(c.participant_count) : undefined,
        assigneeName: c.assignee_name || undefined,
        statusLabel: c.status_label || undefined,
        groupCategory: c.group_category || undefined,
      }));
      setConversations(mappedConvs);

      const rawLines = Array.isArray(lJson.instances) ? lJson.instances : [];
      setLines(
        rawLines
          .filter((x: any) => (x.connectionStatus || x.status) === 'open')
          .map((x: any) => ({
            instanceName: String(x.name || x.instanceName || ''),
            title: String(x.profileName || x.name || ''),
            connected: true,
          }))
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const activeConv = conversations.find((c) => c.chatJid === selectedJid) || null;

  const loadMessages = useCallback(async (conv: V2ConvItem | null) => {
    if (!conv || !conv.lineId) { setMessages([]); return; }
    setLoadingChat(true);
    try {
      const [mRes, hRes] = await Promise.all([
        fetch(`/api/evolution/instances/${encodeURIComponent(conv.lineId)}/messages?chatId=${encodeURIComponent(conv.chatJid)}&limit=50`, { cache: 'no-store' }),
        fetch(`/api/inbox/hidden-messages?chat_jid=${encodeURIComponent(conv.chatJid)}`, { cache: 'no-store' }),
      ]);
      const mJson = await mRes.json().catch(() => ({}));
      const hJson = await hRes.json().catch(() => ({}));
      const hSet = new Set<string>(Array.isArray(hJson.data) ? hJson.data : []);
      setHiddenIds(hSet);
      const recs = Array.isArray(mJson?.messages?.records) ? mJson.messages.records : Array.isArray(mJson) ? mJson : [];
      const mapped: V2Message[] = recs.slice().reverse().map((r: any, idx: number) => {
        const keyId = r?.key?.id ? String(r.key.id) : undefined;
        const fromMe = Boolean(r?.key?.fromMe);
        const msgObj = r?.message || {};
        const text = msgObj.conversation || msgObj.extendedTextMessage?.text || msgObj.imageMessage?.caption || msgObj.videoMessage?.caption || msgObj.documentMessage?.caption || '';
        const isRev = Boolean(
          r?.is_revoked ||
          r?.messageStubType === 'REVOKE' ||
          Number(r?.messageStubType) === 1 ||
          msgObj.protocolMessage?.type === 0 ||
          String(msgObj.protocolMessage?.type || '').toUpperCase() === 'REVOKE' ||
          (!text && Object.keys(msgObj).length === 0)
        );
        const hidden = keyId ? hSet.has(keyId) : false;
        return {
          id: keyId || `v2-${idx}`,
          keyId,
          fromMe,
          senderName: fromMe ? 'أنا' : String(r?.pushName || conv.title),
          body: isRev || hidden ? '' : text,
          timeLabel: r?.messageTimestamp ? fmtTime(Number(r.messageTimestamp) * 1000) : '--:--',
          status: fromMe ? 'read' : 'delivered',
          isDeleted: isRev || hidden,
          deletedKind: hidden ? 'for_me' : isRev ? 'for_everyone' : undefined,
        };
      });
      setMessages(mapped);
    } finally {
      setLoadingChat(false);
    }
  }, []);

  useEffect(() => {
    void loadMessages(activeConv);
  }, [activeConv?.chatJid, activeConv?.lineId, loadMessages]);

  const sendMessage = useCallback(async (text: string, sendLine: string) => {
    if (!activeConv || !text.trim() || !sendLine) return false;
    const res = await fetch(`/api/evolution/instances/${encodeURIComponent(sendLine)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: activeConv.chatJid,
        text: text.trim(),
        conversation_instance: activeConv.lineId,
      }),
    });
    if (res.ok) {
      await loadMessages(activeConv);
      return true;
    }
    return false;
  }, [activeConv, loadMessages]);

  const deleteForMe = useCallback(async (msg: V2Message) => {
    if (!activeConv || !msg.keyId) return false;
    const res = await fetch('/api/inbox/hidden-messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: activeConv.chatJid, message_id: msg.keyId, snapshot: { body: msg.body } }),
    });
    if (res.ok) {
      setHiddenIds((prev) => new Set(prev).add(msg.keyId!));
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, isDeleted: true, deletedKind: 'for_me', body: '' } : m)));
      return true;
    }
    return false;
  }, [activeConv]);

  const deleteForEveryone = useCallback(async (msg: V2Message) => {
    if (!activeConv || !msg.keyId || !activeConv.lineId) return false;
    const res = await fetch(`/api/evolution/instances/${encodeURIComponent(activeConv.lineId)}/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: { remoteJid: activeConv.chatJid, fromMe: msg.fromMe, id: msg.keyId } }),
    });
    if (res.ok) {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, isDeleted: true, deletedKind: 'for_everyone', body: '' } : m)));
      return true;
    }
    return false;
  }, [activeConv]);

  const regularConvs = conversations.filter((c) => !isChannelOrCommunity({ chat_jid: c.chatJid }));
  const channelConvs = conversations.filter((c) => isChannelOrCommunity({ chat_jid: c.chatJid }));

  return {
    conversations: regularConvs,
    channelConvs,
    lines,
    activeConv,
    selectedJid,
    setSelectedJid,
    messages,
    hiddenIds,
    loadingList,
    loadingChat,
    sendMessage,
    deleteForMe,
    deleteForEveryone,
    reloadList: loadList,
  };
}
