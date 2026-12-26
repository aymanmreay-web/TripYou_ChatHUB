'use client';

/**
 * تفاعلات المحادثة WP6 (WP10 — استخراج بنيوي من NativeChatInbox):
 * الرسائل المخفية عندي، البحث داخل المحادثة، مؤشرات الكتابة،
 * المسودات الخادمية، التفاعلات والحذف — حرفياً كما كانت. جسر
 * wp6FnsRef يبقى ملك الأب (يغذّي مؤلّف النص) ويُمرَّر هنا.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import { INBOX_TYPING_CHANNEL, INBOX_TYPING_EVENT, jidKey } from '../../../lib/inboxNudge';
import { findMatchesInMessages, type MessageMatch } from '../../../lib/inbox/searchNormalize';
import { IDLE_TYPING, parseTypingPayload, type TypingInfo } from '../../../lib/inbox/typingLabel';
import { normalizeArabic } from '../../../lib/inbox/arabicSearch';
import { notify } from '../../overlay/notify';
import { AR } from '../../../lib/i18n/ar';
import type { ChatMessage, ConversationItem } from '../../../types';

export interface UseWp6Params {
  activeConversation: ConversationItem | null;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  selectedInstanceName: string;
  user: any;
  ask: (opts: any) => Promise<any>;
  setComposerText: (v: string) => void;
  inputTextRef: React.MutableRefObject<string>;
  wp6FnsRef: React.MutableRefObject<{ scheduleDraftSave: (t: string) => void; announceTyping: () => void }>;
}

export function useWp6Interactions({
  activeConversation, messages, setMessages, selectedInstanceName,
  user, ask, setComposerText, inputTextRef, wp6FnsRef,
}: UseWp6Params) {
  // ═══════════════ WP6: تفاعل المحادثة (تفاعلات/حذف/بحث/كتابة/مسودات) ═══════════════
  // الرسائل المخفية «عندي» للمحادثة المفتوحة (من الخادم — hub.trash_message_hidden)
  const [hiddenMsgIds, setHiddenMsgIds] = useState<Set<string>>(new Set());
  // بحث داخل المحادثة
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [chatSearchIndex, setChatSearchIndex] = useState(0);
  // مؤشرات الكتابة — wave-2.1/6.3: الحالة الموسّعة (من يكتب/يسجّل + هوياتهم)
  const [customerTypingInfo, setCustomerTypingInfo] = useState<TypingInfo>(IDLE_TYPING);
  const customerTyping = customerTypingInfo.active;
  const setCustomerTyping = useCallback((v: boolean) => {
    setCustomerTypingInfo(v ? { active: true, state: 'composing', jids: [] } : IDLE_TYPING);
  }, []);
  const [staffTypingNames, setStaffTypingNames] = useState<string[]>([]);
  const customerTypingTimerRef = useRef<number | null>(null);
  const typingChannelRef = useRef<any>(null);
  const typingIdleTimerRef = useRef<number | null>(null);
  const typingActiveRef = useRef(false);
  // مسودات لكل محادثة (خادمية عبر /api/inbox/drafts)
  const draftsRef = useRef<Record<string, string>>({});
  const draftSaveTimerRef = useRef<number | null>(null);
  const prevChatJidRef = useRef<string | null>(null);

  // الرسائل المعروضة = الخام ناقص المخفية «عندي»
  const visibleMessages = useMemo(
    () => (hiddenMsgIds.size ? messages.map((m) => (m.msg_key_id && hiddenMsgIds.has(m.msg_key_id) ? { ...m, is_deleted: true, deleted_kind: 'for_me' as const, body: '', media_url: undefined } : m)) : messages),
    [messages, hiddenMsgIds]
  );

  // نتائج البحث داخل المحادثة (تطبيع عربي فوق الرسائل المعروضة — spec D:
  // الاستعلام يُوحَّد بـarabicSearch قبل المطابقة ذات خريطة المواضع في
  // searchNormalize، والتوحيد متماثل/رتيب فلا تتغيّر مواضع التظليل)
  const chatSearchMatches = useMemo<MessageMatch[]>(
    () => (chatSearchOpen && chatSearchQuery.trim() ? findMatchesInMessages(visibleMessages, normalizeArabic(chatSearchQuery)) : []),
    [chatSearchOpen, chatSearchQuery, visibleMessages]
  );
  const chatSearchHighlights = useMemo(() => {
    const map = new Map<string, { start: number; end: number }[]>();
    for (const mt of chatSearchMatches) {
      const arr = map.get(mt.messageId) || [];
      arr.push({ start: mt.match.start, end: mt.match.end });
      map.set(mt.messageId, arr);
    }
    return map;
  }, [chatSearchMatches]);

  // تحميل المخفيات عند فتح محادثة
  useEffect(() => {
    const jid = activeConversation?.chat_jid;
    if (!jid) { setHiddenMsgIds(new Set()); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/inbox/hidden-messages?chat_jid=${encodeURIComponent(jid)}`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.hidden)) setHiddenMsgIds(new Set(data.hidden as string[]));
      } catch { /* صامت: الفشل يُبقي القائمة كما هي */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid]);

  // تحميل المسودات مرة واحدة
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/inbox/drafts');
        if (!res.ok) return;
        const data = await res.json();
        if (data.drafts && typeof data.drafts === 'object') draftsRef.current = data.drafts;
      } catch { /* صامت */ }
    })();
  }, []);

  // تبديل المحادثة: حفظ مسودة السابقة واستعادة مسودة الجديدة
  useEffect(() => {
    const jid = activeConversation?.chat_jid || null;
    const prev = prevChatJidRef.current;
    if (prev && prev !== jid) {
      const text = inputTextRef.current;
      draftsRef.current = { ...draftsRef.current, ...(text.trim() ? { [prev]: text } : {}) };
      if (!text.trim()) delete draftsRef.current[prev];
      persistDraft(prev, text);
    }
    prevChatJidRef.current = jid;
    if (jid) setComposerText(draftsRef.current[jid] || '');
    setChatSearchOpen(false);
    setChatSearchQuery('');
    setChatSearchIndex(0);
    setCustomerTyping(false);
    setStaffTypingNames([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid]);

  function persistDraft(jid: string, text: string) {
    fetch('/api/inbox/drafts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: jid, text }),
    }).catch(() => {});
  }

  function scheduleDraftSave(text: string) {
    const jid = activeConversation?.chat_jid;
    if (!jid) return;
    if (draftSaveTimerRef.current) window.clearTimeout(draftSaveTimerRef.current);
    draftSaveTimerRef.current = window.setTimeout(() => persistDraft(jid, text), 700);
  }

  // كتابة العميل: اشتراك بث الخادم (presence.update في الويب هوك)
  useEffect(() => {
    const channel = supabase
      .channel(INBOX_TYPING_CHANNEL)
      .on('broadcast', { event: INBOX_TYPING_EVENT }, (msg: any) => {
        const jid = activeConversation?.chat_jid;
        if (!jid || !msg?.payload) return;
        if (msg.payload.k !== jidKey(jid)) return;
        if (customerTypingTimerRef.current) window.clearTimeout(customerTypingTimerRef.current);
        if (msg.payload.c === 1) {
          setCustomerTypingInfo(parseTypingPayload(msg.payload));
          customerTypingTimerRef.current = window.setTimeout(() => setCustomerTypingInfo(IDLE_TYPING), 6000);
        } else {
          setCustomerTypingInfo(IDLE_TYPING);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid]);

  // كتابة الموظفين: Presence لكل محادثة (من يكتب الآن من الفريق)
  useEffect(() => {
    const jid = activeConversation?.chat_jid;
    if (!jid || !user?.id) return;
    const channel = supabase.channel(`typing-${jidKey(jid)}`, {
      config: { presence: { key: user.id } },
    });
    typingChannelRef.current = channel;
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState() as Record<string, any[]>;
        const names: string[] = [];
        for (const [key, arr] of Object.entries(state)) {
          if (key === user.id) continue;
          const entry = arr?.[0];
          if (entry?.name) names.push(entry.name);
        }
        setStaffTypingNames(names);
      })
      .subscribe();
    return () => {
      typingChannelRef.current = null;
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, user?.id]);

  // إعلان «أكتب الآن» مع مهلة خمول
  const announceTyping = useCallback(() => {
    const channel = typingChannelRef.current;
    if (!channel || !user?.id) return;
    if (!typingActiveRef.current) {
      typingActiveRef.current = true;
      channel.track({ staff_id: user.id, name: user.full_name || '' }).catch(() => {});
    }
    if (typingIdleTimerRef.current) window.clearTimeout(typingIdleTimerRef.current);
    typingIdleTimerRef.current = window.setTimeout(() => {
      typingActiveRef.current = false;
      try { channel.untrack(); } catch { /* صامت */ }
    }, 3000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.full_name]);

  // WP6: إرسال تفاعلنا عبر مسار Evolution (لا يمس إرسال الرسائل)
  const handleReactToMessage = useCallback(async (msg: ChatMessage, emoji: string) => {
    if (!msg.msg_key_id || !activeConversation) return;
    const instance = msg.line_id || activeConversation.line_id || selectedInstanceName;
    if (!instance) return;
    try {
      const res = await fetch(`/api/evolution/instances/${encodeURIComponent(instance)}/reaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: {
            remoteJid: msg.chat_jid,
            fromMe: !!msg.key_from_me,
            id: msg.msg_key_id,
            ...(msg.key_participant ? { participant: msg.key_participant } : {}),
          },
          reaction: emoji,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        notify({ title: AR.chat.reactionSendFailed, body: data.error || undefined, kind: 'error' });
        return;
      }
      // تحديث متفائل: تفاعلنا واحد لكل رسالة
      setMessages((prev) => prev.map((m) => {
        if (m.id !== msg.id) return m;
        const others = (m.reactions || []).filter((r) => !r.mine);
        if (!emoji) return { ...m, reactions: others.length ? others : undefined };
        const existing = others.find((r) => r.emoji === emoji);
        const mineChip = existing
          ? { ...existing, count: existing.count + 1, mine: true, names: [...existing.names, AR.chat.you] }
          : { emoji, count: 1, mine: true, names: [AR.chat.you] };
        return { ...m, reactions: [...others.filter((r) => r.emoji !== emoji), mineChip] };
      }));
    } catch {
      notify({ title: AR.chat.reactionSendFailed, kind: 'error' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, activeConversation?.line_id, selectedInstanceName]);

  // WP6: حذف عندي — إخفاء في الـHub + تسجيل في سلة المهملات (لا يمس واتساب ولا hub.messages)
  const handleDeleteForMe = useCallback(async (msg: ChatMessage) => {
    if (!msg.msg_key_id || !activeConversation) return;
    try {
      const res = await fetch('/api/inbox/hidden-messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_jid: activeConversation.chat_jid,
          message_id: msg.msg_key_id,
          snapshot: { body: (msg.body || '').slice(0, 200), sender_name: msg.sender_name, media_type: msg.media_type },
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        notify({ title: AR.chat.hideFailed, body: data.error || undefined, kind: 'error' });
        return;
      }
      setHiddenMsgIds((prev) => new Set(prev).add(msg.msg_key_id as string));
      notify({ title: AR.chat.deletedForMeDone, kind: 'success' });
    } catch {
      notify({ title: AR.chat.hideFailed, kind: 'error' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid]);

  // WP6: حذف للجميع — تأكيد موحّد + فحص نتيجة فعلي (إصلاح كذبة النجاح الدائم)
  const handleDeleteForEveryone = useCallback(async (msg: ChatMessage) => {
    if (!msg.msg_key_id || !activeConversation) return;
    const res = await ask({
      title: AR.chat.deleteForEveryoneTitle,
      body: AR.chat.deleteConfirmEveryone,
      confirmLabel: AR.chat.deleteForEveryone,
      danger: true,
    });
    if (!res.confirmed) return;
    const instance = msg.line_id || activeConversation.line_id || selectedInstanceName;
    if (!instance) return;
    try {
      const r = await fetch(`/api/evolution/instances/${encodeURIComponent(instance)}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: {
            remoteJid: msg.chat_jid,
            fromMe: true,
            id: msg.msg_key_id,
            ...(msg.key_participant ? { participant: msg.key_participant } : {}),
          },
        }),
      });
      if (!r.ok) {
        const data = await r.json().catch(() => ({}));
        notify({ title: AR.chat.deleteForEveryoneFailed, body: data.error || undefined, kind: 'error' });
        return;
      }
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, is_deleted: true, deleted_kind: 'for_everyone' as const, body: '', media_url: undefined } : m)));
      notify({ title: AR.chat.deletedForEveryoneDone, kind: 'success' });
    } catch {
      notify({ title: AR.chat.deleteForEveryoneFailed, kind: 'error' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, activeConversation?.line_id, selectedInstanceName, ask]);

  // WP6: التنقل بين نتائج البحث — تمرير الحاوية فقط (التمرير المباشر للعنصر محظور بالحراس)
  const goToSearchMatch = useCallback((idx: number) => {
    const target = chatSearchMatches[idx];
    if (!target) return;
    setChatSearchIndex(idx);
    const el = document.getElementById(`msg-${target.messageId}`);
    const container = document.getElementById('chat-messages-container');
    if (el && container) {
      container.scrollTo({ top: Math.max(0, el.offsetTop - 80), behavior: 'smooth' });
    }
  }, [chatSearchMatches]);

  // WP6: قفزة تلقائية لأول نتيجة عند تغيّر الاستعلام
  useEffect(() => {
    if (chatSearchOpen && chatSearchQuery.trim() && chatSearchMatches.length) goToSearchMatch(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatSearchQuery]);

  // WP6: اختصار Ctrl+K يفتح بحث المحادثة (الخطة §WP6)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        if (activeConversation) {
          e.preventDefault();
          setChatSearchOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid]);

  // WP6: نشر دوال الجسر
  wp6FnsRef.current = { scheduleDraftSave, announceTyping };


  return {
    visibleMessages, hiddenMsgIds, chatSearchOpen, setChatSearchOpen,
    chatSearchQuery, setChatSearchQuery, chatSearchIndex, setChatSearchIndex,
    chatSearchMatches, chatSearchHighlights, customerTyping, customerTypingInfo, staffTypingNames,
    goToSearchMatch, handleReactToMessage, handleDeleteForMe, handleDeleteForEveryone,
    persistDraft, draftsRef,
  };
}
