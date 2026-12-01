'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Send,
  Search,
  CheckCheck,
  Check,
  Phone,
  MoreVertical,
  Users,
  User,
  Sparkles,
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
  FileText,
  Image as ImageIcon,
  Music,
  Video,
  X,
  Download,
  FileUp,
  Trash2,
  StopCircle,
  Pin,
  PinOff,
  ListChecks,
  Star,
  Tags,
  Reply,
  ExternalLink,
  Share2,
  Copy,
  ClipboardList,
  FileSpreadsheet,
  Archive,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  PhoneCall,
  Plus,
  Ban,
  Fingerprint,
  MessageSquare,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useRouter } from 'next/navigation';
import { ConversationItem, ChatMessage, ConversationStatus } from '../../types';
import { supabase } from '../../lib/supabase';
import { INBOX_NUDGE_CHANNEL, INBOX_NUDGE_EVENT, INBOX_TYPING_CHANNEL, INBOX_TYPING_EVENT, jidKey } from '../../lib/inboxNudge';
import { Dialog } from '../overlay/Dialog';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import { AR } from '../../lib/i18n/ar';
import { findMatchesInMessages, type MessageMatch } from '../../lib/inbox/searchNormalize';
import { fetchConversationsBatch, pickDbId, type DbConversationBatchItem } from '../../lib/inbox/mergeBatch';
import { isMuteActive, muteUntilFor, type MuteDuration } from '../../lib/inbox/personalLists';
import * as bulk from '../../lib/inbox/bulkActions';
import { lockApi } from '../../lib/profile/lockSecurityClient';
import { apiFetch } from '../../lib/apiFetch';
import { buildClientCardText, type MeetingMode } from '../../lib/meetings/model';
import { BulkActionBar } from './BulkActionBar';
import { NewChatDialog, type NewChatStartPayload } from './NewChatDialog';
import { fetchTags } from '../../lib/hubDb';
import { toast } from '../common/Toaster';
import { getProxiedUrl, getFileCardMeta, formatMessageWithLinks } from '../../lib/inbox/messages';
import { AudioMessagePlayer } from './AudioMessagePlayer';
import { Button, IconButton } from '../ui';
import { ComposerInput, ComposerInputHandle } from './ComposerInput';
import { MessageBubbleActions } from './MessageBubble';
import { ConversationList } from './ConversationList';
import { useConversationList } from './useConversationList';
import type { ConversationFilterTab } from '../../lib/inbox/conversationList';
import { ConversationInfoPanel, type PanelContactInfo, type PanelMediaItem } from './ConversationInfoPanel';
import { UpcomingTasksCard } from '../../components/tasks/UpcomingTasksCard';
import { useMessages } from './useMessages';
import { resolveSendText } from '../../lib/inbox/signatureSend';
import { lineKindBadgeColor, STATUS_META, statusLabel } from '../../lib/inbox/uiMaps';
import { ConversationHeader } from './ConversationHeader';
import { ContactCard, type ContactCardChange } from './ContactCard';
import { ResolutionQueue } from './ResolutionQueue';
import { MessageList } from './MessageList';
import { Composer } from './Composer';
import { QuietHoursConfirmDialog } from './QuietHoursConfirmDialog';
import { LineBlockDialog } from './LineBlockDialog';
import { ForwardBulkDialog } from './ForwardBulkDialog';
import { PinDurationDialog } from './PinDurationDialog';
import { AttachmentSendDialog } from './AttachmentSendDialog';
import { MediaLightbox } from './MediaLightbox';
import { BatchSendDialog } from './BatchSendDialog';
import { ForwardMessageDialog } from './ForwardMessageDialog';
import { FavoritesDrawer } from './FavoritesDrawer';
import { LockPinDialog } from './LockPinDialog';
import { RequestAccessDialog } from './RequestAccessDialog';
import { GroupDetailsDrawer } from '../groups/GroupDetailsDrawer';
import type { GroupItem } from '../groups/groupsApi';
import { ConversationActions } from './ConversationActions';
import { ChatSearchBar } from './ChatSearchBar';
import { PinnedMessagesBar } from './PinnedMessagesBar';
import { useInboxData, type EvolutionInstanceSummary } from './useInboxData';
import { useFavorites } from './useFavorites';
import { useConversationTags } from './useConversationTags';
import { useWp6Interactions } from './useWp6Interactions';
import { useMessagePolling } from './useMessagePolling';
import { useConversationOps } from './useConversationOps';
import { useSendPipeline } from './useSendPipeline';
import { useAttachments } from './useAttachments';
import { useMessageActions } from './useMessageActions';
import { InboxTopRow } from './InboxTopRow';
import { Menu } from '../overlay/Menu';
import { isQuietHoursNow, ensureQuietHoursPolicy } from '../../lib/inbox/time';
// FIX-TAGS: المنتقي المصنّف الموحّد + سجل الحالات الديناميكي
import { TagPicker } from '../tags/TagPicker';
import {
  groupTagsByCategory, DEFAULT_CATEGORY, type TagCategoryDef,
} from '../../lib/tags/grouping';
import { setDynamicStatuses, getDynamicStatuses, type DynamicStatusDef } from '../../lib/inbox/uiMaps';


