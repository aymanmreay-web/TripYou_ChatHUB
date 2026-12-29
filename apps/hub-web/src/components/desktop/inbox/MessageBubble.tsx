'use client';

/**
 * فقاعة رسالة واحدة — مستخلصة من NativeChatInbox ومغلّفة بـ React.memo.
 * لا تُعاد رسمها إلا إذا تغيّرت رسالتها أو حالتها (تحديد/مفضلة) — أي أن الكتابة والتحديثات
 * الدورية وتغيّر القوائم لا تلمس الرسائل القديمة. الدوال تأتي عبر كائن actions ثابت الهوية.
 */
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Send,
  Search,
  Paperclip,
  Phone,
  MoreVertical,
  Copy,
  Users,
  User,
  ArrowRight,
  ShieldAlert,
  ArrowLeftRight,
  UserPlus,
  RefreshCw,
  Loader2,
  Wifi,
  WifiOff,
  Clock,
  AlertTriangle,
  AlertCircle,
  Zap,
  ZapOff,
  CheckCircle2,
  Lock,
  Unlock,
  Moon,
  Info,
  Pencil,
  FileText,
  Image as ImageIcon,
  Music,
  Video,
  X,
  Download,
  FileUp,
  Mic,
  Smile,
  Trash2,
  StopCircle,
  Pin,
  PinOff,
  Star,
  Tags,
  Reply,
  ExternalLink,
  Share2,
  MapPin,
  FileSpreadsheet,
  Archive,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  SmilePlus,
  CornerUpRight,
  SlidersHorizontal,
  CheckSquare,
  PhoneCall,
  Ban
} from 'lucide-react';
import { getProxiedUrl, getFileCardMeta, formatMessageWithLinks } from '../../../lib/inbox/messages';
import { resolveDisplayMessage, parseSignatureLine } from '../../../lib/inbox/messageDisplay';
import {
  useSignatureAppearance,
  signatureFontStyle,
  signatureBoxStyle,
} from '../../../lib/signatures/useAppearance';
import { renderWhatsAppText } from '../../../lib/inbox/whatsappText';
import { senderAvatarSrc } from '../../../lib/inbox/senderAvatar'; import { safeSenderName } from '../../../lib/inbox/dmDedupe';
import { AR } from '../../../lib/i18n/ar'; import { placeMenu } from '../../../lib/inbox/menuPlacement';
import { AudioMessagePlayer } from './AudioMessagePlayer';
import { EmojiPicker } from './EmojiPicker';
import { MessageStatusTicks } from './MessageStatus';
import { ChatMessage } from '../../../types';
import { initialsOrLetter } from '../../../lib/nameUtils';
import { toast } from '../../common/Toaster';
import { Avatar, Button, IconButton } from '../../ui';

export interface MessageBubbleActions {
  setReplyingToMessage: (m: ChatMessage | null) => void;
  setForwardModalMsg: (m: ChatMessage | null) => void;
  setPinModalMsg: (m: ChatMessage | null) => void;
  setSenderMenu: (v: any) => void;
  setLightboxMedia: (v: any) => void;
  handleToggleFavorite: (...args: any[]) => any;
  toggleMsgSelection: (id: string) => void;
  handleVotePoll: (msgId: string, optionId: string) => void;
  /** WP5: إعادة محاولة رسالة فاشلة (اختياري — غيابه يخفي زر الإعادة فقط) */
  handleRetryMessage?: (m: ChatMessage) => void;
  /** WP6: إرسال/إزالة تفاعلنا على الرسالة (رمز فارغ = إزالة) */
  onReact?: (m: ChatMessage, emoji: string) => void;
  /** WP6: حذف عندي (إخفاء في الـHub + تسجيل في السلة) */
  onDeleteForMe?: (m: ChatMessage) => void;
  /** WP6: حذف للجميع عبر واتساب */
  onDeleteForEveryone?: (m: ChatMessage) => void;
  /** بند 10: تعديل رسالة مرسلة منا (نص/تعليق وسائط) عبر Evolution */
  onEditMessage?: (m: ChatMessage) => void;
  /** بند 10: معلومات الرسالة (خط التسليم/القراءة الزمني) */
  onMessageInfo?: (m: ChatMessage) => void;
  /** PWA: الضغط المطوّل على الجوال يفتح ورقة إجراءات الرسالة
      (نسخ/رد/تحويل/…) بدل منتقي التفاعل — عند غيابه يبقى سلوك
      سطح المكتب (منتقي التفاعل) كما هو. */
  onLongPressMessage?: (m: ChatMessage) => void;
}

/** موضع الفقاعة داخل مجموعتها البصرية (WP5 — G14)؛ single = سلوك اليوم الكامل */
export type MessageGroupPosition = 'single' | 'first' | 'middle' | 'last';

interface MessageBubbleProps {
  msg: ChatMessage;
  convTitle?: string;
  convLineId?: string;
  convIsGroup: boolean;
  fallbackInstance: string;
  isFavorite: boolean;
  selectionMode: boolean;
  isSelected: boolean;
  actions: MessageBubbleActions;
  groupPosition?: MessageGroupPosition;
  /** WP6: أول رسالة في مجموعة مرسل واحد داخل مجموعة واتساب (لصورة المرسل) */
  isGroupFirst?: boolean;
  /** WP6: نطاقات تظليل بحث داخل المحادثة على نص الرسالة الأصلي */
  highlightRanges?: { start: number; end: number }[];
  /** PWA: طلب خارجي لفتح منتقي التفاعل لهذه الرسالة (من ورقة
      إجراءات الضغط المطوّل على الجوال) — يُفتح عند تغيّر الطلب. */
  reactionPickerRequest?: { id: string; at: number } | null;
  /** مجموعة العرض (2026-12-01): اسم الخط الفعلي المُرسل لهذه الرسالة
      (من msg.line_id) — يُعرض شارةً صغيرة على رسائلنا داخل المجموعات
      حتى لا يضيع مصدر الإرسال الحقيقي في الخيط المدمج. */
  ownLineLabel?: string;
  /** مطابقة الجوال W-02 (2026-11-27): وضع تصميم نافذة المحادثة —
      لا يمرّره سطح المكتب أبدًا فلا يتغيّر سلوكه. الهندسة/الألوان
      تأتي من قواعد .mobile-conv في globals.css؛ هذا الخيار يضبط
      فقط ما لا تصل إليه CSS: بيانات وصفية على كل فقاعة، اسم مرسل
      بلونه وحجمه، وصورة مرسل بجانب آخر فقاعة في عنقوده مع حجز
      عمودها لبقية العنقود (كما في التصميم المعتمد). */
  mobileDesign?: {
    metaAlways?: boolean;
    senderNameColor?: string;
    senderAvatarSrc?: string;
    showSenderAvatar?: boolean;
    reserveAvatarSpace?: boolean;
  };
  /** wave-2.3: الرسالة وصلت أثناء فتح الخيط — تدخل بحركة msg-flow-in
      (التاريخ لا يتحرك أبداً؛ الحساب في MessageList بآلية المعرّفات المرئية) */
  flowIn?: boolean;
  /** wave-6.2: كشف نص الرسالة الواردة الجديدة كلمةً كلمة (≤ ~600ms) */
  streamWords?: boolean;
  /** spec E: الرسالة الأصلية المقتبَسة محذوفة للجميع — يُعرض مكان
      نص الاقتباس «الرسالة الأصلية محذوفة» */
  quotedDeleted?: boolean;
}

