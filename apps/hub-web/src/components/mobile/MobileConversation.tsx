'use client';

/**
 * شاشة محادثة الجوال (PWA-1 / W-04.2 + FOUNDATIONS §5):
 *  - الترويسة بصيغة التصميم المعتمد W-02 (مطابقة 2026-11-27):
 *    61px، رجوع 42px + صورة دائرية 40px + اسم 15px عريض وسطر
 *    ثانٍ 11px، والنقر على الهوية يفتح ورقة «تفاصيل | مهام»
 *    (سلوك التصميم)، وأزرار بحث + مكالمة صوتية + مكالمة مرئية.
 *    لا شريحة «مفتوحة» أبداً. عدد الأعضاء لا يظهر في الترويسة —
 *    سطر المجموعات يعرض أسماء الأعضاء كما في التصميم.
 *  - الفقاعات: MessageBubble نفسه بمجموعات lib/inbox/messageGroups —
 *    أقصى عرض 78% وحشوة 8×12 من مكوّن الفقاعة نفسه؛ فواصل أيام.
 *  - بوابات المحتوى بنفس دلالات سطح المكتب: shell (مسندة لزميل) وغير
 *    المسندة (اقتناص) عبر نظام الطلبات الموحد، ووضع التعلم/القراءة
 *    فقط بشارة صريحة وبلا مؤلّف (الإرسال ممنوع خادمياً أصلاً).
 *  - المؤلّف ملتصق بالأسفل بلا فجوة + منطقة أمان: حقل ≥44px، منتقي
 *    الخط داخل المؤلّف فقط، بوابة ساعات الهدوء بورقة سفلية بنصوص
 *    التطبيق الحرفية، شريط قاطع الدائرة فوق المؤلّف عند التعثر،
 *    مسودات خادمية (WP6)، توقيع عبر نفس مسار الإرسال، ردود جاهزة،
 *    مرفقات بنفس حمولة /media، وحضور كتابة العميل والفريق (WP6).
 *  - إجراءات الرسالة (WP6) حقيقية كلها عبر نفس النقاط: رد، تفاعل،
 *    تحويل، تثبيت، مفضلة، حذف عندي/للجميع، تصويت، إعادة محاولة،
 *    وتحديد متعدد للرسائل مع تحويل/حذف جماعي.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import {
  ChevronRight, Paperclip, Smile, Send, X, Zap, Moon, Ban, PhoneCall,
  Lock, Unlock, Fingerprint,
  Users, ShieldAlert, UserPlus, CheckCircle2, Pin, Forward, Trash2, Reply, Star,
  FileText, Image as ImageIcon, Video as VideoIcon, Music, ChevronDown, Search, Phone,
} from 'lucide-react';
import type { ChatMessage, ConversationItem } from '../../types';
import { AR } from '../../lib/i18n/ar';
import { supabase } from '../../lib/supabase';
import { jidKey } from '../../lib/inboxNudge';
import { toast } from '../common/Toaster';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { Avatar } from '../ui';
import { MessageBubble, type MessageBubbleActions } from '../inbox/MessageBubble';
import { groupMessages, MESSAGE_GROUPING_ENABLED } from '../../lib/inbox/messageGroups';
import { ContactCard } from '../inbox/ContactCard';
import type { PanelMediaItem } from '../inbox/ConversationInfoPanel';
import type { MobileInboxData } from './useMobileInboxData';
import { findMatchesInMessages, findMatchesInText } from '../../lib/inbox/searchNormalize';
import { lockApi } from '../../lib/profile/lockSecurityClient';
import { apiFetch } from '../../lib/apiFetch';
import { senderNameColor } from '../../lib/inbox/senderColor';
import { lineHealthMeta } from '../../lib/inbox/lineHealth';
import { MobileSheet } from './MobileSheet';
import { MobileConversationDetails } from './MobileConversationDetails';

/* غرفة الاجتماع تُحمَّل كسولاً (LiveKit ثقيل) — تُستخدم لزرَّي
   المكالمة الصوتية/المرئية في الترويسة (W-02): اجتماع فوري عبر
   نفس API الاجتماعات ثم الغرفة نفسها ملء الشاشة. */
const MeetingRoom = dynamic(
  () => import('../meetings/MeetingRoom').then((m) => m.MeetingRoom),
  { ssr: false },
);

interface MobileConversationProps {
  data: MobileInboxData;
  onBack: () => void;
  onConversationAction: (item: ConversationItem, action: 'pin' | 'unpin' | 'archive' | 'unarchive') => void;
}

interface CannedQuick { id: string; title: string; body: string; shortcut: string | null; category: string | null }

