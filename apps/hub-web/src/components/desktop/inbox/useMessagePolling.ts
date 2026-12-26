'use client';

/**
 * دورة حياة رسائل المحادثة المفتوحة (WP10 — استخراج بنيوي من
 * NativeChatInbox): الفحص الصامت للجديد، قناة التنبيه اللحظي،
 * الاستطلاع الاحتياطي، تحميل الرسائل عند فتح/تبديل المحادثة،
 * إدارة التمرير (نزول أولي + تتبّع القاع)، وتسجيل القراءة المحلي
 * والخادمي — حرفياً كما كانت.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { INBOX_NUDGE_CHANNEL, INBOX_NUDGE_EVENT, jidKey } from '../../../lib/inboxNudge';
import type { ChatMessage, ConversationItem } from '../../../types';

export interface UseMessagePollingParams {
  activeConversation: ConversationItem | null;
  activeConvId: string;
  contentAccess: string;
  selectedInstanceName: string;
  fetchMessagesForChat: (chatJid: string, instanceName: string, opts?: any) => Promise<void>;
  currentMsgChatRef: React.MutableRefObject<string | null>;
  messages: ChatMessage[];
  messagesContainerRef: React.MutableRefObject<HTMLDivElement | null>;
  messagesEndRef: React.MutableRefObject<HTMLDivElement | null>;
  fetchChats: (targetInstances?: string[]) => Promise<void>;
  user: any;
  selectedInboxId: string;
  setConversations: React.Dispatch<React.SetStateAction<ConversationItem[]>>;
  readChatsSet: React.MutableRefObject<Set<string>>;
  instancesRef: React.MutableRefObject<{ name: string; connectionStatus?: string }[]>;
  instances: { name: string; connectionStatus?: string }[];
  activeChatJidRef: React.MutableRefObject<string | null>;
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  setReadChatJids: React.Dispatch<React.SetStateAction<Set<string>>>;
  conversationsRef: React.MutableRefObject<ConversationItem[]>;
  lastReadAtRef: React.MutableRefObject<Map<string, number>>;
  unreadFlagsRef: React.MutableRefObject<Set<string>>;
}

export function useMessagePolling({
  activeConversation, activeConvId, contentAccess, selectedInstanceName,
  fetchMessagesForChat, currentMsgChatRef, messages, messagesContainerRef,
  messagesEndRef, fetchChats, user, selectedInboxId, setConversations,
  readChatsSet, lastReadAtRef, unreadFlagsRef,
  instancesRef, instances, activeChatJidRef, setMessages, setReadChatJids, conversationsRef,
}: UseMessagePollingParams) {
  const activeConvRef = useRef<typeof activeConversation>(null);
  activeConvRef.current = activeConversation;
  const messagesRef = useRef<any[]>([]);
  messagesRef.current = messages;
  const pollInFlightRef = useRef(false);

  // فحص صامت للرسائل الجديدة في المحادثة المفتوحة: طلب خفيف واحد؛ الجلب الكامل فقط عند وجود رسالة جديدة فعلاً.
  // يُستدعى من (1) تنبيه Realtime اللحظي القادم من الـ Webhook، و(2) الاستطلاع الاحتياطي أدناه.
  const checkNewMessages = useCallback(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (pollInFlightRef.current) return;
    const conv = activeConvRef.current;
    if (!conv) return;
    const targetJid = conv.chat_jid;
    const targetLine = conv.line_id || selectedInstanceName;
    if (!targetJid || !targetLine) return;
    pollInFlightRef.current = true;
    fetch(`/api/evolution/instances/${targetLine}/messages?chatId=${encodeURIComponent(targetJid)}&limit=20`)
      .then((res) => (res.ok ? res.json() : null))
      .then((rawMsgs) => {
        if (!rawMsgs) return;
        const list: any[] = Array.isArray(rawMsgs)
          ? rawMsgs
          : Array.isArray(rawMsgs?.messages?.records)
          ? rawMsgs.messages.records
          : Array.isArray(rawMsgs?.records)
          ? rawMsgs.records
          : Array.isArray(rawMsgs?.messages)
          ? rawMsgs.messages
          : [];
        if (list.length === 0) return;
        // تجاهل النتيجة إن تغيرت المحادثة المفتوحة أثناء الطلب
        if (activeConvRef.current?.chat_jid !== targetJid) return;
        const knownIds = new Set(messagesRef.current.map((m) => m.id));
        const hasNew = list.some((m: any) => !knownIds.has(m.key?.id || m.id));
        if (hasNew) {
          const latest = activeConvRef.current;
          fetchMessagesForChat(targetJid, targetLine, latest?.available_lines);
        }
      })
      .catch(() => {})
      .finally(() => { pollInFlightRef.current = false; });
  }, [selectedInstanceName, fetchMessagesForChat]);
  const checkNewMessagesRef = useRef(checkNewMessages);
  checkNewMessagesRef.current = checkNewMessages;

  // ─── تنبيه لحظي (Supabase Realtime Broadcast) من الـ Webhook: بصمة قصيرة لـ chat_jid فقط ───
  // عند وصول رسالة لمحادثتي المفتوحة نفحص فوراً (مؤجَّل 250ms لدمج الدفعات). لا نصوص ولا بيانات حساسة في الإشارة.
  const realtimeOkRef = useRef(false);
  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(INBOX_NUDGE_CHANNEL)
      .on('broadcast', { event: INBOX_NUDGE_EVENT }, (msg: any) => {
        const jid = activeConvRef.current?.chat_jid;
        if (!jid || msg?.payload?.k !== jidKey(jid)) return;
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => checkNewMessagesRef.current(), 250);
      })
      .subscribe((status) => {
        realtimeOkRef.current = status === 'SUBSCRIBED';
      });
    return () => {
      realtimeOkRef.current = false;
      if (debounce) clearTimeout(debounce);
      supabase.removeChannel(channel);
    };
  }, []);

  // استطلاع احتياطي: كل 6 ثوانٍ إن كانت قناة Realtime غير متصلة، وكل 30 ثانية فقط كشبكة أمان إن كانت تعمل.
  useEffect(() => {
    let ticks = 0;
    const interval = setInterval(() => {
      ticks += 1;
      if (realtimeOkRef.current && ticks % 5 !== 0) return;
      checkNewMessagesRef.current();
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  // ─── تحديث صامت لقائمة المحادثات (نمط وتساب ويب) ───
  // دوري كل 45 ثانية + فوري عند العودة إلى التبويب: يدمج الجديد فقط بلا دوّار ولا تفكيك للقائمة،
  // ومقارنة البصمة داخل fetchChats تضمن عدم أي إعادة رسم إن لم يتغير شيء فعلاً.
  useEffect(() => {
    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const open = instancesRef.current.filter((i) => i.connectionStatus === 'open').map((i) => i.name);
      fetchChats(open.length > 0 ? open : ['Master', 'Sells_2']);
    };
    const interval = setInterval(tick, 45000);
    const onVisible = () => { if (!document.hidden) tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [fetchChats]);

  // تحميل رسائل المحادثة: يُنفَّذ فقط عند تغيير المحادثة المفتوحة (أو صلاحية المحتوى)،
  // وليس عند كل تحديث لقائمة المحادثات — هذا ما كان يفرّغ الرسائل ويسبب الرجفان وقفزة السكرول.
  useEffect(() => {
    const conv = activeConvRef.current;
    activeChatJidRef.current = conv?.chat_jid || '';
    currentMsgChatRef.current = ''; // محادثة جديدة → اعرض اللودر بدل الوميض الصامت
    setMessages([]);
    // ASSIGN-C1: وضعا التعلم والقراءة فقط يجلبان الرسائل للقراءة كالوصول الكامل
    if (conv && (contentAccess === 'full' || contentAccess === 'learning' || contentAccess === 'readonly')) {
      const targetJid = conv.chat_jid;
      const targetLine = conv.line_id || selectedInstanceName;
      if (targetJid && targetLine) {
        fetchMessagesForChat(targetJid, targetLine, conv.available_lines);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.id, contentAccess, fetchMessagesForChat]);

  // تغيّر مجموعة الخطوط المشتركة للمحادثة المفتوحة (نادر): جلب صامت بلا تفريغ للرسائل
  const activeLinesKey = (activeConversation?.available_lines || []).join('|');
  useEffect(() => {
    const conv = activeConvRef.current;
    if (!conv || (contentAccess !== 'full' && contentAccess !== 'learning' && contentAccess !== 'readonly') || !currentMsgChatRef.current) return;
    const targetLine = conv.line_id || selectedInstanceName;
    if (conv.chat_jid && targetLine) {
      fetchMessagesForChat(conv.chat_jid, targetLine, conv.available_lines);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeLinesKey]);

  // Current selected instance info
  const currentInstance = useMemo(() => {
    return instances.find((i) => i.name === (activeConversation?.line_id || selectedInstanceName)) || instances[0] || null;
  }, [instances, activeConversation?.line_id, selectedInstanceName]);

  // ─── م8-ج2: السكرول الصحيح — نزول للأسفل مرة واحدة عند أول فتح للمحادثة،
  // ثم عند رسائل جديدة فقط إن كنت قريباً من الأسفل (يحترم موقع قراءتك) ───
  const wasNearBottomRef = useRef(true);
  const pendingInitialScrollRef = useRef(false);
  const lastMsgCountRef = useRef(0);

  // اختيار محادثة جديدة → علّم الحاجة للسكرول الأولي (يُنفذ مرة عند وصول رسائلها)
  useEffect(() => {
    pendingInitialScrollRef.current = true;
    wasNearBottomRef.current = true;
    lastMsgCountRef.current = messages.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConvId]);

  // بند 12 (2026-12-01): زر «النزول لآخر رسالة» العائم — يظهر عند
  // الصعود بعيداً عن الأسفل، وضغطته تنزل بسلاسة لأحدث رسالة.
  const [showScrollDown, setShowScrollDown] = useState(false);
  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    wasNearBottomRef.current = dist < 120;
    setShowScrollDown(dist > 300);
  }, []);
  const scrollToBottomNow = useCallback(() => {
    const el = messagesContainerRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    // التمرير داخل حاوية الرسائل فقط عبر scrollTop/scrollTo — ممنوع تمرير الأسلاف هنا:
    // تمرير العنصر إلى المرأى يمرّر كل الحاويات الأسلاف بما فيها المستند نفسه، فعلى الجوال (حيث مستند
    // التطبيق أطول من منفذ العرض) تسحب الصفحة كلها وتزيح لوحة المحادثة عن مرآها.
    const scrollListToBottom = (smooth: boolean) => {
      const el = messagesContainerRef.current;
      if (!el) return;
      if (smooth) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      else el.scrollTop = el.scrollHeight;
    };
    if (pendingInitialScrollRef.current && messages.length > 0) {
      pendingInitialScrollRef.current = false;
      lastMsgCountRef.current = messages.length;
      // السكرول الأولي عند الفتح — دفعة واحدة فورية بعد الرسم
      requestAnimationFrame(() => scrollListToBottom(false));
    } else if (messages.length > lastMsgCountRef.current && wasNearBottomRef.current) {
      // رسائل جديدة وأنت قريب من الأسفل — تابع السفلى بدون إزعاج
      requestAnimationFrame(() => scrollListToBottom(true));
    }
    lastMsgCountRef.current = messages.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);

  // --- عداد الاستجابة (SLA): انتقل إلى مكوّن SlaTimer الحي — ينبض كل ثانية بنمط v1 المعتمد ---


  // ─── تسجيل قراءة المحادثة محلياً وفي قاعدة البيانات للصندوق الحالي والمستخدم (بدون إرسال لواتساب) ───
  const markAsReadLocallyAndInDb = useCallback(
    (chatJid: string) => {
      const now = Date.now();
      readChatsSet.current.add(chatJid);
      lastReadAtRef.current.set(chatJid, now); // م8: طابع زمني للقراءة — أساس العداد الحقيقي
      setReadChatJids((prev) => {
        const next = new Set(prev);
        next.add(chatJid);
        return next;
      });
      setConversations((prev) => {
        const target = prev.find((c) => c.chat_jid === chatJid);
        if (target && target.unread_count === 0) return prev; // بلا تغيير = بلا إعادة رسم
        return prev.map((c) => (c.chat_jid === chatJid ? { ...c, unread_count: 0 } : c));
      });

      if (user?.id) {
        fetch('/api/inboxes/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: user.id,
            inbox_id: selectedInboxId || 'all',
            chat_jid: chatJid,
          }),
        }).catch((e) => console.warn('Failed saving read receipt in DB:', e));
      }

      // م8: تصفير العداد في القاعدة الحقيقية أيضاً — يمنع عودة عداد غير المقروء عند أي تحديث لاحق
      const conv = conversationsRef.current.find((c) => c.chat_jid === chatJid);
      if (conv) {
        fetch('/api/conversations', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_jid: chatJid, instance: conv.line_id || selectedInstanceName, mark_read: true }),
        }).catch(() => {});
      }

      // WP9: فتح المحادثة يلغي علم «غير مقروء» اليدوي لهذا الموظف (محلي + خادم)
      if (unreadFlagsRef.current.has(chatJid)) {
        unreadFlagsRef.current.delete(chatJid);
        fetch('/api/inbox/unread-flags', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ entries: { [chatJid]: null } }),
        }).catch(() => {});
      }
    },
    [user?.id, selectedInboxId, selectedInstanceName]
  );

  // مؤقت لتسجيل القراءة في قاعدة البيانات بمجرد فتح المحادثة (بدون إرسال لواتساب)
  useEffect(() => {
    if (!activeConversation || activeConversation.unread_count === 0) return;

    const chatJid = activeConversation.chat_jid;
    const timer = setTimeout(() => {
      markAsReadLocallyAndInDb(chatJid);
    }, 400);

    return () => clearTimeout(timer);
  }, [activeConversation?.chat_jid, activeConversation?.unread_count, markAsReadLocallyAndInDb]);


  return { handleMessagesScroll, markAsReadLocallyAndInDb, currentInstance, showScrollDown, scrollToBottomNow };
}
