'use client';

/**
 * خطاف رسائل المحادثة المفتوحة — مستخرج من NativeChatInbox (المرحلة 8،
 * القسم 14 من الخطة: useMessages للتحميل والتجميع). النقل حرفي: نفس
 * الجلب الصامت عند تحديث نفس المحادثة، نفس تجاهل الردود المتأخرة
 * لمحادثة لم تعد مفتوحة، ونفس إعادة استخدام كائنات الرسائل غير المتغيرة
 * حتى لا تُعاد رسم فقاعاتها. التحويل الخام نفسه دالة نقية مثبّتة
 * بالاختبارات في lib/inbox/messageMapping.ts.
 */
import { useCallback, useRef, useState } from 'react';
import type { ChatMessage } from '../../types';
import { mapEvolutionMessages } from '../../lib/inbox/messageMapping';

export function useMessages() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(false);

  // 3. Fetch real messages when active conversation changes (يدعم جلب الرسائل من كافة الخطوط المشتركة ودمجها)
  // م8: التحديث الدوري لنفس المحادثة صامت بلا وميض لودر ولا قفزة سكرول
  const currentMsgChatRef = useRef<string>('');
  const activeChatJidRef = useRef<string>(''); // المحادثة المفتوحة حالياً — لتجاهل ردود الجلب المتأخرة لمحادثة سابقة
  const ownPhoneDigitsRef = useRef<Set<string>>(new Set());

  const fetchMessagesForChat = useCallback(async (chatJid: string, instanceName: string, additionalLines?: string[]) => {
    if (!chatJid || !instanceName) return;
    const isSilentRefresh = currentMsgChatRef.current === chatJid;
    try {
      if (!isSilentRefresh) setLoadingMessages(true);
      const linesToFetch = Array.from(new Set([instanceName, ...(additionalLines || [])].filter(Boolean)));

      const fetchResults = await Promise.allSettled(
        linesToFetch.map(async (inst) => {
          const res = await fetch(`/api/evolution/instances/${inst}/messages?chatId=${encodeURIComponent(chatJid)}&limit=50`);
          if (res.ok) {
            const rawMsgs = await res.json();
            const list: any[] = Array.isArray(rawMsgs)
              ? rawMsgs
              : Array.isArray(rawMsgs?.messages?.records)
              ? rawMsgs.messages.records
              : Array.isArray(rawMsgs?.records)
              ? rawMsgs.records
              : Array.isArray(rawMsgs?.messages)
              ? rawMsgs.messages
              : [];
            return list.map((m: any) => ({ ...m, _originInstance: inst }));
          }
          return [];
        })
      );

      let allRawList: any[] = [];
      fetchResults.forEach((r) => {
        if (r.status === 'fulfilled' && Array.isArray(r.value)) {
          allRawList = allRawList.concat(r.value);
        }
      });

      const mapped: ChatMessage[] = mapEvolutionMessages(
        allRawList,
        chatJid,
        instanceName,
        ownPhoneDigitsRef.current
      );

      // رد متأخر لمحادثة لم تعد مفتوحة — تجاهله (يمنع ظهور رسائل محادثة في أخرى)
      if (activeChatJidRef.current && activeChatJidRef.current !== chatJid) return;

      // م8: لا نستبدل المصفوفة إلا عند تغير فعلي (المعرّف أو الحالة) — يمنع إعادة الرسم والسكرول المزعج
      // WP6: البصمة تشمل التفاعلات وعلم الحذف حتى يصل طيّ التفاعلات في التحديث الصامت
      const sigOf = (m: ChatMessage) =>
        `${m.id}:${m.status}:${m.is_deleted ? 1 : 0}:${(m.reactions || []).map((r) => `${r.emoji}×${r.count}`).join(',')}`;
      setMessages((prev) => {
        // الإبقاء على الرسائل المرسلة محلياً للتوّ (أثناء الرفع أو قبل ظهورها في Evolution)
        const now = Date.now();
        const mappedKeys = new Set(mapped.flatMap((m) => [m.id, m.msg_key_id].filter(Boolean) as string[]));
        const pendingLocal = prev.filter((m) => {
          if (m.chat_jid !== chatJid || m.direction !== 'out') return false;
          if (mappedKeys.has(m.id) || (m.msg_key_id && mappedKeys.has(m.msg_key_id))) return false;
          // P10: رسائل طابور الإرسال (queued) محلية متفائلة أيضاً — تبقى ظاهرة حتى تُغسل
          const isOptimistic = m.status === 'sending' || m.status === 'queued' || m.id.startsWith('sent-batch-') || m.id.startsWith('media-') || m.id.startsWith('msg-') || m.id.startsWith('queued-');
          const isRecent = typeof m.ts === 'number' && now - m.ts < 20000;
          return isOptimistic || isRecent;
        });

        const nextList = pendingLocal.length > 0 ? [...mapped, ...pendingLocal] : mapped;
        if (prev.length === nextList.length) {
          const prevSig = prev.map(sigOf).join('|');
          const newSig = nextList.map(sigOf).join('|');
          if (prevSig === newSig) return prev;
        }
        // أعد استخدام كائنات الرسائل غير المتغيرة — فلا تُعاد رسم فقاعاتها (React.memo)
        const prevById = new Map(prev.map((m) => [m.id, m]));
        return nextList.map((m) => {
          const old = prevById.get(m.id);
          return old && sigOf(old) === sigOf(m) && old.body === m.body ? old : m;
        });
      });
      currentMsgChatRef.current = chatJid;
    } catch (err) {
      console.error('Failed to load messages:', err);
    } finally {
      if (!isSilentRefresh) setLoadingMessages(false);
    }
  }, []);

  return {
    messages,
    setMessages,
    loadingMessages,
    fetchMessagesForChat,
    currentMsgChatRef,
    activeChatJidRef,
    ownPhoneDigitsRef,
  };
}