export function NativeChatInbox() {
  const { user, authStatus } = useApp();
  const router = useRouter();

  // CSAT-1: لوحة طلبات اعتماد الحلّ (طابور المشرف + طلباتي)
  const [resolutionQueueOpen, setResolutionQueueOpen] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const lastActiveConvIdRef = useRef<string>('');
  // Messages State (Real)
  // رسائل المحادثة المفتوحة وجلبها — خطاف مستخرج (المرحلة 8، القسم 14)
  const { messages, setMessages, loadingMessages, fetchMessagesForChat, currentMsgChatRef, activeChatJidRef, ownPhoneDigitsRef } = useMessages();
  const { ask } = useOverlay();
  // WP6: جسر دوال (المسودات/الكتابة) — تُعرَّف الكتلة الكاملة بعد activeConversation
  const wp6FnsRef = useRef<{ scheduleDraftSave: (t: string) => void; announceTyping: () => void }>({
    scheduleDraftSave: () => {},
    announceTyping: () => {},
  });

  // WP10: جسر اختيار المحادثة لطبقة البيانات (الرابط العميق) — يُحدَّث كل رسم
  const selectConvRef = useRef<(id: string) => void>(() => {});
  // WP10: جسر تسجيل القراءة — يملكه useMessagePolling ويقرأه useConversationOps
  const markReadRef = useRef<(chatJid: string) => void>(() => {});


  // UI & Input Controls
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterTab, setFilterTab] = useState<ConversationFilterTab>('all');
  // نص الرسالة المكتوبة: يُحفظ داخل ComposerInput (معزول) — الأب يحتفظ بمرجع وبـ «هل يوجد نص؟» فقط
  // حتى لا تُعاد رسم قائمة الرسائل كلها مع كل ضغطة مفتاح.
  const inputTextRef = useRef<string>('');
  const composerRef = useRef<ComposerInputHandle>(null);
  const [hasText, setHasText] = useState<boolean>(false);
  const handleComposerTextChange = useCallback((v: string) => {
    inputTextRef.current = v;
    setHasText(v.trim().length > 0);
    // WP6: مسودة خادمية مؤجلة + إعلان الكتابة للفريق (عبر جسر المرجع)
    wp6FnsRef.current.scheduleDraftSave(v);
    if (v.trim()) wp6FnsRef.current.announceTyping();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setComposerText = useCallback((v: string) => {
    composerRef.current?.setValue(v);
  }, []);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [includeSignature, setIncludeSignature] = useState<boolean>(true);
  const [showMobileChat, setShowMobileChat] = useState<boolean>(false);

  // لوحة تفاصيل المحادثة المنزلقة من اليسار (نقرة واحدة)
  const [infoPanelOpen, setInfoPanelOpen] = useState<boolean>(false);
  // ─── روابط عمق المفضلة/الإشعارات/اللوحة: ?chat=<jid> — يلتقط مرة واحدة ويستهلك عند ظهور المحادثة ───
  const pendingChatDeepLink = useRef<string | null>(
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('chat')
      : null
  );

  // م8-ج2: مراقبة حية للرابط — لأن router.push من الإشعار/اللوحة (أنت أصلاً في /inbox)
  // لا يعيد تحميل المكون، فلا يُلتقط الباراميتر الجديد بوسيلة الـ mount
  const [deepLinkTick, setDeepLinkTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof window === 'undefined') return;
      const fromUrl = new URLSearchParams(window.location.search).get('chat');
      if (fromUrl && fromUrl !== pendingChatDeepLink.current) {
        pendingChatDeepLink.current = fromUrl;
        setDeepLinkTick((t) => t + 1);
        // P16: لا مهلة قاتلة — الهدف المعلّق يبقى حياً حتى يكتمل تحميل القائمة
        // ويحسمه المستهلك في useInboxData (فتح أو رسالة خارج النطاق). مهلة
        // الخمس ثوانٍ القديمة كانت تُسقط الهدف إن تأخرت القائمة فلا تُفتح
        // المحادثة أبداً رغم وصولها لاحقاً.
      }
    }, 600);
    return () => clearInterval(interval);
  }, []);

  const [tagFilter, setTagFilter] = useState<string>(''); // فلتر وسم بالشريط العلوي
  // WP10: حالة الأقفال + مراجع القوائم الشخصية — تملكها الواجهة وتُمرَّر
  // مثبّتاتها/مراجعها إلى useInboxData (يكتبها loadPersonalLists) وإلى
  // خطافَي الأقفال والتحديد الجماعي.
  const [locksByJid, setLocksByJid] = useState<
    Record<string, { unlocked: boolean; expires_at: string | null }>
  >({});
  const locksRef = useRef<Record<string, { unlocked: boolean; expires_at: string | null }>>({});
  const [lockIdentity, setLockIdentity] = useState<{
    pin_set: boolean;
    credentials: { id: string; device_label: string }[];
  }>({ pin_set: false, credentials: [] });

  const pinsRef = useRef<Set<string>>(new Set());
  const archivesRef = useRef<Set<string>>(new Set());
  const mutesRef = useRef<Map<string, string>>(new Map());
  const unreadFlagsRef = useRef<Set<string>>(new Set());

  // WP10: طبقة البيانات مستخرجة إلى useInboxData — الحالة والدوال هناك
  const {
    availableStaff, instances, customLineTitles, setCustomLineTitles, linePhoneDigits,
    selectedInstanceName, setSelectedInstanceName, sendingLineInstance, setSendingLineInstance,
    loadingInstances, inboxesList, selectedInboxId, setSelectedInboxId, lineFilter, setLineFilter,
    readChatsSet, knownGroupJids, setKnownGroupJids, savedContactJids, setSavedContactJids,
    lastReadAtRef, conversations, setConversations, conversationsRef, loadingChats, chatsLoadError,
    activeConvId, setActiveConvId, readChatJids, setReadChatJids,
    signatureConfig, staffSignaturesList,
    loadInboxes, loadReadReceipts, fetchInstances, getLineDisplayTitle, fetchChats,
    loadPersonalLists, mergeDbTagsAndStatus, instancesRef,
  } = useInboxData({
    user,
    authStatus,
    setDeepLinkTick,
    pendingChatDeepLink,
    deepLinkTick,
    selectConvRef,
    personal: { pinsRef, archivesRef, mutesRef, unreadFlagsRef, locksRef, setLocksByJid, setLockIdentity },
  });

  // قاعدة صارمة: أي رسالة مرسلة من أي خط من خطوطنا تظهر في جهة الصادر دائماً.
  // مجموعة «خطوطنا» = أرقام hub.lines (phone_e164) + أرقام مالكي نسخ
  // Evolution المتصلة — بمفتاح القاعدة في DISPLAY-GROUP (2026-12-01).
  useEffect(() => {
    const digits = new Set<string>(linePhoneDigits);
    for (const inst of instances) {
      const d = (inst.ownerJid || '').replace(/[:@].*$/, '').replace(/\D/g, '');
      if (d) digits.add(d);
    }
    ownPhoneDigitsRef.current = digits;
  }, [instances, linePhoneDigits, ownPhoneDigitsRef]);

  // الصندوق الحالي المختار
  const currentInbox = useMemo(
    () => inboxesList.find((ib) => ib.id === selectedInboxId),
    [inboxesList, selectedInboxId]
  );

  // ─── قرار المالك: تعريف صلاحيات الأدوار بدقة ───
  // super_admin: وصول كامل لكل شيء — لا يرى أي نافذة طلب صلاحيات
  // sales_lead / manager / admin: مشرف في صناديقه المخصصة فقط
  // بقية الأدوار: موظف عادي — يرى محادثاته المسندة فقط

  const isSuperAdmin = useMemo(() => {
    return user?.role === 'super_admin';
  }, [user]);

  // الواجهة تُخفي ما لا يملك الموظف صلاحيته؛ الخادم يرفضه على أي حال (lib/serverAuth.ts)
  const can = (perm: string) => isSuperAdmin || (user?.permissions || []).includes(perm);

  // VO-2 (قرار المالك — الجولة 3): اجتماع عميل من شريط أدوات المحادثة.
  // ينشئ الاجتماع خادمياً (مرتبطاً بهذه المحادثة وجهة اتصالها)، ثم يرسل
  // بطاقة الرابط عبر API الإرسال نفسه الذي يستخدمه المؤلّف حرفياً
  // (POST /api/evolution/instances/{line}/messages — تخزين hub.messages
  // ومنطق الإرسال لا يُمسّان)، ثم يبلّغ نتيجة الإرسال الحقيقية ليُختم
  // صفّ التسليم في hub.meeting_deliveries.
  const handleClientMeeting = async (mode: MeetingMode) => {
    const conv = activeConversation;
    if (!conv?.db_id || conv.is_group) return;
    let meetingId: string | null = null;
    try {
      const createRes = await apiFetch('/api/meetings/client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: conv.db_id, mode }),
      });
      const createJson = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !createJson?.join_url) {
        notify({ title: createJson?.error || AR.meetings.createFailed, kind: 'error' });
        return;
      }
      meetingId = createJson.meeting?.id || null;
      const text = buildClientCardText({ mode, joinUrl: createJson.join_url });
      const line = conv.line_id || selectedInstanceName;
      const sendRes = await fetch(`/api/evolution/instances/${line}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: conv.chat_jid, text }),
      });
      const ok = sendRes.ok;
      let sendErr: string | undefined;
      if (!ok) {
        const e = await sendRes.json().catch(() => ({}));
        sendErr = e?.error || `HTTP ${sendRes.status}`;
      }
      if (meetingId) {
        await apiFetch('/api/meetings/client/report', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ meeting_id: meetingId, ok, error: sendErr }),
        }).catch(() => {});
      }
      notify(
        ok
          ? { title: AR.meetings.linkSent, kind: 'success' }
          : { title: AR.meetings.linkFailed, kind: 'error' }
      );
    } catch {
      notify({ title: AR.meetings.linkFailed, kind: 'error' });
    }
  };

  // isManager = تُستخدَم للتحقق من صلاحيات الإدارة العامة (مثل رؤية قائمة كل الموظفين)
  const isManager = useMemo(() => {
    return (
      isSuperAdmin ||
      user?.role === 'manager' ||
      user?.role === 'admin' ||
      user?.role === 'sales_lead'
    );
  }, [isSuperAdmin, user]);

  // isManagerInCurrentInbox = هل هذا المستخدم مشرف في الصندوق المفتوح حالياً؟
  // super_admin: دائماً نعم
  // sales_lead/manager/admin: نعم فقط إذا كان الصندوق ضمن صناديقه المخصصة
  const isManagerInCurrentInbox = useMemo(() => {
    if (isSuperAdmin) return true;
    if (user?.role === 'sales_lead' || user?.role === 'manager' || user?.role === 'admin') {
      if (!currentInbox) return false;
      return user?.assigned_inbox_ids?.includes(currentInbox.id) ?? false;
    }
    return false;
  }, [isSuperAdmin, user, currentInbox]);

  // التحقق هل الموظف غير مسند لأي صندوق محادثات
  const isStaffWithoutInboxes = useMemo(() => {
    if (isManager) return false;
    if (authStatus === 'loading') return false;
    return inboxesList.length === 0;
  }, [isManager, authStatus, inboxesList]);

  // الخطوط المتاحة والمسموح بها داخل الصندوق المختار فقط وفق جدول الداتابيز
  const availableInstances = useMemo(() => {
    if (isStaffWithoutInboxes) return [];
    let list = instances;

    // 1. إذا تم اختيار صندوق محدد: نقتصر حصراً على الخطوط المسجلة في هذا الصندوق بالداتابيز
    if (currentInbox) {
      const allowedBoxLines = currentInbox.line_ids || [];
      list = list.filter((inst) => allowedBoxLines.includes(inst.name));
    } else if (selectedInboxId === 'all') {
      // 2. إذا كان "كل الصناديق" والمستخدم موظف غير مدير ولديه صناديق: نقتصر على خطوط صناديقه المخصصة
      if (!isManager && inboxesList.length > 0) {
        const staffBoxLines = Array.from(new Set(inboxesList.flatMap((ib) => ib.line_ids || [])));
        list = list.filter((inst) => staffBoxLines.includes(inst.name));
      }
    }

    // 3. تقييد الموظف بخطوط line_access في الداتابيز
    if (!isManager && user?.assigned_instances && user.assigned_instances.length > 0) {
      list = list.filter((inst) => user.assigned_instances!.includes(inst.name));
    }

    return list;
  }, [instances, currentInbox, inboxesList, user, isManager, selectedInboxId, isStaffWithoutInboxes]);

  // قائمة المحادثات: النطاق والدمج والتصفية والعدّادات — مستخرجة إلى
  // useConversationList + lib/inbox/conversationList (المرحلة 6، القسم 14)
  const {
    inboxScopedConversations,
    allLinesCount,
    filteredConversations,
    counts: conversationCounts,
    lineCounts,
  } = useConversationList({
    conversations,
    currentInbox,
    inboxesList,
    selectedInboxId,
    user,
    isManager,
    isStaffWithoutInboxes,
    tagFilter,
    lineFilter,
    searchQuery,
    filterTab,
    getLineDisplayTitle,
  });

  // WP10: المفضلة مستخرجة إلى useFavorites
  const {
    favoritesDrawerOpen, setFavoritesDrawerOpen, favTab, setFavTab,
    favoritesList, setFavoritesList, loadFavoritesFromServer,
    handleToggleFavorite, handleOpenFavorite, handleRemoveFavorite,
  } = useFavorites({ pendingChatDeepLink, setDeepLinkTick, routerPush: (path: string) => router.push(path) });

  // م8-ج3: قائمة خيارات الجهة (اسم المحادثة قابل للنقر)
  const [contactMenuOpen, setContactMenuOpen] = useState(false);
  // إخفاء شريط الرسائل المثبتة لهذه الجلسة — X يخفي مؤقتاً ولا يلغي التثبيت
  const [pinsBarDismissed, setPinsBarDismissed] = useState<Record<string, boolean>>({});
  // نافذة اختيار وجهة التحويل الجماعي للرسائل المحددة
  const [forwardBulkTargetOpen, setForwardBulkTargetOpen] = useState(false);
  // طلب المالك: قائمة خيارات لكل مرسل داخل المجموعة
  const [senderMenu, setSenderMenu] = useState<{ msgId: string; name: string; jid: string; rawLid?: string; altJid?: string; x: number; y: number } | null>(null);
  // WP2 — قوائم الصف العلوي المدمج (اختيار الخط / فلتر الوسوم)

  // ─── تحسين أداء وسرعة النظام: عرض المحادثات التدريجي لمنع ثقل المتصفح ───
  // قاعدة المالك 2026-12-01: عرض القائمة 10 محادثات في المرة — أسطر
  // كبيرة واضحة، و«عرض المزيد» للعشر التالية (كانت 50 مضغوطة).
  const [visibleCount, setVisibleCount] = useState<number>(10);

  // إعادة ضبط عداد العرض التدريجي عند تغيير الفلاتر أو البحث
  useEffect(() => {
    setVisibleCount(10);
  }, [filterTab, lineFilter, searchQuery, selectedInboxId]);

  // ─── الخطوط المسموح للموظف الإرسال منها وفق ما تم ربطه به في قائمة تحكم الموظفين ───
  const allowedSendInstances = useMemo(() => {
    if (user?.assigned_instances && user.assigned_instances.length > 0) {
      const filtered = instances.filter((inst) => user.assigned_instances?.includes(inst.name));
      if (filtered.length > 0) return filtered;
    }
    if (user?.role === 'super_admin') {
      return instances;
    }
    return instances;
  }, [instances, user]);

  // --- حارس المخاطر (Risk Guard Engine State) ---
  const [consecutiveErrors, setConsecutiveErrors] = useState<number>(0);
  const [isBreakerTripped, setIsBreakerTripped] = useState<boolean>(false);
  const [quietConfirmOpen, setQuietConfirmOpen] = useState<boolean>(false);
  const [pendingSendText, setPendingSendText] = useState<string>('');
  const [lockedLinesMap, setLockedLinesMap] = useState<Record<string, string>>({});

  // ─── Lightbox: عرض الصور والفيديو في نافذة كاملة ───
  const [lightboxMedia, setLightboxMedia] = useState<{
    type: 'image' | 'video';
    src: string;
    caption?: string;
    /** ألبوم: القائمة الكاملة + الموضع — يفعّلان تنقّل العارض */
    items?: { type: 'image' | 'video'; src: string; caption?: string }[];
    index?: number;
  } | null>(null);

  // ─── لوحة الإيموجي (Emoji Picker) ───
  const [showEmojiPicker, setShowEmojiPicker] = useState<boolean>(false);

  // ─── تثبيت الرسائل (Pinned Messages) ───
  const [pinnedMessagesMap, setPinnedMessagesMap] = useState<Record<string, ChatMessage[]>>({});

  // ─── LOCK-DB (Q-029): قفل المحادثات الخادمي — الحالة من الخادم حصراً ───
  // خريطة أقفالي بمفتاح chat_jid (من GET /api/conversations/locks في دورة
  // القوائم الشخصية): unlocked = منحة فكّ سارية (30 دقيقة). لا localStorage
  // ولا رموز في المتصفح بعد اليوم — الأقفال المحلية القديمة لا تُقرأ.
  // ─── تحويل الرسائل (Forward Message) ───

  // ─── الرد باقتباس (Quoted Reply) ───
  const [replyingToMessage, setReplyingToMessage] = useState<ChatMessage | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // P8: ساعات الهدوء بالسياسة الموحّدة — تُجلب المخزّنة عند الإقلاع
  // (ensureQuietHoursPolicy) ويُعاد الحساب بوصولها؛ قبلها الافتراضي الآمن.
  const [quietHoursTick, setQuietHoursTick] = useState(0);
  useEffect(() => {
    let alive = true;
    void ensureQuietHoursPolicy().then(() => { if (alive) setQuietHoursTick((t) => t + 1); });
    return () => { alive = false; };
  }, []);
  const isQuietHoursActive = useMemo(() => isQuietHoursNow(), [quietHoursTick]);

  // Esc يغلق عارض الوسائط فعلياً (كان مكتوباً في نص الواجهة دون ربط)
  useEffect(() => {
    if (!lightboxMedia) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxMedia(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightboxMedia]);

  // Active conversation object (يبحث أولاً في القائمة المفلترة المدمجة)
  const activeConversation = useMemo(() => {
    if (!activeConvId) return null; // لا نفتح أي محادثة تلقائياً — يجب أن يختار المستخدم
    const inFiltered = filteredConversations.find(
      (c) => c.id === activeConvId || c.chat_jid === activeConvId.replace('unified__', '')
    );
    if (inFiltered) return inFiltered;
    const inRaw = conversations.find(
      (c) => c.id === activeConvId || activeConvId === `unified__${c.chat_jid}`
    );
    if (inRaw) return inRaw;
    return null; // لا نعود إلى أول محادثة أبداً
  }, [filteredConversations, conversations, activeConvId]);


  // WP10: وسوم/حالات المحادثة مستخرجة إلى useConversationTags
  const {
    dbTags, setDbTags, tagCategories, statusDefs, activeConvTagIds,
    activeWaTags, waTagRegistry,
    tagMenuOpen, setTagMenuOpen, tagDraftIds, setTagDraftIds,
    tagSaving, setTagSaving, handleToggleConversationTag,
  } = useConversationTags({ activeConversation, selectedInstanceName, setConversations });

  // WP10: تفاعلات WP6 مستخرجة إلى useWp6Interactions
  const {
    visibleMessages, hiddenMsgIds, chatSearchOpen, setChatSearchOpen,
    chatSearchQuery, setChatSearchQuery, chatSearchIndex, setChatSearchIndex,
    chatSearchMatches, chatSearchHighlights, customerTyping, staffTypingNames,
    goToSearchMatch, handleReactToMessage, handleDeleteForMe, handleDeleteForEveryone,
    persistDraft, draftsRef,
  } = useWp6Interactions({
    activeConversation, messages, setMessages, selectedInstanceName,
    user, ask, setComposerText, inputTextRef, wp6FnsRef,
  });

  // WP10: عمليات المحادثة مستخرجة إلى useConversationOps
  const {
    isContactSaved, setIsContactSaved, contactInfo, setContactInfo, resolvedPhone, setResolvedPhone,
    lineBlockModal, setLineBlockModal, sendLineMenuOpen, setSendLineMenuOpen,
    grantedLines, grantRequestState, groupMemberDigits, lineIdMap, lineKindMap,
    convGrants, setConvGrants, refreshGrants, getLineBadgeColor,
    pinModalOpen, pinModalMode, pinInput, setPinInput, pinConfirmInput, setPinConfirmInput,
    pinError, setPinError, pinBusy, pinModalBulk,
    selectMode, setSelectMode, selectedIds, setSelectedIds, bulkBusy, newChatOpen, setNewChatOpen,
    requestAccessModalOpen, setRequestAccessModalOpen, requestAccessSent, requestAccessSending,
    requestAccessError, requestAccessType, setRequestAccessType, requestAccessReason, setRequestAccessReason,
    requestTransferTargetId, setRequestTransferTargetId,
    panelMediaItems, lastIncomingLine, sendLineStatus, contentAccess, ownsConversationLine,
    reqSentType, setReqSentType, effectiveSendInstance,
    msgSelectionMode, setMsgSelectionMode, selectedMsgIds, setSelectedMsgIds,
    toggleMsgSelection, selectedMessages, handleBulkForward, handleBulkShare, handleBulkDelete,
    submitPermissionRequest, patchConversationDb,
    exitSelectMode, toggleSelectId, enterSelectModeWith, selectedTargets,
    handleBulkPinToggle, handleBulkArchiveToggle, handleBulkMute, handleBulkMarkRead,
    handleBulkMarkUnread, handleBulkAssign, handleBulkStatus, handleBulkTags, handleBulkTask,
    handleBulkLock, handleBulkTrash,
    lockInstanceOf, openPinSetup, openPinUnlock, closePinModal,
    handleLockConversation, handleRelockConversation, handleAdminForceUnlock, handlePinSetupConfirm,
    handlePinSetupWithFingerprint, fpAvailable, openPinSetupForUnlock,
    handlePinUnlockConfirm, handleFingerprintUnlock, handleRemoveLockWithPin, handleRemoveLockWithFingerprint,
    requestResolution, handleUpdateStatus, handleAssignStaff, submitAccessRequest, waitForConversationItem,
    setPinModalMode, setPinModalOpen, setRequestAccessSent, setRequestAccessSending, setRequestAccessError, setGrantRequestState, handleResetCircuitBreaker,
    handleChooseSendLine, handleQuickSaveContact,
  } = useConversationOps({
    user, activeConversation, conversations, setConversations, filteredConversations,
    selectedInstanceName, sendingLineInstance, setSendingLineInstance,
    allowedSendInstances, instances, isSuperAdmin, isManager, isManagerInCurrentInbox,
    currentInbox, locksByJid, lockIdentity, loadPersonalLists, fetchMessagesForChat,
    messages, setMessages, markReadRef,
    pinsRef, archivesRef, mutesRef, unreadFlagsRef, setActiveConvId,
    selectedInboxId, readChatsSet, lastReadAtRef,
    setReadChatJids, availableStaff, ask, conversationsRef, getLineDisplayTitle,
    pinnedMessagesMap, setPinnedMessagesMap, lockedLinesMap, setConsecutiveErrors, setIsBreakerTripped,
  });

  // WP10: دورة الرسائل والتمرير والقراءة مستخرجة إلى useMessagePolling
  const { handleMessagesScroll, markAsReadLocallyAndInDb, currentInstance } = useMessagePolling({
    activeConversation, activeConvId, contentAccess, selectedInstanceName,
    fetchMessagesForChat, currentMsgChatRef, messages, messagesContainerRef,
    messagesEndRef, fetchChats, user, selectedInboxId, setConversations,
    readChatsSet, lastReadAtRef, unreadFlagsRef,
    instancesRef, instances, activeChatJidRef, setMessages, setReadChatJids, conversationsRef,
  });
  markReadRef.current = markAsReadLocallyAndInDb;

  // تحديث فوري لحالات الإسناد والمنح عند اعتماد طلب من قائمة الإشعارات
  useEffect(() => {
    const onRefresh = () => {
      refreshGrants();
      if (conversationsRef.current.length > 0) {
        void mergeDbTagsAndStatus(conversationsRef.current);
      }
    };
    window.addEventListener('hub:conversations-refresh', onRefresh);
    return () => window.removeEventListener('hub:conversations-refresh', onRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshGrants, mergeDbTagsAndStatus]);

  // مزامنة فورية لحالة الإسناد والمنح عند فتح أي محادثة
  useEffect(() => {
    if (!activeConvId) return;
    const conv = conversationsRef.current.find((c) => c.id === activeConvId);
    if (conv) {
      refreshGrants();
      void mergeDbTagsAndStatus([conv]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConvId]);

  // WP10: خط الإرسال والمرفقات وإجراءات الرسائل — خطافات مستخرجة
  const {
    buildSignature, executeSendMessage, handleSendMessage, handleStartNewConversation,
    cannedList, cannedOpen, setCannedOpen, cannedSearch, setCannedSearch,
    handleInsertCanned, handleComposerKeyDown, expandCannedBody,
  } = useSendPipeline({
    user, activeConversation, selectedInstanceName, effectiveSendInstance,
    sendLineStatus, isSuperAdmin, signatureConfig, staffSignaturesList,
    getLineDisplayTitle, setMessages, setConversations,
    replyingToMessage, setReplyingToMessage, setComposerText, inputTextRef,
    setShowEmojiPicker, persistDraft, draftsRef,
    isSending, setIsSending, isBreakerTripped, setIsBreakerTripped,
    consecutiveErrors, setConsecutiveErrors, setQuietConfirmOpen, setPendingSendText,
    lockedLinesMap, fetchChats, waitForConversationItem, setActiveConvId,
    fetchMessagesForChat, setSendingLineInstance, includeSignature,
    selectConvRef, setLockedLinesMap, isQuietHoursActive,
  });
  const {
    fileInputRef, attachmentModalOpen, setAttachmentModalOpen,
    selectedAttachment, setSelectedAttachment, isSendingMedia, setIsSendingMedia,
    isRecordingVoice, handleFileInputChange, handleSendAttachment,
    batchAttachments, setBatchAttachments, multiSendModalOpen, setMultiSendModalOpen,
    isHdQuality, setIsHdQuality, batchCaption, setBatchCaption,
    handleMultiFileInputChange, handleSendBatchAttachments,
    handleAppendBatchFiles, handleExternalFiles,
    handleStartVoiceRecording, handleCancelVoiceRecording, handleStopAndSendVoiceRecording,
  } = useAttachments({
    activeConversation, selectedInstanceName, effectiveSendInstance,
    isBreakerTripped, setMessages, setConversations, setConsecutiveErrors, user,
  });
  // ─── سحب وإفلات + لصق الملفات (ChatHUB v2 بند 2): أي ملف خارجي يفتح
  // معاينة الإرسال الإلزامية (مفرد/دفعة) قبل أي إرسال — لا إرسال مباشر.
  const [dragActive, setDragActive] = useState<boolean>(false);
  const handleChatDragOver = (e: React.DragEvent) => {
    if (!activeConversation) return;
    if (Array.from(e.dataTransfer?.types || []).includes('Files')) {
      e.preventDefault();
      setDragActive(true);
    }
  };
  const handleChatDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    if (!activeConversation) return;
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) void handleExternalFiles(files);
  };
  const handleChatPaste = (e: React.ClipboardEvent) => {
    if (!activeConversation) return;
    const files = e.clipboardData?.files;
    if (files && files.length > 0) {
      e.preventDefault();
      void handleExternalFiles(files);
    }
  };

  const {
    pinnedIndex, setPinnedIndex, pinModalMsg, setPinModalMsg,
    persistPins, handlePinMessage, handleUnpinMessage,
    forwardModalMsg, setForwardModalMsg, forwardSearch, setForwardSearch,
    handleForwardMessage, handleVotePoll, handleRetryMessage,
    bubbleActions, favoriteMsgIds,
  } = useMessageActions({
    activeConversation, messages, setMessages, selectedInstanceName,
    conversations, allowedSendInstances, handleToggleFavorite, setComposerText,
    pinnedMessagesMap, setPinnedMessagesMap, setReplyingToMessage, setLightboxMedia,
    toggleMsgSelection, setMsgSelectionMode, setSelectedMsgIds,
    handleReactToMessage, handleDeleteForMe, handleDeleteForEveryone,
    favoritesList, isSending, setIsSending, getLineDisplayTitle, setSenderMenu,
  });

  const handleSelectConversation = (id: string) => {
    pendingChatDeepLink.current = null; // اختيار المستخدم اليدوي يلغي أي رابط عميق معلق
    setActiveConvId(id);
    setShowMobileChat(true);

    // تصفير فوري لحظي للعداد محلياً وفي الداتابيز بمجرد النقر على المحادثة
    const clicked = conversations.find((c) => c.id === id || id === `unified__${c.chat_jid}`);
    if (clicked) {
      markAsReadLocallyAndInDb(clicked.chat_jid);
      if (clicked.line_id) {
        setSendingLineInstance(clicked.line_id);
      }
    }
  };

  selectConvRef.current = handleSelectConversation;

  // ─── قائمة إجراءات صف المحادثة (قاعدة 2026-12-01) ───
  // تفتح بالضغطة المستمرة على الجوال أو النقر الأيمن على سطح المكتب:
  // تثبيت/إلغاء تثبيت (مسارات WP8، حدّ 10 خادمي)، أرشفة، تحديد متعدد
  // (WP9)، وحذف نهائي من ChatHUB بتأكيد ask() الموحّد.
  const [rowMenu, setRowMenu] = useState<{ conv: ConversationItem; x: number; y: number } | null>(null);

  const rowTargetOf = (conv: ConversationItem): bulk.BulkTarget => ({
    id: conv.id,
    chat_jid: conv.chat_jid,
    instance: conv.line_id || selectedInstanceName,
    title: conv.title,
    db_id: conv.db_id,
    is_group: !!conv.is_group,
    is_pinned: !!conv.is_pinned,
    is_archived: !!conv.is_archived,
  });

  const patchConvFlagByJid = (jid: string, patch: Partial<ConversationItem>) => {
    setConversations((prev) => prev.map((c) => (c.chat_jid === jid ? { ...c, ...patch } : c)));
  };

  const handleRowPinToggle = async (conv: ConversationItem) => {
    const target = rowTargetOf(conv);
    try {
      if (conv.is_pinned) {
        await bulk.unpinAction(fetch)(target);
        pinsRef.current.delete(conv.chat_jid);
        patchConvFlagByJid(conv.chat_jid, { is_pinned: false });
        notify({ title: 'أُلغي تثبيت المحادثة', kind: 'success' });
      } else {
        await bulk.pinAction(fetch)(target);
        pinsRef.current.add(conv.chat_jid);
        patchConvFlagByJid(conv.chat_jid, { is_pinned: true });
        notify({ title: 'ثُبّتت المحادثة أعلى القائمة', kind: 'success' });
      }
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر تغيير تثبيت المحادثة', kind: 'error' });
    }
  };

  const handleRowArchiveToggle = async (conv: ConversationItem) => {
    const target = rowTargetOf(conv);
    try {
      if (conv.is_archived) {
        await bulk.unarchiveAction(fetch)(target);
        archivesRef.current.delete(conv.chat_jid);
        patchConvFlagByJid(conv.chat_jid, { is_archived: false });
        notify({ title: 'أُخرجت المحادثة من الأرشيف', kind: 'success' });
      } else {
        await bulk.archiveAction(fetch)(target);
        archivesRef.current.add(conv.chat_jid);
        patchConvFlagByJid(conv.chat_jid, { is_archived: true });
        notify({ title: 'أُرشفت المحادثة', kind: 'success' });
      }
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر تغيير أرشفة المحادثة', kind: 'error' });
    }
  };

  const handleRowDelete = async (conv: ConversationItem) => {
    const res = await ask({
      title: 'نقل المحادثة إلى سلة المحذوفات؟',
      body: conv.is_group
        ? `ستُنقل «${conv.title}» بكل نسخها على خطوطنا إلى سلة المحذوفات وتختفي من الصناديق. يمكن استعادتها في أي وقت من قسم السلة في الإعدادات. مجموعة واتساب نفسها على الهواتف لن تُمسّ.`
        : `ستُنقل محادثة «${conv.title}» إلى سلة المحذوفات وتختفي من الصناديق. يمكن استعادتها في أي وقت من قسم السلة في الإعدادات. واتساب نفسه لن يُمسّ.`,
      confirmLabel: 'نقل إلى السلة',
      cancelLabel: 'إلغاء',
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      const r = await fetch('/api/conversations/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_jid: conv.chat_jid,
          instance: conv.line_id || selectedInstanceName,
          title: conv.title,
        }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof data?.error === 'string' && data.error ? data.error : 'تعذّر حذف المحادثة');
      // إزالة فورية من الواجهة: كل عناصر هذا الـjid (نسخ الخطوط) +
      // علم السلة محلياً حتى لا تعود مع دورة الدمج التالية
      setConversations((prev) =>
        prev.map((c) => (c.chat_jid === conv.chat_jid ? { ...c, is_trashed: true } : c))
      );
      if (activeConversation?.chat_jid === conv.chat_jid) {
        setActiveConvId('');
        setShowMobileChat(false);
      }
      notify({ title: 'نُقلت المحادثة إلى سلة المحذوفات', kind: 'success' });
      void fetchChats();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر حذف المحادثة', kind: 'error' });
    }
  };


  // أدوات المحادثة الكاملة — تعيش داخل سلايد التفاصيل (واجهة ترويسة نظيفة)
  const convActions = activeConversation ? (
    <ConversationActions
      activeConversation={activeConversation}
      isManager={isManager}
      availableStaff={availableStaff}
      handleAssignStaff={handleAssignStaff}
      statusDefs={statusDefs}
      handleUpdateStatus={handleUpdateStatus}
      statusSelectDisabled={!can('inbox.change_status') && activeConversation.assigned_staff_id !== user?.id}
      isContactSaved={isContactSaved}
      handleQuickSaveContact={handleQuickSaveContact}
      setIsContactSaved={setIsContactSaved}
      dbTags={dbTags}
      waTags={activeWaTags}
      tagCategories={tagCategories}
      activeConvTagIds={activeConvTagIds}
      tagDraftIds={tagDraftIds}
      setTagDraftIds={setTagDraftIds}
      tagMenuOpen={tagMenuOpen}
      setTagMenuOpen={setTagMenuOpen}
      tagSaving={tagSaving}
      setTagSaving={setTagSaving}
      handleToggleConversationTag={handleToggleConversationTag}
      refreshDbTags={() => {
        fetchTags()
          .then((rows) => setDbTags(
            rows
              .filter((t) => t.is_active !== false)
              .map((t) => ({ id: t.id, name: t.name, hex_color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))
          ))
          .catch(() => {});
      }}
      favoritesList={favoritesList}
      handleToggleFavorite={handleToggleFavorite}
      setFavoritesDrawerOpen={setFavoritesDrawerOpen}
      selectedInstanceName={selectedInstanceName}
      locksByJid={locksByJid}
      lockIdentity={lockIdentity}
      setPinError={setPinError}
      setPinInput={setPinInput}
      handleRelockConversation={handleRelockConversation}
      openPinUnlock={openPinUnlock}
      openPinSetup={openPinSetup}
      handleLockConversation={handleLockConversation}
    />
  ) : null;


  // ─── إدراج إيموجي في مربع النص ───
  const handleInsertEmoji = (emoji: string) => {
    setComposerText(inputTextRef.current + emoji);
    setShowEmojiPicker(false);
    composerRef.current?.focus();
  };

  // WP5: بطاقة جهة الاتصال العائمة (G15) + تحديث المحادثة النشطة بعد الحفظ
  const [contactCardOpen, setContactCardOpen] = useState(false);
  // P6: درج إدارة المجموعة يُفتح من ترويسة المحادثة (الدرج نفسه من وحدة الإدارة)
  const [groupManageItem, setGroupManageItem] = useState<GroupItem | null>(null);
  const openGroupManage = useCallback(async () => {
    const conv = activeConversation;
    if (!conv?.is_group) return;
    try {
      const res = await fetch(`/api/groups?jid=${encodeURIComponent(conv.chat_jid)}`, { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error || 'فشل جلب بيانات المجموعة');
      const item = (json.groups || []).find((g: GroupItem) => g.group_jid === conv.chat_jid);
      if (!item) {
        notify({ title: 'بيانات هذه المجموعة غير متزامنة بعد — زامِن المجموعات من وحدة الإدارة أولاً', kind: 'error' });
        return;
      }
      setGroupManageItem(item);
    } catch (e: any) {
      notify({ title: e?.message || 'فشل جلب بيانات المجموعة', kind: 'error' });
    }
  }, [activeConversation]);
  const activeConversationId = activeConversation?.id;
  const patchActiveConversation = useCallback(
    (patch: Partial<ConversationItem>) => {
      if (!activeConversationId) return;
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConversationId ? { ...c, ...patch } : c))
      );
    },
    [activeConversationId]
  );

  // انعكاس حفظ البطاقة فوراً: حالة الحفظ + الاسم/الصورة الجديدان في
  // الترويسة والقائمة واللوحة (عقد onChanged في البطاقة المشتركة)
  const handleContactCardChanged = useCallback(
    (change: ContactCardChange) => {
      setIsContactSaved(change.saved);
      if (change.contact) {
        const patch: Partial<ConversationItem> = {};
        if (change.contact.display_name) patch.title = change.contact.display_name;
        if (change.contact.avatar_url) patch.avatar_url = change.contact.avatar_url;
        if (Object.keys(patch).length > 0) patchActiveConversation(patch);
      }
    },
    [patchActiveConversation]
  );

  // WP5: إعادة محاولة رسالة فاشلة — طبقة عرض فقط: تُزال الفقاعة الفاشلة
  // ويعود نصها إلى المؤلّف ليُرسَل من جديد عبر مسار الإرسال القائم نفسه
  // (منطق الإرسال لا يُمسّ). الوسائط بلا نص فتُحذف مع تنبيه بإعادة الإرفاق.

  // WP9: قيم مشتقة للرسم — أهداف التحديد الحالية، خيارات الحالة الجماعية
  // (نظام + مخصّصة، بلا «محلولة»)، وخطوط نافذة المحادثة الجديدة.
  const selTargetsNow = selectedTargets();
  const bulkAllPinned = selTargetsNow.length > 0 && selTargetsNow.every((t) => t.is_pinned);
  const bulkAllArchived = selTargetsNow.length > 0 && selTargetsNow.every((t) => t.is_archived);
  const bulkStatusOptions = [
    ...Object.keys(STATUS_META)
      .filter((k) => k !== 'resolved')
      .map((k) => ({ key: k, label: statusLabel(k as ConversationStatus) })),
    ...getDynamicStatuses()
      .filter((d) => !d.is_system && d.key !== 'resolved')
      .map((d) => ({ key: d.key, label: d.title_ar })),
  ];
  const newChatLines = instances.map((inst) => ({
    name: inst.name,
    title: inst.profileName || inst.name,
    allowed: inst.connectionStatus === 'open',
    reason: inst.connectionStatus === 'open' ? undefined : 'الخط غير متصل حالياً',
  }));
  /** «تحديد كل الظاهر»: نفس ترتيب العرض في القائمة (المثبتة أولاً) وبحدّ نافذة العرض */
  const selectAllVisibleIds = () => {
    const pinnedFirst = filteredConversations.some((c) => c.is_pinned)
      ? [
          ...filteredConversations.filter((c) => c.is_pinned),
          ...filteredConversations.filter((c) => !c.is_pinned),
        ]
      : filteredConversations;
    setSelectedIds(new Set(pinnedFirst.slice(0, visibleCount).map((c) => c.id)));
  };

  return (
    <div className="flex flex-col h-full min-h-0 rounded-3xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-2xl relative transition-colors duration-200">
      
      {/* حارس المخاطر انتقل لشريط الحالة العلوي بجانب «النظام متصل ونشط» — نافذة تأكيد الإرسال تبقى هنا */}

      {isBreakerTripped && (
        <div className="bg-rose-950/90 border-b border-rose-600/50 px-4 py-2 flex items-center justify-between text-xs text-rose-200">
          <div className="flex items-center gap-2">
            <ZapOff className="w-4 h-4 text-rose-400 animate-bounce" />
            <span className="font-bold">قاطع الدائرة مفعّل!</span>
            <span className="text-[11px] text-rose-300">تم تعليق الإرسال التلقائي بعد 3 أخطاء متتالية لحماية خط واتساب.</span>
          </div>
          <Button
            variant="primary"
            onClick={handleResetCircuitBreaker}
            className="h-auto gap-1.5 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة ضبط القاطع</span>
          </Button>
        </div>
      )}

      {/* Main Chat Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden relative">
        {/* عمود القائمة — WP2: 360px ثابت على سطح المكتب (لا يختفي إلا على شاشات الهواتف الأصغر من md) */}
        <div
          className={`w-full md:w-list md:min-w-[var(--list-w)] md:max-w-[var(--list-w)] flex flex-col shrink-0 border-l border-[var(--border-subtle)] bg-[var(--card-bg)] ${
            showMobileChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          <InboxTopRow
            user={user}
            inboxesList={inboxesList}
            selectedInboxId={selectedInboxId}
            setSelectedInboxId={setSelectedInboxId}
            setLineFilter={setLineFilter}
            lineFilter={lineFilter}
            instances={instances}
            conversations={conversations}
            getLineDisplayTitle={getLineDisplayTitle}
            tagFilter={tagFilter}
            setTagFilter={setTagFilter}
            dbTags={dbTags}
            waTags={waTagRegistry}
            tagCategories={tagCategories}
            can={can}
            setNewChatOpen={setNewChatOpen}
            setResolutionQueueOpen={setResolutionQueueOpen}
            availableInstances={availableInstances}
            lineCounts={lineCounts}
            allLinesCount={allLinesCount}
          />

        {/* Right Pane: Real Conversations List */}
        <ConversationList
          mobileChatOpen={showMobileChat}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          filterTab={filterTab}
          onFilterTabChange={setFilterTab}
          counts={conversationCounts}
          loadingChats={loadingChats}
          hasAnyConversations={conversations.length > 0}
          isStaffWithoutInboxes={isStaffWithoutInboxes}
          conversations={filteredConversations}
          visibleCount={visibleCount}
          onLoadMore={() => setVisibleCount((prev) => Math.min(prev + 10, filteredConversations.length))}
          activeConvId={activeConvId}
          onSelect={handleSelectConversation}
          getLineDisplayTitle={getLineDisplayTitle}
          multiLine={lineFilter === 'all'}
          loadError={chatsLoadError}
          onRetry={() => fetchChats()}
          getLineBadgeColor={getLineBadgeColor}
          selectMode={selectMode}
          selectedIds={selectedIds}
          onToggleSelect={toggleSelectId}
          onLongPressRow={enterSelectModeWith}
          onRowActionMenu={(conv, pos) => setRowMenu({ conv, x: pos.x, y: pos.y })}
          onEnterSelectMode={() => {
            setSelectMode(true);
            setSelectedIds(new Set());
          }}
          selectionBar={(
            <BulkActionBar
              count={selectedIds.size}
              busy={bulkBusy}
              isManager={isManager}
              isSuperAdmin={isSuperAdmin}
              canTrash={can('inbox.delete')}
              allPinned={bulkAllPinned}
              allArchived={bulkAllArchived}
              statusOptions={bulkStatusOptions}
              staffOptions={availableStaff
                .filter((s) => s.id)
                .map((s) => ({ id: s.id, name: s.name }))}
              tags={dbTags.map((t) => ({
                id: t.id,
                name: t.name,
                color: t.hex_color,
                scope: t.scope,
                category_key: t.category_key ?? null,
                count: t.count,
              }))}
              tagCategories={tagCategories}
              onExit={exitSelectMode}
              onSelectAllVisible={selectAllVisibleIds}
              onClear={() => setSelectedIds(new Set())}
              onPinToggle={handleBulkPinToggle}
              onArchiveToggle={handleBulkArchiveToggle}
              onMute={(d) => void handleBulkMute(d)}
              onUnmute={() => void handleBulkMute('unmute')}
              onMarkRead={() => void handleBulkMarkRead()}
              onMarkUnread={() => void handleBulkMarkUnread()}
              onAssign={(staffId) => void handleBulkAssign(staffId)}
              onStatus={(key) => void handleBulkStatus(key)}
              onTags={(ids, mode) => void handleBulkTags(ids, mode)}
              onTask={(title) => void handleBulkTask(title)}
              onLock={handleBulkLock}
              onTrash={() => void handleBulkTrash()}
            />
          )}
        />

        {/* قائمة إجراءات صف المحادثة — ضغطة مستمرة/نقر أيمن (2026-12-01) */}
        <Menu
          open={!!rowMenu}
          onClose={() => setRowMenu(null)}
          ariaLabel="إجراءات المحادثة"
          className="w-60"
          style={
            rowMenu
              ? {
                  right: Math.max(8, window.innerWidth - rowMenu.x - 8),
                  top: Math.min(rowMenu.y, window.innerHeight - 300),
                }
              : undefined
          }
        >
          {rowMenu && (
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  const c = rowMenu.conv;
                  setRowMenu(null);
                  void handleRowPinToggle(c);
                }}
                className="w-full h-auto justify-start gap-2 px-3 py-2.5 text-right text-sm text-[var(--text-main)] hover:bg-[var(--card-elevated)]"
              >
                {rowMenu.conv.is_pinned ? <PinOff className="h-4 w-4 shrink-0" /> : <Pin className="h-4 w-4 shrink-0" />}
                <span className="flex-1">{rowMenu.conv.is_pinned ? 'إلغاء تثبيت المحادثة' : 'تثبيت المحادثة أعلى القائمة'}</span>
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const c = rowMenu.conv;
                  setRowMenu(null);
                  void handleRowArchiveToggle(c);
                }}
                className="w-full h-auto justify-start gap-2 px-3 py-2.5 text-right text-sm text-[var(--text-main)] hover:bg-[var(--card-elevated)]"
              >
                <Archive className="h-4 w-4 shrink-0" />
                <span className="flex-1">{rowMenu.conv.is_archived ? 'إخراج من الأرشيف' : 'أرشفة المحادثة'}</span>
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  const c = rowMenu.conv;
                  setRowMenu(null);
                  enterSelectModeWith(c.id);
                }}
                className="w-full h-auto justify-start gap-2 px-3 py-2.5 text-right text-sm text-[var(--text-main)] hover:bg-[var(--card-elevated)]"
              >
                <ListChecks className="h-4 w-4 shrink-0" />
                <span className="flex-1">تحديد متعدد</span>
              </Button>
              {can('inbox.delete') && (
              <Button
                variant="ghost"
                onClick={() => {
                  const c = rowMenu.conv;
                  setRowMenu(null);
                  void handleRowDelete(c);
                }}
                className="w-full h-auto justify-start gap-2 px-3 py-2.5 text-right text-sm text-[var(--bad,#e5484d)] hover:bg-[var(--card-elevated)]"
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span className="flex-1">نقل المحادثة إلى سلة المحذوفات</span>
              </Button>
              )}
            </>
          )}
        </Menu>
        </div>

        {/* Left/Center Pane: Active Chat */}
        <div
          className={`chat-surface relative flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--bg-main)] ${
            showMobileChat ? 'flex' : 'hidden md:flex'
          }`}
          onDragOver={handleChatDragOver}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleChatDrop}
          onPaste={handleChatPaste}
        >
          {dragActive && activeConversation && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-purple-950/70 border-2 border-dashed border-purple-400 rounded-none pointer-events-none text-center">
              <FileUp className="w-10 h-10 text-purple-300" />
              <p className="text-sm font-bold text-white">أفلت الملفات لإرفاقها بهذه المحادثة</p>
              <p className="text-[11px] text-purple-200">ستظهر معاينة للترتيب والتعليق قبل أي إرسال</p>
            </div>
          )}
          {activeConversation ? (
            <>
              <ConversationHeader
                activeConversation={activeConversation}
                contactMenuOpen={contactMenuOpen}
                setContactMenuOpen={setContactMenuOpen}
                isContactSaved={isContactSaved}
                handleQuickSaveContact={handleQuickSaveContact}
                handleToggleFavorite={handleToggleFavorite}
                selectedInstanceName={selectedInstanceName}
                msgSelectionMode={msgSelectionMode}
                setMsgSelectionMode={setMsgSelectionMode}
                setSelectedMsgIds={setSelectedMsgIds}
                infoPanelOpen={infoPanelOpen}
                setInfoPanelOpen={setInfoPanelOpen}
                setShowMobileChat={setShowMobileChat}
                setTagMenuOpen={setTagMenuOpen}
                onOpenContactCard={() => setContactCardOpen(true)}
                typingLabel={
                  customerTyping
                    ? AR.chat.typingCustomer
                    : staffTypingNames.length
                      ? staffTypingNames.join('، ') + ' ' + AR.chat.typingStaff
                      : null
                }
                onOpenSearch={() => setChatSearchOpen(true)}
                onClientMeeting={
                  !activeConversation.is_group && activeConversation.db_id && can('meetings.create')
                    ? handleClientMeeting
                    : undefined
                }
                onOpenGroupManage={
                  activeConversation.is_group && can('groups.view') ? openGroupManage : undefined
                }
              />

              {/* WP6: شريط البحث داخل المحادثة (عدّاد + أسهم + تظليل) */}
                            {chatSearchOpen && (
                <ChatSearchBar
                  chatSearchQuery={chatSearchQuery}
                  setChatSearchQuery={setChatSearchQuery}
                  setChatSearchIndex={setChatSearchIndex}
                  chatSearchMatches={chatSearchMatches}
                  chatSearchIndex={chatSearchIndex}
                  goToSearchMatch={goToSearchMatch}
                  setChatSearchOpen={setChatSearchOpen}
                />
              )}

              {activeConversation && (pinnedMessagesMap[activeConversation.id]?.length || 0) > 0 && (
                <PinnedMessagesBar
                  pins={pinnedMessagesMap[activeConversation.id]}
                  pinnedIndex={pinnedIndex}
                  setPinnedIndex={setPinnedIndex}
                  dismissed={!!pinsBarDismissed[activeConversation.id]}
                  onDismiss={() => setPinsBarDismissed((prev) => ({ ...prev, [activeConversation.id]: true }))}
                  onShow={() => setPinsBarDismissed((prev) => ({ ...prev, [activeConversation.id]: false }))}
                  onUnpin={handleUnpinMessage}
                  messagesContainerRef={messagesContainerRef}
                />
              )}

{/* Messages Feed */}
              <MessageList
                messagesContainerRef={messagesContainerRef}
                handleMessagesScroll={handleMessagesScroll}
                messagesEndRef={messagesEndRef}
                activeConversation={activeConversation}
                lockGate={
                  !!activeConversation &&
                  !!locksByJid[activeConversation.chat_jid] &&
                  !locksByJid[activeConversation.chat_jid].unlocked
                }
                isSuperAdmin={isSuperAdmin}
                onAdminForceUnlock={
                  activeConversation
                    ? () => { void handleAdminForceUnlock(activeConversation); }
                    : undefined
                }
                contentAccess={contentAccess}
                reqSentType={reqSentType}
                submitPermissionRequest={submitPermissionRequest}
                setPinError={setPinError}
                setPinInput={setPinInput}
                setPinModalMode={setPinModalMode}
                setPinModalOpen={setPinModalOpen}
                setRequestAccessSent={setRequestAccessSent}
                setRequestAccessSending={setRequestAccessSending}
                setRequestAccessError={setRequestAccessError}
                setRequestAccessReason={setRequestAccessReason}
                setRequestAccessType={setRequestAccessType}
                setRequestAccessModalOpen={setRequestAccessModalOpen}
                loadingMessages={loadingMessages}
                messages={visibleMessages}
                searchHighlights={chatSearchHighlights}
                favoriteMsgIds={favoriteMsgIds}
                msgSelectionMode={msgSelectionMode}
                selectedMsgIds={selectedMsgIds}
                bubbleActions={bubbleActions}
                selectedInstanceName={selectedInstanceName}
                customerTyping={customerTyping}
                lineLabels={Object.fromEntries(instances.map((i) => [i.name, getLineDisplayTitle(i.name)]))}
              />

              <Composer
                msgSelectionMode={msgSelectionMode}
                selectedMsgIds={selectedMsgIds}
                selectedMessages={selectedMessages}
                can={can}
                handleBulkShare={handleBulkShare}
                handleBulkDelete={handleBulkDelete}
                setForwardBulkTargetOpen={setForwardBulkTargetOpen}
                setMsgSelectionMode={setMsgSelectionMode}
                setSelectedMsgIds={setSelectedMsgIds}
                activeConversation={activeConversation}
                contentAccess={contentAccess}
                ownsConversationLine={ownsConversationLine}
                reqSentType={reqSentType}
                submitPermissionRequest={submitPermissionRequest}
                isManager={isManager}
                user={user}
                currentInbox={currentInbox}
                sendLineStatus={sendLineStatus}
                effectiveSendInstance={effectiveSendInstance}
                lineHealth={Object.fromEntries(instances.map((i) => [i.name, i.connectionStatus]))}
                lineIdMap={lineIdMap}
                grantRequestState={grantRequestState}
                setGrantRequestState={setGrantRequestState}
                replyingToMessage={replyingToMessage}
                setReplyingToMessage={setReplyingToMessage}
                isRecordingVoice={isRecordingVoice}
                handleCancelVoiceRecording={handleCancelVoiceRecording}
                handleStopAndSendVoiceRecording={handleStopAndSendVoiceRecording}
                isSendingMedia={isSendingMedia}
                handleSendMessage={handleSendMessage}
                fileInputRef={fileInputRef}
                handleMultiFileInputChange={handleMultiFileInputChange}
                cannedOpen={cannedOpen}
                setCannedOpen={setCannedOpen}
                cannedSearch={cannedSearch}
                setCannedSearch={setCannedSearch}
                cannedList={cannedList}
                handleInsertCanned={handleInsertCanned}
                expandCannedBody={expandCannedBody}
                showEmojiPicker={showEmojiPicker}
                setShowEmojiPicker={setShowEmojiPicker}
                handleInsertEmoji={handleInsertEmoji}
                sendLineMenuOpen={sendLineMenuOpen}
                setSendLineMenuOpen={setSendLineMenuOpen}
                allowedSendInstances={allowedSendInstances}
                handleChooseSendLine={handleChooseSendLine}
                getLineDisplayTitle={getLineDisplayTitle}
                composerRef={composerRef}
                handleComposerTextChange={handleComposerTextChange}
                handleComposerKeyDown={handleComposerKeyDown}
                isSending={isSending}
                isBreakerTripped={isBreakerTripped}
                hasText={hasText}
                isQuietHoursActive={isQuietHoursActive}
                handleStartVoiceRecording={handleStartVoiceRecording}
                onSendRich={async (kind, payload) => {
                  if (!activeConversation) return;
                  try {
                    const res = await apiFetch(
                      `/api/evolution/instances/${encodeURIComponent(effectiveSendInstance)}/rich`,
                      {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          to: activeConversation.chat_jid,
                          kind,
                          ...payload,
                        }),
                      }
                    );
                    if (!res.ok) {
                      const err = await res.json().catch(() => ({}));
                      toast({ title: err.error || 'تعذر الإرسال عبر واتساب', kind: 'error' });
                      return;
                    }
                    toast({
                      title:
                        kind === 'location'
                          ? 'تم إرسال الموقع الجغرافي'
                          : kind === 'contact'
                            ? 'تم إرسال جهة الاتصال'
                            : 'تم إرسال الملصق',
                      kind: 'success',
                    });
                    fetchMessagesForChat(
                      activeConversation.chat_jid,
                      activeConversation.line_id || effectiveSendInstance,
                      activeConversation.available_lines
                    );
                  } catch {
                    toast({ title: 'فشل الاتصال بالخادم', kind: 'error' });
                  }
                }}
              />
            </>
          ) : isStaffWithoutInboxes ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-n-400" dir="rtl">
              <ShieldAlert className="w-14 h-14 mb-4 text-amber-400/80" />
              <h3 className="text-base font-bold text-amber-300 mb-2">لا يوجد أي صندوق مخصص لحسابك</h3>
              <p className="text-xs text-n-400 max-w-sm leading-relaxed">
                لم يتم إسناد أي صندوق محادثات لحسابك حتى الآن. يرجى مراجعة إدارة النظام لتعيينك في الصندوق المناسب.
              </p>
            </div>
          ) : (
            /* شاشة الترحيب — تظهر حين لا توجد محادثة محددة */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-5" dir="rtl">
              {/* شعار TripYou المتحرك */}
              <picture>
                <source srcSet="/icons/tripyou_master_loader_dark.svg" media="(prefers-color-scheme: dark)" />
                <img
                  src="/icons/tripyou_master_loader.svg"
                  alt="TripYou ChatHUB"
                  width={96}
                  height={96}
                  className="opacity-70 animate-pulse drop-shadow-lg"
                />
              </picture>
              <div className="space-y-2 max-w-xs">
                <p className="text-base font-bold text-[var(--text-main)] opacity-80">
                  مرحباً بك في <bdi dir="ltr" className="text-purple-400">TripYou ChatHUB</bdi>
                </p>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  اختر محادثة من القائمة للبدء، أو ابحث عن عميل بالاسم أو الرقم
                </p>
              </div>
              {/* إحصاء سريع */}
              <div className="flex items-center gap-4 text-xs text-[var(--text-muted)]">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block"></span>
                  النظام متصل
                </span>
                <span className="text-[var(--border-subtle)]">|</span>
                <span>واتساب جاهز</span>
              </div>
            </div>
          )}
        </div>
        {/* لوحة تفاصيل المحادثة — FIX-INBOX-2: عمود محجوز داخل التخطيط
            على الشاشات الكبيرة (درج منزلق على الصغيرة فقط) */}
        <ConversationInfoPanel
          open={infoPanelOpen}
          onClose={() => setInfoPanelOpen(false)}
          conv={activeConversation}
          dbTags={dbTags}
          isFavoriteChat={(() => {
            if (!activeConversation) return false;
            return favoritesList.some(
              (f) =>
                (f.category === 'direct_chat' || f.category === 'group') &&
                f.meta?.chat_jid === activeConversation.chat_jid
            );
          })()}
          isContactSaved={isContactSaved}
          contactInfo={contactInfo}
          resolvedPhone={resolvedPhone}
          onQuickSaveContact={async () => {
            await handleQuickSaveContact();
            setIsContactSaved(true);
          }}
          mediaItems={panelMediaItems}
          onMediaItemClick={(item) => {
            if (item.url) setLightboxMedia({ type: item.kind === 'video' ? 'video' : 'image', src: item.url });
          }}
          onContactChanged={(change: ContactCardChange) => {
            setIsContactSaved(change.saved);
            setContactInfo(
              change.contact
                ? {
                    id: change.contact.id,
                    display_name: change.contact.display_name,
                    primary_phone_e164: change.contact.primary_phone_e164,
                    avatar_url: change.contact.avatar_url,
                    company: change.contact.company,
                    city: change.contact.city,
                    district: change.contact.district,
                    email: change.contact.email,
                    notes: change.contact.notes,
                    is_favorite: change.contact.is_favorite,
                  }
                : null
            );
            if (change.resolvedPhone) setResolvedPhone(change.resolvedPhone);
          }}
          onRequestTransfer={() => {
            setRequestAccessType('transfer');
            setRequestAccessModalOpen(true);
          }}
          onRequestParticipate={() => {
            setRequestAccessType('participate');
            setRequestAccessModalOpen(true);
          }}
          pinnedCount={(activeConversation && pinnedMessagesMap[activeConversation.id]?.length) || 0}
          getLineDisplayTitle={getLineDisplayTitle}
          currentUserName={user?.full_name || ''}
          actions={convActions}
          tasksSection={
            // FIX-INBOX-2: بطاقة مهام المحادثة المفتوحة — تعيش في وضع «مهام
            // المحادثة» من العمود نفسه. بوابتها tasks.view والإنشاء السريع
            // داخلها ببوابة tasks.create (والخادم يفرض الصلاحيتين).
            // تُربط بمعرّف صف القاعدة الحقيقي (db_id من دمج القاعدة) — قبله
            // كانت تستقبل المعرّف الاصطناعي فترفضها مصادقة المهام دائماً.
            // بلا db_id بعد (الدمج لم يصل) لا تُرسم البطاقة ويعرض الوضع
            // سطر التجهيز بدل ربط خاطئ.
            activeConversation?.db_id && can('tasks.view') ? (
              <div>
                <UpcomingTasksCard
                  conversationId={activeConversation.db_id}
                  canCreate={can('tasks.create')}
                />
              </div>
            ) : null
          }
        />
      </div>

      {/* WP5 (G15): بطاقة جهة الاتصال العائمة — المكوّن المشترك الواحد
          كما بنته WP7 عند بوابتها (يُستهلك حرفياً؛ تفتحه الترويسة هنا
          وتفتحه لوحة المعلومات في WP7 من نفس المكوّن) */}
      {activeConversation && (
        <ContactCard
          open={contactCardOpen}
          onClose={() => setContactCardOpen(false)}
          jid={activeConversation.chat_jid}
          phoneOrJid={activeConversation.phone_or_jid}
          fallbackName={activeConversation.title}
          avatarUrl={activeConversation.avatar_url}
          isGroup={!!activeConversation.is_group}
          onChanged={handleContactCardChanged}
        />
      )}

      {quietConfirmOpen && (
        <QuietHoursConfirmDialog
          setQuietConfirmOpen={setQuietConfirmOpen}
          pendingSendText={pendingSendText}
          setPendingSendText={setPendingSendText}
          executeSendMessage={executeSendMessage}
        />
      )}

      {lineBlockModal && (
        <LineBlockDialog
          lineBlockModal={lineBlockModal}
          setLineBlockModal={setLineBlockModal}
          getLineDisplayTitle={getLineDisplayTitle}
          activeConversation={activeConversation}
          lastIncomingLine={lastIncomingLine}
          allowedSendInstances={allowedSendInstances}
          sendLineStatus={sendLineStatus}
          setSendingLineInstance={setSendingLineInstance}
          isSuperAdmin={isSuperAdmin}
          setConvGrants={setConvGrants}
          submitPermissionRequest={submitPermissionRequest}
          reqSentType={reqSentType}
        />
      )}

            {forwardBulkTargetOpen && (
        <ForwardBulkDialog
          selectedMessages={selectedMessages}
          conversations={conversations}
          activeConversation={activeConversation}
          setForwardBulkTargetOpen={setForwardBulkTargetOpen}
          handleBulkForward={handleBulkForward}
          getLineDisplayTitle={getLineDisplayTitle}
        />
      )}

