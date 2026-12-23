/**
 * @task خطاف بيانات واجهة المحادثات الجديدة: قائمة وخطوط مؤهلة ورسائل وإرسال وحذف بشواهد
 * المصادر في lib/inbox-v2/api؛ الخطوط open فقط بصلاحياتها، والقنوات بقسمها.
 */
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { useGuardConfirm } from './useGuardConfirm';
import { useInboxRealtime } from './useInboxRealtime';
import { useMessageActionsV2 } from './useMessageActionsV2';
import { playReceiveSound, playSendSound } from '../../design-system/services/soundService';
import type { V2ConvItem, V2LineOption, V2Message, V2RowAction } from './types';
import {
  fetchInboxList, fetchMessages, rowActionApi, sendMedia, sendSticker, sendText,
} from '../../lib/inbox-v2/api';
import {
  DEEP_LINK_OUT_OF_SCOPE_MESSAGE, readChatDeepLinkParam, resolveChatDeepLink, stripChatDeepLinkParam,
} from '../../lib/inbox/deepLink';

export function useInboxV2Data() {
  const { user } = useApp();
  const { ask } = useOverlay();
  const { withGuardConfirm, sendFailed } = useGuardConfirm();
  const [conversations, setConversations] = useState<V2ConvItem[]>([]);
  const [channelConvs, setChannelConvs] = useState<V2ConvItem[]>([]);
  const [lines, setLines] = useState<V2LineOption[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<V2Message[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const ownDigits = useRef<Set<string>>(new Set());
  const pendingChatDeepLink = useRef<string | null>(readChatDeepLinkParam());
  const chatsLoadCompletedRef = useRef(false);

  const loadList = useCallback(async () => {
    try {
      const result = await fetchInboxList({
        id: user?.id, role: user?.role, assigned_instances: user?.assigned_instances,
      });
      setConversations(result.regular);
      setChannelConvs(result.channels);
      setLines(result.lines);
      ownDigits.current = result.ownDigits;
      setListError(false);
      if (result.warnings.length) notify({ kind: 'error', title: result.warnings.join('؛ ') });
      chatsLoadCompletedRef.current = true;
    } catch {
      setListError(true);
    } finally {
      setLoadingList(false);
    }
  }, [user?.id, user?.role, user?.assigned_instances]);

  useEffect(() => { void loadList(); }, [loadList]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) void loadList(); }, 45000);
    return () => clearInterval(timer);
  }, [loadList]);

  const all = useMemo(() => [...conversations, ...channelConvs], [conversations, channelConvs]);

  // رابط عميق ?chat=<jid> من إشعارات الإسناد: فتح بعد اكتمال القائمة بلا مهلة قاتلة
  useEffect(() => {
    const wanted = pendingChatDeepLink.current;
    if (!wanted) return;
    const shaped = all.map((c) => ({ id: c.id, chat_jid: c.chatJid })) as never[];
    const res = resolveChatDeepLink({
      wanted, loadingChats: loadingList,
      listLoaded: chatsLoadCompletedRef.current, conversations: shaped,
    });
    if (res.action === 'open') {
      pendingChatDeepLink.current = null;
      stripChatDeepLinkParam();
      setSelectedId((res.target as unknown as { id: string }).id);
    } else if (res.action === 'miss') {
      pendingChatDeepLink.current = null;
      stripChatDeepLinkParam();
      notify({ kind: 'info', title: DEEP_LINK_OUT_OF_SCOPE_MESSAGE });
    }
  }, [all, loadingList]);
  const activeConv = all.find((c) => c.id === selectedId) || null;
  const activeRef = useRef<V2ConvItem | null>(null);
  activeRef.current = activeConv;

  const typing = useInboxRealtime({
    activeChatJid: activeConv?.chatJid,
    onNudge: (isActive) => {
      void loadList();
      if (isActive && activeRef.current) {
        void playReceiveSound();
        void fetchMessages(activeRef.current, ownDigits.current).then(setMessages).catch(() => {});
      }
    },
  });

  const loadMessages = useCallback(async (conv: V2ConvItem | null) => {
    if (!conv) { setMessages([]); return; }
    setLoadingChat(true);
    try {
      setMessages(await fetchMessages(conv, ownDigits.current));
    } catch {
      notify({ kind: 'error', title: 'تعذّر تحميل رسائل المحادثة.' });
    } finally {
      setLoadingChat(false);
    }
  }, []);

  const activeLocked = Boolean(activeConv?.isLocked && !activeConv?.lockUnlocked);
  useEffect(() => {
    if (activeLocked) { setMessages([]); return; }
    void loadMessages(activeConv);
  }, [activeConv?.id, activeLocked, loadMessages]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectConv = useCallback((id: string) => setSelectedId(id), []);

  // فتح المحادثة يصفّر عدّاد غير المقروء خادمياً (نفس عقد بقية المنصة)
  const markedReadRef = useRef<string>('');
  useEffect(() => {
    const conv = activeConv;
    if (!conv || conv.unreadCount === 0 || markedReadRef.current === conv.id) return;
    markedReadRef.current = conv.id;
    void rowActionApi(conv, 'read').then((ok) => { if (ok) void loadList(); });
  }, [activeConv, loadList]);

  const eligible = useCallback((line: string) => lines.some((l) => l.instanceName === line), [lines]);

  const sendMessage = useCallback(async (text: string, line: string, quoted?: V2Message | null) => {
    const conv = activeRef.current;
    if (!conv || !text.trim() || !eligible(line)) return false;
    const res = await withGuardConfirm((flags) => sendText(conv, line, text.trim(), flags, quoted));
    if (res.ok) { void playSendSound(); await loadMessages(conv); void loadList(); return true; }
    await sendFailed(res, 'تعذّر إرسال الرسالة.');
    return false;
  }, [eligible, loadMessages, loadList, withGuardConfirm, sendFailed]);

  const sendMediaFile = useCallback(async (file: File, caption: string, line: string) => {
    const conv = activeRef.current;
    if (!conv || !eligible(line)) return false;
    const res = await withGuardConfirm((flags) => sendMedia(conv, line, file, caption, flags));
    if (res.ok) { await loadMessages(conv); return true; }
    await sendFailed(res, 'تعذّر إرسال الوسيط.');
    return false;
  }, [eligible, loadMessages, withGuardConfirm, sendFailed]);

  const sendStickerBlob = useCallback(async (blob: Blob, line: string) => {
    const conv = activeRef.current;
    if (!conv || !eligible(line)) return false;
    const res = await withGuardConfirm((flags) => sendSticker(conv, line, blob, flags));
    if (res.ok) { await loadMessages(conv); return true; }
    await sendFailed(res, 'تعذّر إرسال الملصق.');
    return false;
  }, [eligible, loadMessages, withGuardConfirm, sendFailed]);

  const { react, deleteForMe, deleteForEveryone } = useMessageActionsV2({ activeRef, setMessages, loadMessages });

  const rowAction = useCallback(async (conv: V2ConvItem, action: V2RowAction) => {
    if (action === 'leave') {
      const verdict = await ask({
        title: 'مغادرة المجموعة؟',
        body: 'سيغادر خطّنا هذه المجموعة على واتساب، ولن تصل رسائلها بعدها.',
        confirmLabel: 'مغادرة', danger: true,
      });
      if (!verdict.confirmed) return false;
    }
    if (action === 'trash') {
      const verdict = await ask({
        title: 'نقل المحادثة إلى سلة المحذوفات؟',
        body: 'تبقى المحادثة ورسائلها محفوظة، وتستعاد من سلة المحذوفات في الإدارة.',
        confirmLabel: 'نقل إلى السلة', danger: true,
      });
      if (!verdict.confirmed) return false;
    }
    const ok = await rowActionApi(conv, action).catch(() => false);
    if (ok && (action === 'trash' || action === 'leave') && activeRef.current?.id === conv.id) setSelectedId(null);
    if (ok) { await loadList(); return true; }
    notify({ kind: 'error', title: 'تعذّر تنفيذ الإجراء على المحادثة.' });
    return false;
  }, [loadList, ask]);

  const counts = useMemo(() => ({
    all: conversations.filter((c) => !c.isArchived).length,
    unread: conversations.filter((c) => !c.isArchived && c.unreadCount > 0).length,
    unassigned: conversations.filter((c) => !c.isArchived && !c.assigneeId && !c.assigneeName).length,
  }), [conversations]);

  return {
    conversations, channelConvs, lines, activeConv, selectedId, selectConv, typing,
    setSelectedId, messages, loadingList, listError, loadingChat, counts,
    sendMessage, sendMediaFile, sendStickerBlob, react,
    deleteForMe, deleteForEveryone, rowAction, reloadList: loadList,
  };
}
