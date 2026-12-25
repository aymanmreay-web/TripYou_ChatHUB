'use client';

/**
 * خطاف رسائل المحادثة المفتوحة — مستخرج من NativeChatInbox (المرحلة 8،
 * القسم 14 من الخطة: useMessages للتحميل والتجميع). النقل حرفي: نفس
 * الجلب الصامت عند تحديث نفس المحادثة، نفس تجاهل الردود المتأخرة
 * لمحادثة لم تعد مفتوحة، ونفس إعادة استخدام كائنات الرسائل غير المتغيرة
 * حتى لا تُعاد رسم فقاعاتها. التحويل الخام نفسه دالة نقية مثبّتة
 * بالاختبارات في lib/inbox/messageMapping.ts.
 *
 * إصلاح ازدواج العرض (دليل المالك 2026-12-01 20:03): طبقتا حماية فوق
 * التحويل النقي —
 *   (1) ذاكرة سجلّات لكل خط: فشل جلب خطٍّ ما (أو فراغه المفاجئ) لا يمحو
 *       منظوره من الخيط؛ تُستعاد آخر قائمة ناجحة له في هذه الجلسة
 *       (resolveEffectiveLineLists)، فلا تنقلب جهات الرسائل ولا تختفي
 *       رسائل خطٍّ كامل لعطل عابر.
 *   (2) مصالحة صارمة مع الحالة السابقة (reconcileFetchedMessages):
 *       المجلوب هو الحقيقة الوحيدة، والإدراجات المحلية المتفائلة وحدها
 *       تُرحَّل — حتى تُطابَق بهوية واتساب أو بالمحتوى والزمن، وبسقف
 *       عمر — فلا تبقى فقاعة شبح بجانب نسختها الحقيقية.
 */
import { useCallback, useRef, useState } from 'react';
import type { ChatMessage } from '../../types';
import {
  mapEvolutionMessages,
  reconcileFetchedMessages,
  resolveEffectiveLineLists,
} from '../../lib/inbox/messageMapping';

export function useMessages() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState<boolean>(false);

  // 3. Fetch real messages when active conversation changes (يدعم جلب الرسائل من كافة الخطوط المشتركة ودمجها)
  // م8: التحديث الدوري لنفس المحادثة صامت بلا وميض لودر ولا قفزة سكرول
  const currentMsgChatRef = useRef<string>('');
  const activeChatJidRef = useRef<string>(''); // المحادثة المفتوحة حالياً — لتجاهل ردود الجلب المتأخرة لمحادثة سابقة
  const ownPhoneDigitsRef = useRef<Set<string>>(new Set());
  // آخر قائمة خام ناجحة لكل خط داخل كل محادثة (حماية المنظور عند فشل جلب)
  const rawLineCacheRef = useRef<Map<string, Map<string, any[]>>>(new Map());

  const fetchMessagesForChat = useCallback(async (chatJid: string, instanceName: string, additionalLines?: string[]) => {
    if (!chatJid || !instanceName) return;
    const isSilentRefresh = currentMsgChatRef.current === chatJid;
    try {
      if (!isSilentRefresh) setLoadingMessages(true);
      const linesToFetch = Array.from(new Set([instanceName, ...(additionalLines || [])].filter(Boolean)));

      let sawLockedWithhold = false;
      const fetchResults = await Promise.allSettled(
        linesToFetch.map(async (inst) => {
          const res = await fetch(`/api/evolution/instances/${inst}/messages?chatId=${encodeURIComponent(chatJid)}&limit=50`);
          if (res.ok) {
            const rawMsgs = await res.json();
            // حجب القفل (LOCK-DB): ردّ صريح بالحجب — سلطته مطلقة على الذاكرة
            if ((rawMsgs as any)?.locked === true) sawLockedWithhold = true;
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
          return null; // فشل صريح: يُحسَم من الذاكرة لا من الفراغ
        })
      );

      const fresh = new Map<string, any[] | null>();
      linesToFetch.forEach((inst, i) => {
        const r = fetchResults[i];
        fresh.set(inst, r.status === 'fulfilled' ? r.value : null);
      });
      if (sawLockedWithhold) {
        if (activeChatJidRef.current && activeChatJidRef.current !== chatJid) return;
        rawLineCacheRef.current.delete(chatJid);
        setMessages([]);
        currentMsgChatRef.current = chatJid;
        return;
      }
      const { effective, nextCache } = resolveEffectiveLineLists(rawLineCacheRef.current.get(chatJid), fresh);
      rawLineCacheRef.current.set(chatJid, nextCache);

      let allRawList: any[] = [];
      effective.forEach((list) => {
        allRawList = allRawList.concat(list);
      });
      // كل الخطوط فشلت ولا ذاكرة سابقة: لا تلمس الحالة الحالية إطلاقاً
      if (allRawList.length === 0 && linesToFetch.length > 0 && fresh.size > 0 && Array.from(fresh.values()).every((v) => v === null)) {
        return;
      }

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
        const nextList = reconcileFetchedMessages(prev, mapped, chatJid, Date.now());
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