function dayLabel(ts: number | undefined): string | null {
  if (!ts) return null;
  const d = new Date(ts);
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diffDays === 0) return 'اليوم';
  if (diffDays === 1) return 'أمس';
  return d.toLocaleDateString('ar-SA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * ChatHUB v2 بند 5: السحب على الفقاعة للرد باقتباس جاهز.
 * إيماءة أفقية (أي اتجاه) لا تتعارض مع التمرير العمودي: لا تنشط إلا
 * حين يغلب الأفقي بوضوح، وتُترجم الفقاعة مع الإصبع حتى 72px، وعند
 * تجاوز 64px عند الإفلات يُضبط الرد على الرسالة + اهتزاز خفيف.
 */
function SwipeToReply({
  id, className, disabled, onSwipeReply, children,
}: {
  id?: string;
  className?: string;
  disabled?: boolean;
  onSwipeReply: () => void;
  children: React.ReactNode;
}) {
  const [dx, setDx] = useState(0);
  const [animating, setAnimating] = useState(false);
  const startRef = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);

  const endGesture = (fire: boolean) => {
    startRef.current = null;
    setAnimating(true);
    setDx(0);
    if (fire) {
      try { navigator.vibrate?.(10); } catch { /* لا اهتزاز متاح */ }
      onSwipeReply();
    }
  };

  return (
    <div
      id={id}
      className={`relative ${className || ''}`}
      style={{ touchAction: 'pan-y' }}
      onTouchStart={(e) => {
        if (disabled || e.touches.length !== 1) return;
        const t = e.touches[0];
        startRef.current = { x: t.clientX, y: t.clientY, horizontal: null };
        setAnimating(false);
      }}
      onTouchMove={(e) => {
        const st = startRef.current;
        if (!st || disabled) return;
        const t = e.touches[0];
        const moveX = t.clientX - st.x;
        const moveY = t.clientY - st.y;
        if (st.horizontal === null && (Math.abs(moveX) > 8 || Math.abs(moveY) > 8)) {
          st.horizontal = Math.abs(moveX) > Math.abs(moveY);
        }
        if (st.horizontal) {
          setDx(Math.max(-72, Math.min(72, moveX)));
        }
      }}
      onTouchEnd={() => {
        if (!startRef.current) return;
        endGesture(Math.abs(dx) >= 64);
      }}
      onTouchCancel={() => {
        if (startRef.current) endGesture(false);
      }}
    >
      {dx !== 0 && (
        <span
          aria-hidden
          className={`absolute top-1/2 -translate-y-1/2 z-0 flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--primary)] ${
            dx > 0 ? 'right-1' : 'left-1'
          }`}
          style={{ opacity: Math.min(1, Math.abs(dx) / 64) }}
        >
          <Reply className="h-4.5 w-4.5" />
        </span>
      )}
      <div
        className="relative z-10"
        style={{
          transform: dx !== 0 ? `translateX(${dx}px)` : undefined,
          transition: animating ? 'transform 180ms ease-out' : 'none',
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function MobileConversation({ data, onBack, onConversationAction }: MobileConversationProps) {
  const router = useRouter();
  const { ask } = useOverlay();
  const conv = data.activeConversation;
  const {
    user, can, isSuperAdmin, messages, loadingMessages, customerTyping, contentAccess,
    effectiveSendInstance, getLineDisplayTitle, sendLineStatus, allowedSendInstances,
  } = data;

  const [composerText, setComposerText] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [quietPendingText, setQuietPendingText] = useState<string | null>(null);
  const [lineSheetOpen, setLineSheetOpen] = useState(false);
  const [lineBlock, setLineBlock] = useState<{ line: string; reason: string } | null>(null);
  const [cannedOpen, setCannedOpen] = useState(false);
  const [cannedList, setCannedList] = useState<CannedQuick[]>([]);
  const [cannedSearch, setCannedSearch] = useState('');
  const [attachOpen, setAttachOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [contactCardOpen, setContactCardOpen] = useState(false);
  /* W-02: مكالمة فورية من زرَّي الترويسة (صوتية/مرئية) — اجتماع
     فوري + رمز دخول + غرفة الاجتماعات نفسها ملء الشاشة */
  const [callRoom, setCallRoom] = useState<{ meeting: any; token: string; url: string } | null>(null);
  const [callBusy, setCallBusy] = useState(false);
  /* W-04.15 / LOCK-DB: ورقة قفل المحادثة (إعداد رمز شخصي / فكّ قفل) —
     نفس حالات نافذة سطح المكتب وحقولها عبر lockApi المشترك */
  const [pinSheetMode, setPinSheetMode] = useState<'setup' | 'unlock' | null>(null);
  // مهمة 9: غرض ورقة الإعداد — «lock» أصلاً، و«unlock» استرداداً من فكّ
  // قفل بلا هوية (التعيين يتبعه فكّ فوري لا قفل جديد).
  const [pinSheetPurpose, setPinSheetPurpose] = useState<'lock' | 'unlock'>('lock');
  /* PWA — أمر المالك (نصوص غير قابلة للتحديد): ورقة إجراءات الرسالة
     بالضغط المطوّل — النسخ عبرها حصراً («نسخ النص»)، مع رد/تحويل/
     تثبيت/مفضلة/تفاعل/حذف عبر نفس نقاط سطح المكتب. */
  const [msgSheetMsg, setMsgSheetMsg] = useState<ChatMessage | null>(null);
  const [reactionRequest, setReactionRequest] = useState<{ id: string; at: number } | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinBusy, setPinBusy] = useState(false);
  /* W-04.8: بحث داخل المحادثة (تطبيع عربي — lib/inbox/searchNormalize) */
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchTargetId, setSearchTargetId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ type: 'image' | 'video'; src: string } | null>(null);
  const [forwardMsg, setForwardMsg] = useState<ChatMessage | null>(null);
  const [pinMsg, setPinMsg] = useState<ChatMessage | null>(null);
  const [pinnedMap, setPinnedMap] = useState<Record<string, ChatMessage[]>>({});
  const [pinsBarOpen, setPinsBarOpen] = useState(false);
  const [senderMenu, setSenderMenu] = useState<{ msgId: string; name: string; jid: string; rawLid?: string; altJid?: string } | null>(null);
  const [msgSelectionMode, setMsgSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(new Set());
  const [requestSheetOpen, setRequestSheetOpen] = useState(false);
  const [requestType, setRequestType] = useState<'read' | 'reply' | 'reassign' | 'participate' | 'transfer'>('read');
  const [requestTargetId, setRequestTargetId] = useState('');
  const [requestSending, setRequestSending] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [gateSentType, setGateSentType] = useState<string>('');

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickBottomRef = useRef(true);
  const fileImageRef = useRef<HTMLInputElement>(null);
  const fileDocRef = useRef<HTMLInputElement>(null);
  const fileAudioRef = useRef<HTMLInputElement>(null);
  const convIdRef = useRef<string>('');
  const typingChannelRef = useRef<any>(null);
  const typingIdleTimerRef = useRef<number | null>(null);
  const typingActiveRef = useRef(false);
  const [staffTypingNames, setStaffTypingNames] = useState<string[]>([]);

  const jid = conv?.chat_jid || '';

  /* تبديل المحادثة: استعادة المسودة وتصفير الحالات العابرة */
  useEffect(() => {
    if (!conv) return;
    convIdRef.current = conv.id;
    setComposerText(data.getDraft(conv.chat_jid));
    setReplyingTo(null);
    setMsgSelectionMode(false);
    setSelectedMsgIds(new Set());
    setRequestSheetOpen(false);
    setRequestSent(false);
    setGateSentType('');
    stickBottomRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv?.chat_jid]);

  /* الردود الجاهزة — نفس نقطة سطح المكتب */
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/canned-responses', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        setCannedList(json.data || []);
      } catch { /* صامت */ }
    })();
  }, []);

  const expandCannedBody = useCallback((body: string) => {
    return body
      .replace(/\{name\}/g, (conv?.title || '').replace(/^مجموعة.*/, 'الجميع') || 'عميلنا العزيز')
      .replace(/\{staff\}/g, user?.full_name || 'فريق الدعم');
  }, [conv?.title, user?.full_name]);

  /* حضور كتابة الفريق (Presence لكل محادثة — نفس قناة سطح المكتب) */
  useEffect(() => {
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
  }, [jid, user?.id]);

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

  /* تثبيت الرسائل: ترطيب من القاعدة عند فتح المحادثة (نفس سطح المكتب) */
  useEffect(() => {
    if (!conv?.chat_jid) return;
    const convId = conv.id;
    if (pinnedMap[convId]) return;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/conversations?chat_jid=${encodeURIComponent(conv.chat_jid)}&instance=${encodeURIComponent(conv.line_id || 'Master')}`,
          { cache: 'no-store' }
        );
        if (!res.ok || !alive) return;
        const json = await res.json();
        const pins: any[] = json.pinned || [];
        if (!alive || pins.length === 0) return;
        const hydrated: ChatMessage[] = pins.map((p) => {
          const live = messages.find((m) => m.id === p.id);
          return live
            ? { ...live, is_pinned: true, pinned_duration: p.duration }
            : ({
                id: p.id,
                conversation_id: convId,
                chat_jid: conv.chat_jid,
                direction: 'in',
                body: p.body || 'رسالة مثبتة',
                sender_name: p.sender || '',
                media_type: 'text',
                status: 'delivered',
                line_id: conv.line_id || 'Master',
                created_at: p.pinned_at ? new Date(p.pinned_at).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }) : '',
                ts: p.pinned_at ? new Date(p.pinned_at).getTime() : undefined,
                is_pinned: true,
                pinned_duration: p.duration,
              } as unknown as ChatMessage);
        });
        if (alive && hydrated.length > 0) {
          setPinnedMap((prev) => (prev[convId] ? prev : { ...prev, [convId]: hydrated }));
        }
      } catch { /* صامت */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv?.chat_jid]);

  const persistPins = useCallback(async (patch: { pin?: any; unpin_message_id?: string }) => {
    if (!conv) return;
    try {
      await fetch('/api/conversations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_jid: conv.chat_jid, instance: conv.line_id || 'Master', ...patch }),
      });
    } catch (err) {
      console.warn('[persistPins] non-critical:', err);
    }
  }, [conv]);

  const handlePinMessage = useCallback((msg: ChatMessage, duration: '24h' | '7d' | '30d') => {
    if (!conv) return;
    const convId = conv.id;
    setPinnedMap((prev) => {
      const current = prev[convId] || [];
      const filtered = current.filter((m) => m.id !== msg.id);
      if (filtered.length >= 5) {
        toast({ title: 'يمكنك تثبيت ما يصل إلى 5 رسائل كحد أقصى في كل محادثة', kind: 'error' });
        return prev;
      }
      return { ...prev, [convId]: [{ ...msg, is_pinned: true, pinned_duration: duration }, ...filtered] };
    });
    setPinMsg(null);
    persistPins({
      pin: { message_id: msg.id, body: msg.body || `[${msg.media_type || 'وسائط'}]`, sender: msg.sender_name || null, duration },
    });
  }, [conv, persistPins]);

  const handleUnpinMessage = useCallback((msgId: string) => {
    if (!conv) return;
    const convId = conv.id;
    setPinnedMap((prev) => ({ ...prev, [convId]: (prev[convId] || []).filter((m) => m.id !== msgId) }));
    persistPins({ unpin_message_id: msgId });
  }, [conv, persistPins]);

  /* تحويل رسالة — نفس مسار سطح المكتب (خط الرسالة أولاً ثم تدرّج) */
  const handleForwardMessage = useCallback(async (msg: ChatMessage, targetConv: ConversationItem) => {
    if (!conv) return;
    try {
      const targetJid = targetConv.chat_jid;
      if (msg.msg_key_id) {
        const primary = msg.line_id || conv.line_id || 'Master';
        const candidates: string[] = [primary];
        const extras = [
          ...(conv.available_lines || []),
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
                  remoteJid: msg.chat_jid,
                  fromMe: msg.key_from_me ?? msg.direction === 'out',
                  id: msg.msg_key_id,
                  participant: msg.key_participant || undefined,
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
        if (!succeeded) throw new Error(lastErr || 'فشل التحويل على كل الخطوط المتاحة');
      } else {
        const fbRes = await fetch(`/api/evolution/instances/${encodeURIComponent(targetConv.line_id || 'Master')}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ to: targetJid, text: msg.body }),
        });
        if (!fbRes.ok) {
          const d = await fbRes.json().catch(() => ({}));
          throw new Error(d.error || AR.chat.forwardFailed);
        }
        notify({ title: AR.chat.forwardAsTextNote, kind: 'info', durationMs: 7000 });
      }
      setForwardMsg(null);
    } catch (err: any) {
      toast({ title: `فشل التحويل: ${err.message}`, kind: 'error' });
    }
  }, [conv, allowedSendInstances, getLineDisplayTitle]);

  /* التمرير للأسفل عند الفتح وعند رسائل جديدة أثناء الالتصاق */
  const msgCount = messages.length;
  const lastMsgId = messages[msgCount - 1]?.id;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (stickBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [msgCount, lastMsgId, conv?.chat_jid]);

  const toggleMsgSelection = useCallback((id: string) => {
    setSelectedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    setMsgSelectionMode(true);
  }, []);

  const favoriteMsgIds = useMemo(
    () => new Set(data.favoritesList.filter((f) => f.category === 'message').map((f) => f.id)),
    [data.favoritesList]
  );

  const bubbleActions: MessageBubbleActions = useMemo(
    () => ({
      setReplyingToMessage: (m) => setReplyingTo(m),
      setForwardModalMsg: (m) => setForwardMsg(m),
      setPinModalMsg: (m) => setPinMsg(m),
      setSenderMenu: (v) => setSenderMenu(v),
      setLightboxMedia: (v) => {
        if (v?.src) setLightbox({ type: v.type === 'video' ? 'video' : 'image', src: v.src });
      },
      handleToggleFavorite: (...args: any[]) => (data.handleToggleFavorite as any)(...args),
      toggleMsgSelection,
      handleVotePoll: (msgId, optionId) => data.handleVotePoll(msgId, optionId),
      handleRetryMessage: (m) => {
        data.setMessages((prev) => prev.filter((x) => x.id !== m.id));
        if (m.media_type === 'text' && m.body) {
          setComposerText(m.body);
          toast({ title: AR.chat.retryRestored, kind: 'info' });
        } else {
          toast({ title: AR.chat.retryMediaRemoved, kind: 'info' });
        }
      },
      onReact: (m, emoji) => void data.handleReactToMessage(m, emoji),
      onDeleteForMe: (m) => void data.handleDeleteForMe(m),
      onDeleteForEveryone: (m) => void data.handleDeleteForEveryone(m),
      onLongPressMessage: (m) => setMsgSheetMsg(m),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.handleToggleFavorite, data.handleVotePoll, toggleMsgSelection]
  );

  if (!conv) return null;

  const proxySrc = `/api/avatars/${encodeURIComponent(conv.chat_jid)}?instance=${encodeURIComponent(conv.line_id || 'Master')}`;
  const avatarSrc = conv.avatar_url || proxySrc;
  const groups = MESSAGE_GROUPING_ENABLED ? groupMessages(messages, selectedMsgIds) : [];
  /* W-02: سطر الترويسة للمجموعات بصيغة التصميم «مجموعة · أسماء أول
     ثلاثة مرسلين واردين» — تُشتق من الرسائل المحمّلة نفسها (بيانات
     حقيقية)؛ عند غيابها يبقى اسم الخط كما كان */
  const groupMemberNames = useMemo(() => {
    if (!conv?.is_group) return '';
    const seen = new Set<string>();
    const names: string[] = [];
    for (const m of messages) {
      const n = (m.sender_name || '').trim();
      if (m.direction === 'in' && n && !seen.has(n)) {
        seen.add(n);
        names.push(n);
        if (names.length === 3) break;
      }
    }
    return names.join('، ');
  }, [conv?.is_group, messages]);
  /* W-02: بدء مكالمة فورية (نفس تدفق MobileMeetings الفوري):
     إنشاء اجتماع فوري ثم رمز الدخول ثم فتح الغرفة ملء الشاشة.
     صلاحية meetings.create تُفرض خادميًا — الخطأ يظهر كما هو. */
  const startCall = async () => {
    if (callBusy || callRoom) return;
    setCallBusy(true);
    try {
      const now = Date.now();
      const createRes = await apiFetch('/api/meetings', {
        method: 'POST',
        body: JSON.stringify({
          title: conv.title,
          starts_at: new Date(now).toISOString(),
          ends_at: new Date(now + 60 * 60000).toISOString(),
          invitee_ids: [],
          instant: true,
        }),
      });
      const createJson: any = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createJson?.meeting?.id) {
        throw new Error(createJson?.error || 'تعذّر بدء المكالمة');
      }
      const tokenRes = await apiFetch(`/api/meetings/${createJson.meeting.id}/token`, {
        method: 'POST',
        body: '{}',
      });
      const tokenJson: any = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenJson?.token || !tokenJson?.url) {
        throw new Error(tokenJson?.error || 'تعذّر تجهيز المكالمة');
      }
      setCallRoom({ meeting: createJson.meeting, token: tokenJson.token, url: tokenJson.url });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر بدء المكالمة', kind: 'error' });
    } finally {
      setCallBusy(false);
    }
  };
  const pinnedHere = pinnedMap[conv.id] || [];
  const canSend = contentAccess === 'full';
  /* LOCK-DB: بوابة القفل من حالة الخادم — مقفلة بقفلي وبلا منحة فكّ سارية */
  const lockEntry = data.locksByJid[conv.chat_jid];
  const isChatLocked = !!lockEntry;
  const isUnlockedNow = !!lockEntry?.unlocked;
  const withheld = isChatLocked && !isUnlockedNow;
  const hasLockIdentity = data.lockIdentity.pin_set || data.lockIdentity.credentials.length > 0;
  const openPinSheet = (mode: 'setup' | 'unlock') => {
    setPinValue('');
    setPinConfirm('');
    setPinError('');
    setPinSheetPurpose('lock');
    setPinSheetMode(mode);
  };
  const openPinSetupForUnlock = () => {
    setPinValue('');
    setPinConfirm('');
    setPinError('');
    setPinSheetPurpose('unlock');
    setPinSheetMode('setup');
  };
  /* P12: فتح قسري بصلاحية المدير الأعلى — تأكيد موحّد عبر ask() ثم
     مسار خادمي يرفض أي دور آخر أصلاً (403)؛ يزيل القفل نهائياً */
  const handleAdminForceUnlock = async () => {
    if (!conv || !data.isSuperAdmin) return;
    const res = await ask({
      title: 'فتح القفل — مدير أعلى',
      body: 'سيُفتح قفل هذه المحادثة نهائياً بصلاحيتك كمدير أعلى، دون رمز صاحب القفل. يُسجَّل هذا الإجراء في سجل التدقيق باسمك وباسم من قفلها.',
      confirmLabel: 'فتح القفل نهائياً',
      danger: true,
    });
    if (!res?.confirmed) return;
    try {
      await data.forceUnlockConversation(conv);
      notify({ title: 'فُتح قفل المحادثة نهائياً — صلاحية المدير الأعلى', kind: 'success' });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر فتح قفل المحادثة', kind: 'error' });
    }
  };
  /* W-04.8: تطابقات البحث داخل المحادثة */
  const searchMatches = useMemo(
    () => (searchOpen && searchText.trim() ? findMatchesInMessages(messages, searchText) : []),
    [searchOpen, searchText, messages]
  );
  const scrollToMessage = useCallback((messageId: string) => {
    const container = scrollRef.current;
    const el = document.getElementById(`mmsg-${messageId}`);
    if (!container || !el) return;
    const r = el.getBoundingClientRect();
    const cr = container.getBoundingClientRect();
    container.scrollTop += r.top - cr.top - 90;
    setSearchTargetId(messageId);
  }, []);
  const typingLabel = customerTyping
    ? AR.mobile.chat.typing
    : staffTypingNames.length > 0
      ? `${staffTypingNames.join('، ')} يكتب الآن…`
      : null;

  const onComposerChange = (text: string) => {
    setComposerText(text);
    data.scheduleDraftSave(conv.chat_jid, text);
    if (text.trim()) announceTyping();
  };

  const handleSent = () => {
    setComposerText('');
    setReplyingTo(null);
    stickBottomRef.current = true;
  };

  const onSendPress = async () => {
    const text = composerText.trim();
    if (!text || data.isSending) return;
    const result = await data.requestSendMessage(text, replyingTo, handleSent);
    if (result === 'quiet') setQuietPendingText(text);
  };

  const onFilePicked = async (file: File | null) => {
    if (!file) return;
    setAttachOpen(false);
    const ok = await data.sendMediaFile(file, composerText.trim());
    if (ok) setComposerText('');
  };

  const submitGateRequest = async (type: 'assignment' | 'read') => {
    setGateSentType(type + '-sending');
    const res = await data.submitAccessRequest(type === 'assignment' ? 'reassign' : 'read');
    if (res.ok) {
      setGateSentType(type + '-sent');
      toast({ title: 'أُرسل الطلب للمشرف — سيُصعَّد للمدير بعد 10 دقائق بلا رد', kind: 'success' });
    } else {
      setGateSentType('');
      toast({ title: res.error || 'تعذر إرسال الطلب، يرجى المحاولة لاحقاً', kind: 'error' });
    }
  };

  const submitSheetRequest = async () => {
    if (requestType === 'transfer' && !requestTargetId) {
      setRequestError('اختر الزميل المستهدف لنقل الإسناد إليه أولاً');
      return;
    }
    setRequestSending(true);
    setRequestError(null);
    const res = await data.submitAccessRequest(requestType, { targetStaffId: requestTargetId || undefined });
    setRequestSending(false);
    if (res.ok) {
      setRequestSent(true);
    } else {
      setRequestError(res.error || 'تعذّر إرسال الطلب');
    }
  };

  const renderGate = () => {
    if (contentAccess === 'unassigned_locked') {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-[var(--ok)]/30 bg-[var(--ok)]/10 text-[var(--ok)]">
            <UserPlus className="h-8 w-8" aria-hidden="true" />
          </div>
          <div className="max-w-sm space-y-1">
            <h3 className="text-base font-bold text-[var(--text-main)]">محادثة جديدة غير مسندة</h3>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              هذه المحادثة متاحة ولم تُسنَد لأحد بعد. يمكنك اقتناصها وإسنادها لنفسك، أو طلب إذن قراءة فقط من المشرف.
            </p>
          </div>
          <div className="flex flex-col items-center gap-2">
            {gateSentType === 'assignment-sent' ? (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--ok)]/30 bg-[var(--ok)]/10 px-4 py-2.5 text-xs font-bold text-[var(--ok)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                تم إرسال طلب الاقتناص — بانتظار موافقة المشرف
              </div>
            ) : (
              <button
                type="button"
                disabled={gateSentType === 'assignment-sending'}
                onClick={() => void submitGateRequest('assignment')}
                className="flex min-h-[48px] items-center gap-2 rounded-xl bg-[var(--ok)] px-5 text-sm font-bold text-white disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                اقتناص المحادثة وإسنادها لي
              </button>
            )}
            {gateSentType === 'read-sent' ? (
              <div className="flex items-center gap-2 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 px-4 py-2 text-xs text-[var(--accent)]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                تم إرسال طلب إذن القراءة
              </div>
            ) : (
              <button
                type="button"
                disabled={gateSentType === 'read-sending'}
                onClick={() => void submitGateRequest('read')}
                className="flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] px-4 text-xs font-medium text-[var(--text-main)] disabled:opacity-60"
              >
                طلب إذن قراءة فقط
              </button>
            )}
          </div>
        </div>
      );
    }
    // shell: مسندة لزميل آخر — محجوبة حتى منح
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-[var(--warn)]/30 bg-[var(--warn)]/10 text-[var(--warn)]">
          <ShieldAlert className="h-8 w-8" aria-hidden="true" />
        </div>
        <div className="max-w-sm space-y-1">
          <h3 className="text-base font-bold text-[var(--text-main)]">{AR.mobile.chat.shellTitle}</h3>
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">{AR.mobile.chat.shellBody}</p>
          {conv.assigned_staff_name && (
            <p className="text-xs text-[var(--text-muted)]">المسند إليه: {conv.assigned_staff_name}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => { setRequestSent(false); setRequestError(null); setRequestSheetOpen(true); }}
          className="flex min-h-[48px] items-center rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-white"
        >
          طلب الوصول أو المشاركة
        </button>
      </div>
    );
  };

  return (
    <div className="mobile-conv flex h-full flex-col bg-[var(--bg-main)]" dir="rtl">
      {/* الترويسة — W-02 بصيغة التصميم المعتمد: 61px إجمالًا، صورة
          دائرية 40px، اسم 15px عريض، سطر ثانٍ 11px، والنقر على
          الهوية يفتح ورقة التفاصيل (سلوك التصميم: chatIdBtn →
          detailsSheet). بطاقة جهة الاتصال تبقى مركّبة لمداخلها
          الأخرى؛ مدخلها من الترويسة صار ورقة التفاصيل بقرار
          المطابقة، وتفاصيلها الكاملة داخل الورقة نفسها. */}
      <div className="flex h-[61px] shrink-0 items-center gap-[8px] border-b border-[var(--chat-line,var(--border-subtle))] bg-[var(--card-bg)] px-[10px]">
        <button
          type="button"
          onClick={onBack}
          aria-label={AR.mobile.chat.back}
          className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-[var(--text-main)]"
        >
          <ChevronRight className="h-[22px] w-[22px]" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setDetailsOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-2.5 py-[2px] text-right"
          aria-label={AR.mobile.chat.details}
        >
          <Avatar
            name={conv.title}
            seed={conv.chat_jid}
            size={40}
            shape="circle"
            src={avatarSrc}
            fallbackSrc={conv.avatar_url ? proxySrc : undefined}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold leading-tight text-[var(--text-main)]">
              {conv.title}
            </span>
            <span className="block truncate text-[11px] leading-tight text-[var(--text-muted)]">
              {typingLabel ||
                (conv.is_group
                  ? groupMemberNames
                    ? `مجموعة · ${groupMemberNames}`
                    : getLineDisplayTitle(conv.line_id)
                  : `${conv.phone_or_jid} · ${getLineDisplayTitle(conv.line_id)}`)}
            </span>
          </span>
        </button>
        {!withheld && contentAccess !== 'shell' && contentAccess !== 'unassigned_locked' && (
          <button
            type="button"
            onClick={() => { setSearchText(''); setSearchTargetId(null); setSearchOpen(true); }}
            aria-label="بحث داخل المحادثة"
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-[var(--text-main)]"
          >
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        {/* W-02: ترويسة التصميم فيها بحث + مكالمة صوتية + مكالمة
            مرئية فقط. زرا القفل/التفاصيل خرجا من الترويسة: القفل
            وإعادة القفل يعيشان في ورقة التفاصيل (قسم التحكم الكامل
            في ConversationInfoPanel) وحالة الحجب نفسها لم تتغيّر،
            وزر التفاصيل صار النقر على الهوية نفسها كما في التصميم. */}
        {!withheld && contentAccess !== 'shell' && contentAccess !== 'unassigned_locked' && (
          <>
            <button
              type="button"
              onClick={() => void startCall()}
              disabled={callBusy}
              aria-label="مكالمة صوتية"
              className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-[var(--text-main)] disabled:opacity-40"
            >
              <Phone className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void startCall()}
              disabled={callBusy}
              aria-label="مكالمة مرئية"
              className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-[var(--text-main)] disabled:opacity-40"
            >
              <VideoIcon className="h-[21px] w-[21px]" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {/* شارة وضع التعلم/القراءة فقط */}
      {(contentAccess === 'learning' || contentAccess === 'readonly') && (
        <div className="flex shrink-0 items-center justify-center gap-2 border-b border-[var(--warn)]/30 bg-[var(--warn)]/10 px-3 py-1.5 text-[12px] font-semibold text-[var(--warn)]">
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          {contentAccess === 'learning' ? AR.mobile.chat.learningBadge : AR.mobile.chat.readonlyBadge}
        </div>
      )}

      {/* شريط الرسائل المثبتة */}
      {canSend && !withheld && pinnedHere.length > 0 && (
        <button
          type="button"
          onClick={() => setPinsBarOpen(true)}
          className="flex shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-2 text-right"
        >
          <Pin className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--text-main)]">
            {pinnedHere[0].body || 'رسالة مثبتة'}
          </span>
          <span className="shrink-0 text-[11px] tabular-nums text-[var(--text-muted)]">
            {pinnedHere.length} مثبتة
          </span>
        </button>
      )}

      {/* منطقة الرسائل / البوابات — ملاحظة: [&_.msg-actions]:!hidden
          يعطّل داخل محادثة الجوال فقط قاعدة globals (hover:none) التي
          تُظهر شريط إجراءات الرسالة دائماً؛ تصميم الجوال المعتمد يضع
          الإجراءات في قائمة الضغط المطوّل داخل MessageBubble نفسه
          (W-04.7) والفقاعات نظيفة كما في المعاينة. سطح المكتب لا يتأثر. */}
      {withheld ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-[var(--bad)]/30 bg-[var(--bad)]/10 text-[var(--bad)]">
            <Lock className="h-8 w-8" aria-hidden="true" />
          </div>
          <div className="max-w-xs space-y-1">
            <p className="text-[15px] font-bold text-[var(--text-main)]">هذه المحادثة مقفلة بقفلك الشخصي</p>
            <p className="text-[13px] leading-relaxed text-[var(--text-muted)]">
              محتوى هذه المحادثة محجوب على الخادم نفسه ولا يصلك حتى تفكّ القفل برمزك أو ببصمتك. الفكّ يفتح المحادثة 30 دقيقة ثم تُقفل تلقائياً.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openPinSheet('unlock')}
            className="flex min-h-[48px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)]"
          >
            <Unlock className="h-4 w-4" aria-hidden="true" />
            فكّ القفل
          </button>
          {data.isSuperAdmin && (
            <>
              <button
                type="button"
                onClick={() => { void handleAdminForceUnlock(); }}
                className="flex min-h-[48px] items-center gap-2 rounded-xl border border-[var(--bad)]/40 bg-[var(--bad)]/10 px-5 text-sm font-bold text-[var(--bad)]"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                فتح القفل — مدير أعلى
              </button>
              <p className="max-w-xs text-[11px] leading-relaxed text-[var(--text-muted)]">
                بصفتك مديراً أعلى يمكنك فتح القفل نهائياً دون الرمز — يُسجَّل الإجراء في سجل التدقيق.
              </p>
            </>
          )}
        </div>
      ) : contentAccess === 'shell' || contentAccess === 'unassigned_locked' ? (
        <div className="min-h-0 flex-1">{renderGate()}</div>
      ) : (
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
          }}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[12px] pb-[8px] pt-[12px] [--bubble-max:min(560px,78%)] [&_.msg-actions]:!hidden"
          id="mobile-chat-messages"
        >
          {loadingMessages && messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-muted)]">
              جارٍ تحميل الرسائل…
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-muted)]">
              {AR.mobile.chat.noMessages}
            </div>
          ) : (
            <div className="flex flex-col">
              {groups.map((group, gi) => {
                const firstMsg = group.messages[0];
                const prevGroup = gi > 0 ? groups[gi - 1] : null;
                const prevLast = prevGroup ? prevGroup.messages[prevGroup.messages.length - 1] : null;
                const label = dayLabel(firstMsg?.ts);
                const prevLabel = prevLast ? dayLabel(prevLast.ts) : null;
                const showDay = label && label !== prevLabel;
                return (
                  <React.Fragment key={group.id}>
                    {showDay && (
                      <div className={`flex justify-center ${gi === 0 ? 'mb-[10px] mt-[2px]' : 'mb-[10px] mt-[12px]'}`}>
                        <span className="rounded-full bg-[var(--chat-sep-bg,var(--card-elevated))] px-[12px] py-[4px] text-[11px] font-semibold text-[var(--text-muted)]">
                          {label}
                        </span>
                      </div>
                    )}
                    <div className={gi > 0 && !showDay ? 'mt-[10px]' : ''}>
                      {group.messages.map((msg, mi) => (
                        <SwipeToReply
                          key={msg.id}
                          id={`mmsg-${msg.id}`}
                          className={mi > 0 ? 'mt-[2px]' : ''}
                          disabled={msgSelectionMode}
                          onSwipeReply={() => setReplyingTo(msg)}
                        >
                          <MessageBubble
                            msg={msg}
                            highlightRanges={
                              searchTargetId === msg.id && searchText.trim()
                                ? findMatchesInText(msg.body || '', searchText)
                                : undefined
                            }
                            convTitle={conv.title}
                            convLineId={conv.line_id}
                            convIsGroup={!!conv.is_group}
                            fallbackInstance={conv.line_id || 'Master'}
                            isFavorite={favoriteMsgIds.has(msg.id)}
                            selectionMode={msgSelectionMode}
                            isSelected={selectedMsgIds.has(msg.id)}
                            actions={bubbleActions}
                            reactionPickerRequest={reactionRequest}
                            groupPosition={
                              group.messages.length === 1
                                ? 'single'
                                : mi === 0
                                  ? 'first'
                                  : mi === group.messages.length - 1
                                    ? 'last'
                                    : 'middle'
                            }
                            isGroupFirst={!!conv.is_group && mi === 0}
                            mobileDesign={{
                              metaAlways: true,
                              senderNameColor: senderNameColor(msg.key_participant || msg.sender_name),
                              senderAvatarSrc:
                                msg.sender_avatar_url ||
                                (msg.key_participant
                                  ? `/api/avatars/${encodeURIComponent(msg.key_participant)}?instance=${encodeURIComponent(msg.line_id || conv.line_id || '')}`
                                  : undefined),
                              showSenderAvatar:
                                !!conv.is_group && msg.direction === 'in' && mi === group.messages.length - 1,
                              reserveAvatarSpace:
                                !!conv.is_group && msg.direction === 'in' && mi < group.messages.length - 1,
                            }}
                          />
                        </SwipeToReply>
                      ))}
                    </div>
                  </React.Fragment>
                );
              })}
              {customerTyping && (
                <div className="mt-2 text-[12px] text-[var(--text-muted)]">{AR.mobile.chat.typing}</div>
              )}
            </div>
          )}
        </div>
      )}

      {/* شريط تحديد الرسائل */}
      {msgSelectionMode && (
        <div className="flex shrink-0 items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--card-elevated)] px-3 py-2">
          <span className="flex-1 text-[13px] font-semibold text-[var(--text-main)]">
            {selectedMsgIds.size} رسالة محددة
          </span>
          <button
            type="button"
            disabled={selectedMsgIds.size === 0}
            onClick={() => {
              const first = messages.find((m) => selectedMsgIds.has(m.id));
              if (first) setForwardMsg(first);
            }}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 text-[13px] font-medium text-[var(--text-main)] disabled:opacity-40"
          >
            <Forward className="h-4 w-4" aria-hidden="true" />
            تحويل
          </button>
          <button
            type="button"
            disabled={selectedMsgIds.size === 0}
            onClick={() => {
              messages
                .filter((m) => selectedMsgIds.has(m.id))
                .forEach((m) => void data.handleDeleteForMe(m));
              setSelectedMsgIds(new Set());
              setMsgSelectionMode(false);
            }}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 text-[13px] font-medium text-[var(--bad)] disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            حذف عندي
          </button>
          <button
            type="button"
            onClick={() => { setSelectedMsgIds(new Set()); setMsgSelectionMode(false); }}
            className="flex min-h-[44px] items-center rounded-xl px-2 text-[13px] font-medium text-[var(--text-muted)]"
          >
            إلغاء
          </button>
        </div>
      )}

      {/* شريط قاطع الدائرة فوق المؤلّف */}
      {canSend && !withheld && data.isBreakerTripped && (
        <div className="flex shrink-0 items-center gap-2 border-t border-[var(--bad)]/40 bg-[var(--bad)]/10 px-3 py-2">
          <Ban className="h-5 w-5 shrink-0 text-[var(--bad)]" aria-hidden="true" />
          <span className="flex-1 text-[12.5px] font-medium leading-snug text-[var(--bad)]">
            {AR.mobile.chat.breakerTitle}
          </span>
          <button
            type="button"
            onClick={data.resetBreaker}
            className="flex min-h-[40px] shrink-0 items-center rounded-lg border border-[var(--bad)]/50 px-3 text-[12.5px] font-bold text-[var(--bad)]"
          >
            {AR.mobile.chat.breakerReset}
          </button>
        </div>
      )}

      {/* المؤلّف — ملتصق بالأسفل بلا فجوة */}
      {canSend && !withheld && (
        <div
          className="shrink-0 border-t border-[var(--chat-line,var(--border-subtle))] bg-[var(--card-bg)]"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {replyingTo && (
            <div className="mx-3 mt-2 flex items-start gap-2 rounded-xl border-s-2 border-[var(--accent)] bg-[var(--card-surface)] px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] font-bold text-[var(--accent)]">
                  {AR.mobile.chat.reply} · {replyingTo.direction === 'in' ? (replyingTo.sender_name || conv.title) : 'أنت'}
                </div>
                <div className="truncate text-[12.5px] text-[var(--text-muted)]">{replyingTo.body}</div>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                aria-label={AR.mobile.chat.cancelReply}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="flex items-end gap-[6px] px-[10px] pb-[10px] pt-[8px]">
            {/* منتقي خط الإرسال — حبة التصميم داخل صف المؤلّف نفسه
                (42px، حدّ كامل، اسم الخط + شيفرون) */}
            <button
              type="button"
              onClick={() => setLineSheetOpen(true)}
              className="flex h-[42px] max-w-[108px] shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--chat-field-bg,var(--card-surface))] px-[10px] text-[11.5px] font-bold text-[var(--text-main)]"
              aria-label={AR.mobile.chat.sendLine}
            >
              {/* P10: نقطة صحة خط الإرسال */}
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${lineHealthMeta(data.instances.find((i) => i.name === (effectiveSendInstance || conv.line_id))?.connectionStatus).dotClass}`}
                title={lineHealthMeta(data.instances.find((i) => i.name === (effectiveSendInstance || conv.line_id))?.connectionStatus).label}
              />
              <span className="truncate">{getLineDisplayTitle(effectiveSendInstance || conv.line_id)}</span>
              <ChevronDown className="h-[13px] w-[13px] shrink-0" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setAttachOpen(true)}
              aria-label={AR.mobile.chat.attach}
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-[var(--text-muted)]"
            >
              <Paperclip className="h-[22px] w-[22px]" aria-hidden="true" />
            </button>
            {/* W-02: صف مؤلّف التصميم = خط + مرفق + حقل + إرسال فقط.
                زر الردود الجاهزة انتقل إلى ورقة الإرفاق، وزر الإيموجي
                داخل الحقل حُذف من هذه النافذة (التفاعلات تبقى من
                الضغط المطوّل على الرسالة). */}
            <div className="flex min-h-[44px] flex-1 items-center rounded-[22px] bg-[var(--chat-field-bg,var(--card-surface))] py-[9px] pe-3 ps-3.5">
              <textarea
                value={composerText}
                onChange={(e) => onComposerChange(e.target.value)}
                placeholder={AR.mobile.chat.messagePlaceholder}
                rows={1}
                className="max-h-[120px] min-h-[24px] w-full resize-none bg-transparent text-[13.5px] leading-[1.55] text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]"
                onInput={(e) => {
                  const el = e.currentTarget;
                  el.style.height = 'auto';
                  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => void onSendPress()}
              disabled={!composerText.trim() || data.isSending}
              aria-label={AR.mobile.chat.send}
              style={{ backgroundColor: 'var(--primary)', backgroundImage: 'var(--bubble-user-bg)' }}
              className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-white disabled:opacity-40"
            >
              <Send className="h-5 w-5 -scale-x-100" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* مدخلات ملفات خفية */}
      <input
        ref={fileImageRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => { void onFilePicked(e.target.files?.[0] || null); e.target.value = ''; }}
      />
      <input
        ref={fileDocRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
        className="hidden"
        onChange={(e) => { void onFilePicked(e.target.files?.[0] || null); e.target.value = ''; }}
      />
      <input
        ref={fileAudioRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => { void onFilePicked(e.target.files?.[0] || null); e.target.value = ''; }}
      />

      {/* ورقة المرفقات */}
      {/* W-04.15 / LOCK-DB: ورقة قفل المحادثة — إعداد رمز شخصي أو فكّ
          قفل (رمز/بصمة) أو إزالة القفل نهائياً بإثبات، كسطح المكتب */}
      <MobileSheet
        open={pinSheetMode !== null}
        onClose={() => setPinSheetMode(null)}
        title={pinSheetMode === 'setup' ? 'تعيين رمز قفل شخصي' : 'فك قفل المحادثة'}
        ariaLabel="قفل المحادثة"
      >
        <div className="space-y-3 px-4 pb-5" dir="rtl">
          <p className="text-center text-[12px] leading-relaxed text-[var(--text-muted)]">
            {pinSheetMode === 'setup'
              ? 'رمز واحد لكل محادثاتك المقفلة — يُحفظ مشفّراً على الخادم ويعمل على كل أجهزتك'
              : 'فكّ القفل يفتح المحادثة 30 دقيقة ثم تُقفل تلقائياً'}
          </p>

          {pinSheetMode === 'setup' ? (
            <>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinValue}
                onChange={(e) => { setPinValue(e.target.value.replace(/\D/g, '')); setPinError(''); }}
                placeholder="الرمز الجديد (4–6 أرقام)"
                aria-label="رمز القفل"
                className="min-h-[52px] w-full rounded-xl border border-[var(--accent)]/50 bg-[var(--card-bg)] px-4 text-center font-mono text-lg tracking-[0.5em] text-[var(--text-main)] outline-none"
              />
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinConfirm}
                onChange={(e) => { setPinConfirm(e.target.value.replace(/\D/g, '')); setPinError(''); }}
                placeholder="تأكيد الرمز الجديد"
                aria-label="تأكيد رمز القفل"
                className="min-h-[52px] w-full rounded-xl border border-[var(--accent)]/50 bg-[var(--card-bg)] px-4 text-center font-mono text-lg tracking-[0.5em] text-[var(--text-main)] outline-none"
              />
              {pinError && <p className="text-center text-xs font-medium text-[var(--bad)]">{pinError}</p>}
              <button
                type="button"
                disabled={pinBusy}
                onClick={() => {
                  if (!/^\d{4,6}$/.test(pinValue)) {
                    setPinError('يجب أن يتكوّن الرمز من 4 إلى 6 أرقام');
                    return;
                  }
                  if (pinValue !== pinConfirm) {
                    setPinError('تأكيد الرمز لا يطابق الرمز الجديد');
                    return;
                  }
                  setPinBusy(true);
                  void data.setLockPin(pinValue)
                    .then(() =>
                      pinSheetPurpose === 'unlock'
                        ? data.unlockConversationWithPin(conv, pinValue)
                        : data.lockConversation(conv)
                    )
                    .then(() => {
                      setPinSheetMode(null);
                      notify({
                        title: pinSheetPurpose === 'unlock' ? 'تم فكّ قفل المحادثة — مفتوحة 30 دقيقة' : 'تم قفل المحادثة',
                        kind: 'success',
                      });
                    })
                    .catch((e: any) => setPinError(e?.message || 'تعذّر تعيين رمز القفل'))
                    .finally(() => setPinBusy(false));
                }}
                className="min-h-[52px] w-full rounded-xl bg-[var(--accent)] text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-40"
              >
                {pinSheetPurpose === 'unlock' ? 'تعيين الرمز وفكّ القفل' : 'تعيين الرمز وقفل المحادثة'}
              </button>
            </>
          ) : (
            <>
              {data.lockIdentity.pin_set ? (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinValue}
                  onChange={(e) => { setPinValue(e.target.value.replace(/\D/g, '')); setPinError(''); }}
                  placeholder="أدخل رمز قفلك الشخصي..."
                  aria-label="رمز القفل"
                  className="min-h-[52px] w-full rounded-xl border border-[var(--accent)]/50 bg-[var(--card-bg)] px-4 text-center font-mono text-lg tracking-[0.5em] text-[var(--text-main)] outline-none"
                />
              ) : data.lockIdentity.credentials.length === 0 ? (
                <div className="space-y-2">
                  <p className="text-center text-xs leading-relaxed text-[var(--text-muted)]">
                    هذه المحادثة مقفلة لكن حسابك بلا رمز قفل ولا بصمة مسجّلة — عيّن رمزاً الآن وسيُفكّ قفلها به فوراً.
                  </p>
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={openPinSetupForUnlock}
                    className="min-h-[52px] w-full rounded-xl bg-[var(--accent)] text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-40"
                  >
                    تعيين رمز قفل الآن وفكّ القفل
                  </button>
                </div>
              ) : (
                <p className="text-center text-xs leading-relaxed text-[var(--text-muted)]">
                  لا رمز قفل معيّناً لحسابك — فكّ ببصمتك أدناه.
                </p>
              )}
              {pinError && <p className="text-center text-xs font-medium text-[var(--bad)]">{pinError}</p>}
              {data.lockIdentity.pin_set && (
                <button
                  type="button"
                  disabled={pinBusy}
                  onClick={() => {
                    if (pinValue.length < 4) {
                      setPinError('يجب أن يتكون الرمز من 4 أرقام على الأقل');
                      return;
                    }
                    setPinBusy(true);
                    void data.unlockConversationWithPin(conv, pinValue)
                      .then(() => {
                        setPinSheetMode(null);
                        notify({ title: 'تم فكّ قفل المحادثة — مفتوحة 30 دقيقة', kind: 'success' });
                      })
                      .catch((e: any) => setPinError(e?.message || 'تعذّر فكّ القفل'))
                      .finally(() => setPinBusy(false));
                  }}
                  className="min-h-[52px] w-full rounded-xl bg-[var(--accent)] text-[15px] font-bold text-[var(--on-accent)] disabled:opacity-40"
                >
                  فك القفل بالرمز
                </button>
              )}
              {data.lockIdentity.credentials.length > 0 && (
                <button
                  type="button"
                  disabled={pinBusy}
                  onClick={() => {
                    setPinBusy(true);
                    void data.unlockConversationWithFingerprint(conv)
                      .then(() => {
                        setPinSheetMode(null);
                        notify({ title: 'تم فكّ قفل المحادثة — مفتوحة 30 دقيقة', kind: 'success' });
                      })
                      .catch((e: any) => setPinError(e?.message || 'تعذّر فكّ القفل بالبصمة'))
                      .finally(() => setPinBusy(false));
                  }}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] text-[15px] font-bold text-[var(--text-main)] disabled:opacity-40"
                >
                  <Fingerprint className="h-5 w-5" aria-hidden="true" />
                  فك القفل بالبصمة
                </button>
              )}
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {data.lockIdentity.pin_set && (
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => {
                      if (pinValue.length < 4) {
                        setPinError('أدخل رمزك أولاً لإزالة القفل نهائياً');
                        return;
                      }
                      setPinBusy(true);
                      void data.removeLock(conv, { pin: pinValue })
                        .then(() => {
                          setPinSheetMode(null);
                          notify({ title: 'أُزيل قفل المحادثة نهائياً', kind: 'success' });
                        })
                        .catch((e: any) => setPinError(e?.message || 'تعذّرت إزالة القفل'))
                        .finally(() => setPinBusy(false));
                    }}
                    className="min-h-[44px] px-3 text-[12px] font-semibold text-[var(--bad)] disabled:opacity-40"
                  >
                    إزالة القفل نهائياً (بالرمز المدخل)
                  </button>
                )}
                {data.lockIdentity.credentials.length > 0 && (
                  <button
                    type="button"
                    disabled={pinBusy}
                    onClick={() => {
                      setPinBusy(true);
                      void lockApi.stepUpWithFingerprint()
                        .then((token) => data.removeLock(conv, { stepup_token: token }))
                        .then(() => {
                          setPinSheetMode(null);
                          notify({ title: 'أُزيل قفل المحادثة نهائياً', kind: 'success' });
                        })
                        .catch((e: any) => setPinError(e?.message || 'تعذّرت إزالة القفل'))
                        .finally(() => setPinBusy(false));
                    }}
                    className="min-h-[44px] px-3 text-[12px] font-semibold text-[var(--bad)] disabled:opacity-40"
                  >
                    إزالة القفل نهائياً (بالبصمة)
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </MobileSheet>

      {/* PWA — ورقة إجراءات الرسالة بالضغط المطوّل (بلا نسخ — قاعدة المالك) */}
      <MobileSheet
        open={msgSheetMsg !== null}
        onClose={() => setMsgSheetMsg(null)}
        title="إجراءات الرسالة"
        ariaLabel="إجراءات الرسالة"
      >
        {msgSheetMsg && (
          <div className="px-2 pb-5 pt-1" dir="rtl">
            <button
              type="button"
              onClick={() => { setReplyingTo(msgSheetMsg); setMsgSheetMsg(null); }}
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-semibold text-[var(--text-main)]"
            >
              <Reply className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
              رد باقتباس
            </button>
            <button
              type="button"
              onClick={() => { setForwardMsg(msgSheetMsg); setMsgSheetMsg(null); }}
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-semibold text-[var(--text-main)]"
            >
              <Forward className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
              تحويل
            </button>
            <button
              type="button"
              onClick={() => { setPinMsg(msgSheetMsg); setMsgSheetMsg(null); }}
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-semibold text-[var(--text-main)]"
            >
              <Pin className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
              تثبيت الرسالة
            </button>
            <button
              type="button"
              onClick={() => {
                data.handleToggleFavorite(
                  {
                    id: msgSheetMsg.id,
                    title: msgSheetMsg.body || msgSheetMsg.file_name || 'رسالة وسائط',
                    subtitle: `${msgSheetMsg.sender_name} • ${conv.title}`,
                    meta: { chat_jid: msgSheetMsg.chat_jid, instance_name: conv.line_id || 'Master', mediaType: msgSheetMsg.media_type },
                  },
                  msgSheetMsg.media_type === 'image' || msgSheetMsg.media_type === 'video'
                    ? 'media'
                    : msgSheetMsg.media_type === 'document'
                      ? 'file'
                      : 'message',
                );
                setMsgSheetMsg(null);
              }}
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-semibold text-[var(--text-main)]"
            >
              <Star className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
              {favoriteMsgIds.has(msgSheetMsg.id) ? AR.ui.favoriteRemove : AR.ui.favoriteAdd}
            </button>
            {msgSheetMsg.msg_key_id && (
              <button
                type="button"
                onClick={() => {
                  setReactionRequest({ id: msgSheetMsg.id, at: Date.now() });
                  setMsgSheetMsg(null);
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-semibold text-[var(--text-main)]"
              >
                <Smile className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
                {AR.chat.react}
              </button>
            )}
            <button
              type="button"
              onClick={() => { void data.handleDeleteForMe(msgSheetMsg); setMsgSheetMsg(null); }}
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-semibold text-[var(--text-main)]"
            >
              <Trash2 className="h-5 w-5 shrink-0 text-[var(--text-muted)]" />
              {AR.chat.deleteForMe}
            </button>
            {msgSheetMsg.key_from_me && (
              <button
                type="button"
                onClick={() => { void data.handleDeleteForEveryone(msgSheetMsg); setMsgSheetMsg(null); }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-semibold text-[var(--bad)]"
              >
                <Trash2 className="h-5 w-5 shrink-0" />
                {AR.chat.deleteForEveryone}
              </button>
            )}
          </div>
        )}
      </MobileSheet>

      {/* W-04.8: بحث داخل المحادثة — شاشة كاملة فوق المحادثة */}
      {searchOpen && (
        <div className="fixed inset-0 z-40 flex flex-col bg-[var(--bg-main)] lg:hidden" dir="rtl" role="dialog" aria-modal="true" aria-label="بحث داخل المحادثة">
          <div
            className="flex shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--card-bg)] px-2"
            style={{ paddingTop: 'env(safe-area-inset-top)' }}
          >
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label="إغلاق البحث"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-main)]"
            >
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
            <div className="flex min-h-[44px] flex-1 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="ابحث في هذه المحادثة…"
                aria-label="نص البحث"
                autoFocus
                className="min-w-0 flex-1 bg-transparent text-[15px] text-[var(--text-main)] outline-none"
              />
              {searchText && (
                <span className="shrink-0 text-[12px] tabular-nums text-[var(--text-muted)]">
                  {searchMatches.length} نتيجة
                </span>
              )}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
            {!searchText.trim() ? (
              <p className="p-6 text-center text-[13px] text-[var(--text-muted)]">اكتب كلمة للبحث في رسائل هذه المحادثة (يتجاهل التشكيل واختلاف الألف والياء).</p>
            ) : searchMatches.length === 0 ? (
              <p className="p-6 text-center text-[13px] text-[var(--text-muted)]">لا نتائج مطابقة</p>
            ) : (
              <div className="space-y-2">
                {searchMatches.map((m, i) => {
                  const msg = messages.find((x) => x.id === m.messageId);
                  if (!msg) return null;
                  const body = msg.body || '';
                  const snippetStart = Math.max(0, m.match.start - 30);
                  const snippet = `${snippetStart > 0 ? '…' : ''}${body.slice(snippetStart, m.match.end + 30)}…`;
                  return (
                    <button
                      key={`${m.messageId}-${i}`}
                      type="button"
                      onClick={() => { setSearchOpen(false); requestAnimationFrame(() => scrollToMessage(m.messageId)); }}
                      className="block min-h-[56px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 py-2.5 text-right"
                    >
                      <span className="block truncate text-[13.5px] leading-relaxed text-[var(--text-main)]">{snippet}</span>
                      <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">
                        {new Date(msg.ts ?? Date.parse(msg.created_at)).toLocaleString('ar', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                        {msg.direction === 'out' ? ' • أنت' : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <MobileSheet open={attachOpen} onClose={() => setAttachOpen(false)} title={AR.mobile.chat.attach} ariaLabel={AR.mobile.chat.attach}>
        <div className="flex flex-col px-2 pb-4" dir="rtl">
          <SheetRow icon={ImageIcon} label="صورة أو فيديو" onClick={() => { setAttachOpen(false); fileImageRef.current?.click(); }} />
          <SheetRow icon={FileText} label="مستند" onClick={() => { setAttachOpen(false); fileDocRef.current?.click(); }} />
          <SheetRow icon={Music} label="ملف صوتي" onClick={() => { setAttachOpen(false); fileAudioRef.current?.click(); }} />
          {/* W-02: الردود الجاهزة انتقلت من صف المؤلّف إلى هنا */}
          <SheetRow icon={Zap} label="الردود الجاهزة" onClick={() => { setAttachOpen(false); setCannedOpen(true); }} />
        </div>
      </MobileSheet>

      {/* ورقة الردود الجاهزة */}
      <MobileSheet open={cannedOpen} onClose={() => setCannedOpen(false)} title="الردود الجاهزة" variant="tall" ariaLabel="الردود الجاهزة">
        <div className="flex h-full flex-col" dir="rtl">
          <div className="shrink-0 px-3 pb-2">
            <label className="flex h-11 items-center gap-2 rounded-xl bg-[var(--card-surface)] px-3">
              <Search className="h-5 w-5 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                value={cannedSearch}
                onChange={(e) => setCannedSearch(e.target.value)}
                placeholder="بحث في الردود…"
                className="min-w-0 flex-1 bg-transparent text-[14.5px] text-[var(--text-main)] outline-none placeholder:text-[var(--text-muted)]"
              />
            </label>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
            {cannedList
              .filter((c) => !cannedSearch || c.title.includes(cannedSearch) || c.body.includes(cannedSearch))
              .map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onComposerChange(expandCannedBody(c.body));
                    setCannedOpen(false);
                  }}
                  className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-right"
                >
                  <span className="text-[14px] font-semibold text-[var(--text-main)]">{c.title}</span>
                  <span className="line-clamp-2 text-[12.5px] leading-snug text-[var(--text-muted)]">{c.body}</span>
                </button>
              ))}
            {cannedList.length === 0 && (
              <div className="p-6 text-center text-[13px] text-[var(--text-muted)]">لا ردود جاهزة بعد</div>
            )}
          </div>
        </div>
      </MobileSheet>

      {/* ورقة منتقي خط الإرسال + مفتاح التوقيع */}
      <MobileSheet open={lineSheetOpen} onClose={() => setLineSheetOpen(false)} title={AR.mobile.chat.sendLine} ariaLabel={AR.mobile.chat.sendLine}>
        <div className="flex flex-col px-2 pb-4" dir="rtl">
          {allowedSendInstances.map((inst) => {
            const st = sendLineStatus.get(inst.name);
            const allowed = isSuperAdmin || st?.allowed;
            return (
              <button
                key={inst.name}
                type="button"
                onClick={() => {
                  const res = data.chooseSendLine(inst.name);
                  setLineSheetOpen(false);
                  if (res.blocked) setLineBlock(res.blocked);
                }}
                className="flex min-h-[56px] items-center gap-3 rounded-xl px-3 text-right"
                aria-pressed={effectiveSendInstance === inst.name}
              >
                {/* P10: نقطة صحة بجانب اسم الخط في ورقة الاختيار */}
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${lineHealthMeta(data.instances.find((i) => i.name === inst.name)?.connectionStatus).dotClass}`}
                  title={lineHealthMeta(data.instances.find((i) => i.name === inst.name)?.connectionStatus).label}
                />
                <span className="flex-1">
                  <span className="block text-[15px] font-medium text-[var(--text-main)]">
                    {getLineDisplayTitle(inst.name)}
                  </span>
                  <span className={`block text-[12px] ${allowed ? 'text-[var(--text-muted)]' : 'text-[var(--warn)]'}`}>
                    {st?.reason || ''}
                  </span>
                </span>
                {effectiveSendInstance === inst.name && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                )}
              </button>
            );
          })}
          <div className="mx-3 mt-2 flex items-center gap-3 border-t border-[var(--border-subtle)] pt-3">
            <span className="flex-1 text-[14px] font-medium text-[var(--text-main)]">
              {AR.mobile.chat.includeSignature}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={data.includeSignature}
              onClick={() => data.setIncludeSignature(!data.includeSignature)}
              className={`flex h-8 w-[52px] items-center rounded-full p-1 transition-colors ${
                data.includeSignature ? 'justify-start bg-[var(--accent)]' : 'justify-end bg-[var(--card-elevated)]'
              }`}
            >
              <span className="h-6 w-6 rounded-full bg-white shadow" />
            </button>
          </div>
        </div>
      </MobileSheet>

      {/* ورقة حارس خط الإرسال (نفس خيارات نافذة سطح المكتب) */}
      <MobileSheet open={!!lineBlock} onClose={() => setLineBlock(null)} title="تنبيه خط الإرسال" ariaLabel="تنبيه خط الإرسال">
        {lineBlock && (
          <div className="flex flex-col gap-3 px-4 pb-6" dir="rtl">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--warn)]/40 bg-[var(--warn)]/15 text-[var(--warn)]">
                <Ban className="h-6 w-6" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-[15px] font-bold text-[var(--warn)]">
                  {lineBlock.reason.includes('عضو')
                    ? `الرقم «${getLineDisplayTitle(lineBlock.line)}» ليس عضواً في المجموعة`
                    : `الرقم «${getLineDisplayTitle(lineBlock.line)}» يحتاج إذن الإرسال`}
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                  <bdi dir="ltr">{lineBlock.line}</bdi>
                </p>
              </div>
            </div>
            <p className="rounded-xl border border-[var(--warn)]/30 bg-[var(--warn)]/5 p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              {lineBlock.reason.includes('عضو')
                ? `الخط «${getLineDisplayTitle(lineBlock.line)}» غير مشارك في مجموعة «${conv.title}». واتساب لا يسمح بالإرسال إلى مجموعة إلا من رقم عضو فيها. اختر رقماً آخر مشاركاً، أو اطلب إضافة هذا الرقم.`
                : `العميل تواصل عبر «${getLineDisplayTitle(conv.line_id || '')}». الرد من رقم مختلف قد يُربك العميل أو يتسبب في رفضه للرسالة. يلزم إذن صريح من المدير.`}
            </p>
            <button
              type="button"
              onClick={() => {
                const firstAllowed = allowedSendInstances.find((i) => sendLineStatus.get(i.name)?.allowed);
                if (firstAllowed) {
                  data.setSendingLineInstance(firstAllowed.name);
                  toast({ title: `✅ تم اختيار: ${getLineDisplayTitle(firstAllowed.name)}`, kind: 'success' });
                } else {
                  toast({ title: 'لا يوجد خط آخر متاح حالياً', kind: 'error' });
                }
                setLineBlock(null);
              }}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-[13px] font-bold text-white"
            >
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
              {lineBlock.reason.includes('عضو') ? 'اختيار رقم آخر مشارك في المجموعة' : 'العودة لخط الوارد الأصلي (موصى به)'}
            </button>
            {isSuperAdmin ? (
              lineBlock.reason.includes('عضو') ? (
                <button
                  type="button"
                  onClick={() => {
                    router.push(`/module/groups?group=${encodeURIComponent(conv.chat_jid || '')}`);
                    setLineBlock(null);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--ok)] px-4 text-[13px] font-bold text-white"
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                  إضافة الرقم للمجموعة مباشرة (صلاحية مدير أعلى)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    data.grantSelfLine(lineBlock.line);
                    setLineBlock(null);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--ok)] px-4 text-[13px] font-bold text-white"
                >
                  <Zap className="h-4 w-4" aria-hidden="true" />
                  منح إذن الإرسال الآن (صلاحية مدير أعلى)
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={async () => {
                  const ok = await data.submitLineReplyRequest(lineBlock.line);
                  if (ok) setLineBlock(null);
                }}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--ok)] px-4 text-[13px] font-bold text-white"
              >
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                طلب إذن الإرسال من المدير
              </button>
            )}
          </div>
        )}
      </MobileSheet>

      {/* ورقة ساعات الهدوء — نصوص التطبيق الحرفية */}
      <MobileSheet open={quietPendingText !== null} onClose={() => setQuietPendingText(null)} title={AR.mobile.chat.quietTitle} ariaLabel={AR.mobile.chat.quietTitle}>
        <div className="flex flex-col gap-3 px-4 pb-6" dir="rtl">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[var(--warn)]/40 bg-[var(--warn)]/15 text-[var(--warn)]">
              <Moon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-[15px] font-bold text-[var(--warn)]">{AR.mobile.chat.quietTitle}</h3>
              <p className="text-xs text-[var(--text-muted)]">{AR.mobile.chat.quietWhen}</p>
            </div>
          </div>
          <p className="rounded-xl border border-[var(--warn)]/30 bg-[var(--warn)]/5 p-3 text-xs leading-relaxed text-[var(--text-secondary)]">
            {AR.mobile.chat.quietBody}
          </p>
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)] p-3 font-mono text-xs text-[var(--text-main)]">
            &quot;{quietPendingText}&quot;
          </div>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => setQuietPendingText(null)}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-[var(--border-subtle)] px-3 text-[13px] font-medium text-[var(--text-main)]"
            >
              {AR.mobile.chat.quietCancel}
            </button>
            <button
              type="button"
              onClick={async () => {
                const text = quietPendingText || '';
                setQuietPendingText(null);
                await data.executeSendMessage(text, replyingTo, handleSent, { quietOverride: true });
              }}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-[var(--warn)] px-3 text-[13px] font-bold text-white"
            >
              {AR.mobile.chat.quietConfirm}
            </button>
          </div>
        </div>
      </MobileSheet>

      {/* ورقة تحويل رسالة */}
      <MobileSheet open={!!forwardMsg} onClose={() => setForwardMsg(null)} title="تحويل الرسالة إلى…" variant="tall" ariaLabel="تحويل الرسالة">
        <div className="flex flex-col px-2 pb-4" dir="rtl">
          {data.sourceList
            .filter((c) => c.chat_jid !== conv.chat_jid)
            .slice(0, 80)
            .map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => { if (forwardMsg) void handleForwardMessage(forwardMsg, c); }}
                className="flex min-h-[56px] items-center gap-3 rounded-xl px-3 text-right"
              >
                <Avatar name={c.title} seed={c.chat_jid} size={40} src={c.avatar_url || `/api/avatars/${encodeURIComponent(c.chat_jid)}?instance=${encodeURIComponent(c.line_id || 'Master')}`} />
                <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-[var(--text-main)]">{c.title}</span>
              </button>
            ))}
        </div>
      </MobileSheet>

      {/* ورقة مدة تثبيت رسالة */}
      <MobileSheet open={!!pinMsg} onClose={() => setPinMsg(null)} title="تثبيت الرسالة" ariaLabel="تثبيت الرسالة">
        <div className="flex flex-col px-2 pb-4" dir="rtl">
          {(['24h', '7d', '30d'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => { if (pinMsg) handlePinMessage(pinMsg, d); }}
              className="flex min-h-[52px] items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-[var(--text-main)]"
            >
              <Pin className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
              {d === '24h' ? 'لمدة 24 ساعة' : d === '7d' ? 'لمدة 7 أيام' : 'لمدة 30 يوماً'}
            </button>
          ))}
        </div>
      </MobileSheet>

      {/* ورقة الرسائل المثبتة */}
      <MobileSheet open={pinsBarOpen} onClose={() => setPinsBarOpen(false)} title="الرسائل المثبتة" ariaLabel="الرسائل المثبتة">
        <div className="flex flex-col gap-2 px-4 pb-6" dir="rtl">
          {pinnedHere.map((m) => (
            <div key={m.id} className="flex items-start gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--card-surface)] p-3">
              <div className="min-w-0 flex-1">
                <div className="text-[12px] font-bold text-[var(--accent)]">{m.sender_name || ''}</div>
                <div className="line-clamp-3 text-[13px] leading-snug text-[var(--text-main)]">{m.body}</div>
              </div>
              <button
                type="button"
                onClick={() => handleUnpinMessage(m.id)}
                className="flex min-h-[40px] shrink-0 items-center rounded-lg border border-[var(--border-subtle)] px-2.5 text-[12px] font-medium text-[var(--text-main)]"
              >
                إلغاء التثبيت
              </button>
            </div>
          ))}
        </div>
      </MobileSheet>

      {/* ورقة مرسل المجموعة */}
      <MobileSheet open={!!senderMenu} onClose={() => setSenderMenu(null)} title={senderMenu?.name || ''} ariaLabel={senderMenu?.name || 'مرسل'}>
        {senderMenu && (
          <div className="flex flex-col px-2 pb-4" dir="rtl">
            <SheetRow
              icon={UserPlus}
              label="إضافة كجهة اتصال"
              onClick={async () => {
                const cleanPhoneJid = senderMenu.altJid?.endsWith('@s.whatsapp.net')
                  ? senderMenu.altJid
                  : senderMenu.jid?.endsWith('@s.whatsapp.net')
                    ? senderMenu.jid
                    : '';
                const digits = cleanPhoneJid.replace(/@.*$/, '').replace(/\D/g, '');
                let resolvedPhone = digits ? '+' + digits : '';
                const lidId = senderMenu.rawLid || senderMenu.jid || '';
                if (!resolvedPhone && conv.chat_jid?.includes('@g.us')) {
                  try {
                    const inst = conv.line_id || 'Sells_2';
                    const gRes = await fetch(`/api/evolution/instances/${inst}/group-members?jid=${encodeURIComponent(conv.chat_jid)}`);
                    if (gRes.ok) {
                      const gData = await gRes.json();
                      if (gData.mapping && gData.mapping[lidId]?.phone) {
                        resolvedPhone = gData.mapping[lidId].phone;
                      }
                    }
                  } catch (err) {
                    console.warn('[resolve phone]', err);
                  }
                }
                try {
                  const res = await fetch('/api/contacts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      display_name: senderMenu.name,
                      primary_phone: resolvedPhone || undefined,
                      wa_jid: lidId,
                      entity_type: 'individual',
                      commercial_role: 'b2c',
                      source: 'manual',
                      source_detail: `من محادثة مجموعة: ${conv.title || ''}`,
                      tags: !resolvedPhone ? ['tag_lid'] : [],
                    }),
                  });
                  if (res.ok) {
                    toast({
                      title: resolvedPhone
                        ? `تم استخلاص الرقم وحفظ ${senderMenu.name} كجهة اتصال (${resolvedPhone})`
                        : `تم حفظ ${senderMenu.name} كجهة اتصال مشفرة (LID)`,
                      kind: 'success',
                    });
                  } else {
                    const err = await res.json().catch(() => ({}));
                    toast({ title: err.error || 'فشل الحفظ — قد يكون مسجلاً مسبقاً', kind: 'info' });
                  }
                } catch {
                  toast({ title: 'فشل الاتصال', kind: 'error' });
                }
                setSenderMenu(null);
              }}
            />
          </div>
        )}
      </MobileSheet>

      {/* ورقة طلب الوصول الموحد (ASSIGN) */}
      <MobileSheet open={requestSheetOpen} onClose={() => setRequestSheetOpen(false)} title="طلب من المشرف" variant="tall" ariaLabel="طلب من المشرف">
        <div className="flex flex-col gap-2 px-4 pb-6" dir="rtl">
          {requestSent ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <CheckCircle2 className="h-10 w-10 text-[var(--ok)]" aria-hidden="true" />
              <p className="text-[15px] font-bold text-[var(--text-main)]">{AR.mobile.chat.requestSent}</p>
              <button
                type="button"
                onClick={() => setRequestSheetOpen(false)}
                className="mt-2 flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] px-5 text-sm font-medium text-[var(--text-main)]"
              >
                إغلاق
              </button>
            </div>
          ) : (
            <>
              {(
                [
                  { key: 'read', label: AR.mobile.chat.requestRead },
                  { key: 'reply', label: 'طلب الاطلاع والرد' },
                  { key: 'participate', label: AR.mobile.chat.requestParticipate },
                  { key: 'reassign', label: AR.mobile.chat.requestAssign },
                  { key: 'transfer', label: AR.mobile.chat.requestTransfer },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setRequestType(opt.key)}
                  aria-pressed={requestType === opt.key}
                  className={`flex min-h-[52px] items-center rounded-xl border px-4 text-[15px] font-medium ${
                    requestType === opt.key
                      ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-main)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              {requestType === 'transfer' && (
                <div className="flex flex-col gap-1.5">
                  {data.availableStaff
                    .filter((s) => s.id && s.id !== user?.id)
                    .map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setRequestTargetId(s.id)}
                        aria-pressed={requestTargetId === s.id}
                        className={`flex min-h-[48px] items-center rounded-xl border px-4 text-[14px] font-medium ${
                          requestTargetId === s.id
                            ? 'border-[var(--accent)] bg-[var(--accent)]/12 text-[var(--accent)]'
                            : 'border-[var(--border-subtle)] text-[var(--text-main)]'
                        }`}
                      >
                        {s.name}
                      </button>
                    ))}
                </div>
              )}
              {requestError && (
                <p className="rounded-xl border border-[var(--bad)]/40 bg-[var(--bad)]/10 px-3 py-2 text-[13px] text-[var(--bad)]">
                  {requestError}
                </p>
              )}
              <button
                type="button"
                disabled={requestSending}
                onClick={() => void submitSheetRequest()}
                className="mt-2 flex min-h-[50px] items-center justify-center rounded-xl bg-[var(--accent)] text-[15px] font-bold text-white disabled:opacity-50"
              >
                {requestSending ? 'جارٍ الإرسال…' : 'إرسال الطلب'}
              </button>
            </>
          )}
        </div>
      </MobileSheet>

      {/* ورقة التفاصيل/المهام + بطاقة جهة الاتصال + عارض الوسائط */}
      <MobileConversationDetails
        open={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        data={data}
        pinnedCount={pinnedHere.length}
        onMediaItemClick={(item: PanelMediaItem) => {
          if (item.url) setLightbox({ type: item.kind === 'video' ? 'video' : 'image', src: item.url });
        }}
        onConversationAction={onConversationAction}
      />
      {conv && (
        <ContactCard
          open={contactCardOpen}
          onClose={() => setContactCardOpen(false)}
          jid={conv.chat_jid}
          phoneOrJid={conv.phone_or_jid}
          fallbackName={conv.title}
          avatarUrl={conv.avatar_url}
          isGroup={!!conv.is_group}
          presentation="sheet"
        />
      )}
      {lightbox && (
        <div
          className="fixed inset-0 flex items-center justify-center bg-black/90 p-4"
          style={{ zIndex: 'var(--z-lightbox)' }}
          role="dialog"
          aria-modal="true"
          aria-label="عارض الوسائط"
        >
          <button
            type="button"
            onClick={() => setLightbox(null)}
            aria-label="إغلاق"
            className="absolute end-4 top-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white"
          >
            <X className="h-6 w-6" aria-hidden="true" />
          </button>
          {lightbox.type === 'video' ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video src={lightbox.src} controls autoPlay className="max-h-full max-w-full rounded-xl" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={lightbox.src} alt="" className="max-h-full max-w-full rounded-xl object-contain" />
          )}
        </div>
      )}

      {/* W-02: غرفة المكالمة الفورية ملء الشاشة (نفس MeetingRoom) */}
      {callRoom && (
        <div className="fixed inset-0 z-[80] bg-[var(--bg-main)] lg:hidden">
          <MeetingRoom
            token={callRoom.token}
            url={callRoom.url}
            mode={callRoom.meeting.mode === 'audio' ? 'audio' : 'video'}
            title={callRoom.meeting.title}
            isOrganizer
            onLeave={() => setCallRoom(null)}
            onEnd={() => setCallRoom(null)}
          />
        </div>
      )}
    </div>
  );
}

function SheetRow({
  icon: Icon, label, onClick,
}: {
  icon: React.ElementType;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[52px] items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-[var(--text-main)]"
    >
      <Icon className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
      {label}
    </button>
  );
}