{/* --- نافذة معاينة وإرسال المرفقات --- */}
      {attachmentModalOpen && selectedAttachment && (
        <AttachmentSendDialog
          selectedAttachment={selectedAttachment}
          setSelectedAttachment={setSelectedAttachment}
          setAttachmentModalOpen={setAttachmentModalOpen}
          activeConversationTitle={activeConversation?.title}
          selectedInstanceName={selectedInstanceName}
          isSendingMedia={isSendingMedia}
          handleSendAttachment={handleSendAttachment}
        />
      )}

      {lightboxMedia && (
        <MediaLightbox lightboxMedia={lightboxMedia} setLightboxMedia={setLightboxMedia} />
      )}

      {/* ════════════════════════════════════════════════════════
          🖼️ Lightbox — نافذة عرض الصور/الفيديو بشاشة كاملة
          اضغط على الخلفية أو زر X أو Esc لإغلاقها
         ════════════════════════════════════════════════════════ */}
      {/* ════════════════════════════════════════════════════════
          🖼️ Lightbox المتطور — نافذة عرض الصور والفيديو بالدقة الكاملة
          مع زر تنزيل مباشر وإغلاق بالضغط على الخلفية
         ════════════════════════════════════════════════════════ */}
      {/* ════════════════════════════════════════════════════════
          📤 نافذة إرسال الوسائط المتعددة (حتى 25 صورة و 5 فيديو و 5 ملفات)
          مع اختيار جودة HD أو عادية
         ════════════════════════════════════════════════════════ */}
      {multiSendModalOpen && batchAttachments.length > 0 && (
        <BatchSendDialog
          batchAttachments={batchAttachments}
          setBatchAttachments={setBatchAttachments}
          setMultiSendModalOpen={setMultiSendModalOpen}
          isHdQuality={isHdQuality}
          setIsHdQuality={setIsHdQuality}
          batchCaption={batchCaption}
          setBatchCaption={setBatchCaption}
          isSendingMedia={isSendingMedia}
          handleSendBatchAttachments={handleSendBatchAttachments}
          onAddMoreFiles={handleAppendBatchFiles}
        />
      )}

      {/* ════════════════════════════════════════════════════════
          📌 نافذة اختيار مدة تثبيت الرسالة (خيارات واتساب)
         ════════════════════════════════════════════════════════ */}
            {pinModalMsg && (
        <PinDurationDialog pinModalMsg={pinModalMsg} setPinModalMsg={setPinModalMsg} handlePinMessage={handlePinMessage} />
      )}