/**
 * wave-6.2: كشف كلمات رسالة واردة وصلت أثناء فتح الخيط — الكلمات تظهر
 * بالتتابع (تأخير متدرج بسقف ~600ms إجمالاً) ثم يعود العرض الطبيعي
 * كامل التنسيق. يُتخطّى تماماً مع تقليل الحركة.
 */
function StreamingWords({ text, children }: { text: string; children: React.ReactNode }) {
  const [done, setDone] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  useEffect(() => {
    if (done) return;
    const t = window.setTimeout(() => setDone(true), 950);
    return () => window.clearTimeout(t);
  }, [done]);
  if (done) return <>{children}</>;
  const parts = text.split(/(\s+)/);
  const wordCount = Math.max(1, parts.filter((p) => p.trim()).length);
  const step = Math.min(45, 600 / wordCount);
  let wi = 0;
  return (
    <>
      {parts.map((p, i) => {
        if (!p.trim()) return <span key={i}>{p}</span>;
        const delay = Math.round(wi++ * step);
        return (
          <span
            key={i}
            style={{ opacity: 0, animation: `msg-flow-in 240ms ease-out ${delay}ms forwards` }}
          >
            {p}
          </span>
        );
      })}
    </>
  );
}

/** WP6: رموز التفاعل السريعة (محتوى واتساب نفسه — ليست أيقونات واجهة) */
const REACTION_PRESETS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];

/** WP6: تظليل نطاقات البحث داخل نص الرسالة (يُستخدم بدل محلل الروابط أثناء البحث) */
function renderHighlightedBody(body: string, ranges: { start: number; end: number }[]) {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  sorted.forEach((r, i) => {
    if (r.start > cursor) parts.push(<span key={`t${i}`}>{body.slice(cursor, r.start)}</span>);
    parts.push(
      <mark key={`m${i}`} className="bg-[var(--accent-soft)] text-[var(--text-main)] rounded px-0.5">
        {body.slice(r.start, r.end)}
      </mark>
    );
    cursor = Math.max(cursor, r.end);
  });
  if (cursor < body.length) parts.push(<span key="tail">{body.slice(cursor)}</span>);
  return parts;
}

