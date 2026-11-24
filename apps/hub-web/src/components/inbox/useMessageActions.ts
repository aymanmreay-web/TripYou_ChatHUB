'use client';

/**
 * إجراءات الرسائل (WP10 — استخراج بنيوي من NativeChatInbox): تثبيت
 * الرسائل وإلغاؤه، تحويل رسالة واحدة، التصويت في الاستطلاعات، إعادة
 * المحاولة، وأفعال الفقاعات — حرفياً كما كانت.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { toast } from '../common/Toaster';
import { notify } from '../overlay/notify';
import { AR } from '../../lib/i18n/ar';
import type { MessageBubbleActions } from './MessageBubble';
import type { ChatMessage, ConversationItem } from '../../types';

export interface UseMessageActionsParams {
  activeConversation: ConversationItem | null;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  selectedInstanceName: string;
  conversations: ConversationItem[];
  allowedSendInstances: { name: string }[];
  handleToggleFavorite: (item: { id: string; title: string; subtitle?: string; meta?: any }, category: 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact') => Promise<void>;
  setComposerText: (v: string) => void;
  pinnedMessagesMap: Record<string, ChatMessage[]>;
  setPinnedMessagesMap: React.Dispatch<React.SetStateAction<Record<string, ChatMessage[]>>>;
  setReplyingToMessage: React.Dispatch<React.SetStateAction<ChatMessage | null>>;
  setLightboxMedia: React.Dispatch<React.SetStateAction<{ type: 'image' | 'video'; src: string; caption?: string } | null>>;
  toggleMsgSelection: (id: string) => void;
  setMsgSelectionMode: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedMsgIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  handleReactToMessage: (msg: ChatMessage, emoji: string) => void;
  handleDeleteForMe: (msg: ChatMessage) => void;
  handleDeleteForEveryone: (msg: ChatMessage) => void;
  favoritesList: { id: string }[];
  getLineDisplayTitle: (name: string) => string;
  setSenderMenu: React.Dispatch<React.SetStateAction<any>>;
  isSending: boolean;
  setIsSending: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useMessageActions({
  activeConversation, messages, setMessages, selectedInstanceName,
  conversations, allowedSendInstances, handleToggleFavorite, setComposerText,
  pinnedMessagesMap, setPinnedMessagesMap, setReplyingToMessage, setLightboxMedia,
  toggleMsgSelection, setMsgSelectionMode, setSelectedMsgIds,
  handleReactToMessage, handleDeleteForMe, handleDeleteForEveryone,
  favoritesList, isSending, setIsSending, getLineDisplayTitle, setSenderMenu,
}: UseMessageActionsParams) {
  const [pinnedIndex, setPinnedIndex] = useState<number>(0);
  const [pinModalMsg, setPinModalMsg] = useState<ChatMessage | null>(null);
  const [forwardModalMsg, setForwardModalMsg] = useState<ChatMessage | null>(null);
  const [forwardSearch, setForwardSearch] = useState<string>('');
  const persistPins = async (chatJid: string, instance: string, patch: { pin?: any; unpin_message_id?: string }) => {
    try {
      await fetch('/api/conversations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_jid: chatJid, instance, ...patch }),
      });
    } catch (err) {
      console.warn('[persistPins] non-critical:', err);
    }
  };

  const handlePinMessage = (msg: ChatMessage, duration: '24h' | '7d' | '30d') => {
    if (!activeConversation) return;
    const convId = activeConversation.id;
    setPinnedMessagesMap((prev) => {
      const current = prev[convId] || [];
      const filtered = current.filter((m) => m.id !== msg.id);
      if (filtered.length >= 5) {
        toast({ title: 'يمكنك تثبيت ما يصل إلى 5 رسائل كحد أقصى في كل محادثة', kind: 'error' });
        return prev;
      }
      return {
        ...prev,
        [convId]: [{ ...msg, is_pinned: true, pinned_duration: duration }, ...filtered],
      };
    });
    setPinModalMsg(null);
    // حفظ دائم بالقاعدة — snippets كافية للعرض حتى لو خرجت الرسالة عن آخر 50
    persistPins(activeConversation.chat_jid, activeConversation.line_id || selectedInstanceName, {
      pin: { message_id: msg.id, body: msg.body || `[${msg.media_type || 'وسائط'}]`, sender: msg.sender_name || null, duration },
    });
  };

  const handleUnpinMessage = (msgId: string) => {
    if (!activeConversation) return;
    const convId = activeConversation.id;
    setPinnedMessagesMap((prev) => ({
      ...prev,
      [convId]: (prev[convId] || []).filter((m) => m.id !== msgId),
    }));
    persistPins(activeConversation.chat_jid, activeConversation.line_id || selectedInstanceName, {
      unpin_message_id: msgId,
    });
  };

  // ─── م8: تحويل رسالة إلى محادثة أخرى — رسمي لكل الأنواع عبر key الأصلي ───
  // تصحيح المالك: المجموعات موجودة في ذاكرة كل خط عضو — نجرّب خط رسالتها أولاً
  // ثم نتدرج عبر باقي الخطوط المتاحة للمحادثة/المصرحة حتى ينجح أحدها.
  const handleForwardMessage = async (targetConv: ConversationItem) => {
    if (!forwardModalMsg || isSending) return;
    setIsSending(true);
    try {
      const targetJid = targetConv.chat_jid;

      if (forwardModalMsg.msg_key_id) {
        const primary = forwardModalMsg.line_id || selectedInstanceName;
        const candidates: string[] = [primary];
        const extras = [
          ...(activeConversation?.available_lines || []),
          ...(targetConv.available_lines || []),
          ...allowedSendInstances.map((i) => i.name),
        ];
        for (const l of extras) {
          if (l && !candidates.includes(l)) candidates.push(l);
        }

        let lastErr = '';
        let succeeded = false;
        for (const sourceInstance of candidates) {
          try {
            const res = await fetch(`/api/evolution/instances/${encodeURIComponent(sourceInstance)}/forward`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: targetJid,
                key: {
                  remoteJid: forwardModalMsg.chat_jid,
                  fromMe: forwardModalMsg.key_from_me ?? forwardModalMsg.direction === 'out',
                  id: forwardModalMsg.msg_key_id,
                  participant: forwardModalMsg.key_participant || undefined,
                },
              }),
            });
            if (res.ok) {
              toast({ title: `تم التحويل إلى «${targetConv.title}» من ${getLineDisplayTitle(sourceInstance)}`, kind: 'success' });
              succeeded = true;
              break;
            }
            const errData = await res.json().catch(() => ({}));
            lastErr = errData.detail || errData.error || `HTTP ${res.status}`;
          } catch (e: any) {
            lastErr = e.message;
          }
        }
        if (!succeeded) {
          throw new Error(lastErr || 'فشل التحويل على كل الخطوط المتاحة');
        }
      } else {
        // WP6: رسالة بلا مفتاح واتساب — لا تحويل أصلياً ممكن؛ إعادة إرسال نصي
        // مُعلَنة بصراحة للمستخدم (الوسائط لا تُحوَّل بهذا المسار)
        const fbRes = await fetch(`/api/evolution/instances/${encodeURIComponent(targetConv.line_id || selectedInstanceName)}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: targetJid, text: forwardModalMsg.body }),
        });
        if (!fbRes.ok) {
          const data = await fbRes.json().catch(() => ({}));
          throw new Error(data.error || AR.chat.forwardFailed);
        }
        notify({ title: AR.chat.forwardAsTextNote, kind: 'info', durationMs: 7000 });
      }
      setForwardModalMsg(null);
    } catch (err: any) {
      toast({ title: `فشل التحويل: ${err.message}`, kind: 'error' });
    } finally {
      setIsSending(false);
    }
  };

  // ─── التصويت التفاعلي على الاستطلاع (Poll) ───
  const handleVotePoll = (msgId: string, optionId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.poll_data) return m;
        const opts = m.poll_data.options.map((opt) => {
          if (opt.id === optionId) {
            return {
              ...opt,
              votes: opt.userVoted ? Math.max(0, opt.votes - 1) : opt.votes + 1,
              userVoted: !opt.userVoted,
            };
          }
          return opt;
        });
        const total = opts.reduce((sum, o) => sum + o.votes, 0);
        return {
          ...m,
          poll_data: {
            ...m.poll_data,
            options: opts,
            totalVotes: total,
          },
        };
      })
    );
  };

  // ─── معالجة اختيار ملفات متعددة (حتى 25 صورة و 5 فيديوهات و 5 مستندات) ───

  const handleRetryMessage = useCallback(
    (m: ChatMessage) => {
      setMessages((prev) => prev.filter((x) => x.id !== m.id));
      if (m.media_type === 'text' && m.body) {
        setComposerText(m.body);
        toast({ title: AR.chat.retryRestored, kind: 'info' });
      } else {
        toast({ title: AR.chat.retryMediaRemoved, kind: 'info' });
      }
    },
    [setMessages, setComposerText]
  );

  // ─── فقاعات الرسائل: كائن إجراءات ثابت الهوية (يقرأ آخر نسخة من الدوال عبر مرجع) + مجموعة معرّفات المفضلة ───
  const bubbleHandlersRef = useRef({ handleToggleFavorite, toggleMsgSelection, handleVotePoll, handleRetryMessage, handleReactToMessage, handleDeleteForMe, handleDeleteForEveryone });
  bubbleHandlersRef.current = { handleToggleFavorite, toggleMsgSelection, handleVotePoll, handleRetryMessage, handleReactToMessage, handleDeleteForMe, handleDeleteForEveryone };
  const bubbleActions = useMemo<MessageBubbleActions>(
    () => ({
      setReplyingToMessage,
      setForwardModalMsg,
      setPinModalMsg,
      setSenderMenu,
      setLightboxMedia,
      handleToggleFavorite: (...args: any[]) => (bubbleHandlersRef.current.handleToggleFavorite as any)(...args),
      toggleMsgSelection: (id: string) => bubbleHandlersRef.current.toggleMsgSelection(id),
      handleVotePoll: (msgId: string, optionId: string) => bubbleHandlersRef.current.handleVotePoll(msgId, optionId),
      handleRetryMessage: (m: ChatMessage) => bubbleHandlersRef.current.handleRetryMessage(m),
      onReact: (m: ChatMessage, emoji: string) => bubbleHandlersRef.current.handleReactToMessage(m, emoji),
      onDeleteForMe: (m: ChatMessage) => bubbleHandlersRef.current.handleDeleteForMe(m),
      onDeleteForEveryone: (m: ChatMessage) => bubbleHandlersRef.current.handleDeleteForEveryone(m),
    }),
    []
  );
  const favoriteMsgIds = useMemo(() => new Set(favoritesList.map((f) => f.id)), [favoritesList]);


  return {
    pinnedIndex, setPinnedIndex, pinModalMsg, setPinModalMsg,
    persistPins, handlePinMessage, handleUnpinMessage,
    forwardModalMsg, setForwardModalMsg, forwardSearch, setForwardSearch,
    handleForwardMessage, handleVotePoll, handleRetryMessage,
    bubbleActions, favoriteMsgIds,
  };
}