{/* ════════════════════════════════════════════════════════
          ↪️ نافذة تحويل الرسالة إلى محادثة أخرى
         ════════════════════════════════════════════════════════ */}
      {forwardModalMsg && (
        <ForwardMessageDialog
          forwardModalMsg={forwardModalMsg}
          setForwardModalMsg={setForwardModalMsg}
          forwardSearch={forwardSearch}
          setForwardSearch={setForwardSearch}
          conversations={conversations}
          handleForwardMessage={handleForwardMessage}
          getLineDisplayTitle={getLineDisplayTitle}
          selectedInstanceName={selectedInstanceName}
        />
      )}


            {/* طلب المالك: قائمة خيارات المرسل داخل المجموعة — عبر قائمة التراكب الموحدة (Menu):
                الإغلاق بـEscape وبالنقر خارجها وسلّم الطبقات (--z-menu) من الأساسيات،
                بدل الخلفية اليدوية الشفافة الحاجبة لكل نقرة بلا أي إغلاق بمفتاح */}
      <Menu
        open={!!senderMenu}
        onClose={() => setSenderMenu(null)}
        ariaLabel="خيارات المرسل"
        className="w-56"
        style={{
          left: Math.max(16, Math.min(senderMenu?.x ?? 20, (typeof window !== 'undefined' ? window.innerWidth - 240 : 300))),
          top: Math.max(60, Math.min((senderMenu?.y ?? 100) + 6, (typeof window !== 'undefined' ? window.innerHeight - 200 : 500))),
        }}
      >
        {senderMenu && (
          <>
            <div className="px-3 py-2 border-b border-[var(--border-subtle)] mb-1">
              <div className="text-xs font-bold text-purple-300 truncate">{senderMenu.name}</div>
              {senderMenu.altJid && (
                <div className="text-[10px] text-[var(--text-muted)] font-mono mt-0.5" dir="ltr">
                  <bdi dir="ltr">{senderMenu.altJid.replace(/@.*$/, '')}</bdi>
                </div>
              )}
            </div>
            {(() => {
              // أولوية الرقم الحقيقي (participantAlt) أو المعرف الرقمي، مع استخلاص الرقم من أعضاء المجموعة إن كان LID
              const cleanPhoneJid = senderMenu.altJid?.endsWith('@s.whatsapp.net')
                ? senderMenu.altJid
                : (senderMenu.jid?.endsWith('@s.whatsapp.net') ? senderMenu.jid : '');
              let digits = cleanPhoneJid.replace(/@.*$/, '').replace(/\D/g, '');

              return (
                <>
                  {cleanPhoneJid && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setSenderMenu(null);
                        const existing = conversations.find((c) => c.chat_jid === cleanPhoneJid);
                        if (existing) {
                          handleSelectConversation(existing.id);
                        } else {
                          // إرسال مباشر
                          setNewChatOpen(true);
                        }
                      }}
                      className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-emerald-300"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
                      محادثة مباشرة مع المرسل
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      let resolvedPhone = digits ? '+' + digits : '';
                      const lidId = senderMenu.rawLid || senderMenu.jid || '';

                      // إن كان المعرف LID مشفراً ولم نجد الهاتف بعد، نحاول استخلاصه لحظياً من أعضاء المجموعة
                      if (!resolvedPhone && activeConversation?.chat_jid?.includes('@g.us')) {
                        try {
                          const inst = activeConversation.line_id || 'Sells_2';
                          const gRes = await fetch(`/api/evolution/instances/${inst}/group-members?jid=${encodeURIComponent(activeConversation.chat_jid)}`);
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
                            source_detail: `من محادثة مجموعة: ${activeConversation?.title || ''}`,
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
                    className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]"
                    title="إضافة وحفظ في دليل جهات الاتصال"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    إضافة كجهة اتصال
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const mention = `@${senderMenu.name} `;
                      if (composerRef.current) {
                        const prev = composerRef.current.getValue() || '';
                        composerRef.current.setValue(prev ? `${prev}${prev.endsWith(' ') ? '' : ' '}${mention}` : mention);
                        composerRef.current.focus();
                      }
                      setSenderMenu(null);
                    }}
                    className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]"
                  >
                    <span className="font-bold text-[var(--primary)]">@</span>
                    إشارة في المؤلّف
                  </Button>
                  {digits && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        const masked = digits.length > 5 ? `+${digits.slice(0, 4)} ••• ${digits.slice(-3)}` : `+${digits}`;
                        toast({ title: `رقم ${senderMenu.name}: ${masked}`, kind: 'info' });
                        setSenderMenu(null);
                      }}
                      className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      إظهار الرقم (بلا نسخ)
                    </Button>
                  )}
                </>
              );
            })()}
          </>
        )}
      </Menu>

      {/* ════════════════════════════════════════════════════════
          ⭐️ درج المفضلة المركزي (المفضلة - 6 تبويبات متخصصة)
         ════════════════════════════════════════════════════════ */}
            {favoritesDrawerOpen && (
        <FavoritesDrawer
          favoritesList={favoritesList}
          favTab={favTab}
          setFavTab={setFavTab}
          setFavoritesDrawerOpen={setFavoritesDrawerOpen}
          onOpenFavorite={handleOpenFavorite}
          onRemoveFavorite={handleRemoveFavorite}
        />
      )}