function MessageBubbleImpl({
  msg, convTitle, convLineId, convIsGroup, fallbackInstance, isFavorite, selectionMode, isSelected, actions, ownLineLabel,
  groupPosition = 'single',
  isGroupFirst, highlightRanges, reactionPickerRequest, mobileDesign,
  flowIn, streamWords, quotedDeleted,
}: MessageBubbleProps) {
  const {
    setReplyingToMessage, setForwardModalMsg, setPinModalMsg, setSenderMenu,
    setLightboxMedia, handleToggleFavorite, toggleMsgSelection, handleVotePoll, handleRetryMessage,
    onReact, onDeleteForMe, onDeleteForEveryone, onLongPressMessage,
    onEditMessage, onMessageInfo,
  } = actions;
  const isOut = msg.direction === 'out';
  // ضمان وجود معرّف واتساب الحقيقي حتى لو كان مخزناً في id
  const targetMsg = useMemo(() => {
    if (!msg.msg_key_id && msg.id && !msg.id.startsWith('msg-')) {
      return { ...msg, msg_key_id: msg.id };
    }
    return msg;
  }, [msg]);
  const hasKeyId = Boolean(targetMsg.msg_key_id);
  // عرض فقط (القسم 8 + 17-د): فصل التوقيع من ذيل النص عند غياب الحقل — لا يمس المخزّن ولا msg الأصلي
  const display = useMemo(() => { const d = resolveDisplayMessage(msg); return { ...d, body: d.body.replace(/\{(?:name|الاسم|اسم)\}/gi, convTitle || '') }; }, [msg.body, msg.signature, convTitle]);
  // WP5: تفكيك التوقيع (اسم + نقطة لون + خط) لسطر التعريف أسفل الفقاعة
  const sigParts = useMemo(() => parseSignatureLine(display.signature), [display.signature]);
  // مظهر التوقيع (سياسة المدير 2026-12-01): خط/مربع عرض المنصة لكتلة التوقيع
  const sigAppearance = useSignatureAppearance();
  // داخل المجموعة: اسم المرسل على الأولى فقط، وسطر التعريف على الأخيرة فقط
  const showSenderName = groupPosition === 'single' || groupPosition === 'first';
  const showMeta = groupPosition === 'single' || groupPosition === 'last' || !!mobileDesign?.metaAlways;
  const isImage = msg.media_type === 'image';
  const isDoc = msg.media_type === 'document';
  const isAudio = msg.media_type === 'audio';
  const isVideo = msg.media_type === 'video';

  // WP6: قائمة سياق الرسالة (كليك يمين بالماوس أو ضغطة مطوّلة بالجوال) + منتقي التفاعل
  const [pickerOpen, setPickerOpen] = useState(false);
  // ChatHUB v2 بند 3: منتقي التفاعلات الكامل (emoji-picker-element)
  const [fullPickerPos, setFullPickerPos] = useState<{ x: number; y: number } | null>(null);
  const fullPickerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!fullPickerPos) return;
    const onDown = (ev: PointerEvent) => {
      if (fullPickerRef.current && !fullPickerRef.current.contains(ev.target as Node)) {
        setFullPickerPos(null);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setFullPickerPos(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [fullPickerPos]);
  const openFullPicker = (e: React.MouseEvent) => {
    const rct = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setPickerOpen(false);
    setContextMenuPos(null);
    setFullPickerPos({ x: rct.left, y: rct.bottom });
  };
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const longPressRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const startLongPress = (e: React.TouchEvent) => {
    /* قاعدة المالك الصارمة (2026-12-01): إجراءات الرسالة على الجوال
       بالضغطة المستمرة حصراً — الضغطة الواحدة لا تفتح شيئاً. كان مسار
       onLongPressMessage يُستدعى فوراً عند بدء اللمس (ضغطة واحدة فعلياً)
       فصار هو أيضاً عبر مؤقّت الضغطة المستمرة نفسه (500ms بلا حركة). */
    const touch = e.touches?.[0];
    const x = touch ? touch.clientX : 160;
    const y = touch ? touch.clientY : 240;
    touchStartRef.current = { x, y };
    if (longPressRef.current) window.clearTimeout(longPressRef.current);
    longPressRef.current = window.setTimeout(() => {
      if (onLongPressMessage) {
        onLongPressMessage(msg);
        return;
      }
      setPickerOpen(false);
      setContextMenuPos({ x, y });
    }, 500);
  };
  /* PWA: طلب خارجي من ورقة الإجراءات لفتح منتقي التفاعل. */
  useEffect(() => {
    if (reactionPickerRequest && reactionPickerRequest.id === msg.id) setPickerOpen(true);
  }, [reactionPickerRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  const cancelLongPress = () => {
    if (longPressRef.current) window.clearTimeout(longPressRef.current);
    longPressRef.current = null;
    touchStartRef.current = null;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.touches?.[0];
    if (!touch) { cancelLongPress(); return; }
    if (
      Math.abs(touch.clientX - touchStartRef.current.x) > 10 ||
      Math.abs(touch.clientY - touchStartRef.current.y) > 10
    ) {
      cancelLongPress();
    }
  };
  useEffect(() => cancelLongPress, []);

  // إغلاق قائمة سياق الرسالة عند النقر خارجها أو Escape أو التمرير
  useEffect(() => {
    if (!contextMenuPos) return;
    const onDown = (ev: PointerEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(ev.target as Node)) {
        setContextMenuPos(null);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setContextMenuPos(null);
    };
    const onScroll = () => setContextMenuPos(null);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [contextMenuPos]);

  const myEmoji = useMemo(
    () => msg.reactions?.find((r) => r.mine)?.emoji,
    [msg.reactions]
  );

  // WP6 (G20) + spec E: المحذوفة للجميع — شاهدة رمادية منقّطة بلا محتوى
  // وبلا إجراءات محتوى، تحمل وقتها الأصلي (أيقونة الحظر = 🚫 بالنص)
  if (msg.is_deleted) {
    return (
      <div id={`msg-${msg.id}`} className={`flex flex-col ${isOut ? 'items-end' : 'items-start'} group/msg relative ${flowIn ? 'msg-flow-in' : ''}`}>
        <div className="max-w-[85%] sm:max-w-xl px-4 py-2.5 text-sm border border-dashed border-[var(--border)] rounded-2xl opacity-75">
          <span className="flex items-center gap-2 text-[var(--text-muted)] italic text-[13px]">
            <Ban className="w-4 h-4 shrink-0" />
            {msg.deleted_kind === 'for_me' ? AR.chat.deletedForMeTombstone : msg.deleted_kind === 'for_everyone' ? AR.chat.deletedForEveryoneTombstone : AR.chat.deletedMessage}
          </span>
          <div className="flex items-center justify-end gap-1.5 text-[10px] mt-1 text-[var(--text-muted)] tabular-nums">
            <span>{msg.created_at}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
                      <div
                        id={`msg-${msg.id}`}
                        className={`flex flex-col ${isOut ? 'items-end' : 'items-start'} group/msg relative select-none ${flowIn ? 'msg-flow-in' : ''}`}
                        onContextMenu={(e) => {
                          if (onLongPressMessage) return;
                          e.preventDefault();
                          setPickerOpen(false);
                          setContextMenuPos({ x: e.clientX, y: e.clientY });
                        }}
                        onTouchStart={startLongPress}
                        onTouchEnd={cancelLongPress}
                        onTouchMove={handleTouchMove}
                      >
                        {/* قائمة سياق الرسالة — تظهر فقط عند الكليك يمين أو الضغط المطوّل */}
                        {contextMenuPos && (
                          <div
                            ref={contextMenuRef}
                            role="menu"
                            dir="rtl"
                            style={{
                              zIndex: 'var(--z-menu)',
                              ...(typeof window !== 'undefined'
                                ? placeMenu(contextMenuPos.x, contextMenuPos.y, 224, 560, window.innerWidth, window.innerHeight)
                                : { left: contextMenuPos.x, top: contextMenuPos.y, maxHeight: 560 }),
                            }}
                            className="overlay-dialog-in fixed w-56 max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border border-[var(--border-glow)] bg-n-900 p-1.5 shadow-2xl"
                          >
                            {onReact && hasKeyId && (
                              <div className="mb-1 flex items-center justify-between gap-0.5 border-b border-[var(--border-subtle)] px-1 pb-1.5">
                                {REACTION_PRESETS.map((e) => (
                                  <Button
                                    key={e}
                                    variant="ghost"
                                    onClick={() => {
                                      setContextMenuPos(null);
                                      onReact(targetMsg, myEmoji === e ? '' : e);
                                    }}
                                    className={`h-8 w-8 min-h-0 p-0 rounded-full text-base leading-none hover:bg-[var(--accent-soft)] [@media(hover:none)]:min-h-0 ${myEmoji === e ? 'bg-[var(--accent-soft)]' : ''}`}
                                    aria-label={`${AR.chat.react} ${e}`}
                                  >
                                    {e}
                                  </Button>
                                ))}
                                <Button
                                  variant="ghost"
                                  onClick={openFullPicker}
                                  className="h-8 w-8 min-h-0 p-0 rounded-full leading-none text-[var(--text-muted)] hover:bg-[var(--accent-soft)] [@media(hover:none)]:min-h-0"
                                  aria-label="كل التفاعلات"
                                  title="كل التفاعلات"
                                >
                                  <SmilePlus className="w-4.5 h-4.5" />
                                </Button>
                              </div>
                            )}

                            <Button
                              variant="ghost"
                              onClick={() => {
                                setContextMenuPos(null);
                                setReplyingToMessage(targetMsg);
                              }}
                              className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl hover:bg-[var(--card-elevated)]"
                            >
                              <Reply className="w-4 h-4 text-[var(--accent)] shrink-0" />
                              <span>رد باقتباس</span>
                            </Button>

                            {Boolean(targetMsg.body && targetMsg.body.trim()) && (
                              <Button variant="ghost" onClick={() => { setContextMenuPos(null); navigator.clipboard?.writeText(targetMsg.body).catch(() => {}); }} className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl hover:bg-[var(--card-elevated)]">
                                <Copy className="w-4 h-4 text-cyan-400 shrink-0" />
                                <span>نسخ النص</span>
                              </Button>
                            )}

                            <Button
                              variant="ghost"
                              onClick={() => {
                                setContextMenuPos(null);
                                setForwardModalMsg(targetMsg);
                              }}
                              className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl hover:bg-[var(--card-elevated)]"
                            >
                              <Share2 className="w-4 h-4 text-[var(--accent)] shrink-0" />
                              <span>تحويل لمحادثة أخرى</span>
                            </Button>

                            <Button
                              variant="ghost"
                              onClick={() => {
                                setContextMenuPos(null);
                                setPinModalMsg(targetMsg);
                              }}
                              className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl hover:bg-[var(--card-elevated)]"
                            >
                              <Pin className="w-4 h-4 text-[var(--warn)] shrink-0" />
                              <span>تثبيت الرسالة</span>
                            </Button>

                            {onEditMessage && isOut && hasKeyId && !targetMsg.is_deleted &&
                              (targetMsg.media_type === 'text' || targetMsg.media_type === 'image' || targetMsg.media_type === 'video') && (
                              <Button
                                variant="ghost"
                                onClick={() => {
                                  setContextMenuPos(null);
                                  onEditMessage(targetMsg);
                                }}
                                className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl hover:bg-[var(--card-elevated)]"
                              >
                                <Pencil className="w-4 h-4 text-[var(--ok)] shrink-0" />
                                <span>تعديل الرسالة</span>
                              </Button>
                            )}

                            {onMessageInfo && hasKeyId && (
                              <Button
                                variant="ghost"
                                onClick={() => {
                                  setContextMenuPos(null);
                                  onMessageInfo(targetMsg);
                                }}
                                className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl hover:bg-[var(--card-elevated)]"
                              >
                                <Info className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                                <span>معلومات الرسالة</span>
                              </Button>
                            )}

                            <Button
                              variant="ghost"
                              onClick={() => {
                                setContextMenuPos(null);
                                handleToggleFavorite(
                                  {
                                    id: targetMsg.id,
                                    title: targetMsg.body || targetMsg.file_name || 'رسالة وسائط',
                                    subtitle: `${targetMsg.sender_name} • ${convTitle}`,
                                    meta: { chat_jid: targetMsg.chat_jid, instance_name: convLineId || fallbackInstance, mediaType: targetMsg.media_type },
                                  },
                                  targetMsg.media_type === 'image' || targetMsg.media_type === 'video'
                                    ? 'media'
                                    : targetMsg.media_type === 'document'
                                    ? 'file'
                                    : 'message'
                                );
                              }}
                              className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl hover:bg-[var(--card-elevated)]"
                            >
                              <Star className={`w-4 h-4 shrink-0 ${isFavorite ? 'fill-[var(--warn)] text-[var(--warn)]' : 'text-[var(--warn)]'}`} />
                              <span>{isFavorite ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}</span>
                            </Button>

                            {(onDeleteForMe || (onDeleteForEveryone && (targetMsg.key_from_me || isOut) && hasKeyId)) && (
                              <div className="my-1 border-t border-[var(--border-subtle)] pt-1 space-y-0.5">
                                {onDeleteForMe && (
                                  <Button
                                    variant="ghost"
                                    onClick={() => {
                                      setContextMenuPos(null);
                                      onDeleteForMe(targetMsg);
                                    }}
                                    className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl text-[var(--bad)] hover:bg-[color-mix(in_srgb,var(--bad)_20%,transparent)]"
                                  >
                                    <Trash2 className="w-4 h-4 shrink-0" />
                                    <span>{AR.chat.deleteForMe}</span>
                                  </Button>
                                )}
                                {onDeleteForEveryone && (targetMsg.key_from_me || isOut) && hasKeyId && (
                                  <Button
                                    variant="ghost"
                                    onClick={() => {
                                      setContextMenuPos(null);
                                      onDeleteForEveryone(targetMsg);
                                    }}
                                    className="w-full h-9 min-h-0 justify-start gap-2.5 px-2.5 text-xs font-medium rounded-xl text-[var(--bad)] hover:bg-[color-mix(in_srgb,var(--bad)_25%,transparent)]"
                                  >
                                    <Trash2 className="w-4 h-4 shrink-0" />
                                    <span>{AR.chat.deleteForEveryone}</span>
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* WP6: منتقي التفاعل السريع (للطلب الخارجي من الجوال) */}
                        {/* P6: داخل حافة الفقاعة العلوية جهة الطرف — كان -top-12
                            فيطفو فوق أسفل الفقاعة السابقة (فجوة العنقود 2px) */}
                        {pickerOpen && onReact && (
                          <div className={`absolute top-1 ${isOut ? 'left-2' : 'right-2'} z-40 flex items-center gap-0.5 bg-[var(--card-bg)] border border-[var(--border)] rounded-full px-1.5 py-1 shadow-xl`}>
                            {REACTION_PRESETS.map((e) => (
                              <Button
                                key={e}
                                variant="ghost"
                                onClick={() => { setPickerOpen(false); onReact(targetMsg, myEmoji === e ? '' : e); }}
                                className={`h-9 w-9 min-h-0 p-0 rounded-full text-lg leading-none hover:bg-[var(--accent-soft)] [@media(hover:none)]:min-h-0 ${myEmoji === e ? 'bg-[var(--accent-soft)]' : ''}`}
                                aria-label={`${AR.chat.react} ${e}`}
                              >
                                {e}
                              </Button>
                            ))}
                            <Button
                              variant="ghost"
                              onClick={openFullPicker}
                              className="h-9 w-9 min-h-0 p-0 rounded-full leading-none text-[var(--text-muted)] hover:bg-[var(--accent-soft)] [@media(hover:none)]:min-h-0"
                              aria-label="كل التفاعلات"
                              title="كل التفاعلات"
                            >
                              <SmilePlus className="w-5 h-5" />
                            </Button>
                          </div>
                        )}

                        {/* منتقي التفاعلات الكامل — لوحة ثابتة قرب موضع الفتح */}
                        {fullPickerPos && onReact && (
                          <div
                            ref={fullPickerRef}
                            dir="rtl"
                            style={{
                              zIndex: 'var(--z-menu)',
                              ...(typeof window !== 'undefined'
                                ? placeMenu(fullPickerPos.x, fullPickerPos.y, 320, 380, window.innerWidth, window.innerHeight)
                                : { left: fullPickerPos.x, top: fullPickerPos.y, maxHeight: 380 }),
                            }}
                            className="overlay-dialog-in fixed w-[320px] max-w-[92vw] max-h-[calc(100dvh-24px)] overflow-y-auto rounded-2xl border border-[var(--border-glow)] bg-[var(--card-bg)] shadow-2xl"
                          >
                            <EmojiPicker
                              height={300}
                              onPick={(em) => {
                                setFullPickerPos(null);
                                onReact(targetMsg, myEmoji === em ? '' : em);
                              }}
                              fallback={
                                <div className="p-3 grid grid-cols-6 gap-1.5 text-xl">
                                  {REACTION_PRESETS.map((e) => (
                                    <Button
                                      key={e}
                                      variant="ghost"
                                      onClick={() => {
                                        setFullPickerPos(null);
                                        onReact(targetMsg, myEmoji === e ? '' : e);
                                      }}
                                      className="h-9 w-9 min-h-0 p-0 rounded-full text-lg leading-none hover:bg-[var(--accent-soft)] [@media(hover:none)]:min-h-0"
                                      aria-label={`${AR.chat.react} ${e}`}
                                    >
                                      {e}
                                    </Button>
                                  ))}
                                </div>
                              }
                            />
                          </div>
                        )}

                        <div
                          onClick={selectionMode ? () => toggleMsgSelection(msg.id) : undefined}
                          className={`msg-row w-full flex items-end gap-2 ${isOut ? 'flex-row-reverse' : ''} ${
                            selectionMode ? 'cursor-pointer rounded-2xl px-1.5 py-0.5 transition-colors hover:bg-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)]' : ''
                          } ${selectionMode && isSelected ? 'bg-[var(--accent-soft)]' : ''}`}
                        >
                          {selectionMode && (
                            <IconButton
                              onClick={(e) => { e.stopPropagation(); toggleMsgSelection(msg.id); }}
                              className={`shrink-0 self-center w-6 h-6 min-h-0 p-0 rounded-lg border transition-colors [@media(hover:none)]:h-6 [@media(hover:none)]:w-6 [@media(hover:none)]:min-h-0 ${
                                isSelected
                                  ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--ds-on-accent)] shadow-sm'
                                  : 'bg-[color-mix(in_srgb,var(--bg-main)_25%,transparent)] border-[color-mix(in_srgb,var(--ds-on-accent)_25%,transparent)] text-transparent hover:border-[color-mix(in_srgb,var(--ds-on-accent)_50%,transparent)]'
                              }`}
                              title="تحديد الرسالة"
                              aria-label="تحديد الرسالة"
                              icon={<CheckSquare className="w-4 h-4" />}
                            />
                          )}
                          {/* W-02 (وضع التصميم): صورة المرسل 28px دائرية بجانب آخر
                              فقاعة في عنقوده، وعمودها محجوز لبقية العنقود —
                              كما في التصميم المعتمد حرفيًا */}
                          {convIsGroup && !isOut && mobileDesign?.showSenderAvatar ? (
                            <Avatar
                              name={msg.sender_name || ''}
                              seed={msg.key_participant || msg.sender_name || ''}
                              size={28}
                              shape="circle"
                              src={mobileDesign.senderAvatarSrc}
                              className="bubble-avatar shrink-0"
                            />
                          ) : convIsGroup && !isOut && mobileDesign?.reserveAvatarSpace ? (
                            <div className="bubble-avatar h-7 w-7 shrink-0" aria-hidden="true" />
                          ) : convIsGroup && !isOut && isGroupFirst ? (
                            <Avatar
                              name={msg.sender_name || ''}
                              seed={msg.key_participant || msg.sender_name || ''}
                              size={32}
                              shape="circle"
                              src={senderAvatarSrc(msg, convLineId, fallbackInstance)}
                              className="bubble-avatar shrink-0"
                            />
                          ) : convIsGroup && !isOut ? (
                            <div className="bubble-avatar h-8 w-8 shrink-0" aria-hidden="true" />
                          ) : null}
                        <div
                          onDoubleClick={() => {
                            // الرد بالنقر المزدوج إيماءة فأرة لسطح المكتب فقط —
                            // على اللمس لا يفتح أي إجراء إلا الضغطة المستمرة.
                            if (typeof window !== 'undefined' && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
                            setReplyingToMessage(targetMsg);
                          }}
                          className={`msg-body min-w-[84px] max-w-bubble bubble-pad text-base-ui leading-[1.55] ${
                            isOut
                              ? 'bubble-user'
                              : 'bubble-peer'
                          }`}
                        >
                          {/* WP6: وسم «محوّلة» */}
                          {msg.is_forwarded && (
                            <div className="flex items-center gap-1 text-[10px] text-[var(--text-muted)] mb-1 italic">
                              <CornerUpRight className="w-3 h-3" />
                              {AR.chat.forwarded}
                            </div>
                          )}
                          {msg.reply_to && (
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                const targetId = msg.reply_to?.id;
                                if (!targetId) return;
                                const el = document.getElementById(`msg-${targetId}`) || document.getElementById(`msg-${targetId.replace(/^msg-/, '')}`);
                                if (el) {
                                  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                  // spec I: توهّج بنفسجي نابض (msg-quote-glow) بدل حلقة Tailwind اليدوية
                                  el.classList.add('msg-quote-glow');
                                  setTimeout(() => el.classList.remove('msg-quote-glow'), 1500);
                                }
                              }}
                              className="mb-2 p-2 rounded-xl bg-[color-mix(in_srgb,var(--bg-main)_30%,transparent)] hover:bg-[color-mix(in_srgb,var(--bg-main)_45%,transparent)] border-r-2 border-[var(--accent)] text-xs cursor-pointer transition-colors text-right select-none"
                              dir="rtl"
                              title="انقر للانتقال إلى الرسالة الأصلية"
                            >
                              <div className="font-semibold text-[var(--accent)] text-[11px] flex items-center justify-between gap-1">
                                <span>{safeSenderName(msg.reply_to.sender_name)}</span>
                                <Reply className="w-3 h-3 text-[var(--accent)] opacity-60" />
                              </div>
                              <div className="text-n-300 truncate text-[10px] mt-0.5">{quotedDeleted ? AR.chat.quotedDeleted : msg.reply_to.body}</div>
                            </div>
                          )}
                          {!isOut && convIsGroup && (
                            <div
                              className={`bubble-sender-name ${mobileDesign ? 'text-[12px] font-bold mb-[2px]' : 'text-[11.5px] font-bold text-[var(--accent)] mb-1'}`}
                              style={mobileDesign?.senderNameColor ? { color: mobileDesign.senderNameColor } : undefined}
                            >
                              {/* طلب المالك: قائمة لكل مرسل — جهة اتصال / نسخ المعرف.
                                  في وضع تصميم الجوال يُلغى ارتفاع الزر الموحّد
                                  (h-ctl ‏36px وقاعدة لمس 44px) بنمط مضمّن —
                                  سطر اسم التصميم 19.8px كما هو مرسوم */}
                              <Button
                                variant="ghost"
                                onClick={(e) => {
                                  const rct = (e.currentTarget as HTMLElement).getBoundingClientRect();
                                  setSenderMenu({
                                    msgId: msg.id,
                                    name: msg.sender_name,
                                    jid: msg.key_participant_alt || msg.key_participant || '',
                                    rawLid: msg.key_participant || '',
                                    altJid: msg.key_participant_alt || '',
                                    x: rct.left,
                                    y: rct.bottom
                                  });
                                }}
                                className={`h-auto min-h-0 w-auto p-0 gap-1 justify-start font-bold text-inherit hover:bg-transparent hover:text-inherit hover:underline [@media(hover:none)]:min-h-0 ${mobileDesign ? 'text-[12px]' : 'text-[11.5px]'}`}
                                style={mobileDesign ? { height: 'auto', minHeight: 0 } : undefined}
                                aria-label="خيارات المرسل"
                              >
                                {(() => {
                                  const clean = safeSenderName(msg.sender_name, '');
                                  if (clean) return clean;
                                  const digits = String(msg.key_participant_alt || msg.key_participant || '').split('@')[0].replace(/\D/g, '');
                                  if (digits.length >= 7) return <bdi dir="ltr">+{digits}</bdi>;
                                  return 'مشارك';
                                })()}
                                {!mobileDesign && <ChevronDown className="w-3 h-3 inline" />}
                              </Button>
                            </div>
                          )}

                          {/* ════════════════════════════════════════
                              🎨 ملصق (Sticker) — عرض شفاف بدون إطار رمادي
                             ════════════════════════════════════════ */}
                          {msg.media_type === 'sticker' && (() => {
                            const effectiveInstance = msg.line_id || convLineId || fallbackInstance;
                            const proxied = msg.msg_key_id
                              ? (getProxiedUrl(undefined, effectiveInstance, msg.msg_key_id, 'sticker.webp') ?? null)
                              : (msg.media_url || null);
                            return (
                              <div className="my-1 flex items-center justify-center">
                                {proxied ? (
                                  <img
                                    src={proxied}
                                    alt="ملصق واتساب"
                                    className="w-36 h-36 object-contain hover:scale-105 transition-transform drop-shadow-md"
                                    loading="lazy"
                                  />
                                ) : (
                                  <div className="flex items-center gap-2 p-2 bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] rounded-xl text-xs text-[var(--accent)]">
                                    <Smile className="w-5 h-5 text-[var(--warn)]" />
                                    <span>ملصق واتساب</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* ════════════════════════════════════════
                              📷 صورة — ثابتة الحجم + lightbox عند الضغط
                             ════════════════════════════════════════ */}
                          {isImage && (() => {
                            const effectiveInstance = msg.line_id || convLineId || fallbackInstance;
                            // ✅ نستخدم msg_key_id (المعرّف الحقيقي لواتساب) لبناء رابط الوكيل
                            // وللرسائل الصادرة المؤقتة (blob:) نستخدم media_url مباشرةً
                            const proxied = msg.msg_key_id
                              ? (getProxiedUrl(undefined, effectiveInstance, msg.msg_key_id, msg.body || 'image.jpg') ?? null)
                              : (msg.media_url || null);
                            return (
                              <div className={mobileDesign ? 'mb-[5px]' : 'mb-1'}>
                                {proxied ? (
                                  <div
                                    className="msg-img-frame rounded-2xl overflow-hidden cursor-pointer border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] hover:opacity-95 transition-opacity w-[min(260px,100%)] max-w-full aspect-[4/3] max-h-48 bg-[color-mix(in_srgb,var(--bg-main)_30%,transparent)]"
                                    onClick={() => setLightboxMedia({ type: 'image', src: proxied, caption: msg.body })}
                                    title="اضغط لتكبير الصورة بكامل دقتها"
                                  >
                                    <img
                                      src={proxied}
                                      alt="صورة"
                                      className="w-full h-full object-cover rounded-2xl"
                                      loading="lazy"
                                      onError={(e) => {
                                        const img = e.target as HTMLImageElement;
                                        if (msg.media_url && img.src !== msg.media_url) {
                                          img.src = msg.media_url;
                                        } else {
                                          img.style.display = 'none';
                                        }
                                      }}
                                    />
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 p-3 bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] rounded-xl text-xs text-[var(--accent)]">
                                    <ImageIcon className="w-5 h-5" />
                                    <span>صورة</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* ════════════════════════════════════════
                              📄 مستند — بطاقات احترافية مميزة للأكسل والـ PDF والوورد والضغط
                             ════════════════════════════════════════ */}
                          {isDoc && (() => {
                            const rawFileName = msg.file_name || msg.body || 'document.pdf';
                            const meta = getFileCardMeta(rawFileName);
                            const effectiveInstance = msg.line_id || convLineId || fallbackInstance;
                            const proxied = msg.msg_key_id
                              ? (getProxiedUrl(undefined, effectiveInstance, msg.msg_key_id, rawFileName, true) ?? null)
                              : (msg.media_url || null);

                            return (
                              <div className={`flex items-center gap-3 mb-2 p-3 rounded-2xl border transition-all ${meta.cardBg}`}>
                                <div className={`p-2.5 rounded-xl bg-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)] border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] shrink-0 ${meta.iconColor}`}>
                                  {meta.isSheet ? (
                                    <FileSpreadsheet className="w-6 h-6" />
                                  ) : meta.isArchive ? (
                                    <Archive className="w-6 h-6" />
                                  ) : (
                                    <FileText className="w-6 h-6" />
                                  )}
                                </div>

                                <div className="flex-1 min-w-0 text-right">
                                  <div className="font-bold text-[var(--text-main)] text-xs truncate dir-ltr text-right" title={rawFileName}>
                                    {rawFileName}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1">
                                    <span className={`text-[10px] px-2 py-0.2 rounded-full border font-bold uppercase ${meta.badge}`}>
                                      {meta.ext}
                                    </span>
                                    {msg.file_size && (
                                      <span className="text-[10px] text-n-400 font-mono">{msg.file_size}</span>
                                    )}
                                  </div>
                                </div>

                                <a
                                  href={proxied || '#'}
                                  download={rawFileName}
                                  className="p-2 rounded-xl bg-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] hover:bg-[color-mix(in_srgb,var(--ds-on-accent)_20%,transparent)] text-[var(--text-main)] shrink-0 shadow transition-colors flex items-center justify-center"
                                  title={`تحميل الملف باسمه الأصلي: ${rawFileName}`}
                                >
                                  <Download className="w-4 h-4" />
                                </a>
                              </div>
                            );
                          })()}

                          {/* ════════════════════════════════════════
                              🎵 صوت — مشغّل صوتي مخصص مع شريط الترددات القابل للضغط
                             ════════════════════════════════════════ */}
                          {isAudio && (() => {
                            const effectiveInstance = msg.line_id || convLineId || fallbackInstance;
                            // للرسائل الواردة: نبني رابط الوكيل من msg_key_id
                            // للرسائل الصادرة المؤقتة: نستخدم media_url مباشرةً (blob: أو proxy URL بعد الإرسال)
                            const proxied = msg.msg_key_id
                              ? (getProxiedUrl(undefined, effectiveInstance, msg.msg_key_id, 'voice_note.ogg') ?? null)
                              : (msg.media_url || null);
                            return (
                              <div className="mb-1">
                                {proxied ? (
                                  <AudioMessagePlayer
                                    src={proxied}
                                    msgId={msg.id}
                                    isOut={isOut}
                                  />
                                ) : (
                                  <div className="flex items-center gap-2 p-3 bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] rounded-xl text-xs text-[var(--accent)]">
                                    <Music className="w-5 h-5" />
                                    <span>تسجيل صوتي</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* ════════════════════════════════════════
                              🎥 فيديو — صورة مصغّرة + lightbox للتشغيل الكامل
                             ════════════════════════════════════════ */}
                          {isVideo && (() => {
                            const effectiveInstance = msg.line_id || convLineId || fallbackInstance;
                            const proxied = msg.msg_key_id
                              ? (getProxiedUrl(undefined, effectiveInstance, msg.msg_key_id, msg.body || 'video.mp4') ?? null)
                              : (msg.media_url || null);
                            return (
                              <div className="mb-1">
                                {proxied ? (
                                  <div
                                    className="relative rounded-2xl overflow-hidden cursor-pointer bg-[var(--bg-main)] border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] hover:opacity-95 transition-opacity w-[min(288px,100%)] max-w-full aspect-[4/3] max-h-48 flex items-center justify-center group"
                                    onClick={() => setLightboxMedia({ type: 'video', src: proxied, caption: msg.body })}
                                    title="اضغط لتشغيل مقطع الفيديو بشاشة كاملة"
                                  >
                                    {/* صورة مصغّرة: نستخدم #t=0.001 لإجبار المتصفح على تحميل الإطار الأول */}
                                    <video
                                      src={`${proxied}#t=0.001`}
                                      className="w-full h-full object-cover rounded-2xl bg-[var(--bg-main)]"
                                      preload="metadata"
                                      muted
                                    />
                                    {/* زر تشغيل أنيق فوق الفيديو */}
                                    <div className="absolute inset-0 flex items-center justify-center bg-[color-mix(in_srgb,var(--bg-main)_40%,transparent)] group-hover:bg-[color-mix(in_srgb,var(--bg-main)_20%,transparent)] transition-colors">
                                      <div className="w-14 h-14 rounded-full bg-[color-mix(in_srgb,var(--ds-on-accent)_90%,transparent)] flex items-center justify-center shadow-lg transform group-hover:scale-110 transition-transform">
                                        <svg
                                          className="w-6 h-6 text-[var(--accent)] ml-1"
                                          fill="currentColor"
                                          viewBox="0 0 24 24"
                                        >
                                          <polygon points="5,3 19,12 5,21" />
                                        </svg>
                                      </div>
                                    </div>
                                    {/* مدة الفيديو */}
                                    <span className="absolute bottom-2 right-2 text-[10px] text-[var(--ds-on-accent)] bg-[color-mix(in_srgb,var(--bg-main)_60%,transparent)] px-1.5 py-0.5 rounded-md font-mono">
                                      🎥 فيديو
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 p-3 bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] rounded-xl text-xs text-[var(--accent)]">
                                    <Video className="w-5 h-5" />
                                    <span>مقطع فيديو</span>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {/* ════════════════════════════════════════
                              📊 استطلاع رأي تفاعلي حي (Interactive Poll)
                             ════════════════════════════════════════ */}
                          {msg.media_type === 'poll' && (() => {
                            const poll = msg.poll_data || {
                              question: msg.body || 'استطلاع رأي تفاعلي',
                              options: [
                                { id: '1', text: '🤩 نعم، حاضر وجاهز!', votes: 5 },
                                { id: '2', text: 'أحتاج مراجعة المواد أولاً', votes: 2 },
                                { id: '3', text: 'سأنضم لاحقاً اليوم', votes: 1 }
                              ],
                              totalVotes: 8
                            };
                            const total = poll.options.reduce((sum, o) => sum + o.votes, 0) || 1;

                            return (
                              <div className="p-3.5 rounded-2xl bg-[color-mix(in_srgb,var(--accent)_50%,transparent)] border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] text-xs space-y-3 min-w-[min(260px,68vw)] max-w-sm shadow-xl">
                                <div className="flex items-center gap-2 text-[var(--accent)] font-bold text-sm">
                                  <span className="p-1 rounded-lg bg-[color-mix(in_srgb,var(--accent)_20%,transparent)] text-[var(--accent)]">📊</span>
                                  <span>{poll.question}</span>
                                </div>
                                <div className="space-y-2 pt-1">
                                  {poll.options.map((opt) => (
                                    <Button
                                      variant="ghost"
                                      key={opt.id}
                                      onClick={() => handleVotePoll(msg.id, opt.id)}
                                      className="w-full h-auto text-right p-2.5 rounded-xl border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] hover:border-[color-mix(in_srgb,var(--accent)_50%,transparent)] bg-[color-mix(in_srgb,var(--bg-main)_30%,transparent)] hover:bg-[color-mix(in_srgb,var(--accent)_30%,transparent)] flex-col items-stretch justify-start gap-1.5 font-normal"
                                    >
                                      <div className="flex items-center justify-between text-xs">
                                        <span className={`font-semibold ${opt.userVoted ? 'text-[var(--ok)] font-bold' : 'text-[var(--text-main)]'}`}>
                                          {opt.userVoted ? '✓ ' : ''}{opt.text}
                                        </span>
                                        <span className="text-[var(--accent)] font-mono text-[11px]">{opt.votes} صوت</span>
                                      </div>
                                      <div className="w-full bg-n-800 rounded-full h-1.5 overflow-hidden">
                                        <div
                                          className="bg-gradient-to-r from-[var(--accent)] to-[var(--ok)] h-full rounded-full transition-all duration-300"
                                          style={{ width: `${(opt.votes / total) * 100}%` }}
                                        />
                                      </div>
                                    </Button>
                                  ))}
                                </div>
                                <div className="flex items-center justify-between text-[10px] text-n-400 pt-1 border-t border-[color-mix(in_srgb,var(--ds-on-accent)_5%,transparent)]">
                                  <span>إجمالي الأصوات: {poll.totalVotes || total}</span>
                                  <span className="text-[var(--ok)] font-medium">تصويت فوري مباشر</span>
                                </div>
                              </div>
                            );
                          })()}

                          {/* بطاقة الموقع الجغرافي (Location) */}
                          {msg.media_type === 'location' && (
                            <a
                              href={
                                msg.location_data?.latitude && msg.location_data?.longitude
                                  ? `https://maps.google.com/?q=${msg.location_data.latitude},${msg.location_data.longitude}`
                                  : '#'
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`flex items-center gap-2.5 rounded-xl p-2.5 mb-1.5 border transition-colors ${
                                isOut
                                  ? 'bg-[color-mix(in_srgb,var(--ds-on-accent)_15%,transparent)] border-[color-mix(in_srgb,var(--ds-on-accent)_25%,transparent)] text-[var(--ds-on-accent)] hover:bg-[color-mix(in_srgb,var(--ds-on-accent)_20%,transparent)]'
                                  : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-main)] hover:border-[var(--primary)]'
                              }`}
                            >
                              <span className="w-10 h-10 rounded-full bg-[var(--bad)] text-[var(--ds-on-accent)] grid place-items-center shrink-0">
                                <MapPin className="w-5 h-5" />
                              </span>
                              <span className="min-w-0 flex-1 text-right">
                                <b className="block text-xs truncate">
                                  {msg.location_data?.name || 'موقع مُشارك'}
                                </b>
                                <span className="block text-[11px] opacity-80 truncate">
                                  {msg.location_data?.address || msg.body || 'اضغط لفتح الخريطة'}
                                </span>
                              </span>
                            </a>
                          )}

                          {/* بطاقة جهة اتصال مُشاركة (Contact) */}
                          {msg.media_type === 'contact' && (
                            <div
                              className={`flex items-center gap-2.5 rounded-xl p-2.5 mb-1.5 border ${
                                isOut
                                  ? 'bg-[color-mix(in_srgb,var(--ds-on-accent)_15%,transparent)] border-[color-mix(in_srgb,var(--ds-on-accent)_25%,transparent)] text-[var(--ds-on-accent)]'
                                  : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-main)]'
                              }`}
                            >
                              <span className="w-10 h-10 rounded-full bg-[var(--primary)] text-[var(--ds-on-accent)] grid place-items-center shrink-0">
                                <User className="w-5 h-5" />
                              </span>
                              <span className="min-w-0 flex-1 text-right">
                                <b className="block text-xs truncate">
                                  {msg.contact_data?.displayName || msg.body || 'جهة اتصال مُشاركة'}
                                </b>
                                {msg.contact_data?.phone && (
                                  <span dir="ltr" className="block text-[11px] opacity-80 font-mono truncate text-right">
                                    {msg.contact_data.phone}
                                  </span>
                                )}
                              </span>
                            </div>
                          )}

                          {/* بطاقة معاينة الرابط (Link Preview) */}
                          {msg.link_preview && (msg.link_preview.title || msg.link_preview.url) && (
                            <a
                              href={msg.link_preview.url || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`flex items-stretch rounded-xl overflow-hidden mb-1.5 border ${
                                isOut
                                  ? 'bg-[color-mix(in_srgb,var(--ds-on-accent)_15%,transparent)] border-[color-mix(in_srgb,var(--ds-on-accent)_25%,transparent)] text-[var(--ds-on-accent)]'
                                  : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-main)]'
                              }`}
                            >
                              <span className="w-1.5 bg-[var(--primary)] shrink-0" />
                              <span className="p-2 min-w-0 flex-1 text-right">
                                {msg.link_preview.title && (
                                  <b className="block text-xs leading-snug line-clamp-1">{msg.link_preview.title}</b>
                                )}
                                {msg.link_preview.description && (
                                  <span className="block text-[11px] opacity-80 line-clamp-2 mt-0.5">{msg.link_preview.description}</span>
                                )}
                                {msg.link_preview.domain && (
                                  <span dir="ltr" className="block text-[10px] opacity-65 mt-1 text-left font-mono">
                                    {msg.link_preview.domain}
                                  </span>
                                )}
                              </span>
                            </a>
                          )}

                          {/* النص الفعلي للرسالة — يظهر فقط إذا كان هناك نص حقيقي ولم يكن تسجيلاً صوتياً أو تصويتاً أو ملصقاً مع دعم فتح الروابط */}
                          {display.body && !isDoc && !isAudio && msg.media_type !== 'poll' && msg.media_type !== 'sticker' && msg.media_type !== 'location' && msg.media_type !== 'contact' && (
                            <p dir="auto" className={`whitespace-pre-wrap ${mobileDesign ? '' : 'mt-1'}`}>
                              {highlightRanges && highlightRanges.length
                                ? renderHighlightedBody(display.body, highlightRanges)
                                : streamWords && !isOut && (msg.media_type || 'text') === 'text'
                                  ? (
                                    <StreamingWords text={display.body}>
                                      {renderWhatsAppText(display.body)}
                                    </StreamingWords>
                                  )
                                  : renderWhatsAppText(display.body)}
                            </p>
                          )}

                          {/* التوقيع المنفصل ككتلة أنيقة تحت كل رسالة صادرة من فريقنا (فردية ومجموعة).
                              مظهر المدير: الخط والمربع يُطبَّقان على هذه الكتلة */}
                          {isOut && sigParts && (
                            <div
                              className="mt-2 px-2.5 py-1.5 rounded-xl bg-[color-mix(in_srgb,var(--accent)_10%,var(--card-bg))] border-t border-dashed border-[color-mix(in_srgb,var(--accent)_35%,transparent)] text-[11.5px] leading-snug text-right"
                              style={{ ...signatureFontStyle(sigAppearance), ...signatureBoxStyle(sigAppearance) }}
                            >
                              <div className="flex items-center gap-1.5 font-bold text-[var(--accent)]">
                            <span
                              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent)]"
                              aria-hidden
                            >
                              ✓
                            </span>
                                <span>{sigParts.name}</span>
                              </div>
                              {sigParts.lineLabel && (
                                <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{sigParts.lineLabel}</div>
                              )}
                            </div>
                          )}

                          {/* WP5: سطر التعريف — أفاتار مصغّر واسم ونقطة لون وخط (من التوقيع
                              المفكك) ثم الوقت وعلامات الإيصال الست؛ يظهر على آخر فقاعة
                              في المجموعة فقط، وكاملاً للفقاعة المنفردة */}
                          {(showMeta || Boolean(sigParts)) && (
                          <div
                            className={`flex items-center justify-end gap-1.5 text-[10px] opacity-75 tabular-nums ${mobileDesign ? 'mt-[2px]' : 'mt-1.5'}`}
                          >
                            {sigParts && (
                              <span
                                className="flex items-center gap-1.5 text-micro opacity-90 flex-1 min-w-0"
                                style={signatureFontStyle(sigAppearance)}
                              >
                                <Avatar name={sigParts.name} size={18} shape="circle" className="shrink-0" />
                                <span className="truncate font-medium">{sigParts.name}</span>
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--primary)]" aria-hidden />
                                {sigParts.lineLabel && (
                                  <span className="truncate">{sigParts.lineLabel}</span>
                                )}
                              </span>
                            )}
                            {showMeta && (
                              <>
                                {msg.is_edited && <span className="shrink-0 font-medium">معدّلة</span>}
                                <span>{msg.created_at}</span>
                                {isOut && (
                                  <MessageStatusTicks
                                    status={msg.status}
                                    onRetry={handleRetryMessage ? () => handleRetryMessage(msg) : undefined}
                                  />
                                )}
                              </>
                            )}
                          </div>
                          )}
                        </div>
                        </div>

                        {/* WP6: رقاقات التفاعلات تحت الفقاعة — الضغط على رقاقة فيها تفاعلنا يبدّله/يزيله */}
                        {msg.reactions && msg.reactions.length > 0 && (
                          <div className={`flex flex-wrap gap-1 mt-1 ${isOut ? 'justify-end' : 'justify-start'} ${convIsGroup && !isOut && isGroupFirst ? 'ms-10' : ''}`}>
                            {msg.reactions.map((r) => (
                              <Button
                                key={r.emoji}
                                variant="ghost"
                                disabled={!onReact || !msg.msg_key_id}
                                onClick={() => onReact && msg.msg_key_id && onReact(msg, r.mine ? '' : r.emoji)}
                                className={`h-6 min-h-0 px-1.5 rounded-full text-[11px] leading-none border [@media(hover:none)]:min-h-0 ${
                                  r.mine
                                    ? 'bg-[var(--accent-soft)] border-[var(--border-glow)]'
                                    : 'bg-[var(--card-bg)] border-[var(--border)]'
                                }`}
                                title={r.names.join('، ')}
                                aria-label={`${AR.chat.reactionBy} ${r.emoji} — ${r.names.join('، ')}`}
                              >
                                <span className="text-[13px]">{r.emoji}</span>
                                {r.count > 1 && <span className="tabular-nums">{r.count}</span>}
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
  );
}

export const MessageBubble = React.memo(MessageBubbleImpl);