{/* WP9 (G29): نافذة «محادثة جديدة» بثلاث خطوات */}
      <NewChatDialog
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        lines={newChatLines}
        defaultLine={selectedInstanceName}
        isQuietHoursActive={isQuietHoursActive}
        breakerTripped={isBreakerTripped}
        onStart={handleStartNewConversation}
      />

      {/* 🔒 نافذة قفل المحادثة — LOCK-DB: رمز شخصي خادمي أو بصمة (Modal الموحدة) */}
      {/* 🛡️ نافذة طلب ترخيص الوصول والإسناد من المشرف أو صاحب القفل */}
            {pinModalOpen && (
        <LockPinDialog
          pinModalMode={pinModalMode}
          pinModalBulk={pinModalBulk}
          closePinModal={closePinModal}
          lockIdentity={lockIdentity}
          pinInput={pinInput}
          setPinInput={setPinInput}
          pinConfirmInput={pinConfirmInput}
          setPinConfirmInput={setPinConfirmInput}
          pinError={pinError}
          setPinError={setPinError}
          pinBusy={pinBusy}
          handlePinSetupConfirm={handlePinSetupConfirm}
          handlePinSetupWithFingerprint={handlePinSetupWithFingerprint}
          fingerprintAvailable={fpAvailable}
          onRequestSetupFromUnlock={openPinSetupForUnlock}
          handlePinUnlockConfirm={handlePinUnlockConfirm}
          handleFingerprintUnlock={handleFingerprintUnlock}
          handleRemoveLockWithPin={handleRemoveLockWithPin}
          handleRemoveLockWithFingerprint={handleRemoveLockWithFingerprint}
        />
      )}

      {requestAccessModalOpen && (
        <RequestAccessDialog
          setRequestAccessModalOpen={setRequestAccessModalOpen}
          requestAccessSent={requestAccessSent}
          requestAccessType={requestAccessType}
          setRequestAccessType={setRequestAccessType}
          requestTransferTargetId={requestTransferTargetId}
          setRequestTransferTargetId={setRequestTransferTargetId}
          availableStaff={availableStaff}
          currentUserId={user?.id}
          requestAccessReason={requestAccessReason}
          setRequestAccessReason={setRequestAccessReason}
          requestAccessError={requestAccessError}
          requestAccessSending={requestAccessSending}
          activeConversation={activeConversation}
          submitAccessRequest={submitAccessRequest}
        />
      )}

      {/* P6: درج إدارة المجموعة من داخل المحادثة — الدرج نفسه بلا نسخة ثانية */}
      <GroupDetailsDrawer
        group={groupManageItem}
        canManage={can('groups.manage')}
        onClose={() => setGroupManageItem(null)}
        onChanged={() => { void mergeDbTagsAndStatus(conversationsRef.current); }}
      />

{/* CSAT-1: لوحة طلبات اعتماد الحلّ (طابور المشرف + طلباتي) */}

      <ResolutionQueue
        open={resolutionQueueOpen}
        onClose={() => setResolutionQueueOpen(false)}
        canApprove={can('inbox.approve_resolution')}
      />

    </div>
  );
}
