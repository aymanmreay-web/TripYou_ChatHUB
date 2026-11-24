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
  Fingerprint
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
import { Modal } from './Modal';
import { Menu } from '../overlay/Menu';
import { isQuietHoursNow } from '../../lib/inbox/time';
// FIX-TAGS: المنتقي المصنّف الموحّد + سجل الحالات الديناميكي
import { TagPicker } from '../tags/TagPicker';
import {
  groupTagsByCategory, DEFAULT_CATEGORY, type TagCategoryDef,
} from '../../lib/tags/grouping';
import { setDynamicStatuses, getDynamicStatuses, type DynamicStatusDef } from '../../lib/inbox/uiMaps';

interface EvolutionInstanceSummary {
  id: string;
  name: string;
  connectionStatus: string;
  ownerJid: string | null;
  profileName: string | null;
  profilePicUrl: string | null;
  _count?: {
    Message?: number;
    Contact?: number;
    Chat?: number;
  };
}

// م7: الموظفون الحقيقيون من القاعدة (hub.staff) — يُحمَّل من /api/staff
const AVAILABLE_STAFF_FALLBACK = [{ id: '', name: 'غير مسند (عام)', role: 'صندوق عام' }];

export function NativeChatInbox() {
  const { user, authStatus } = useApp();
  const router = useRouter();

  // م7: قائمة الموظفين الحقيقية من القاعدة
  const [availableStaff, setAvailableStaff] = useState<{ id: string; name: string; role: string }[]>(AVAILABLE_STAFF_FALLBACK);
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/staff', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        const list = (json.data || []).map((s: any) => ({ id: s.id, name: s.full_name, role: s.role_name || 'موظف' }));
        if (list.length > 0) setAvailableStaff([...list, ...AVAILABLE_STAFF_FALLBACK]);
      } catch { /* صامت */ }
    })();
  }, []);

  // Evolution Real State
  const [instances, setInstances] = useState<EvolutionInstanceSummary[]>([]);
  // CSAT-1: لوحة طلبات اعتماد الحلّ (طابور المشرف + طلباتي)
  const [resolutionQueueOpen, setResolutionQueueOpen] = useState(false);
  const [customLineTitles, setCustomLineTitles] = useState<Record<string, string>>({});
  const [selectedInstanceName, setSelectedInstanceName] = useState<string>('Master');
  const [sendingLineInstance, setSendingLineInstance] = useState<string>('');
  const [loadingInstances, setLoadingInstances] = useState<boolean>(true);

  // Inboxes State
  const [inboxesList, setInboxesList] = useState<{ id: string; name_ar: string; color_hex: string; filter_type: string; line_ids: string[] }[]>([]);
  const [selectedInboxId, setSelectedInboxId] = useState<string>('all');
  const [lineFilter, setLineFilter] = useState<string>('all');
  const readChatsSet = useRef<Set<string>>(new Set());
  // م8: مراجع السكرول الذكي + وعي المجموعات
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const lastActiveConvIdRef = useRef<string>('');
  const [knownGroupJids, setKnownGroupJids] = useState<Set<string>>(new Set());
  const [savedContactJids, setSavedContactJids] = useState<Set<string>>(new Set());
  // م8: عدّاد غير مقروء حقيقي — وقت آخر قراءة لكل محادثة؛ العداد يعود فقط برسالة أحدث من القراءة
  const lastReadAtRef = useRef<Map<string, number>>(new Map());

  // Conversations State (Real)
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const conversationsRef = useRef<ConversationItem[]>([]);
  conversationsRef.current = conversations;
  const [loadingChats, setLoadingChats] = useState<boolean>(false);
  // WP4: حالة فشل تحميل المحادثات — تُعرض في القائمة مع زر إعادة المحاولة
  const [chatsLoadError, setChatsLoadError] = useState<boolean>(false);

  // ─── مراجع مستقرة تمنع إعادة إنشاء دوال الجلب عند كل تحديث حالة (منع إعادة الجلب العشوائي) ───
  const instancesRef = useRef<EvolutionInstanceSummary[]>([]);
  instancesRef.current = instances;

  // ─── كاش محلي لقائمة المحادثات (نمط وتساب ويب) ───
  // تُرطَّب القائمة فوراً من localStorage عند فتح الصفحة — لا سبينر ولا وميض للمستخدم العائد،
  // ثم يُحدَّث الجديد بصمت في الخلفية. صلاحية الكاش 24 ساعة.
  const CHATS_CACHE_KEY = 'hub_chats_cache_v1';

  // ─── دفتر أسماء المجموعات: آخر اسم حقيقي معروف لكل مجموعة (محفوظ محلياً، لا يتراجع أبداً) ───
  // سبب الإضافة: طلب fetchAllGroups ثقيل ويفشل/يتأخر أحياناً، فكانت الأسماء تسقط إلى «مجموعة (123456)».
  const GROUP_NAMES_KEY = 'hub_group_names_v1';
  const groupNameBookRef = useRef<Map<string, { subject: string; pictureUrl?: string; size?: number }>>(new Map());
  const groupNamesDbFetchedAtRef = useRef(0);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(GROUP_NAMES_KEY);
      if (!raw) return;
      const obj = JSON.parse(raw);
      Object.entries(obj || {}).forEach(([jid, v]: [string, any]) => {
        // لا تُحمّل الأسماء الرقمية الاحتياطية — تُنظَّف هنا تلقائياً
        if (v?.subject && !/^مجموعة (\(\d+\)|واتساب)$/.test(v.subject)) {
          groupNameBookRef.current.set(jid, v);
        }
      });
    } catch { /* دفتر تالف — تجاهل بصمت */ }
  }, []);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHATS_CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const list: ConversationItem[] = Array.isArray(parsed?.conversations) ? parsed.conversations : [];
      const fresh = Date.now() - (parsed?.savedAt || 0) < 24 * 60 * 60 * 1000;
      if (fresh && list.length > 0 && conversationsRef.current.length === 0) {
        setConversations(list);
      }
    } catch { /* كاش تالف — تجاهل بصمت */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [activeConvId, setActiveConvId] = useState<string>('');

  // Messages State (Real)
  // رسائل المحادثة المفتوحة وجلبها — خطاف مستخرج (المرحلة 8، القسم 14)
  const { messages, setMessages, loadingMessages, fetchMessagesForChat, currentMsgChatRef, activeChatJidRef } = useMessages();
  const { ask } = useOverlay();
  // WP6: جسر دوال (المسودات/الكتابة) — تُعرَّف الكتلة الكاملة بعد activeConversation
  const wp6FnsRef = useRef<{ scheduleDraftSave: (t: string) => void; announceTyping: () => void }>({
    scheduleDraftSave: () => {},
    announceTyping: () => {},
  });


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

  // ─── سجل المقروء المحفوظ في الداتابيز للصندوق الحالي والمستخدم ───
  const [readChatJids, setReadChatJids] = useState<Set<string>>(new Set());
  // مرجع مستقر لسجل المقروء — يُقرأ داخل دوال الجلب ذات التبعيات الثابتة دون قفل نسخة قديمة
  const readChatJidsRef = useRef<Set<string>>(readChatJids);
  readChatJidsRef.current = readChatJids;
  // ─── حالة فحص جهة الاتصال الحالية في الداتابيز ───
  const [isContactSaved, setIsContactSaved] = useState<boolean>(false);
  // WP7: الجهة المحفوظة المحلولة من فحص /api/contacts/check + الرقم المحلول للمعرّفات المشفّرة @lid
  const [contactInfo, setContactInfo] = useState<PanelContactInfo | null>(null);
  const [resolvedPhone, setResolvedPhone] = useState<string | null>(null);
  // لوحة تفاصيل المحادثة المنزلقة من اليسار (نقرة واحدة)
  const [infoPanelOpen, setInfoPanelOpen] = useState<boolean>(false);
  // ─── إعدادات التواقيع المحملة من الداتابيز ───
  const [signatureConfig, setSignatureConfig] = useState<any>(null);
  const [staffSignaturesList, setStaffSignaturesList] = useState<any[]>([]);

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
        // مهلة فشل: إن لم تُوجد المحادثة في نطاق الصندوق خلال 5 ثوانٍ — رسالة واضحة
        setTimeout(() => {
          if (pendingChatDeepLink.current === fromUrl) {
            pendingChatDeepLink.current = null;
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('chat');
              window.history.replaceState({}, '', url.toString());
            } catch {}
            toast({ title: 'لم تُوجد المحادثة في نطاق صندوقك الحالي — افتح صندوقها أو خطها', kind: 'error' });
          }
        }, 5000);
      }
    }, 600);
    return () => clearInterval(interval);
  }, []);

  // ─── م3: وسوم القاعدة الحقيقية — سجل الوسوم + وسم المحادثة النشطة + محرر منبثق ───
  // FIX-TAGS: النوع موسّع بالنطاق والتصنيف والعداد ليغذّي المنتقي المصنّف الموحّد
  const [dbTags, setDbTags] = useState<{ id: string; name: string; hex_color: string; scope?: 'contact' | 'conversation' | 'both'; category_key?: string | null; count?: number }[]>([]);
  // FIX-TAGS: تعريفات تصنيفات الوسوم (تُحمَّل من /api/tags/categories)
  const [tagCategories, setTagCategories] = useState<TagCategoryDef[]>([DEFAULT_CATEGORY]);
  // FIX-TAGS (العيب 3): تعريفات حالات المحادثة من القاعدة — تشمل الحالات المخصصة
  const [statusDefs, setStatusDefs] = useState<DynamicStatusDef[]>([]);
  const [activeConvTagIds, setActiveConvTagIds] = useState<string[]>([]);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  // TAGS-V3: مسودة وسوم المحادثة — لا تُحفَظ إلا بزر «حفظ»
  const [tagDraftIds, setTagDraftIds] = useState<string[]>([]);
  const [tagSaving, setTagSaving] = useState(false);
  // م8-ج3: قائمة خيارات الجهة (اسم المحادثة قابل للنقر)
  const [contactMenuOpen, setContactMenuOpen] = useState(false);
  // نافذة «الرقم غير متواجد في المجموعة» — تظهر عند محاولة اختيار خط غير عضو في مجموعة (اختيار حر + خيارا الحل)
  const [lineBlockModal, setLineBlockModal] = useState<{ line: string; reason: string } | null>(null);
  // قائمة خط الإرسال المدمجة (منسدلة صغيرة بدل select كبير يأكل مساحة الكتابة)
  const [sendLineMenuOpen, setSendLineMenuOpen] = useState(false);
  // إخفاء شريط الرسائل المثبتة لهذه الجلسة — X يخفي مؤقتاً ولا يلغي التثبيت
  const [pinsBarDismissed, setPinsBarDismissed] = useState<Record<string, boolean>>({});
  // نافذة اختيار وجهة التحويل الجماعي للرسائل المحددة
  const [forwardBulkTargetOpen, setForwardBulkTargetOpen] = useState(false);
  // طلب المالك: قائمة خيارات لكل مرسل داخل المجموعة
  const [senderMenu, setSenderMenu] = useState<{ msgId: string; name: string; jid: string; rawLid?: string; altJid?: string; x: number; y: number } | null>(null);
  // WP2 — قوائم الصف العلوي المدمج (اختيار الخط / فلتر الوسوم)
  const [lineMenuPos, setLineMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [tagMenuPos, setTagMenuPos] = useState<{ x: number; y: number } | null>(null);

  // ─── C4: قواعد الرد عبر الخطوط ───
  // منح المدير: خطوط يُسمح للموظف الرد منها رغم أنها ليست خط الوارد (بعد موافقة صريحة)
  const [grantedLines, setGrantedLines] = useState<Set<string>>(new Set());
  const [grantRequestState, setGrantRequestState] = useState<'none' | 'sending' | 'sent'>('none');
  // عضوية المجموعة: أرقام الخطوط الأعضاء في مجموعة المحادثة الحالية (قانون واتساب)
  const [groupMemberDigits, setGroupMemberDigits] = useState<Set<string> | null>(null);

  // جلب منح الموظف الحالي (يُحدَّث بعد كل طلب/قرار) + خريطة اسم الخط → uuid للطلبات
  const [lineIdMap, setLineIdMap] = useState<Record<string, string>>({});
  // WP4: خريطة اسم الخط → نوعه (kind) لشارة لون الخط على صفوف القائمة
  const [lineKindMap, setLineKindMap] = useState<Record<string, string>>({});
  // م8: المنح لكل محادثة فقط — مفتاح chat_jid|line من الطلبات المعتمدة
  const [convGrants, setConvGrants] = useState<Set<string>>(new Set());
  const refreshGrants = useCallback(() => {
    if (!user?.id) return;
    fetch(`/api/permission-requests?staff_id=${encodeURIComponent(user.id)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const set = new Set<string>((j?.grants || []).map((g: any) => `${g.chat_jid}|${g.line}`));
        setConvGrants(set);
      })
      .catch(() => {});
    fetch('/api/lines', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const map: Record<string, string> = {};
        const kinds: Record<string, string> = {};
        ((j?.lines || []) as any[]).forEach((l) => {
          if (l.instance_name && l.id) map[l.instance_name] = l.id;
          if (l.instance_name && l.kind) kinds[l.instance_name] = l.kind;
        });
        setLineIdMap(map);
        setLineKindMap(kinds);
      })
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => { refreshGrants(); }, [refreshGrants]);

  // WP4: لون شارة الخط لصف محادثة — من نوع خطها عبر uiMaps
  const getLineBadgeColor = useCallback(
    (conv: ConversationItem) => lineKindBadgeColor(lineKindMap[conv.line_id]),
    [lineKindMap]
  );
  const [tagFilter, setTagFilter] = useState<string>(''); // فلتر وسم بالشريط العلوي

  // تحميل سجل الوسوم مرة واحدة (من hub.hub_tags عبر دوال hubDb)
  // FIX-TAGS: الوسوم المؤرشفة تُستبعد من كل منتقيات الصندوق
  useEffect(() => {
    (async () => {
      try {
        const rows = await fetchTags();
        setDbTags(
          rows
            .filter((t) => t.is_active !== false)
            .map((t) => ({ id: t.id, name: t.name, hex_color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))
        );
      } catch { /* صامت */ }
    })();
  }, []);

  // FIX-TAGS: تحميل تصنيفات الوسوم + تعريفات الحالات (نظامية + مخصصة) مرة واحدة
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/tags/categories');
        const j = await res.json();
        if (Array.isArray(j.categories) && j.categories.length > 0) setTagCategories(j.categories);
      } catch { /* صامت — يبقى التجميع تحت «عام» */ }
      try {
        const res = await fetch('/api/statuses');
        const j = await res.json();
        const defs: DynamicStatusDef[] = Array.isArray(j.statuses) ? j.statuses : [];
        if (defs.length > 0) {
          setStatusDefs(defs);
          // تسجيلها في سجل uiMaps: تسميات وشارات الحالات المخصصة تظهر في الصف والترويسة ولوحة المعلومات
          setDynamicStatuses(defs);
        }
      } catch { /* صامت — تبقى القائمة الاحتياطية الثابتة */ }
    })();
  }, []);

  // ─── تحسين أداء وسرعة النظام: عرض المحادثات التدريجي لمنع ثقل المتصفح ───
  const [visibleCount, setVisibleCount] = useState<number>(50);

  // إعادة ضبط عداد العرض التدريجي عند تغيير الفلاتر أو البحث
  useEffect(() => {
    setVisibleCount(50);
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

  // --- مرفقات الوسائط (Media & Attachments) ---
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [attachmentModalOpen, setAttachmentModalOpen] = useState<boolean>(false);
  const [selectedAttachment, setSelectedAttachment] = useState<{
    file: File;
    base64: string;
    previewUrl: string;
    mediaType: 'image' | 'document' | 'audio' | 'video';
    mimeType: string;
    fileName: string;
    caption: string;
  } | null>(null);
  const [isSendingMedia, setIsSendingMedia] = useState<boolean>(false);

  // ─── Lightbox: عرض الصور والفيديو في نافذة كاملة ───
  const [lightboxMedia, setLightboxMedia] = useState<{
    type: 'image' | 'video';
    src: string;
    caption?: string;
  } | null>(null);

  // ─── تسجيل الصوت الحي (Live Voice Note Recorder) ───
  const [isRecordingVoice, setIsRecordingVoice] = useState<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);

  // ─── لوحة الإيموجي (Emoji Picker) ───
  const [showEmojiPicker, setShowEmojiPicker] = useState<boolean>(false);

  // ─── تثبيت الرسائل (Pinned Messages) ───
  const [pinnedMessagesMap, setPinnedMessagesMap] = useState<Record<string, ChatMessage[]>>({});
  const [pinnedIndex, setPinnedIndex] = useState<number>(0);
  const [pinModalMsg, setPinModalMsg] = useState<ChatMessage | null>(null);

  // ─── المفضلة المركزية بحساب الموظف (Favorites System 6 Categories) ───
  const [favoritesDrawerOpen, setFavoritesDrawerOpen] = useState<boolean>(false);
  const [favTab, setFavTab] = useState<'messages' | 'files' | 'media' | 'direct' | 'groups' | 'contacts'>('messages');
  const [favoritesList, setFavoritesList] = useState<{
    id: string;
    category: 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact';
    title: string;
    subtitle?: string;
    createdAt: string;
    meta?: any;
  }[]>([]);

  // تحميل المفضلة من السيرفر وقاعدة البيانات
  const loadFavoritesFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/favorites');
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.data)) {
          const mapped = json.data.map((f: any) => ({
            id: f.item_id || f.id,
            category: f.category,
            title: f.title,
            subtitle: f.subtitle,
            createdAt: f.created_at ? new Date(f.created_at).toLocaleDateString('ar-SA') : 'سابقاً',
            meta: f.meta,
          }));
          setFavoritesList(mapped);
          return;
        }
      }
    } catch (e) {
      console.warn('Failed loading favorites from server, fallback to localStorage', e);
    }
    // Fallback to localStorage
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('hub_favorites_v1');
        if (stored) setFavoritesList(JSON.parse(stored));
      } catch (e) {}
    }
  }, []);

  useEffect(() => {
    loadFavoritesFromServer();
  }, [loadFavoritesFromServer]);

  // ─── LOCK-DB (Q-029): قفل المحادثات الخادمي — الحالة من الخادم حصراً ───
  // خريطة أقفالي بمفتاح chat_jid (من GET /api/conversations/locks في دورة
  // القوائم الشخصية): unlocked = منحة فكّ سارية (30 دقيقة). لا localStorage
  // ولا رموز في المتصفح بعد اليوم — الأقفال المحلية القديمة لا تُقرأ.
  const [locksByJid, setLocksByJid] = useState<
    Record<string, { unlocked: boolean; expires_at: string | null }>
  >({});
  const locksRef = useRef<Record<string, { unlocked: boolean; expires_at: string | null }>>({});
  const [lockIdentity, setLockIdentity] = useState<{
    pin_set: boolean;
    credentials: { id: string; device_label: string }[];
  }>({ pin_set: false, credentials: [] });
  const [pinModalOpen, setPinModalOpen] = useState<boolean>(false);
  const [pinModalMode, setPinModalMode] = useState<'setup' | 'unlock'>('unlock');
  const [pinInput, setPinInput] = useState<string>('');
  const [pinConfirmInput, setPinConfirmInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [pinBusy, setPinBusy] = useState<boolean>(false);

  // ─── WP9 (G27–G29): التحديد الجماعي + القوائم الشخصية + محادثة جديدة ───
  // القوائم الشخصية (مثبتات WP8، أرشيف WP8، كتم، أعلام غير مقروء) تُحمل
  // في refs لأن الدمج يقرأها داخل setConversations بلا إعادة رسم إضافية؛
  // تُرطَّب في رأس كل دورة دمج (loadPersonalLists).
  const [selectMode, setSelectMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [newChatOpen, setNewChatOpen] = useState<boolean>(false);
  /** نافذة الرمز مفتوحة من إجراء القفل الجماعي (إعداد الرمز ثم تنفيذ القفل الجماعي) */
  const [pinModalBulk, setPinModalBulk] = useState<boolean>(false);
  const pinsRef = useRef<Set<string>>(new Set());
  const archivesRef = useRef<Set<string>>(new Set());
  const mutesRef = useRef<Map<string, string>>(new Map());
  const unreadFlagsRef = useRef<Set<string>>(new Set());
  const [requestAccessModalOpen, setRequestAccessModalOpen] = useState<boolean>(false);
  const [requestAccessSent, setRequestAccessSent] = useState<boolean>(false);
  const [requestAccessSending, setRequestAccessSending] = useState<boolean>(false);
  const [requestAccessError, setRequestAccessError] = useState<string | null>(null);
  const [requestAccessType, setRequestAccessType] = useState<'read' | 'reply' | 'reassign' | 'participate' | 'transfer'>('read');
  const [requestAccessReason, setRequestAccessReason] = useState<string>('');
  // ASSIGN-B-TRANSFER (Q-021): الزميل المستهدف بطلب نقل الإسناد
  const [requestTransferTargetId, setRequestTransferTargetId] = useState<string>('');

  // ─── تحويل الرسائل (Forward Message) ───
  const [forwardModalMsg, setForwardModalMsg] = useState<ChatMessage | null>(null);
  const [forwardSearch, setForwardSearch] = useState<string>('');

  // ─── الرد باقتباس (Quoted Reply) ───
  const [replyingToMessage, setReplyingToMessage] = useState<ChatMessage | null>(null);

  // ─── إرسال وسائط متعددة حتى 25 صورة و 5 فيديو و 5 ملفات (Batch Sending) ───
  const [batchAttachments, setBatchAttachments] = useState<{
    id: string;
    file: File;
    base64: string;
    previewUrl: string;
    mediaType: 'image' | 'document' | 'audio' | 'video';
    mimeType: string;
    fileName: string;
    sizeStr: string;
  }[]>([]);
  const [multiSendModalOpen, setMultiSendModalOpen] = useState<boolean>(false);
  const [isHdQuality, setIsHdQuality] = useState<boolean>(true);
  const [batchCaption, setBatchCaption] = useState<string>('');

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // حساب ساعات الهدوء بتوقيت مكة المكرمة (+3) — المنطق النقي في lib/inbox/time.ts
  const isQuietHoursActive = useMemo(() => isQuietHoursNow(), []);

  // Esc يغلق عارض الوسائط فعلياً (كان مكتوباً في نص الواجهة دون ربط)
  useEffect(() => {
    if (!lightboxMedia) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxMedia(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightboxMedia]);

  // تحميل الصناديق حصراً من API الخادم المحمي بجدول inbox_access ودور الموظف في قاعدة البيانات
  const loadInboxes = useCallback(async () => {
    // ننتظر حتى تكتمل المصادقة ولا نعتمد على قيم غير مؤكدة
    if (authStatus === 'loading') return;

    try {
      const params = new URLSearchParams();
      if (user?.id) params.set('staff_id', user.id);
      if (user?.email_masked) params.set('email', user.email_masked);

      const res = await fetch(`/api/inboxes?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const inboxes = data.inboxes || [];
        setInboxesList(inboxes);

        // إذا كان المستخدم موظفاً غير مدير ولديه صناديق مخصصة، نحدد أول صندوق له تلقائياً
        const isMgr = user?.role === 'manager' || user?.role === 'admin' || user?.role === 'super_admin' || Boolean(user?.email_masked?.toLowerCase().includes('ayman'));
        if (!isMgr && inboxes.length > 0) {
          setSelectedInboxId(inboxes[0].id);
        }
      }
    } catch (e) {
      console.warn('Failed to load inboxes:', e);
    }
  }, [user, authStatus]);

  useEffect(() => {
    loadInboxes();
  }, [loadInboxes]);

  // ─── تحميل سجل المقروء من قاعدة البيانات لهذا الصندوق والمستخدم ───
  // م8-ج2: يملأ أيضاً أطواب القراءة (lastReadAt) ويعيد تصفير العدادات فوراً —
  // القراءة خاصة بكل مستخدم فقط — بلا فلتر صندوق (المحادثة المقروءة مقروءة في كل الصناديق)
  // والاعتماد الكامل على طابع زمني لكل محادثة: العداد = رسائل أحدث من آخر قراءة
  const hydratedReadsRef = useRef<Promise<void> | null>(null);
  const loadReadReceipts = useCallback(async () => {
    if (!user?.id) return;
    const doLoad = async () => {
      try {
        // بلا inbox_id — كل سجلات هذا المستخدم عبر جميع الصناديق
        const res = await fetch(`/api/inboxes/read?user_id=${user.id}`);
        if (res.ok) {
          const json = await res.json();
          const reads: { chat_jid: string; last_read_at: string }[] = json.reads || [];
          const set = new Set<string>(reads.map((r) => r.chat_jid));
          setReadChatJids(set);
          set.forEach((jid) => readChatsSet.current.add(jid));
          for (const r of reads) {
            const ts = r.last_read_at ? new Date(r.last_read_at).getTime() : 0;
            if (ts > 0) lastReadAtRef.current.set(r.chat_jid, ts);
          }
          // تطبيق فوري على القائمة الحالية — بلا انتظار جلب الخطوط التالي
          setConversations((prev) => {
            let changed = false;
            const next = prev.map((c) => {
              if (set.has(c.chat_jid) && c.unread_count !== 0) {
                changed = true;
                return { ...c, unread_count: 0 };
              }
              return c;
            });
            return changed ? next : prev;
          });
        }
      } catch (e) {
        console.warn('Failed loading read receipts:', e);
      }
    };
    hydratedReadsRef.current = doLoad();
    await hydratedReadsRef.current;
  }, [user?.id]);

  useEffect(() => {
    loadReadReceipts();
  }, [loadReadReceipts]);

  // ─── تحميل إعدادات التواقيع وتواقيع الموظفين من قاعدة البيانات ───
  useEffect(() => {
    fetch('/api/signatures')
      .then((r) => r.json())
      .then((data) => {
        if (data.global) {
          // م8: تسوية الشكل — الـ API يعيد حقولاً مسطحة (part1_enabled) والصندوق يقرأ كائناً متداخلاً
          const g = data.global;
          setSignatureConfig({
            ...g,
            part1: { enabled: g.part1_enabled ?? true, label_ar: g.part1_label_ar, editable_by: g.part1_editable_by, required: g.part1_required },
            part2: { enabled: g.part2_enabled ?? true, label_ar: g.part2_label_ar, editable_by: g.part2_editable_by, required: g.part2_required },
            part3: { enabled: g.part3_enabled ?? true, label_ar: g.part3_label_ar, editable_by: g.part3_editable_by, required: g.part3_required },
            separator: g.separator || ' — ',
            send_mode: g.send_mode || 'always',
          });
        }
        if (Array.isArray(data.staff)) setStaffSignaturesList(data.staff);
      })
      .catch(() => {});
  }, []);

  // 1. Fetch connected instances from Evolution API & custom internal line titles
  const fetchInstances = useCallback(async () => {
    try {
      setLoadingInstances(true);
      const [resInst, resLines] = await Promise.allSettled([
        fetch('/api/evolution/instances'),
        fetch('/api/lines'),
      ]);

      if (resLines.status === 'fulfilled' && resLines.value.ok) {
        const linesData = await resLines.value.json();
        if (linesData.lines && Array.isArray(linesData.lines)) {
          const map: Record<string, string> = {};
          linesData.lines.forEach((l: any) => {
            if (l.instance_name && l.title_ar) {
              map[l.instance_name] = l.title_ar;
            }
          });
          setCustomLineTitles(map);
        }
      }

      if (resInst.status === 'fulfilled' && resInst.value.ok) {
        const data = await resInst.value.json();
        if (Array.isArray(data) && data.length > 0) {
          setInstances(data);
          const masterInst = data.find((i: any) => i.name === 'Master' && i.connectionStatus === 'open');
          const anyOpenInst = data.find((i: any) => i.connectionStatus === 'open');
          const defaultInst = masterInst || anyOpenInst || data[0];
          if (defaultInst) {
            setSelectedInstanceName(defaultInst.name);
          }
        }
      }
    } catch (err) {
      console.error('Failed to load instances:', err);
    } finally {
      setLoadingInstances(false);
    }
  }, []);

  const getLineDisplayTitle = useCallback((name: string) => {
    if (!name) return 'الخط الرئيسي (Master)';
    if (customLineTitles[name]) return customLineTitles[name];
    if (name === 'Master') return 'الخط الرئيسي (Master)';
    if (name === 'Sells_2') return 'المبيعات الخط الثاني (Sells_2)';
    if (name === 'Sells_1') return 'المبيعات الخط الأول (Sells_1)';
    return name;
  }, [customLineTitles]);

  useEffect(() => {
    fetchInstances();
  }, [fetchInstances]);

  // 2. Fetch real chats & WhatsApp groups across multiple instances in parallel
  // م‑الوميض: الجلب صامت افتراضياً بعد أول تحميل — لا سبينر ولا تفكيك للقائمة (نمط وتساب ويب).
  // الدوّار يظهر فقط في أول تحميل حقيقي حين لا توجد بيانات أصلاً.
  const fetchChats = useCallback(async (targetInstances?: string[]) => {
    const silent = conversationsRef.current.length > 0;
    try {
      if (!silent) setLoadingChats(true);
      // م8-ج2: انتظر ترطيب سجلات القراءة أولاً — العدادات ترسم صح من أول مرة
      if (hydratedReadsRef.current) await hydratedReadsRef.current;

      // تحديد الخطوط المستهدفة للجلب
      let instancesToFetch = targetInstances;
      if (!instancesToFetch || instancesToFetch.length === 0) {
        const openInst = instancesRef.current.filter((i) => i.connectionStatus === 'open').map((i) => i.name);
        instancesToFetch = openInst.length > 0 ? openInst : ['Master', 'Sells_2'];
      }

      const perInstanceResults = await Promise.allSettled(
        instancesToFetch.map(async (instanceName) => {
          const [chatsRes, groupsRes] = await Promise.allSettled([
            fetch(`/api/evolution/instances/${instanceName}/chats`),
            fetch(`/api/evolution/instances/${instanceName}/groups?participants=false`),
          ]);

          const groupMap = new Map<string, { subject: string; size?: number; pictureUrl?: string }>();
          if (groupsRes.status === 'fulfilled' && groupsRes.value.ok) {
            try {
              const rawGroups = await groupsRes.value.json();
              if (Array.isArray(rawGroups)) {
                rawGroups.forEach((g: any) => {
                  const id = g.id || g.jid;
                  if (id) {
                    const info = {
                      subject: g.subject || g.name || '',
                      size: g.size || (Array.isArray(g.participants) ? g.participants.length : undefined),
                      pictureUrl: g.pictureUrl,
                    };
                    groupMap.set(id, info);
                    if (info.subject) groupNameBookRef.current.set(id, info);
                  }
                });
              }
            } catch (e) {
              console.warn(`Failed parsing groups for ${instanceName}:`, e);
            }
          }

          if (chatsRes.status === 'fulfilled' && chatsRes.value.ok) {
            const rawChats = await chatsRes.value.json();
            if (Array.isArray(rawChats)) {
              const nowTs = Date.now();
              return rawChats.map((c: any): ConversationItem => {
                const jid = c.remoteJid || c.id || '';
                const isGroup = jid.includes('@g.us');
                const altPhoneJid = c.lastMessage?.key?.remoteJidAlt || c.lastMessage?.key?.participantAlt || '';
                const rawPhone = altPhoneJid
                  ? altPhoneJid.replace('@s.whatsapp.net', '')
                  : jid.replace('@s.whatsapp.net', '').replace('@g.us', '').replace('@lid', '');
                const cleanPhone = rawPhone.replace(/\D/g, '');
                const groupInfo = groupMap.get(jid);
                
                let title = '';
                if (isGroup) {
                  title = groupInfo?.subject || c.subject || c.name || groupNameBookRef.current.get(jid)?.subject || (cleanPhone ? `مجموعة (${cleanPhone.slice(-6)})` : 'مجموعة واتساب');
                } else {
                  title = c.pushName || c.name || (cleanPhone ? `+${cleanPhone}` : 'محادثة عميل');
                }

                // WP4: نوع آخر رسالة واتجاهها لمعاينة القائمة (أيقونة النوع + علامة الصادرة)
                let lastKind: ConversationItem['last_message_kind'];
                let lastFromMe: boolean | undefined;
                let lastText = '';
                if (c.lastMessage?.message) {
                  const msgObj = c.lastMessage.message;
                  lastKind = msgObj.audioMessage
                    ? 'audio'
                    : msgObj.imageMessage
                      ? 'image'
                      : msgObj.documentMessage
                        ? 'document'
                        : msgObj.videoMessage
                          ? 'video'
                          : msgObj.stickerMessage
                            ? 'sticker'
                            : (msgObj.pollCreationMessage || msgObj.pollCreationMessageV2 || msgObj.pollCreationMessageV3 || msgObj.pollUpdateMessage)
                              ? 'poll'
                              : 'text';
                  lastFromMe = typeof c.lastMessage?.key?.fromMe === 'boolean' ? c.lastMessage.key.fromMe : undefined;
                  lastText =
                    msgObj.conversation ||
                    msgObj.extendedTextMessage?.text ||
                    msgObj.reactionMessage?.text ||
                    msgObj.documentMessage?.caption ||
                    (msgObj.documentMessage ? '📄 مستند' : '') ||
                    msgObj.imageMessage?.caption ||
                    (msgObj.imageMessage ? '📷 صورة' : '') ||
                    (msgObj.audioMessage ? '🎵 تسجيل صوتي' : '') ||
                    msgObj.videoMessage?.caption ||
                    (msgObj.videoMessage ? '🎥 مقطع فيديو' : '') ||
                    (msgObj.stickerMessage ? '🎨 ملصق' : '') ||
                    (msgObj.pollCreationMessage || msgObj.pollCreationMessageV2 || msgObj.pollCreationMessageV3 ? '📊 استطلاع رأي' : '') ||
                    (msgObj.pollUpdateMessage ? '📊 استطلاع رأي' : '') ||
                    (c.lastMessage.messageType && c.lastMessage.messageType.includes('poll') ? '📊 استطلاع رأي' : '') ||
                    '';
                }

                let timeStr = '';
                let rawTimestamp = nowTs;
                if (c.updatedAt) {
                  const date = new Date(c.updatedAt);
                  rawTimestamp = date.getTime();
                  timeStr = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
                }

                // ─── م8: عدّاد غير مقروء حقيقي ───
                // قاعدة القراءة: المحادثة مقروءة إذا (أ) ضمن سجل المقروء، أو (ب) وقت آخر قراءة مسجل
                // أحدث من طابع آخر رسالة. بهذا لا يعود العداد برسالة قديمة ولا يظهر لرسالة قرأتها فعلاً.
                const isReadLocally = readChatJidsRef.current.has(jid) || readChatsSet.current.has(jid);
                const lastRead = lastReadAtRef.current.get(jid);
                const readByTime = lastRead != null && rawTimestamp <= lastRead;
                const unread = isReadLocally || readByTime ? 0 : (c.unreadCount || 0);

                return {
                  id: `${instanceName}__${jid}`,
                  chat_jid: jid,
                  title: title,
                  phone_or_jid: isGroup ? jid : `+${cleanPhone}`,
                  avatar_letter: title.charAt(0) || '؟',
                  avatar_url: groupInfo?.pictureUrl || c.profilePictureUrl || (isGroup ? groupNameBookRef.current.get(jid)?.pictureUrl : undefined) || undefined,
                  avatar_color: isGroup ? 'from-indigo-600 to-purple-600' : 'from-emerald-600 to-teal-600',
                  unread_count: unread,
                  is_group: isGroup,
                  participant_count: groupInfo?.size ?? (isGroup ? groupNameBookRef.current.get(jid)?.size : undefined),
                  line_id: instanceName,
                  line_title: instanceName === 'Master' ? 'الرقم الرئيسي (Master)' : instanceName === 'Sells_2' ? 'المبيعات 2 (Sells_2)' : instanceName,
                  last_message_text: c.locked ? 'محادثة مقفلة' : lastText || 'بدء المحادثة',
                  is_locked: !!c.locked,
                  last_message_at: timeStr || 'سابقاً',
                  last_message_kind: lastKind,
                  last_message_from_me: lastFromMe,
                  assigned_staff_name: undefined,
                  tags: isGroup ? ['مجموعة'] : cleanPhone.startsWith('966') ? ['السعودية'] : [],
                  status: 'open',
                  last_customer_message_timestamp: rawTimestamp,
                  locked_line_id: instanceName,
                };
              });
            }
          }
          return [];
        })
      );

      let allMerged: ConversationItem[] = [];
      perInstanceResults.forEach((r) => {
        if (r.status === 'fulfilled' && Array.isArray(r.value)) {
          allMerged = allMerged.concat(r.value);
        }
      });

      // ─── أسماء المجموعات: إن بقيت مجموعات بالاسم الاحتياطي، اقرأ أسماءها من القاعدة (مهلة 5 دقائق) ───
      const isFallbackGroupTitle = (c: ConversationItem) => c.is_group && /^مجموعة (\(\d+\)|واتساب)$/.test(c.title || '');
      if (allMerged.some(isFallbackGroupTitle) && Date.now() - groupNamesDbFetchedAtRef.current > 60 * 1000) {
        groupNamesDbFetchedAtRef.current = Date.now();
        try {
          const r = await fetch('/api/groups');
          if (r.ok) {
            const j = await r.json();
            (Array.isArray(j?.groups) ? j.groups : []).forEach((g: any) => {
              const name = g?.display_name || g?.subject;
              // دائماً حدّث الاسم من القاعدة حتى لو كان محفوظاً محلياً — يمنع بقاء الاسم الرقمي الخاطئ
              if (g?.group_jid && name) {
                groupNameBookRef.current.set(g.group_jid, {
                  subject: name,
                  pictureUrl: g.picture_url || g.avatar_url || undefined,
                  size: g.participant_count || undefined,
                });
              }
            });
          }
        } catch { /* غير حرج */ }
      }
      allMerged = allMerged.map((c) => {
        if (!isFallbackGroupTitle(c)) return c;
        const name = groupNameBookRef.current.get(c.chat_jid)?.subject;
        return name ? { ...c, title: name, avatar_letter: name.charAt(0) || '؟' } : c;
      });
      try {
        // احفظ فقط الأسماء الحقيقية — لا تحفظ الأسماء الرقمية الاحتياطية حتى لا تتجمد في الكاش
        const realNamesOnly = Object.fromEntries(
          Array.from(groupNameBookRef.current.entries()).filter(
            ([, v]) => v.subject && !/^مجموعة (\(\d+\)|واتساب)$/.test(v.subject)
          )
        );
        localStorage.setItem(GROUP_NAMES_KEY, JSON.stringify(realNamesOnly));
      } catch { /* تجاوز حد التخزين — غير حرج */ }

      // نحتفظ ببيانات كل خط كاملة ومستقلة دون أي حذف أو استقطاع لتكون عدادات كل خط دقيقة 100%
      allMerged.sort((a, b) => (b.last_customer_message_timestamp || 0) - (a.last_customer_message_timestamp || 0));

      // ─── تسجيل محلي (كاش): القائمة تُرطَّب فوراً في الزيارة القادمة بلا دوّار ───
      try {
        localStorage.setItem(CHATS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), conversations: allMerged.slice(0, 400) }));
      } catch { /* تجاوز حد التخزين — غير حرج */ }

      // م8: دمج يحافظ على مرجع الكائنات غير المتغيرة — القائمة لا "تقفز" ولا تعيد رسمها إن لم يتغير شيء
      setConversations((prev) => {
        if (prev.length === allMerged.length) {
          const prevSig = prev.map((c) => `${c.id}:${c.title}:${c.unread_count}:${c.last_message_text?.slice(0, 30)}:${c.status}`).join('|');
          const newSig = allMerged.map((c) => `${c.id}:${c.title}:${c.unread_count}:${c.last_message_text?.slice(0, 30)}:${c.status}`).join('|');
          if (prevSig === newSig) return prev;
        }
        return allMerged;
      });
      // م3: دمج وسوم وحالات القاعدة في القائمة بعد جلبها
      mergeDbTagsAndStatus(allMerged);
      setChatsLoadError(false); // WP4: نجاح التحميل يمسح حالة الخطأ
      setActiveConvId((curr) => {
        // لا نفتح أول محادثة تلقائياً — نحتفظ فقط بالمحادثة إذا كان المستخدم قد اختارها يدوياً
        if (curr && allMerged.some((c) => c.id === curr || curr === `unified__${c.chat_jid}`)) return curr;
        return '';
      });
    } catch (err) {
      console.error('Failed to load chats:', err);
      if (!silent) setChatsLoadError(true);
    } finally {
      if (!silent) setLoadingChats(false);
    }
  }, []);

  // استدعاء جلب المحادثات لكافة الخطوط فور جاهزية الخطوط أو تغيير الصندوق
  useEffect(() => {
    if (instances.length > 0) {
      const openNames = instances.filter((i) => i.connectionStatus === 'open').map((i) => i.name);
      fetchChats(openNames.length > 0 ? openNames : ['Master', 'Sells_2']);
    }
  }, [instances.length, fetchChats]);

  // ─── استهلاك الرابط العميق ?chat=<jid> (من صفحة المفضلة أو إشعار) بعد اكتمال تحميل المحادثات ───
  // ينتظر ظهور المحادثة المستهدفة في القائمة ثم يحددها تلقائياً ويحذف الباراميتر من الرابط
  useEffect(() => {
    const wanted = pendingChatDeepLink.current;
    if (!wanted || loadingChats || conversations.length === 0) return;

    const norm = (s: string) => (s || '').trim().toLowerCase();
    const w = norm(wanted);
    const wantedDigits = wanted.replace(/\D/g, '');

    // الترتيب: تطابق jid كامل → تطابق معرف موحّد → لاحقة المعرف → مطابقة رقم الهاتف
    const target =
      conversations.find((c) => norm(c.chat_jid) === w) ||
      conversations.find((c) => norm(c.id) === w) ||
      conversations.find((c) => norm(c.id).endsWith(`__${w}`)) ||
      (wantedDigits.length >= 7
        ? conversations.find((c) => (c.chat_jid || '').replace(/\D/g, '').includes(wantedDigits))
        : undefined);

    if (target) {
      pendingChatDeepLink.current = null; // استُهلك — لا يعيد الانتقاء مرة أخرى
      setDeepLinkTick((t) => t + 1); // إعادة مزامنة النبضة بعد الاستهلاك
      handleSelectConversation(target.id);
      // تنظيف الرابط دون إعادة تحميل الصفحة
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('chat');
        window.history.replaceState({}, '', url.toString());
      } catch { /* صامت */ }
    }
    // ملاحظة: إن لم تُوجد المحادثة بعد نبقي الرابط معلقاً — مهلة الفشل في المراقب تعرض رسالة واضحة
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, loadingChats, deepLinkTick]);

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
    return (
      user?.role === 'super_admin' ||
      Boolean(user?.email_masked?.toLowerCase().includes('ayman'))
    );
  }, [user]);

  // الواجهة تُخفي ما لا يملك الموظف صلاحيته؛ الخادم يرفضه على أي حال (lib/serverAuth.ts)
  const can = (perm: string) => isSuperAdmin || (user?.permissions || []).includes(perm);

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


  // ═══════════════ WP6: تفاعل المحادثة (تفاعلات/حذف/بحث/كتابة/مسودات) ═══════════════
  // الرسائل المخفية «عندي» للمحادثة المفتوحة (من الخادم — hub.trash_message_hidden)
  const [hiddenMsgIds, setHiddenMsgIds] = useState<Set<string>>(new Set());
  // بحث داخل المحادثة
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [chatSearchIndex, setChatSearchIndex] = useState(0);
  // مؤشرات الكتابة
  const [customerTyping, setCustomerTyping] = useState(false);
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
    () => (hiddenMsgIds.size ? messages.filter((m) => !m.msg_key_id || !hiddenMsgIds.has(m.msg_key_id)) : messages),
    [messages, hiddenMsgIds]
  );

  // نتائج البحث داخل المحادثة (تطبيع عربي فوق الرسائل المعروضة)
  const chatSearchMatches = useMemo<MessageMatch[]>(
    () => (chatSearchOpen && chatSearchQuery.trim() ? findMatchesInMessages(visibleMessages, chatSearchQuery) : []),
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
          setCustomerTyping(true);
          customerTypingTimerRef.current = window.setTimeout(() => setCustomerTyping(false), 6000);
        } else {
          setCustomerTyping(false);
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
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, is_deleted: true, body: '', media_url: undefined } : m)));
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

  // ─── التحقق الفوري هل المحادثة الحالية مسجلة في دليل جهات الاتصال (نقطة check دقيقة) ───
  useEffect(() => {
    if (!activeConversation?.chat_jid) {
      setIsContactSaved(false);
      setContactInfo(null);
      setResolvedPhone(null);
      return;
    }
    const jid = activeConversation.chat_jid;
    let alive = true;
    fetch(`/api/contacts/check?jid=${encodeURIComponent(jid)}&phone=${encodeURIComponent(activeConversation.phone_or_jid || '')}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { saved: false }))
      .then((json) => {
        if (!alive) return;
        setIsContactSaved(!!json.saved);
        // WP7: الجهة المحلولة كاملة + الرقم المحلول للمعرّف المشفّر (G26)
        setContactInfo(json.contact || null);
        setResolvedPhone(json.resolved_phone || null);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [activeConversation?.phone_or_jid, activeConversation?.chat_jid]);

  // WP7: وسائط قسم «الوسائط والملفات» في اللوحة — من الرسائل المحمّلة فعلياً فقط
  const panelMediaItems = useMemo<PanelMediaItem[]>(
    () =>
      (messages || [])
        .filter(
          (m: any) =>
            m.media_url &&
            (m.media_type === 'image' || m.media_type === 'video' || m.media_type === 'document' || m.media_type === 'audio')
        )
        .slice(-120)
        .map((m: any) => ({
          id: String(m.id),
          kind: m.media_type as PanelMediaItem['kind'],
          url: m.media_url as string,
          thumbUrl: m.thumbnail_url || null,
        })),
    [messages]
  );

  // خط الإرسال الفعلي المعتمد للموظف
  // ─── C3: خط الوارد الأخير — الرد الافتراضي يتبع آخر رقم كتبك منه العميل ───
  const lastIncomingLine = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].direction === 'in' && messages[i].line_id) return messages[i].line_id;
    }
    return activeConversation?.line_id || null;
  }, [messages, activeConversation?.line_id]);

  // ─── C4: صلاحية كل خط للإرسال في المحادثة الحالية ───
  // فردية: فقط خط الوارد — إلا إذا وُجد منح من المدير (line_send_grants)
  // مجموعة: قيد العضوية باقٍ (قرار المالك) — عبر أرقام الهواتف الحقيقية من Evolution،
  //         والمتساهل فقط حين لا تصل أرقام الأعضاء إطلاقاً (نظام LID)
  const sendLineStatus = useMemo(() => {
    const map = new Map<string, { allowed: boolean; reason: string }>();
    const incoming = lastIncomingLine || activeConversation?.line_id || '';
    const isGroup = !!activeConversation?.is_group;
    for (const inst of allowedSendInstances) {
      const name = inst.name;
      if (isGroup) {
        let member = true;
        let reason = 'متاح — خط مصرح ومصرح لك به';
        if (groupMemberDigits && groupMemberDigits.size > 0) {
          const ownerDigits = (instances.find((i) => i.name === name)?.ownerJid || '').replace(/@.*$/, '').replace(/\D/g, '');
          // المجموعة تحتوي أرقام هواتف + معرفات LID للأعضاء — نطابق الاثنين
          member = !ownerDigits || groupMemberDigits.has(ownerDigits);
          if (!member) reason = 'الخط ليس عضوًا في هذه المجموعة';
        }
        map.set(name, {
          allowed: member,
          reason,
        });
      } else {
        const isIncoming = name === incoming;
        const authorized = allowedSendInstances.some((i) => i.name === name);
        const granted = convGrants.has(`${activeConversation?.chat_jid || ''}|${name}`);
        if (isIncoming && authorized) {
          map.set(name, { allowed: true, reason: 'خط الوارد — متاح' });
        } else if (granted) {
          map.set(name, { allowed: true, reason: 'مصرح من المدير' });
        } else {
          map.set(name, {
            allowed: false,
            reason: isIncoming
              ? 'خط الوارد لكنه غير مصرح لك به — يلزم إذن المدير'
              : 'رقم مختلف عن الذي راسله العميل — يلزم إذن المدير',
          });
        }
      }
    }
    // حارس LID: إن حُجبت كل الخطوط دفعة واحدة فالمعرفات المتاحة ليست أرقام هواتف حقيقية —
    // نعود متساهلين بدل تعطيل المجموعة كلها (يعمل أعضاء فعليون بمعرفات lid)
    if (isGroup && map.size > 0 && Array.from(map.values()).every((v) => !v.allowed)) {
      for (const key of Array.from(map.keys())) {
        map.set(key, { allowed: true, reason: 'متاح (عضوية غير قابلة للتحقق)' });
      }
    }
    return map;
  }, [allowedSendInstances, lastIncomingLine, activeConversation, convGrants, groupMemberDigits, instances]);

  // ─── طبقات الرؤية (قرار المالك): من يرى المحتوى ومن يرى الهيكل فقط ───
  // القيم الممكنة:
  //   'full'               → رؤية كاملة بلا قيود
  //   'shell'              → محادثة مسندة لزميل آخر — محجوبة
  //   'unassigned_locked'  → محادثة شاغرة بلا إسناد — الموظف يرى بوابة الاقتناص
  //   'none'               → لا محادثة نشطة
  const contentAccess = useMemo(() => {
    if (!activeConversation) return 'none';

    // super_admin: وصول فوري كامل بلا أي شرط
    if (isSuperAdmin) return 'full';

    const assignedId = (activeConversation as any).assigned_staff_id;
    const assignedName = activeConversation.assigned_staff_name;

    // ASSIGN-FIX: مستوى الخادم (lib/conversationAccess عبر /api/conversations)
    // هو مصدر الحقيقة — يشمل المنح المعتمدة ومنها نوع assignment نفسه،
    // ومشرف الصندوق المسجل، فلا يعود المسند إليه محجوباً أبداً.
    const serverAccess = (activeConversation as any).server_access as string | undefined;
    if (serverAccess === 'full') return 'full';

    // ASSIGN-C1: وضع التعلم والقراءة فقط — قرار خادمي صريح (سياسات
    // الصندوق): المحتوى يُقرأ وشارة الوضع تظهر، والإرسال ممنوع خادمياً.
    if (serverAccess === 'learning') return 'learning';
    if (serverAccess === 'readonly') return 'readonly';

    // مشرف في صندوق محدد: وصول كامل لكل محادثات صندوقه
    if (isManagerInCurrentInbox) return 'full';

    // الخادم حسم هذه المحادثة (هيكل/لا علاقة): لا تُوسَّع محلياً
    if (serverAccess === 'shell' || serverAccess === 'none') {
      return assignedId ? 'shell' : 'unassigned_locked';
    }

    // الموظف: وصول كامل إن كانت المحادثة مسندة إليه شخصياً
    if (assignedId && user?.id && assignedId === user.id) return 'full';

    // الموظف: وصول كامل إن كانت مسندة بالاسم
    if (!assignedId && assignedName && assignedName !== 'غير مسند' && assignedName === user?.full_name) return 'full';

    // الموظف + محادثة شاغرة بلا إسناد → بوابة الاقتناص (ليست متاحة حرة!)
    if (!assignedId && (!assignedName || assignedName === 'غير مسند')) return 'unassigned_locked';

    // الموظف لديه منح مدير سابقة لهذه المحادثة
    const jid = activeConversation.chat_jid;
    const hasRead = Array.from(convGrants).some((k) => k.startsWith(jid + '|'));
    if (hasRead) return 'full';

    // المحادثة مسندة لزميل آخر → محجوبة
    return 'shell';
  }, [activeConversation, isSuperAdmin, isManagerInCurrentInbox, user, convGrants]);

  const ownsConversationLine = useMemo(() => {
    if (!activeConversation) return false;
    const lines = activeConversation.available_lines?.length ? activeConversation.available_lines : [activeConversation.line_id];
    return lines.some((l) => allowedSendInstances.some((i) => i.name === l));
  }, [activeConversation, allowedSendInstances]);

  const [reqSentType, setReqSentType] = useState<string>('');

  // م٨: وضع التحديد المتعدد للرسائل + شريط الإجراءات الجماعية
  const [msgSelectionMode, setMsgSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(new Set());
  const toggleMsgSelection = (id: string) => {
    setSelectedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const selectedMessages = messages.filter((m) => selectedMsgIds.has(m.id));
  // تحويل كل الرسائل المحددة (متسلسل) — ليس الأولى فقط
  const handleBulkForward = async (targetConvId: string) => {
    const withKey = selectedMessages.filter((m) => m.msg_key_id);
    if (!withKey.length || !activeConversation) return;
    let okCount = 0;
    let lastErr = '';
    const targetConv = conversations.find((c) => c.id === targetConvId);
    if (!targetConv) return;
    // WP6 (تشخيص G20): التحويل يُنفَّذ من خطوط المحادثة المصدر التي تحمل الرسالة أصلاً
    // (ذاكرة النسخة) — لا من خطوط الهدف التي لم ترَ الرسالة قط فتفشل دائماً.
    const sourceLines = Array.from(new Set([
      ...withKey.map((m) => m.line_id).filter(Boolean),
      activeConversation.line_id,
      ...(activeConversation.available_lines || []),
    ].filter(Boolean))) as string[];
    for (const m of withKey) {
      let sent = false;
      const candidates = Array.from(new Set([m.line_id, ...sourceLines].filter(Boolean))) as string[];
      for (const line of candidates) {
        try {
          const res = await fetch(`/api/evolution/instances/${encodeURIComponent(line)}/forward`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              to: targetConv.chat_jid,
              key: { remoteJid: m.chat_jid, fromMe: m.key_from_me ?? m.direction === 'out', id: m.msg_key_id, participant: m.key_participant || undefined },
            }),
          });
          if (res.ok) { sent = true; break; }
          lastErr = (await res.json().catch(() => ({}))).error || res.statusText;
        } catch (e: any) { lastErr = e.message; }
      }
      if (sent) okCount++;
    }
    toast({
      title: `تم تحويل ${okCount}/${withKey.length} رسالة إلى «${targetConv.title}»${okCount < withKey.length ? ' — آخر خطأ: ' + lastErr : ''}`,
      kind: okCount > 0 ? 'success' : 'error',
      durationMs: 6000,
    });
    setMsgSelectionMode(false);
    setSelectedMsgIds(new Set());
  };
  // مشاركة الرسائل المحددة خارج المنصة (مشاركة المتصفح أو نسخ)
  const handleBulkShare = async () => {
    const text = selectedMessages
      .map((m) => (m.body ? m.body : `[${m.media_type || 'وسائط'}]`))
      .join('\n---\n');
    try {
      if (navigator.share) {
        await navigator.share({ title: `${selectedMessages.length} رسالة من المحادثة`, text });
        toast({ title: 'تم فتح مشاركة النظام', kind: 'success' });
      } else {
        await navigator.clipboard.writeText(text);
        toast({ title: 'المشاركة غير مدعومة في متصفحك — تم نسخ الرسائل بدلاً منها', kind: 'info' });
      }
    } catch { /* ألغى المستخدم */ }
  };
  const handleBulkDelete = async () => {
    // WP6 (تشخيص G20): الحذف للجميع يخص رسائلنا الصادرة فقط — الواردة تُرفض من واتساب.
    // النتائج تُفحص فعلياً: نجاح = شاهدة محلية فوراً، وفشل = إشعار صادق بالأعداد.
    const own = selectedMessages.filter((m) => m.msg_key_id && (m.key_from_me ?? m.direction === 'out'));
    const skipped = selectedMessages.length - own.length;
    let okCount = 0;
    const okIds = new Set<string>();
    for (const m of own) {
      try {
        const r = await fetch(`/api/evolution/instances/${encodeURIComponent(m.line_id || selectedInstanceName)}/revoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: { remoteJid: m.chat_jid, fromMe: true, id: m.msg_key_id, participant: m.key_participant || undefined } }),
        });
        if (r.ok) { okCount++; okIds.add(m.id); }
      } catch { /* تُحسب فشلاً */ }
    }
    if (okIds.size) {
      setMessages((prev) => prev.map((m) => (okIds.has(m.id) ? { ...m, is_deleted: true, body: '', media_url: undefined } : m)));
    }
    if (okCount === own.length && own.length > 0) {
      notify({ title: AR.chat.bulkDeleteDone(okCount), kind: 'success' });
    } else if (own.length > 0) {
      notify({ title: AR.chat.bulkDeletePartial(okCount, own.length), kind: 'error', durationMs: 8000 });
    }
    if (skipped > 0) {
      notify({ title: AR.chat.bulkDeleteSkipped(skipped), kind: 'info', durationMs: 6000 });
    }
    setMsgSelectionMode(false);
    setSelectedMsgIds(new Set());
  };
  useEffect(() => {
    setReqSentType('');
    if (activeConversation?.line_id) {
      setSendingLineInstance(activeConversation.line_id);
    } else {
      setSendingLineInstance('');
    }
  }, [activeConversation?.id]);

  const submitPermissionRequest = async (type: 'assignment' | 'read' | 'read_write' | 'line_reply' | 'group_join', lineName?: string) => {
    if (!user?.id || !activeConversation) return;
    const targetLineName = lineName || activeConversation.available_lines?.[0] || activeConversation.line_id;
    const lineId = targetLineName ? (lineIdMap[targetLineName] || null) : null;
    setReqSentType(type + '-sending');
    try {
      const res = await fetch('/api/permission-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', type, staff_id: user.id, line_id: lineId || null, chat_jid: activeConversation.chat_jid, inbox_id: currentInbox?.id || null, reason: 'طلب من واجهة الصندوق' }),
      });
      const json = await res.json();
      if (res.ok) {
        // ✅ نضع اللاحقة -sent حتى تعرف الأزرار أن الطلب أُرسل
        setReqSentType(type + '-sent');
        toast({ title: json.already_pending ? 'طلبك معلق بالفعل — تم إشعار المشرف سابقاً' : 'أُرسل الطلب للمشرف — سيُصعَّد للمدير بعد 10 دقائق بلا رد', kind: 'success' });
        refreshGrants();
      } else {
        toast({ title: json.error || 'تعذر إرسال الطلب، يرجى المحاولة لاحقاً', kind: 'error' });
        setReqSentType('');
      }
    } catch {
      toast({ title: 'خطأ في الاتصال بالخادم، يرجى المحاولة لاحقاً', kind: 'error' });
      setReqSentType('');
    }
  };

  const effectiveSendInstance = useMemo(() => {
    // 1. اختيار المستخدم الصريح له الأولوية القصوى
    if (sendingLineInstance) {
      const st = sendLineStatus.get(sendingLineInstance);
      if (isSuperAdmin || st?.allowed) {
        return sendingLineInstance;
      }
    }
    // 2. إذا لم يختر يدوياً: نستخدم خط الوارد الأخير إن كان متاحاً
    const incoming = lastIncomingLine || activeConversation?.line_id || '';
    if (incoming) {
      const st = sendLineStatus.get(incoming);
      if (isSuperAdmin || st?.allowed) {
        return incoming;
      }
    }
    // 3. أول خط متاح
    const firstAllowed = allowedSendInstances.find((i) => isSuperAdmin || sendLineStatus.get(i.name)?.allowed);
    return firstAllowed?.name || '';
  }, [sendingLineInstance, sendLineStatus, isSuperAdmin, lastIncomingLine, activeConversation, allowedSendInstances]);

  // ─── مراجع مستقرة: تجعل المؤقتات والـ effects لا تعتمد على هوية كائنات تتغير مع كل تحديث للقائمة ───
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

  const handleMessagesScroll = useCallback(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    wasNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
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

  // --- م3: جلب وسوم المحادثة النشطة من القاعدة عند تغييرها ---
  useEffect(() => {
    if (!activeConversation?.chat_jid) { setActiveConvTagIds([]); return; }
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/conversations?chat_jid=${encodeURIComponent(activeConversation.chat_jid)}&instance=${encodeURIComponent(activeConversation.line_id || selectedInstanceName)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (!alive) return;
        setActiveConvTagIds((data.tags || []).map((t: any) => t.id));
      } catch { /* صامت */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, activeConversation?.line_id]);

  // --- م3: إضافة/إزالة وسم على المحادثة النشطة (قاعدة حقيقية + تحديث محلي فوري) ---
  const handleToggleConversationTag = async (tagId: string) => {
    if (!activeConversation?.chat_jid) return;
    const has = activeConvTagIds.includes(tagId);
    const tag = dbTags.find((t) => t.id === tagId);
    setActiveConvTagIds((prev) => (has ? prev.filter((x) => x !== tagId) : [...prev, tagId]));
    if (tag) {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, tags: has ? (c.tags || []).filter((n) => n !== tag.name) : Array.from(new Set([...(c.tags || []), tag.name])) }
            : c
        )
      );
    }
    try {
      await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_jid: activeConversation.chat_jid,
          instance: activeConversation.line_id || selectedInstanceName,
          tag_id: tagId,
          action: has ? 'remove' : 'add',
          all_lines: true, // الوسم يُطبق على المحادثة عبر كل خطوطها — نفس العميل = نفس المحادثة
        }),
      });
    } catch (err) {
      console.warn('[toggle tag] non-critical:', err);
    }
  };

  // --- م3: حفظ حالة المحادثة عبر API القاعدة الحقيقية (بدل upsert الأعمى القديم) ---
  const patchConversationDb = useCallback(async (
    chatJid: string,
    instance: string,
    patch: { status?: ConversationStatus; staff_id?: string | null; mark_read?: boolean }
  ) => {
    try {
      await fetch('/api/conversations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_jid: chatJid, instance, ...patch }),
      });
    } catch (err) {
      console.warn('[conversations PATCH] non-critical:', err);
    }
  }, []);

  // --- م3/م8: دمج وسوم وحالات القاعدة في قائمة المحادثات — بلا فليكر ---
  // يُعيد نفس الكائن إن لم يتغير شيء (React يتخطى إعادة الرسم) ولا يلمس unread_count إطلاقاً
  // FIX-INBOX-2: الجلب مُجزّأ (≤100 معرّف/طلب) عبر lib/inbox/mergeBatch —
  // الطلب الواحد الشامل كان يتجاوز حدّ ترويسات Node عند القوائم الكبيرة
  // فيفشل كلياً وبصمت. الفشل الآن يُعلَن للمستخدم (مرة واحدة لكل سلسلة
  // فشل) وتُدمج نتائج الدفعات الناجحة رغم فشل غيرها.
  const mergeFailureNotifiedRef = useRef(false);
  // WP9: تحميل القوائم الشخصية للموظف الحالي من نقاطها الخادمية (مثبتات
  // وأرشيف WP8 + كتم الموظف + أعلام «غير مقروء» اليدوية) — تُستدعى في رأس
  // كل دورة دمج حتى تعكس القائمة أحدث حالة دون آلية تحديث موازية.
  const loadPersonalLists = useCallback(async () => {
    const grab = (url: string) =>
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
    const [pinsRes, archRes, muteRes, unreadRes, locksRes] = await Promise.all([
      grab('/api/conversations/pins'),
      grab('/api/conversations/archives'),
      grab('/api/inbox/mutes'),
      grab('/api/inbox/unread-flags'),
      grab('/api/conversations/locks'),
    ]);
    // LOCK-DB: أقفالي الخادمية بمفتاح chat_jid + هوية القفل (رمز/أجهزة بصمة)
    if (locksRes?.data && Array.isArray(locksRes.data.locks)) {
      const map: Record<string, { unlocked: boolean; expires_at: string | null }> = {};
      locksRes.data.locks.forEach((l: any) => {
        if (l?.chat_jid) {
          map[l.chat_jid] = { unlocked: !!l.unlocked, expires_at: l.grant_expires_at || null };
        }
      });
      locksRef.current = map;
      setLocksByJid(map);
      setLockIdentity({
        pin_set: !!locksRes.data.pin_set,
        credentials: Array.isArray(locksRes.data.credentials) ? locksRes.data.credentials : [],
      });
    }
    if (Array.isArray(pinsRes?.data)) {
      pinsRef.current = new Set(pinsRes.data.map((p: any) => p.chat_jid).filter(Boolean));
    }
    if (Array.isArray(archRes?.data)) {
      archivesRef.current = new Set(archRes.data.map((p: any) => p.chat_jid).filter(Boolean));
    }
    if (muteRes?.data && typeof muteRes.data === 'object') {
      mutesRef.current = new Map(Object.entries(muteRes.data as Record<string, string>));
    }
    if (unreadRes?.data && typeof unreadRes.data === 'object') {
      unreadFlagsRef.current = new Set(Object.keys(unreadRes.data as Record<string, string>));
    }
  }, []);

  const mergeDbTagsAndStatus = useCallback(async (list: ConversationItem[]) => {
    if (list.length === 0) return;
    const jids = Array.from(new Set(list.map((c) => c.chat_jid)));
    const insts = Array.from(new Set(list.map((c) => c.line_id).filter(Boolean))) as string[];
    if (insts.length === 0) return;
    await loadPersonalLists();
    const { items, failedChunks } = await fetchConversationsBatch(jids, insts);
    if (failedChunks > 0) {
      if (!mergeFailureNotifiedRef.current) {
        mergeFailureNotifiedRef.current = true;
        notify({ title: AR.chat.mergeSyncFailed, kind: 'error', durationMs: 8000 });
      }
    } else {
      mergeFailureNotifiedRef.current = false;
    }
    if (items.length === 0) return;
    const byJid = new Map<string, DbConversationBatchItem>(items.map((x) => [x.chat_jid, x]));
    // WP9: أي صف قاعدة مهمل (سلة) لأي خط من خطوط المحادثة يُهمل العنصر كله
    const trashedJids = new Set(items.filter((x) => x.trashed).map((x) => x.chat_jid));
    setConversations((prev) => {
      let changed = false;
      const next = prev.map((c) => {
        const db = byJid.get(c.chat_jid);
        if (!db) return c;
        const dbTagNames = (db.tags || []).map((t) => t.name);
        const mergedTags = Array.from(new Set([...(c.tags || []), ...dbTagNames]));
        const newStatus = (db.status as ConversationStatus) || c.status;
        const newAssignee = db.assigned_staff_name || c.assigned_staff_name;
        const newAssigneeId = db.assigned_staff_id || (c as any).assigned_staff_id;
        // مستوى الوصول المحسوب على الخادم (ASSIGN-FIX) — مصدر الحقيقة للرؤية
        const newServerAccess = db.access_level || (c as any).server_access;
        // ASSIGN-C1: درجة الوصول وخيار إبقاء الطلبات من الخادم أيضاً
        const newServerVia = db.access_via ?? (c as any).server_via;
        const newServerKeepOptions = db.access_keep_options ?? (c as any).server_keep_options ?? true;
        // الصورة الحقيقية للجهة (شخص أو مجموعة) من hub.contacts — الخلية المحفوظة أولاً
        const newAvatar = db.avatar_url || c.avatar_url || undefined;
        const newTitle = db.resolved_title || c.title;
        // FIX-INBOX-2: معرّف صف القاعدة الحقيقي لخطّ هذا العنصر — لبطاقة المهام
        const newDbId = pickDbId(items, c.chat_jid, c.line_id) || c.db_id;
        // WP9: أعلام القوائم الشخصية بمفتاح chat_jid (فلسفة «نفس العميل =
        // نفس المحادثة» عبر الخطوط كما في الوسوم): تثبيت/أرشفة WP8، كتم
        // الموظف الحالي، سلة المدير الأعلى، وعلم «غير مقروء» اليدوي.
        const newIsPinned = pinsRef.current.has(c.chat_jid);
        const newIsArchived = archivesRef.current.has(c.chat_jid);
        const muteUntil = mutesRef.current.get(c.chat_jid);
        const newIsMuted = muteUntil ? isMuteActive(muteUntil, Date.now()) : false;
        const newIsTrashed = trashedJids.has(c.chat_jid);
        const newUnreadCount = unreadFlagsRef.current.has(c.chat_jid)
          ? Math.max(c.unread_count || 0, 1)
          : c.unread_count;
        // LOCK-DB: علم القفل من حالتي الخادمية؛ المحجوب (مقفل بلا منحة)
        // معاينته «محادثة مقفلة» — والحمولة منزوعة من الخادم أصلاً.
        const lockEntry = locksRef.current[c.chat_jid];
        const newIsLocked = !!lockEntry;
        const newLastText =
          lockEntry && !lockEntry.unlocked ? 'محادثة مقفلة' : c.last_message_text;
        // تجاهل الصف إن لم يتغير فعلاً — منع إعادة الرسم المزعجة للقائمة
        if (
          mergedTags.length === (c.tags || []).length &&
          newStatus === c.status &&
          newAssignee === c.assigned_staff_name &&
          newAssigneeId === (c as any).assigned_staff_id &&
          newServerAccess === (c as any).server_access &&
          newServerVia === (c as any).server_via &&
          newServerKeepOptions === ((c as any).server_keep_options ?? true) &&
          newAvatar === c.avatar_url &&
          newTitle === c.title &&
          newDbId === c.db_id &&
          newIsPinned === !!c.is_pinned &&
          newIsArchived === !!c.is_archived &&
          newIsMuted === !!c.is_muted &&
          newIsTrashed === !!c.is_trashed &&
          newIsLocked === !!c.is_locked &&
          newLastText === c.last_message_text &&
          newUnreadCount === c.unread_count
        ) {
          return c;
        }
        changed = true;
        return {
          ...c,
          title: newTitle,
          tags: mergedTags,
          status: newStatus,
          assigned_staff_name: newAssignee,
          assigned_staff_id: newAssigneeId,
          server_access: newServerAccess,
          server_via: newServerVia,
          server_keep_options: newServerKeepOptions,
          avatar_url: newAvatar,
          db_id: newDbId,
          is_pinned: newIsPinned,
          is_archived: newIsArchived,
          is_muted: newIsMuted,
          muted_until: newIsMuted ? muteUntil : undefined,
          is_trashed: newIsTrashed,
          is_locked: newIsLocked,
          last_message_text: newLastText,
          unread_count: newUnreadCount,
        } as ConversationItem;
      });
      return changed ? next : prev;
    });
  }, [loadPersonalLists]);

  // الصور الحقيقية الناقصة تُجلب من واتساب تدريجياً وتُخزَّن في hub.contacts (قرار المالك)
  const avatarRequestedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (conversations.length === 0) return;
    const pending = conversations
      .filter((c) => !c.avatar_url && !avatarRequestedRef.current.has(c.chat_jid))
      .slice(0, 24);
    if (pending.length === 0) return;
    pending.forEach((c) => avatarRequestedRef.current.add(c.chat_jid));
    fetch('/api/avatars', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: pending.map((c) => ({ jid: c.chat_jid, instance: c.line_id || selectedInstanceName })) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const av: Record<string, string> = data?.avatars || {};
        const has = Object.values(av).some(Boolean);
        if (!has) return;
        setConversations((prev) => prev.map((c) => (av[c.chat_jid] ? { ...c, avatar_url: av[c.chat_jid] } : c)));
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations.length]);

  // --- Supabase Realtime: مزامنة تغييرات الحالة بين الموظفين ---
  useEffect(() => {
    const channel = supabase
      .channel('conversations-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversations' },
        (payload) => {
          const updated = payload.new as any;
          if (!updated?.chat_jid) return;
          setConversations((prev) => {
            // م8: لا نعيد الرسم إلا عند تغير فعلي في الحالة أو الإسناد
            const changed = prev.some(
              (c) =>
                c.chat_jid === updated.chat_jid &&
                (c.status !== (updated.status ?? c.status) ||
                  c.assigned_staff_name !== (updated.assigned_staff_name ?? c.assigned_staff_name) ||
                  c.assigned_staff_id !== (updated.assigned_staff_id ?? c.assigned_staff_id))
            );
            if (!changed) return prev;
            return prev.map((c) => {
              if (c.chat_jid === updated.chat_jid) {
                return {
                  ...c,
                  status: updated.status ?? c.status,
                  assigned_staff_name: updated.assigned_staff_name ?? c.assigned_staff_name,
                  assigned_staff_id: updated.assigned_staff_id ?? c.assigned_staff_id,
                };
              }
              return c;
            });
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // ─── WP9 (G27): وضع التحديد الجماعي — الدخول/الخروج/التبديل ───
  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  const toggleSelectId = useCallback((id: string) => {
    setSelectedIds((prev) => bulk.toggleSelected(prev, id));
  }, []);

  const enterSelectModeWith = useCallback((id: string) => {
    setSelectMode(true);
    setSelectedIds(new Set([id]));
  }, []);

  /** أهداف التحديد الحالية (instance في أهداف الإجراءات = line_id للعنصر) */
  const selectedTargets = (): bulk.BulkTarget[] =>
    filteredConversations
      .filter((c) => selectedIds.has(c.id))
      .map((c) => ({
        id: c.id,
        chat_jid: c.chat_jid,
        instance: c.line_id || selectedInstanceName,
        title: c.title,
        db_id: c.db_id,
        is_group: !!c.is_group,
        is_pinned: !!c.is_pinned,
        is_archived: !!c.is_archived,
      }));

  const notifyBulkResult = (actionLabel: string, outcome: bulk.BulkOutcome) => {
    if (outcome.failCount === 0) {
      notify({ title: AR.select.done(actionLabel, outcome.okCount), kind: 'success' });
      return;
    }
    const failedNames = outcome.results
      .filter((r) => !r.ok)
      .map((r) => r.target.title || r.target.chat_jid)
      .slice(0, 3);
    notify({
      title: AR.select.partial(actionLabel, outcome.okCount, outcome.results.length),
      body: failedNames.length ? AR.select.failedItems(failedNames.join('، ')) : undefined,
      kind: 'error',
      durationMs: 8000,
    });
  };

  /** تطبيق رقعة أعلام محلياً على كل العناصر الحاملة لأحد الـjids المعطاة */
  const applyLocalFlags = (jids: Set<string>, patch: Partial<ConversationItem>) => {
    if (jids.size === 0) return;
    setConversations((prev) => prev.map((c) => (jids.has(c.chat_jid) ? { ...c, ...patch } : c)));
  };

  const okJidsOf = (outcome: bulk.BulkOutcome): Set<string> =>
    new Set(outcome.results.filter((r) => r.ok).map((r) => r.target.chat_jid));

  /** غلاف التنفيذ الجماعي: انشغال + تنفيذ مجزّأ + ملخص صادق + خروج من الوضع */
  const runBulkFlow = async (
    actionLabel: string,
    fn: (t: bulk.BulkTarget) => Promise<void>,
    targets: bulk.BulkTarget[]
  ): Promise<bulk.BulkOutcome | null> => {
    if (targets.length === 0 || bulkBusy) return null;
    setBulkBusy(true);
    try {
      const outcome = await bulk.runBulk(targets, fn);
      notifyBulkResult(actionLabel, outcome);
      return outcome;
    } finally {
      setBulkBusy(false);
      exitSelectMode();
    }
  };

  // تثبيت/إلغاء تثبيت جماعي — عبر مسارات WP8 (حدّ 10 يفرضه مشغّل القاعدة)
  const handleBulkPinToggle = async () => {
    const targets = selectedTargets();
    if (targets.length === 0) return;
    const unpin = targets.every((t) => t.is_pinned);
    const outcome = await runBulkFlow(
      unpin ? AR.select.unpin : AR.select.pin,
      unpin ? bulk.unpinAction(fetch) : bulk.pinAction(fetch),
      targets
    );
    if (!outcome) return;
    const jids = okJidsOf(outcome);
    jids.forEach((j) => (unpin ? pinsRef.current.delete(j) : pinsRef.current.add(j)));
    applyLocalFlags(jids, { is_pinned: !unpin });
  };

  // أرشفة/إخراج من الأرشيف — عبر مسارات WP8 أيضاً، لا آلية موازية
  const handleBulkArchiveToggle = async () => {
    const targets = selectedTargets();
    if (targets.length === 0) return;
    const unarchive = targets.every((t) => t.is_archived);
    const outcome = await runBulkFlow(
      unarchive ? AR.select.unarchive : AR.select.archive,
      unarchive ? bulk.unarchiveAction(fetch) : bulk.archiveAction(fetch),
      targets
    );
    if (!outcome) return;
    const jids = okJidsOf(outcome);
    jids.forEach((j) => (unarchive ? archivesRef.current.delete(j) : archivesRef.current.add(j)));
    applyLocalFlags(jids, { is_archived: !unarchive });
  };

  /** كتابة قائمة شخصية (كتم/أعلام قراءة) بمقاطع ≤500 مدخل لكل طلب */
  const putPersonalEntries = async (url: string, entries: Record<string, string | null>) => {
    const keys = Object.keys(entries);
    for (let i = 0; i < keys.length; i += 500) {
      const slice: Record<string, string | null> = {};
      keys.slice(i, i + 500).forEach((k) => {
        slice[k] = entries[k];
      });
      const res = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entries: slice }),
      });
      await bulk.ensureOk(res, 'تعذّر حفظ القائمة');
    }
  };

  // كتم بمدة / إلغاء كتم — قائمة الموظف الحالي في app_settings
  const handleBulkMute = async (duration: MuteDuration | 'unmute') => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    const until = duration === 'unmute' ? null : muteUntilFor(duration, Date.now());
    const entries: Record<string, string | null> = {};
    targets.forEach((t) => {
      entries[t.chat_jid] = until;
    });
    setBulkBusy(true);
    try {
      await putPersonalEntries('/api/inbox/mutes', entries);
      targets.forEach((t) => {
        if (until) mutesRef.current.set(t.chat_jid, until);
        else mutesRef.current.delete(t.chat_jid);
      });
      applyLocalFlags(
        new Set(targets.map((t) => t.chat_jid)),
        until
          ? { is_muted: true, muted_until: until }
          : { is_muted: false, muted_until: undefined }
      );
      notify({
        title: AR.select.done(duration === 'unmute' ? AR.select.unmute : AR.select.mute, targets.length),
        kind: 'success',
      });
      exitSelectMode();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر حفظ الكتم', kind: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  // تعليم جماعي كمقروء — PATCH القائم + إيصال قراءة كما في المسار الفردي
  const handleBulkMarkRead = async () => {
    const outcome = await runBulkFlow(
      AR.select.markRead,
      async (t) => {
        await bulk.patchAction(fetch, { mark_read: true })(t);
        if (user?.id) {
          await fetch('/api/inboxes/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              user_id: user.id,
              inbox_id: selectedInboxId || 'all',
              chat_jid: t.chat_jid,
            }),
          }).catch(() => {});
        }
      },
      selectedTargets()
    );
    if (!outcome) return;
    const jids = okJidsOf(outcome);
    const now = Date.now();
    jids.forEach((j) => {
      readChatsSet.current.add(j);
      lastReadAtRef.current.set(j, now);
      unreadFlagsRef.current.delete(j);
    });
    if (jids.size > 0) {
      setReadChatJids((prev) => new Set([...Array.from(prev), ...Array.from(jids)]));
    }
    applyLocalFlags(jids, { unread_count: 0 });
  };

  // تعليم جماعي كغير مقروء — علم يدوي للموظف الحالي (يُرفع عند الفتح)
  const handleBulkMarkUnread = async () => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    const stamp = new Date().toISOString();
    const entries: Record<string, string | null> = {};
    targets.forEach((t) => {
      entries[t.chat_jid] = stamp;
    });
    setBulkBusy(true);
    try {
      await putPersonalEntries('/api/inbox/unread-flags', entries);
      targets.forEach((t) => unreadFlagsRef.current.add(t.chat_jid));
      const jids = new Set(targets.map((t) => t.chat_jid));
      setConversations((prev) =>
        prev.map((c) =>
          jids.has(c.chat_jid) ? { ...c, unread_count: Math.max(c.unread_count || 0, 1) } : c
        )
      );
      notify({ title: AR.select.done(AR.select.markUnread, targets.length), kind: 'success' });
      exitSelectMode();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر حفظ التعليم', kind: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  // إسناد/إلغاء إسناد جماعي — PATCH القائم (الخادم يفرض الصلاحية لكل عنصر)
  const handleBulkAssign = async (staffId: string | null) => {
    const outcome = await runBulkFlow(
      staffId ? AR.select.assign : AR.select.unassign,
      bulk.patchAction(fetch, { staff_id: staffId }),
      selectedTargets()
    );
    if (!outcome) return;
    const staffName = staffId ? availableStaff.find((s) => s.id === staffId)?.name : undefined;
    applyLocalFlags(
      okJidsOf(outcome),
      { assigned_staff_id: staffId ?? undefined, assigned_staff_name: staffName } as any
    );
  };

  // حالة جماعية — PATCH القائم بـall_lines، مفهرسة بالـjid (بلا «محلولة»:
  // الحلّ يبقى طلب اعتماد لكل محادثة على حدة — CSAT-1)
  const handleBulkStatus = async (statusKey: string) => {
    const targets = selectedTargets();
    const uniq = Array.from(new Map(targets.map((t) => [t.chat_jid, t])).values());
    const outcome = await runBulkFlow(
      AR.select.status,
      bulk.patchAction(fetch, { status: statusKey, all_lines: true }),
      uniq
    );
    if (!outcome) return;
    applyLocalFlags(okJidsOf(outcome), { status: statusKey as ConversationStatus });
  };

  // وسوم جماعية إضافة/إزالة — POST القائم لكل وسم × محادثة (بالـjid)
  const handleBulkTags = async (tagIds: string[], mode: 'add' | 'remove') => {
    const targets = selectedTargets();
    const uniq = Array.from(new Map(targets.map((t) => [t.chat_jid, t])).values());
    await runBulkFlow(
      mode === 'add' ? AR.select.tagAdd : AR.select.tagRemove,
      async (t) => {
        for (const tagId of tagIds) {
          await bulk.tagAction(fetch, tagId, mode)(t);
        }
      },
      uniq
    );
    // وسوم القائمة تُرطَّب من القاعدة في دورة الدمج التالية (مصدر الحقيقة)
  };

  // مهمة من كل محادثة محددة — POST المهام القائم بمعرّف القاعدة الحقيقي
  const handleBulkTask = async (title: string) => {
    await runBulkFlow(
      AR.select.task,
      bulk.taskAction(fetch, (t) => title || `متابعة محادثة: ${t.title || t.chat_jid}`),
      selectedTargets()
    );
  };

  // ─── LOCK-DB: عمليات القفل الخادمية (فردي وجماعي) ───
  const lockInstanceOf = (conv: ConversationItem) => conv.line_id || selectedInstanceName;

  const openPinSetup = (bulkMode: boolean) => {
    setPinModalBulk(bulkMode);
    setPinModalMode('setup');
    setPinInput('');
    setPinConfirmInput('');
    setPinError('');
    setPinModalOpen(true);
  };

  const openPinUnlock = () => {
    setPinModalBulk(false);
    setPinModalMode('unlock');
    setPinInput('');
    setPinError('');
    setPinModalOpen(true);
  };

  const handleLockConversation = async (conv: ConversationItem) => {
    try {
      await lockApi.lock(conv.chat_jid, lockInstanceOf(conv), conv.title);
      await loadPersonalLists();
      notify({ title: 'تم قفل المحادثة', kind: 'success' });
    } catch (e: any) {
      if (e?.code === 'LOCK_IDENTITY_REQUIRED') {
        openPinSetup(false);
        return;
      }
      notify({ title: e?.message || 'تعذّر قفل المحادثة', kind: 'error' });
    }
  };

  const handleRelockConversation = async (conv: ConversationItem) => {
    try {
      await lockApi.relock(conv.chat_jid, lockInstanceOf(conv));
      await loadPersonalLists();
      notify({ title: 'أُعيد قفل المحادثة', kind: 'success' });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّرت إعادة قفل المحادثة', kind: 'error' });
    }
  };

  // قفل جماعي (المدير الأعلى فقط في الواجهة): كل محددة عبر مسار القفل
  // الخادمي الفردي نفسه (منفّذ WP9) — بلا هوية قفل تُفتح نافذة إعداد
  // الرمز الشخصي أولاً ثم يُنفَّذ القفل الجماعي عند تأكيدها.
  const runBulkLockNow = async () => {
    await runBulkFlow(AR.select.lock, bulk.lockAction(fetch), selectedTargets());
    await loadPersonalLists();
  };

  const handleBulkLock = async () => {
    if (selectedIds.size === 0) return;
    if (!lockIdentity.pin_set && lockIdentity.credentials.length === 0) {
      openPinSetup(true);
      return;
    }
    await runBulkLockNow();
  };

  const closePinModal = () => {
    setPinModalOpen(false);
    setPinModalBulk(false);
  };

  // ─── LOCK-DB: تأكيدات نافذة الرمز (إعداد / فكّ / إزالة) ───
  /** بعد فكّ ناجح: تحديث حالة الأقفال + إعادة جلب رسائل المحادثة النشطة */
  const afterUnlockSuccess = async () => {
    closePinModal();
    await loadPersonalLists();
    const conv = activeConversation;
    if (conv) {
      void fetchMessagesForChat(conv.chat_jid, lockInstanceOf(conv), conv.available_lines);
    }
    notify({ title: 'تم فكّ قفل المحادثة — مفتوحة 30 دقيقة', kind: 'success' });
  };

  const handlePinSetupConfirm = async () => {
    if (!/^\d{4,6}$/.test(pinInput)) {
      setPinError('يجب أن يتكوّن الرمز من 4 إلى 6 أرقام');
      return;
    }
    if (pinInput !== pinConfirmInput) {
      setPinError('تأكيد الرمز لا يطابق الرمز الجديد');
      return;
    }
    setPinBusy(true);
    try {
      await lockApi.setPin(pinInput);
      await loadPersonalLists();
      if (pinModalBulk) {
        closePinModal();
        await runBulkLockNow();
        return;
      }
      const conv = activeConversation;
      closePinModal();
      if (conv) await handleLockConversation(conv);
    } catch (e: any) {
      setPinError(e?.message || 'تعذّر تعيين رمز القفل');
    } finally {
      setPinBusy(false);
    }
  };

  const handlePinUnlockConfirm = async () => {
    const conv = activeConversation;
    if (!conv) return;
    if (pinInput.length < 4) {
      setPinError('يجب أن يتكون الرمز من 4 أرقام على الأقل');
      return;
    }
    setPinBusy(true);
    try {
      await lockApi.unlockWithPin(conv.chat_jid, lockInstanceOf(conv), pinInput);
      await afterUnlockSuccess();
    } catch (e: any) {
      setPinError(e?.message || 'تعذّر فكّ قفل المحادثة');
    } finally {
      setPinBusy(false);
    }
  };

  const handleFingerprintUnlock = async () => {
    const conv = activeConversation;
    if (!conv) return;
    setPinBusy(true);
    setPinError('');
    try {
      await lockApi.unlockWithFingerprint(conv.chat_jid, lockInstanceOf(conv));
      await afterUnlockSuccess();
    } catch (e: any) {
      setPinError(e?.message || 'تعذّر فكّ القفل بالبصمة');
    } finally {
      setPinBusy(false);
    }
  };

  const handleRemoveLockWithPin = async () => {
    const conv = activeConversation;
    if (!conv) return;
    if (pinInput.length < 4) {
      setPinError('أدخل رمز القفل لتأكيد إزالة القفل نهائياً');
      return;
    }
    setPinBusy(true);
    try {
      await lockApi.removeLock(conv.chat_jid, lockInstanceOf(conv), { pin: pinInput });
      closePinModal();
      await loadPersonalLists();
      notify({ title: 'أُزيل قفل المحادثة نهائياً', kind: 'success' });
    } catch (e: any) {
      setPinError(e?.message || 'تعذّرت إزالة القفل');
    } finally {
      setPinBusy(false);
    }
  };

  const handleRemoveLockWithFingerprint = async () => {
    const conv = activeConversation;
    if (!conv) return;
    setPinBusy(true);
    setPinError('');
    try {
      const token = await lockApi.stepUpWithFingerprint();
      await lockApi.removeLock(conv.chat_jid, lockInstanceOf(conv), { stepup_token: token });
      closePinModal();
      await loadPersonalLists();
      notify({ title: 'أُزيل قفل المحادثة نهائياً', kind: 'success' });
    } catch (e: any) {
      setPinError(e?.message || 'تعذّرت إزالة القفل');
    } finally {
      setPinBusy(false);
    }
  };

  // نقل جماعي إلى السلة (المدير الأعلى فقط): تأكيد موحّد ثم طلب واحد —
  // الخادم يفرض requireSuper ويعيد نتيجة مستقلة لكل عنصر.
  const handleBulkTrash = async () => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    const res = await ask({
      title: AR.select.trashConfirmTitle,
      body: AR.select.trashConfirmBody(targets.length),
      confirmLabel: AR.select.trash,
      danger: true,
    });
    if (!res.confirmed) return;
    setBulkBusy(true);
    try {
      const outcome = await bulk.trashConversations(fetch, targets);
      notifyBulkResult(AR.select.trash, outcome);
      applyLocalFlags(okJidsOf(outcome), { is_trashed: true });
      exitSelectMode();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر نقل المحادثات إلى السلة', kind: 'error' });
    } finally {
      setBulkBusy(false);
    }
  };

  // ─── WP9 (G29): بدء محادثة جديدة ───
  /** انتظار ظهور محادثة في مرجع القائمة بعد تحديثها (الحالة تُرطَّب لا تزامنياً) */
  const waitForConversationItem = async (jid: string): Promise<ConversationItem | undefined> => {
    for (let i = 0; i < 8; i++) {
      const found = conversationsRef.current.find((c) => c.chat_jid === jid);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 250));
    }
    return conversationsRef.current.find((c) => c.chat_jid === jid);
  };

  /**
   * تسلسل البدء: مسار الخادم أولاً (يفرض chat.start، يعيد فحص وجود الرقم
   * على واتساب، ينشئ الصف أو يعيد القائم + تدقيق). قائمة أصلاً؟ تُفتح كما
   * هي ولا يُرسل شيء تلقائياً. جديدة؟ الرسالة الأولى عبر نقطة الإرسال
   * القائمة نفسها وبتركيب التوقيع نفسه وحساب قاطع الدائرة نفسه — منطق
   * الإرسال ذاته (executeSendMessage) لم يُمسّ.
   */
  const handleStartNewConversation = async (payload: NewChatStartPayload) => {
    if (isBreakerTripped) throw new Error(AR.newChat.breakerBlocked);
    const jid = `${payload.phone}@s.whatsapp.net`;
    const res = await fetch('/api/conversations/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phone: payload.phone,
        instance: payload.instance,
        contact_name: payload.contactName,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || AR.newChat.startFailed);

    if (data.existed) {
      await fetchChats();
      const existing = await waitForConversationItem(jid);
      if (existing) handleSelectConversation(existing.id);
      notify({ title: AR.newChat.startedExisting, kind: 'success' });
      return;
    }

    const legacySignature = buildSignature(payload.instance);
    const resolvedSend = await resolveSendText({
      text: payload.text,
      line: payload.instance,
      staffId: user?.id,
      legacySignature,
    });
    const sendRes = await fetch(`/api/evolution/instances/${payload.instance}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: jid,
        text: resolvedSend.textToSend,
        ...(resolvedSend.storedSignature
          ? { signature: resolvedSend.storedSignature, staff_id: user?.id }
          : {}),
      }),
    });
    if (!sendRes.ok) {
      const errData = await sendRes.json().catch(() => ({}));
      const newErrCount = consecutiveErrors + 1;
      setConsecutiveErrors(newErrCount);
      if (newErrCount >= 3) setIsBreakerTripped(true);
      throw new Error(errData.error || AR.newChat.startFailed);
    }
    setConsecutiveErrors(0);
    await fetchChats();
    const created = await waitForConversationItem(jid);
    if (created) handleSelectConversation(created.id);
    notify({ title: AR.newChat.startedNew, kind: 'success' });
  };

  // --- CSAT-1: طلب حلّ المحادثة — «محلولة» لا تُنفَّذ مباشرة (قرار
  // المالك): تُرسل طلباً إلى المشرف، وعند اعتماده فقط تُحلّ المحادثة
  // ويُرسل نموذج رضا العميل. الحالة المحلية لا تتغير قبل الاعتماد. ---
  const requestResolution = async () => {
    if (!activeConversation) return;
    try {
      const res = await fetch('/api/resolution-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_jid: activeConversation.chat_jid,
          instance: activeConversation.line_id || selectedInstanceName,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذّر إرسال طلب الحلّ');
      toast({
        title: 'أُرسل طلب الحلّ إلى المشرف',
        body: 'ستُحلّ المحادثة عند اعتماد المشرف، وعندها فقط يُرسل للعميل نموذج تقييم الرضا',
        kind: 'success',
      });
    } catch (e: any) {
      toast({ title: e?.message || 'تعذّر إرسال طلب الحلّ', kind: 'error' });
    }
  };

  // --- دورة الإسناد: تحديث حالة المحادثة (محلي + قاعدة حقيقية) ---
  const handleUpdateStatus = (newStatus: ConversationStatus) => {
    if (!activeConversation) return;
    // CSAT-1: اختيار «محلولة» صار طلب اعتماد — لا حلّ مباشراً
    if (newStatus === 'resolved' && activeConversation.status !== 'resolved') {
      void requestResolution();
      return;
    }
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, status: newStatus } : c))
    );
    // حفظ في القاعدة بشكل غير متزامن (لا ينتظر) — الحالة موحدة عبر كل خطوط نفس المحادثة
    patchConversationDb(activeConversation.chat_jid, activeConversation.line_id || selectedInstanceName, { status: newStatus, all_lines: true } as any);
  };

  // --- دورة الإسناد: إسناد المحادثة لموظف (محلي + قاعدة حقيقية) — للمدير والمشرف فقط (قرار المالك) ---
  const handleAssignStaff = (staffName: string) => {
    if (!activeConversation || !isManager) return;
    const staffMember = availableStaff.find((s) => s.name === staffName);
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, assigned_staff_name: staffName, assigned_staff_id: staffMember?.id } : c))
    );
    // حفظ في القاعدة بشكل غير متزامن — الإسناد يولّد إشعاراً للموظف المختار
    patchConversationDb(activeConversation.chat_jid, activeConversation.line_id || selectedInstanceName, {
      staff_id: staffMember?.id || null,
    });
    toast({
      title: staffMember?.id ? `أُسندت المحادثة إلى ${staffName}` : 'أُلغي الإسناد — عادت للصندوق العام',
      kind: 'success',
    });
  };

  // --- طلب ترخيص الوصول/الإسناد: عبر نظام الطلبات الموحد القابل للقرار ---
  // ASSIGN-FIX: كان هذا يرسل إلى /api/access-requests المتقاعد الذي كان ينشئ
  // إشعارات فقط بلا صف طلب — طلبات لا يستطيع أحد قرارها. الآن طلب حقيقي:
  // read→read، reply→read_write، reassign→assignment.
  // ASSIGN-B: participate→participate (مشاركة نشطة بلا إسناد).
  // ASSIGN-B-TRANSFER (Q-021): transfer→transfer مع target_staff_id للزميل المختار.
  const submitAccessRequest = async () => {
    if (!activeConversation || !user?.id) return;
    if (requestAccessType === 'transfer' && !requestTransferTargetId) {
      setRequestAccessError('اختر الزميل المستهدف لنقل الإسناد إليه أولاً');
      return;
    }
    setRequestAccessSending(true);
    setRequestAccessError(null);
    try {
      const typeMap: Record<string, string> = { read: 'read', reply: 'read_write', reassign: 'assignment', participate: 'participate', transfer: 'transfer' };
      const lineName = activeConversation.available_lines?.[0] || activeConversation.line_id;
      const res = await fetch('/api/permission-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request',
          type: typeMap[requestAccessType] || 'read',
          line_id: lineName ? (lineIdMap[lineName] || null) : null,
          chat_jid: activeConversation.chat_jid,
          inbox_id: currentInbox?.id || null,
          reason: requestAccessReason || 'طلب من واجهة الصندوق',
          ...(requestAccessType === 'transfer' ? { target_staff_id: requestTransferTargetId } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذّر إرسال الطلب');
      setRequestAccessSent(true);
    } catch (e: any) {
      setRequestAccessError(e.message || 'تعذّر إرسال الطلب، حاول مرة أخرى');
    } finally {
      setRequestAccessSending(false);
    }
  };

  // --- حارس المخاطر: إعادة ضبط قاطع الدائرة ---
  const handleResetCircuitBreaker = () => {
    setConsecutiveErrors(0);
    setIsBreakerTripped(false);
  };

  // ─── بناء التوقيع الموحد — يُطبق على كل أنواع الرسائل (نص/صوت/صور/ملفات) ───
  const buildSignature = useCallback((lineName: string): string => {
    if (!includeSignature) return '';
    if (signatureConfig && signatureConfig.send_mode !== 'disabled') {
      const parts: string[] = [];
      const staffSig = staffSignaturesList.find(
        (s) => s.id === user?.id || s.name === user?.full_name
      );
      // قرار المالك: التوقيع ثلاثي — اسم الموظف / القسم الذي يعمل به / الخط المُرسل منه
      if (signatureConfig.part1?.enabled) {
        parts.push(staffSig?.custom_part1 || `*${user?.full_name || 'خدمة العملاء'}*`);
      }
      if (signatureConfig.part2?.enabled) {
        parts.push(staffSig?.custom_part2 || (staffSig as any)?.department || 'قسم خدمة العملاء');
      }
      if (signatureConfig.part3?.enabled) {
        // قرار المالك: Part 3 دائماً من النظام — اسم خط الإرسال المُختار وقت الإرسال — لا يُعدَّل
        parts.push(`واتساب ${getLineDisplayTitle(lineName)}`);
      }
      if (parts.length > 0) {
        return `\n\n${parts.join(signatureConfig.separator || ' — ')}`;
      }
      return '';
    }
    return `\n\n*${user?.full_name || 'خدمة العملاء'}* — ${getLineDisplayTitle(lineName)}`;
  }, [includeSignature, signatureConfig, staffSignaturesList, user, getLineDisplayTitle]);

  // ─── اختيار خط الإرسال — حر دائماً؛ الخط غير العضو/غير المصرح يفتح نافذة الحل ───
  const handleChooseSendLine = (lineName: string) => {
    setSendLineMenuOpen(false);
    const st = sendLineStatus.get(lineName);
    if (!isSuperAdmin && st && !st.allowed) {
      setLineBlockModal({ line: lineName, reason: st.reason });
      return;
    }
    setSendingLineInstance(lineName);
    toast({ title: `سيتم الإرسال عبر: ${getLineDisplayTitle(lineName)}`, kind: 'success' });
  };

  // تنفيذ الإرسال الفعلي بعد تدقيق حارس المخاطر
  const executeSendMessage = async (textToSend: string) => {
    if (!activeConversation || isSending) return;

    // C4: حارس خط الإرسال — لا إرسال من خط غير مصرح (خط الوارد فقط أو بمنح مدير)
    if (!isSuperAdmin && sendLineStatus.get(effectiveSendInstance)?.allowed === false) {
      toast({
        title: '⛔ الإرسال من هذا الخط محظور — يلزم إذن المدير',
        body: 'استخدم خط الوارد، أو اطلب إذناً من المدير عبر التنبيه أعلى صندوق الإرسال',
        kind: 'error',
      });
      return;
    }

    // تدقيق قاطع الدائرة
    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل! تم تعليق الإرسال التلقائي لحماية الخط من الحظر. يرجى إعادة الضبط يدوياً بعد التأكد من صحة الرقم والاتصال.', kind: 'error', durationMs: 8000 });
      return;
    }

    setIsSending(true);

    const effectiveLine = effectiveSendInstance;

    // التوقيع الموحد: تركيب الخادم أولاً (HUB-102) — عند تفعيل مفتاح
    // SIGNATURE_AUTO_COMPOSE يركّب الخادم وحده؛ عند إطفائه (أو أي فشل)
    // يعود الحسم إلى buildSignature المحلي حرفياً كما كان قبل الربط.
    const legacySignature = buildSignature(effectiveLine);
    const resolvedSend = await resolveSendText({
      text: textToSend,
      line: effectiveLine,
      staffId: user?.id,
      legacySignature,
    });

    const fullMessage = resolvedSend.textToSend;

    try {
      const res = await fetch(`/api/evolution/instances/${effectiveLine}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: activeConversation.chat_jid,
          text: fullMessage,
          // تركيب الخادم مطبّق فقط: يملأ الخادم عمود messages.signature القائم.
          // المفتاح مُطفأ ⇒ لا حقل يُرسل أصلاً — جسم الطلب مطابق لما قبل الربط حرفياً.
          ...(resolvedSend.storedSignature
            ? { signature: resolvedSend.storedSignature, staff_id: user?.id }
            : {}),
          // م8: الرد المقتبس — الرسالة تُرسل كرد مباشر على الرسالة الأصلية في واتساب
          ...(replyingToMessage?.id && !replyingToMessage.id.startsWith('msg-')
            ? { quoted_message_id: replyingToMessage.id }
            : {}),
        }),
      });

      if (res.ok) {
        // نجاح الإرسال: تصفير أخطاء قاطع الدائرة وقفل خط الإرسال
        setConsecutiveErrors(0);
        setLockedLinesMap((prev) => ({ ...prev, [activeConversation.chat_jid]: effectiveLine }));

        const newMsg: ChatMessage = {
          id: `msg-${Date.now()}`,
          conversation_id: activeConversation.id,
          chat_jid: activeConversation.chat_jid,
          direction: 'out',
          body: textToSend,
          signature: resolvedSend.localSignature,
          media_type: 'text',
          sender_name: user.full_name,
          status: 'sent',
          line_id: effectiveLine,
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages((prev) => [...prev, newMsg]);
        setReplyingToMessage(null); // الرد أُرسل — إزالة شريط الاقتباس

        // تحديث حالة المحادثة
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? {
                  ...c,
                  last_message_text: textToSend,
                  last_message_at: 'الآن',
                  status: c.status === 'open' ? 'in_progress' : c.status,
                }
              : c
          )
        );

        setComposerText('');
        setShowEmojiPicker(false);
        // WP6: الإرسال الناجح يمسح مسودة هذه المحادثة من الخادم والذاكرة
        if (activeConversation?.chat_jid) {
          delete draftsRef.current[activeConversation.chat_jid];
          persistDraft(activeConversation.chat_jid, '');
        }
      } else {
        const errData = await res.json();
        const newErrCount = consecutiveErrors + 1;
        setConsecutiveErrors(newErrCount);

        if (newErrCount >= 3) {
          setIsBreakerTripped(true);
          toast({ title: `⚡ تحذير قاطع الدائرة (Circuit Breaker): تم إيقاف الإرسال بعد 3 أخطاء متتالية لحماية خط واتساب من الحظر!`, kind: 'error', durationMs: 8000 });
        } else {
          toast({ title: `فشل الإرسال عبر واتساب (محاولة ${newErrCount}/3): ${errData.error || res.statusText}`, kind: 'error' });
        }
      }
    } catch (err: any) {
      const newErrCount = consecutiveErrors + 1;
      setConsecutiveErrors(newErrCount);
      if (newErrCount >= 3) {
        setIsBreakerTripped(true);
      }
      toast({ title: `خطأ في الاتصال أثناء الإرسال: ${err.message}`, kind: 'error' });
    } finally {
      setIsSending(false);
      setQuietConfirmOpen(false);
      setPendingSendText('');
    }
  };

  // ─── م4: منتقي الردود الجاهزة (زر ⚡ أو اختصار "/") ───
  interface CannedQuick { id: string; title: string; body: string; shortcut: string | null; category: string | null; }
  const [cannedList, setCannedList] = useState<CannedQuick[]>([]);
  const [cannedOpen, setCannedOpen] = useState(false);
  const [cannedSearch, setCannedSearch] = useState('');

  // تحميل قائمة الردود الجاهزة مرة واحدة عند فتح الصندوق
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

  /** استبدال متغيرات القالب: {name} اسم العميل، {staff} اسم الموظف الحالي */
  const expandCannedBody = useCallback((body: string): string => {
    const conv = activeConversation;
    return body
      .replace(/\{name\}/g, (conv?.title || '').replace(/^مجموعة.*/, 'الجميع') || 'عميلنا العزيز')
      .replace(/\{staff\}/g, user?.full_name || 'فريق الدعم');
  }, [activeConversation, user]);

  /** إدراج رد جاهز في صندوق الإرسال مع استبدال المتغيرات + عدّاد الاستخدام */
  const handleInsertCanned = async (item: CannedQuick) => {
    {
      // استبدال الاختصار المكتوب "/" أو الإلحاق في النهاية
      const prev = inputTextRef.current;
      const slashIdx = prev.lastIndexOf('/');
      setComposerText(
        slashIdx >= 0 && prev.slice(slashIdx).startsWith('/')
          ? prev.slice(0, slashIdx) + expandCannedBody(item.body)
          : (prev ? prev + ' ' : '') + expandCannedBody(item.body)
      );
    }
    setCannedOpen(false);
    setCannedSearch('');
    try {
      fetch('/api/canned-responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'use', id: item.id }),
      }).catch(() => {});
    } catch { /* صامت */ }
  };

  // اختصار "/" يفتح المنتقي عندما يكون صندوق الإرسال فارغاً تقريباً
  const handleComposerKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === '/' && !cannedOpen && (inputTextRef.current === '' || inputTextRef.current === '/')) {
      e.preventDefault();
      setCannedOpen(true);
    }
  };

  // فحص حارس المخاطر قبل الإرسال (ساعات الهدوء وقاطع الدائرة)
  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = inputTextRef.current.trim();
    if (!trimmed || !activeConversation || isSending) return;

    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل حالياً! اضغط على زر إعادة ضبط القاطع في الأعلى بعد مراجعة اتصال الخط.', kind: 'error', durationMs: 8000 });
      return;
    }

    // فحص ساعات الهدوء
    if (isQuietHoursActive) {
      setPendingSendText(trimmed);
      setQuietConfirmOpen(true);
      return;
    }

    executeSendMessage(trimmed);
  };

  // ─── إدارة تثبيت الرسائل (حتى 5 رسائل بخيارات مدة واتساب) ───
  // م8-ج3: التثبيت محفوظ في القاعدة (metadata.pinned) — يصمد بعد الخروج وتحديث الصفحة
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

  // ─── C4: فحص عضوية المجموعة عند فتح محادثة مجموعة — أرقام الخطوط الأعضاء فقط ترسل ───
  useEffect(() => {
    if (!activeConversation?.is_group || !activeConversation?.chat_jid) {
      setGroupMemberDigits(null);
      return;
    }
    const inst = activeConversation.line_id || selectedInstanceName;
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/evolution/instances/${encodeURIComponent(inst)}/group-members?jid=${encodeURIComponent(activeConversation.chat_jid)}`,
          { cache: 'no-store' }
        );
        if (!res.ok || !alive) return;
        const json = await res.json();
        // م8: Evolution يعيد @lid غالباً — نبني المجموعة من أرقام الهواتف عند توفرها،
        // وإن غابت كلياً نلغي الفحص الصارم (متساهل) حتى لا نعطّل خطوطاً أعضاء فعلاً
        const phones: string[] = json.phones || [];
        const fromPhones = new Set<string>(
          phones.map((m: string) => m.replace(/@.*$/, '').replace(/\D/g, '')).filter(Boolean)
        );
        if (fromPhones.size > 0) {
          if (alive) setGroupMemberDigits(fromPhones);
        } else {
          if (alive) setGroupMemberDigits(null);
        }
      } catch { if (alive) setGroupMemberDigits(null); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, activeConversation?.is_group]);

  // م8-ج3: ترطيب المثبتات من القاعدة عند فتح المحادثة — تظهر دائماً
  useEffect(() => {
    if (!activeConversation?.chat_jid) return;
    const convId = activeConversation.id;
    if (pinnedMessagesMap[convId]) return; // محملة مسبقاً لهذه الجلسة
    let alive = true;
    (async () => {
      try {
        const res = await fetch(
          `/api/conversations?chat_jid=${encodeURIComponent(activeConversation.chat_jid)}&instance=${encodeURIComponent(activeConversation.line_id || selectedInstanceName)}`,
          { cache: 'no-store' }
        );
        if (!res.ok || !alive) return;
        const json = await res.json();
        const pins: any[] = json.pinned || [];
        if (!alive || pins.length === 0) return;
        const messagesList = messages;
        const hydrated: ChatMessage[] = pins.map((p) => {
          const live = messagesList.find((m) => m.id === p.id);
          return live
            ? { ...live, is_pinned: true, pinned_duration: p.duration }
              : ({
                  id: p.id,
                  conversation_id: convId,
                  chat_jid: activeConversation.chat_jid,
                  direction: 'in',
                  body: p.body || 'رسالة مثبتة',
                  sender_name: p.sender || '',
                  media_type: 'text',
                  status: 'delivered',
                  line_id: activeConversation.line_id || selectedInstanceName,
                  created_at: p.pinned_at ? new Date(p.pinned_at).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }) : '',
                  timestamp: p.pinned_at,
                  is_pinned: true,
                  pinned_duration: p.duration,
                } as unknown as ChatMessage);
        });
        if (alive && hydrated.length > 0) {
          setPinnedMessagesMap((prev) => (prev[convId] ? prev : { ...prev, [convId]: hydrated }));
        }
      } catch { /* صامت */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid]);

  // ─── م8: حفظ سريع كجهة اتصال — يدعم المجموعات بالـ jid الحقيقي + فحص التسجيل من القاعدة ───
  const handleQuickSaveContact = async () => {
    if (!activeConversation) return;
    try {
      const lineName = lockedLinesMap[activeConversation.chat_jid] || selectedInstanceName;
      const isGroup = activeConversation.is_group || activeConversation.chat_jid.includes('@g.us');
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: activeConversation.title,
          primary_phone: isGroup ? activeConversation.chat_jid : activeConversation.phone_or_jid,
          wa_jid: activeConversation.chat_jid,
          entity_type: isGroup ? 'group' : 'individual',
          commercial_role: isGroup ? 'b2b' : 'b2c',
          source: 'evolution',
          source_detail: 'evolution:' + lineName,
          tags: isGroup ? ['مجموعة واتساب'] : [],
        }),
      });

      if (res.ok) {
        const json = await res.json();
        setIsContactSaved(true);
        toast({ title: json.is_merged ? 'جهة مسجلة مسبقاً — تم تحديث بياناتها' : `تم حفظ "${activeConversation.title}" في دليل جهات الاتصال`, kind: 'success' });
      } else {
        const err = await res.json();
        toast({ title: 'فشل الحفظ: ' + (err.error || 'خطأ غير معروف'), kind: 'error' });
      }
    } catch (e: any) {
      toast({ title: 'خطأ: ' + e.message, kind: 'error' });
    }
  };

  // ─── إدارة المفضلة المركزية (6 تبويبات) ───
  const handleToggleFavorite = async (
    item: { id: string; title: string; subtitle?: string; meta?: any },
    category: 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact'
  ) => {
    const exists = favoritesList.some((f) => f.id === item.id && f.category === category);
    if (exists) {
      const updated = favoritesList.filter((f) => !(f.id === item.id && f.category === category));
      setFavoritesList(updated);
      if (typeof window !== 'undefined') {
        try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch (e) {}
      }
      try {
        await fetch(`/api/favorites?item_id=${encodeURIComponent(item.id)}&category=${category}`, { method: 'DELETE' });
      } catch (err) {
        console.warn('Failed to delete favorite from server:', err);
      }
    } else {
      const newFav = {
        id: item.id,
        category,
        title: item.title,
        subtitle: item.subtitle,
        meta: item.meta,
        createdAt: new Date().toLocaleDateString('ar-SA'),
      };
      const updated = [newFav, ...favoritesList];
      setFavoritesList(updated);
      if (typeof window !== 'undefined') {
        try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch (e) {}
      }
      try {
        await fetch('/api/favorites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            category,
            title: item.title,
            subtitle: item.subtitle,
            item_id: item.id,
            meta: item.meta,
          }),
        });
      } catch (err) {
        console.warn('Failed to save favorite to server:', err);
      }
    }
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
  const handleMultiFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    let imageCount = 0;
    let videoCount = 0;
    let docCount = 0;

    for (const f of files) {
      if (f.type.startsWith('image/')) imageCount++;
      else if (f.type.startsWith('video/')) videoCount++;
      else docCount++;
    }

    if (imageCount > 25) {
      toast({ title: 'الحد الأقصى للصور دفعة واحدة هو 25 صورة.', kind: 'info' });
      return;
    }
    if (videoCount > 5) {
      toast({ title: 'الحد الأقصى لمقاطع الفيديو دفعة واحدة هو 5 مقاطع.', kind: 'info' });
      return;
    }
    if (docCount > 5) {
      toast({ title: 'الحد الأقصى للمستندات دفعة واحدة هو 5 ملفات.', kind: 'info' });
      return;
    }

    const loadedItems: {
      id: string;
      file: File;
      base64: string;
      previewUrl: string;
      mediaType: 'image' | 'document' | 'audio' | 'video';
      mimeType: string;
      fileName: string;
      sizeStr: string;
    }[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let mediaType: 'image' | 'document' | 'audio' | 'video' = 'document';
      if (file.type.startsWith('image/')) mediaType = 'image';
      else if (file.type.startsWith('audio/')) mediaType = 'audio';
      else if (file.type.startsWith('video/')) mediaType = 'video';

      const base64 = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.readAsDataURL(file);
      });

      const kb = file.size / 1024;
      const sizeStr = kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(0)} KB`;

      loadedItems.push({
        id: `batch-item-${Date.now()}-${i}`,
        file,
        base64,
        previewUrl: URL.createObjectURL(file),
        mediaType,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name,
        sizeStr,
      });
    }

    setBatchAttachments(loadedItems);
    setMultiSendModalOpen(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ─── إرسال الدفعة بالكامل مع إظهار المعاينة الفورية في المحادثة ───
  const handleSendBatchAttachments = async () => {
    if (!activeConversation || batchAttachments.length === 0 || isSendingMedia) return;
    setIsSendingMedia(true);

    try {
      for (let idx = 0; idx < batchAttachments.length; idx++) {
        const item = batchAttachments[idx];
        const captionToSend = idx === 0 ? batchCaption : '';

        // إضافة متفائلة فورية للمحادثة
        const optimisticMsg: ChatMessage = {
          id: `sent-batch-${Date.now()}-${idx}`,
          conversation_id: activeConversation.id,
          chat_jid: activeConversation.chat_jid,
          direction: 'out',
          body: captionToSend || item.fileName,
          media_type: item.mediaType,
          media_url: item.previewUrl,
          file_name: item.fileName,
          file_size: item.sizeStr,
          sender_name: user.full_name,
          status: 'sending',
          line_id: selectedInstanceName,
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages((prev) => [...prev, optimisticMsg]);

        await fetch(`/api/evolution/instances/${selectedInstanceName}/media`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: activeConversation.chat_jid,
            mediaType: item.mediaType,
            mimeType: item.mimeType,
            media: item.base64,
            caption: captionToSend,
            fileName: item.fileName,
            quality: isHdQuality ? 'hd' : 'standard',
          }),
        });

        // تحديث الحالة إلى 'sent'
        setMessages((prev) =>
          prev.map((m) => (m.id === optimisticMsg.id ? { ...m, status: 'sent' } : m))
        );
      }

      setBatchAttachments([]);
      setBatchCaption('');
      setMultiSendModalOpen(false);
    } catch (err: any) {
      toast({ title: `خطأ أثناء إرسال الدفعة: ${err.message}`, kind: 'error' });
    } finally {
      setIsSendingMedia(false);
    }
  };

  // --- معالجة اختيار ملف للإرفاق ---
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    let mediaType: 'image' | 'document' | 'audio' | 'video' = 'document';
    if (file.type.startsWith('image/')) mediaType = 'image';
    else if (file.type.startsWith('audio/')) mediaType = 'audio';
    else if (file.type.startsWith('video/')) mediaType = 'video';

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      setSelectedAttachment({
        file,
        base64,
        previewUrl: URL.createObjectURL(file),
        mediaType,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name,
        caption: '',
      });
      setAttachmentModalOpen(true);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  // --- إرسال المرفق عبر Evolution API ---
  const handleSendAttachment = async () => {
    if (!selectedAttachment || !activeConversation || isSendingMedia) return;

    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل حالياً! لا يمكن إرسال المرفقات قبل إعادة الضبط.', kind: 'error', durationMs: 8000 });
      return;
    }

    setIsSendingMedia(true);
    try {
      const res = await fetch(`/api/evolution/instances/${effectiveSendInstance}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: activeConversation.chat_jid,
          mediaType: selectedAttachment.mediaType,
          mimeType: selectedAttachment.mimeType,
          media: selectedAttachment.base64,
          caption: selectedAttachment.caption,
          fileName: selectedAttachment.fileName,
        }),
      });

      if (res.ok) {
        setConsecutiveErrors(0);
        const sentData = await res.json();
        const sentKeyId: string | undefined = sentData?.key?.id || undefined;
        const newMsg: ChatMessage = {
          id: sentKeyId || ('media-' + Date.now()),
          msg_key_id: sentKeyId,
          conversation_id: activeConversation.id,
          chat_jid: activeConversation.chat_jid,
          direction: 'out',
          body: selectedAttachment.caption || (selectedAttachment.mediaType === `image` ? `📷 صورة` : `📄 ${selectedAttachment.fileName}`),
          media_type: selectedAttachment.mediaType,
          // للرسائل الصادرة المؤقتة: نستخدم blob URL مباشرةً حتى إعادة تحميل المحادثة
          media_url: sentKeyId ? undefined : selectedAttachment.previewUrl,
          file_name: selectedAttachment.fileName,
          sender_name: user.full_name,
          status: 'sent',
          line_id: selectedInstanceName,
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages((prev) => [...prev, newMsg]);

        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? {
                  ...c,
                  last_message_text: selectedAttachment.caption || (selectedAttachment.mediaType === 'image' ? '📷 صورة' : `📄 ${selectedAttachment.fileName}`),
                  last_message_at: 'الآن',
                }
              : c
          )
        );

        setAttachmentModalOpen(false);
        setSelectedAttachment(null);
      } else {
        const errData = await res.json();
        toast({ title: `فشل إرسال المرفق: ${errData.error || res.statusText}`, kind: 'error' });
      }
    } catch (err: any) {
      toast({ title: `خطأ في الاتصال أثناء إرسال المرفق: ${err.message}`, kind: 'error' });
    } finally {
      setIsSendingMedia(false);
    }
  };

  // ─── إدراج إيموجي في مربع النص ───
  const handleInsertEmoji = (emoji: string) => {
    setComposerText(inputTextRef.current + emoji);
    setShowEmojiPicker(false);
  };

  // ─── بدء تسجيل الصوت الحي ───
  const handleStartVoiceRecording = async () => {
    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل حالياً! لا يمكن التسجيل.', kind: 'error', durationMs: 8000 });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      audioChunksRef.current = [];

      mr.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          audioChunksRef.current.push(e.data);
        }
      };

      mr.start(200);
      setIsRecordingVoice(true);
    } catch (err: any) {
      toast({ title: `تعذر الوصول إلى الميكروفون: ${err.message || 'يرجى تفعيل صلاحية الميكروفون في المتصفح'}`, kind: 'error' });
    }
  };

  // ─── إلغاء تسجيل الصوت ───
  const handleCancelVoiceRecording = () => {
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (mediaRecorderRef.current) {
      try {
        mediaRecorderRef.current.stop();
        mediaRecorderRef.current.stream.getTracks().forEach((t) => t.stop());
      } catch (e) {}
    }
    setIsRecordingVoice(false);
    audioChunksRef.current = [];
  };

  // ─── إنهاء التسجيل وإرساله فوراً عبر واتساب ───
  const handleStopAndSendVoiceRecording = async () => {
    if (!mediaRecorderRef.current || !activeConversation) return;
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);

    const mr = mediaRecorderRef.current;
    mr.onstop = async () => {
      try {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/ogg; codecs=opus' });
        mr.stream.getTracks().forEach((t) => t.stop());

        const reader = new FileReader();
        reader.onload = async () => {
          const fullBase64 = reader.result as string;
          const rawBase64 = fullBase64.includes(';base64,') ? fullBase64.split(';base64,')[1] : fullBase64;
          if (!rawBase64) return;

          setIsSendingMedia(true);
          try {
            const res = await fetch(`/api/evolution/instances/${selectedInstanceName}/media`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                to: activeConversation.chat_jid,
                mediaType: 'audio',
                mimeType: 'audio/ogg; codecs=opus',
                media: rawBase64,
                fileName: 'voice_note.ogg',
              }),
            });

            if (res.ok) {
              const resData = await res.json();
              setConsecutiveErrors(0);
              const sentKeyId: string | undefined = resData?.key?.id || undefined;
              const newMsg: ChatMessage = {
                id: sentKeyId || ('voice-' + Date.now()),
                msg_key_id: sentKeyId,
                conversation_id: activeConversation.id,
                chat_jid: activeConversation.chat_jid,
                direction: 'out',
                body: '',
                media_type: 'audio',
                media_url: undefined,
                sender_name: user.full_name,
                status: 'sent',
                line_id: selectedInstanceName,
                created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
              };

              setMessages((prev) => [...prev, newMsg]);
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === activeConversation.id
                    ? { ...c, last_message_text: '🎵 تسجيل صوتي', last_message_at: 'الآن' }
                    : c
                )
              );
            } else {
              const err = await res.json();
              toast({ title: `فشل إرسال البصمة الصوتية: ${err.error || res.statusText}`, kind: 'error' });
            }
          } catch (err: any) {
            toast({ title: `خطأ أثناء إرسال التسجيل: ${err.message}`, kind: 'error' });
          } finally {
            setIsSendingMedia(false);
          }
        };
        reader.readAsDataURL(audioBlob);
      } catch (err: any) {
        toast({ title: `خطأ في معالجة الصوت: ${err.message}`, kind: 'error' });
      }
    };

    mr.stop();
    setIsRecordingVoice(false);
  };

  // أدوات المحادثة الكاملة — تعيش داخل سلايد التفاصيل (واجهة ترويسة نظيفة)
  const convActions = activeConversation ? (
    <>
                  <div className="flex items-center gap-1.5 text-xs bg-[var(--card-elevated)] border border-[var(--border-subtle)] rounded-xl px-2 py-1">
                    <UserPlus className="w-3.5 h-3.5 text-purple-400" />
                    {isManager ? (
                      <select
                        value={activeConversation.assigned_staff_name || 'غير مسند (عام)'}
                        onChange={(e) => handleAssignStaff(e.target.value)}
                        className="bg-transparent text-xs text-[var(--text-main)] outline-none font-medium cursor-pointer"
                      >
                        {availableStaff.filter((s) => !/مدير/.test(s.role || '')).map((s) => (
                          <option key={s.id || 'unassigned'} value={s.name} className="bg-[var(--card-bg)] text-[var(--text-main)]">
                            {s.name} ({s.role.split(' ')[0]})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[var(--text-main)] font-medium">
                        {activeConversation.assigned_staff_name || 'غير مسند'}
                      </span>
                    )}
                  </div>

                  {/* FIX-TAGS (العيب 3): خيارات الحالة من تعريفات القاعدة — الحالات
                      المخصصة التي يعرّفها المدير تظهر هنا وتُحفظ وتُعرض في كل الأسطح.
                      عند فشل الجلب تبقى الخيارات الخمس الافتراضية كما كانت. */}
                  <select
                    value={activeConversation.status || 'open'}
                    onChange={(e) => handleUpdateStatus(e.target.value as ConversationStatus)}
                    disabled={!can('inbox.change_status') && activeConversation.assigned_staff_id !== user?.id}
                    className="bg-[var(--card-elevated)] text-xs text-[var(--text-main)] border border-[var(--border-subtle)] rounded-xl px-3 py-1.5 outline-none font-medium cursor-pointer"
                  >
                    {statusDefs.length > 0 ? (
                      statusDefs.map((d) => (
                        <option key={d.key} value={d.key} className="bg-[var(--card-bg)] text-[var(--text-main)]">
                          {d.title_ar}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="open">🔵 مفتوحة</option>
                        <option value="in_progress">🟠 قيد المعالجة</option>
                        <option value="resolved">🟢 تم الحل</option>
                        <option value="snoozed">🟡 مؤجلة</option>
                        <option value="escalated">🔴 تصعيد للإدارة</option>
                      </>
                    )}
                  </select>

                  {/* زر سريع "طلب حلّ" — CSAT-1: الحلّ باعتماد المشرف فقط */}
                  {activeConversation.status !== 'resolved' ? (
                    <Button
                      variant="ghost"
                      onClick={() => handleUpdateStatus('resolved')}
                      className="h-auto gap-1 px-2.5 py-1 bg-emerald-600/20 hover:bg-emerald-600/30 hover:text-emerald-400 text-emerald-400 border border-emerald-500/30 text-xs"
                      title="طلب حلّ المحادثة — يعتمده المشرف، وعند الاعتماد فقط تُحلّ ويُرسل تقييم الرضا للعميل"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>طلب حلّ</span>
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={() => handleUpdateStatus('open')}
                      className="h-auto gap-1 px-2.5 py-1 bg-purple-600/20 hover:bg-purple-600/30 hover:text-purple-300 text-purple-300 border border-purple-500/30 text-xs"
                      title="إعادة فتح المحادثة"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>إعادة الفتح</span>
                    </Button>
                  )}

                  {/* 💾 زر حفظ سريع كجهة اتصال أو شارة جهة مسجلة */}
                  {isContactSaved ? (
                    <div
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-medium cursor-default"
                      title="هذه الجهة مسجلة بالفعل في دليل جهات الاتصال"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="hidden sm:inline">جهة اتصال مسجلة</span>
                    </div>
                  ) : (
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        await handleQuickSaveContact();
                        setIsContactSaved(true);
                      }}
                      className="h-auto gap-1.5 px-2.5 py-1.5 bg-purple-600/20 hover:bg-purple-600 text-purple-300 hover:text-white border border-purple-500/30 text-xs"
                      title="حفظ الرقم الحالي في دليل جهات الاتصال مع وسم المصدر"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">حفظ جهة اتصال</span>
                    </Button>
                  )}

                  {/* 🏷 م3: محرر وسوم المحادثة الحالية (من القاعدة الحقيقية) */}
                  {activeConversation && dbTags.length > 0 && (
                    <div className="relative">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          if (!tagMenuOpen) setTagDraftIds(activeConvTagIds);
                          setTagMenuOpen((v) => !v);
                          // إعادة جلب الوسوم عند كل فتح — الوسم المخصص الجديد يظهر فوراً
                          // FIX-TAGS: الوسوم المؤرشفة تُستبعد أيضاً هنا
                          fetchTags()
                            .then((rows) => setDbTags(
                              rows
                                .filter((t) => t.is_active !== false)
                                .map((t) => ({ id: t.id, name: t.name, hex_color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))
                            ))
                            .catch(() => {});
                        }}
                        className={`h-auto gap-1.5 px-3 py-1.5 border text-xs font-semibold shadow-sm ${
                          activeConvTagIds.length > 0
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-n-800/80 text-n-300 border-n-700 hover:bg-n-700/80'
                        }`}
                        title="وسوم هذه المحادثة — تُحفظ في قاعدة البيانات"
                      >
                        <Tags className="w-3.5 h-3.5" />
                        <span>الوسوم{activeConvTagIds.length > 0 ? ` (${activeConvTagIds.length})` : ''}</span>
                      </Button>

                      {tagMenuOpen && (
                        <>
                          <div className="fixed inset-0 z-40" onClick={() => setTagMenuOpen(false)} />
                          <div className="absolute left-0 mt-2 w-72 max-h-96 overflow-y-auto bg-[var(--card-bg)] border border-[var(--border-subtle)] rounded-2xl shadow-2xl z-50 p-2" dir="rtl">
                            <div className="px-2 py-1.5 text-[10px] font-bold text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1">
                              وسم هذه المحادثة — اختر من التصنيفات ثم اضغط «حفظ»
                            </div>
                            {/* TAGS-V3: المنتقي المصنّف الموحّد بحالة مسودة — الحفظ بزرّ صريح يُغلق مع إشعار */}
                            <TagPicker
                              tags={dbTags.map((t) => ({ id: t.id, name: t.name, color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count }))}
                              categories={tagCategories}
                              selectedIds={tagDraftIds}
                              onToggle={(tag) =>
                                setTagDraftIds((prev) =>
                                  prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id]
                                )
                              }
                              scope="conversation"
                            />
                            <div className="flex items-center gap-2 pt-2 mt-1 border-t border-[var(--border-subtle)]">
                              <Button
                                variant="ghost"
                                disabled={tagSaving}
                                onClick={async () => {
                                  const changes = [
                                    ...tagDraftIds.filter((id) => !activeConvTagIds.includes(id)),
                                    ...activeConvTagIds.filter((id) => !tagDraftIds.includes(id)),
                                  ];
                                  if (changes.length === 0) { setTagMenuOpen(false); return; }
                                  setTagSaving(true);
                                  for (const id of changes) {
                                    // handleToggleConversationTag يقرأ العضوية من المجموعة المحفوظة الأصلية — كل معرّف يتغيّر مرة واحدة بالضبط
                                    await handleToggleConversationTag(id);
                                  }
                                  setTagSaving(false);
                                  setTagMenuOpen(false);
                                  toast({ title: 'حُفظت الوسوم بنجاح', kind: 'success' });
                                }}
                                className="h-auto flex-1 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold transition-all"
                              >
                                {tagSaving ? 'جارٍ الحفظ…' : 'حفظ'}
                              </Button>
                              <Button
                                variant="ghost"
                                onClick={() => setTagMenuOpen(false)}
                                className="h-auto px-4 py-2 rounded-xl bg-[var(--card-elevated)] border border-[var(--border-subtle)] text-[var(--text-muted)] text-xs font-bold transition-all"
                              >
                                إلغاء
                              </Button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* ⭐ زر تمييز المحادثة الحالية كمفضلة (Star Conversation) */}
                  {activeConversation && (() => {
                    const isStarred = favoritesList.some((f) => f.id === activeConversation.id);
                    return (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          onClick={() => {
                            handleToggleFavorite(
                              {
                                id: activeConversation.id,
                                title: activeConversation.title,
                                subtitle: activeConversation.phone_or_jid,
                                meta: {
                                  chat_jid: activeConversation.chat_jid,
                                  instance_name: activeConversation.line_id || selectedInstanceName,
                                  is_group: activeConversation.is_group,
                                }
                              },
                              activeConversation.is_group ? 'group' : 'direct_chat'
                            );
                          }}
                          className={`h-auto gap-1.5 px-3 py-1.5 border text-xs font-semibold shadow-sm ${
                            isStarred
                              ? 'bg-amber-500/25 text-amber-300 border-amber-500/50 shadow-amber-950/40'
                              : 'bg-n-800/80 hover:bg-n-700/80 text-n-300 border-n-700'
                          }`}
                          title={isStarred ? 'إزالة هذه المحادثة من المفضلة' : 'تمييز هذه المحادثة بنجمة صفراء وإضافتها للمفضلة'}
                        >
                          <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-amber-400 text-amber-400 animate-pulse' : 'text-n-400'}`} />
                          <span>{isStarred ? 'محادثة مفضلة' : 'إضافة للمفضلة'}</span>
                        </Button>

                          <Button
                            variant="ghost"
                            onClick={() => setFavoritesDrawerOpen(true)}
                          className="h-auto px-2 py-1.5 bg-purple-950/40 hover:bg-purple-900/60 hover:text-white border border-purple-800/50 text-purple-300 text-xs font-mono font-bold"
                          title="عرض أرشيف المفضلات للموظف"
                        >
                          {favoritesList.length}
                        </Button>
                      </div>
                    );
                  })()}

                  {/* 🔒 زر قفل / فك قفل المحادثة — LOCK-DB: حالة خادمية لكل موظف */}
                  {activeConversation && (() => {
                    const lockEntry = locksByJid[activeConversation.chat_jid];
                    const isChatLocked = !!lockEntry;
                    const isUnlockedNow = !!lockEntry?.unlocked;

                    return (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setPinError('');
                          setPinInput('');
                          if (isChatLocked) {
                            if (isUnlockedNow) {
                              // إعادة القفل الفورية (حذف منحة الفكّ خادمياً)
                              void handleRelockConversation(activeConversation);
                            } else {
                              openPinUnlock();
                            }
                          } else if (
                            !lockIdentity.pin_set &&
                            lockIdentity.credentials.length === 0
                          ) {
                            // أول قفل بلا هوية: إعداد رمز شخصي أولاً
                            openPinSetup(false);
                          } else {
                            void handleLockConversation(activeConversation);
                          }
                        }}
                        className={`h-auto gap-1.5 px-3 py-1.5 border text-xs font-semibold ${
                          isChatLocked
                            ? isUnlockedNow
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
                              : 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30 animate-pulse'
                            : 'bg-n-800/80 hover:bg-n-700/80 text-n-300 border-n-700'
                        }`}
                        title={
                          isChatLocked
                            ? isUnlockedNow
                              ? 'المحادثة مفتوحة مؤقتاً — اضغط لإعادة القفل فوراً'
                              : 'محادثة مقفلة بقفلك الشخصي — اضغط لفك القفل'
                            : 'قفل هذه المحادثة بقفلك الشخصي (رمز أو بصمة)'
                        }
                      >
                        {isChatLocked ? (
                          isUnlockedNow ? (
                            <>
                              <Unlock className="w-3.5 h-3.5 text-amber-400" />
                              <span>مفتوحة مؤقتاً</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3.5 h-3.5 text-rose-400" />
                              <span>محادثة مقفلة</span>
                            </>
                          )
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5 text-n-400" />
                            <span>قفل المحادثة</span>
                          </>
                        )}
                      </Button>
                    );
                  })()}
    </>
  ) : null;

  // WP5: بطاقة جهة الاتصال العائمة (G15) + تحديث المحادثة النشطة بعد الحفظ
  const [contactCardOpen, setContactCardOpen] = useState(false);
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
        {/* عمود القائمة — WP2: صف علوي مدمج واحد (44px) فوق القائمة يضم
            الصندوق والخط والوسوم وزر محادثة جديدة؛ لا شريط بعرض الشاشة */}
        <div
          className={`w-full md:w-list flex flex-col shrink-0 ${
            showMobileChat ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div
            data-inbox-top-row
            className="h-[44px] shrink-0 flex items-center gap-1.5 px-2 bg-[var(--card-bg)] border-b border-l border-[var(--border-subtle)]"
          >
            {/* اختيار الصندوق — نص فقط، بلا تسمية «الصندوق:» وفواصل */}
            <select
              value={selectedInboxId}
              onChange={(e) => {
                setSelectedInboxId(e.target.value);
                setLineFilter('all');
              }}
              className="min-w-0 flex-1 bg-[var(--card-elevated)] text-xs text-[var(--text-main)] border border-[var(--border-subtle)] rounded-xl px-2.5 h-9 outline-none focus:border-[var(--primary)] font-bold transition-colors"
              title="اختيار الصندوق"
            >
              {user?.role === 'super_admin' ? (
                <option value="all">كل الصناديق (عرض مجمّع للإشراف)</option>
              ) : inboxesList.length > 1 ? (
                <option value="all">كل الصناديق المخصصة لي (مجمّع)</option>
              ) : null}
              {inboxesList.map((ib) => (
                <option key={ib.id} value={ib.id}>
                  {ib.name_ar} {ib.filter_type === 'groups' ? '(مجموعات)' : ib.filter_type === 'dm' ? '(فردي)' : ''}
                </option>
              ))}
            </select>

            {/* اختيار الخط — قائمة تراكب: الخطوط المتصلة فقط (قرار
                المالك) وبنقطة حالة ثابتة بلا نبض (سقف الحركة WP2) */}
            <IconButton
              onClick={(e) => setLineMenuPos({ x: e.clientX, y: e.clientY + 8 })}
              className={`relative w-9 h-9 rounded-xl border ${
                lineFilter !== 'all'
                  ? 'bg-[var(--accent-soft)] border-[var(--border-glow)] text-[var(--primary)]'
                  : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
              }`}
              title="تصفية حسب الخط"
              aria-label="تصفية حسب الخط"
              icon={(
                <>
                  <PhoneCall className="w-4 h-4" />
                  {lineFilter !== 'all' && (
                    <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-[var(--primary)]" />
                  )}
                </>
              )}
            />

            {/* فلتر الوسوم — قائمة تراكب */}
            {dbTags.length > 0 && (
              <IconButton
                onClick={(e) => setTagMenuPos({ x: e.clientX, y: e.clientY + 8 })}
                className={`relative w-9 h-9 rounded-xl border ${
                  tagFilter
                    ? 'bg-[var(--accent-soft)] border-[var(--border-glow)] text-[var(--primary)]'
                    : 'bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
                title="فلترة المحادثات حسب الوسم"
                aria-label="فلترة حسب الوسم"
                icon={(
                  <>
                    <Tags className="w-4 h-4" />
                    {tagFilter && (
                      <span className="absolute top-1 left-1 w-1.5 h-1.5 rounded-full bg-[var(--primary)]" />
                    )}
                  </>
                )}
              />
            )}

            {/* محادثة جديدة — الزر في موضعه من لوحة v3. WP8 ربطت إذن
                chat.start (الكتالوج والمنح) وWP9 فعّلت التدفق الكامل:
                من لا يملك الصلاحية يرى الزر معطّلاً بسببها (قبول الخطة)،
                ومن يملكها يفتح نافذة البدء بثلاث خطوات (NewChatDialog)
                ومسار الخادم يعيد فرض الصلاحية وفحص الرقم قبل أي إنشاء */}
            <Button
              variant="primary"
              disabled={!can('chat.start')}
              onClick={() => setNewChatOpen(true)}
              className="h-9 px-3 text-white text-xs font-bold gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
              title={can('chat.start') ? AR.newChat.title : AR.newChat.noPermission}
            >
              <Plus className="w-4 h-4" />
              <span>جديدة</span>
            </Button>

            {/* CSAT-1: طلبات اعتماد الحلّ — طابور المشرف وطلباتي */}
            <IconButton
              onClick={() => setResolutionQueueOpen(true)}
              className="w-9 h-9 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)]"
              title="طلبات اعتماد الحلّ"
              aria-label="طلبات اعتماد الحلّ"
              icon={<ClipboardList className="w-4 h-4" />}
            />
          </div>

          {/* قائمة اختيار الخط */}
          <Menu
            open={!!lineMenuPos}
            onClose={() => setLineMenuPos(null)}
            ariaLabel="اختيار الخط"
            className="w-60"
            style={
              lineMenuPos
                ? {
                    left: Math.max(8, Math.min(lineMenuPos.x, window.innerWidth - 248)),
                    top: Math.min(lineMenuPos.y, window.innerHeight - 280),
                  }
                : undefined
            }
          >
            <Button
              variant="ghost"
              onClick={() => {
                setLineFilter('all');
                setLineMenuPos(null);
              }}
              className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
                lineFilter === 'all' ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
              }`}
            >
              <span className="flex-1">جميع الخطوط</span>
              <span className="text-[10px] opacity-70 font-mono">({allLinesCount})</span>
              {lineFilter === 'all' && <Check className="w-3.5 h-3.5" />}
            </Button>
            {availableInstances.map((inst) => {
              // قرار المالك: الخط غير المتصل فعلياً لا يظهر إطلاقاً
              if (inst.connectionStatus !== 'open') return null;
              const count = lineCounts[inst.name] || 0;
              const active = lineFilter === inst.name;
              return (
                <Button
                  variant="ghost"
                  key={inst.name}
                  onClick={() => {
                    setLineFilter(inst.name);
                    setLineMenuPos(null);
                  }}
                  className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
                    active ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
                  }`}
                  title={`${getLineDisplayTitle(inst.name)} — متصل`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <bdi dir="ltr" className="flex-1 truncate">{getLineDisplayTitle(inst.name)}</bdi>
                  <span className="text-[10px] opacity-70 font-mono">({count})</span>
                  {active && <Check className="w-3.5 h-3.5" />}
                </Button>
              );
            })}
          </Menu>

          {/* قائمة فلتر الوسوم — FIX-TAGS: مجمّعة بتصنيفاتها */}
          <Menu
            open={!!tagMenuPos}
            onClose={() => setTagMenuPos(null)}
            ariaLabel="فلترة حسب الوسم"
            className="w-56"
            style={
              tagMenuPos
                ? {
                    left: Math.max(8, Math.min(tagMenuPos.x, window.innerWidth - 232)),
                    top: Math.min(tagMenuPos.y, window.innerHeight - 280),
                  }
                : undefined
            }
          >
            <Button
              variant="ghost"
              onClick={() => {
                setTagFilter('');
                setTagMenuPos(null);
              }}
              className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
                !tagFilter ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
              }`}
            >
              <span className="flex-1">كل الوسوم</span>
              {!tagFilter && <Check className="w-3.5 h-3.5" />}
            </Button>
            {groupTagsByCategory(
              dbTags.map((t) => ({ id: t.id, name: t.name, color: t.hex_color, scope: t.scope, category_key: t.category_key ?? null, count: t.count })),
              tagCategories
            ).map((g) => (
              <div key={g.category.key}>
                <div className="px-3 pt-2 pb-1 text-[10px] font-bold text-[var(--text-muted)]">
                  {g.category.name_ar}
                </div>
                {g.tags.map((t) => (
                  <Button
                    variant="ghost"
                    key={t.id}
                    onClick={() => {
                      setTagFilter(t.name);
                      setTagMenuPos(null);
                    }}
                    className={`w-full h-auto justify-start gap-2 px-3 py-2 text-right text-xs font-normal hover:bg-[var(--card-elevated)] ${
                      tagFilter === t.name ? 'font-bold text-[var(--primary)]' : 'text-[var(--text-main)]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: t.color || 'var(--primary)' }}
                    />
                    <span className="flex-1 truncate">{t.name}</span>
                    {tagFilter === t.name && <Check className="w-3.5 h-3.5" />}
                  </Button>
                ))}
              </div>
            ))}
          </Menu>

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
          onLoadMore={() => setVisibleCount((prev) => Math.min(prev + 50, filteredConversations.length))}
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
        </div>

        {/* Left/Center Pane: Active Chat */}
        <div
          className={`flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--bg-main)] ${
            showMobileChat ? 'flex' : 'hidden md:flex'
          }`}
        >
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
              />

              {/* WP6: شريط البحث داخل المحادثة (عدّاد + أسهم + تظليل) */}
              {chatSearchOpen && (
                <div className="bg-[var(--card-bg)] border-b border-[var(--border-subtle)] px-4 py-2 flex items-center gap-2 shrink-0">
                  <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                  <input
                    type="text"
                    autoFocus
                    value={chatSearchQuery}
                    onChange={(e) => { setChatSearchQuery(e.target.value); setChatSearchIndex(0); }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && chatSearchMatches.length) {
                        e.preventDefault();
                        goToSearchMatch((chatSearchIndex + (e.shiftKey ? -1 : 1) + chatSearchMatches.length) % chatSearchMatches.length);
                      }
                      if (e.key === 'Escape') { setChatSearchOpen(false); setChatSearchQuery(''); }
                    }}
                    placeholder={AR.chat.searchPlaceholder}
                    aria-label={AR.chat.searchInConversation}
                    className="flex-1 min-w-0 bg-[var(--bg-main)] px-3 py-2 text-xs rounded-xl border border-[var(--border)] text-[var(--text-main)] outline-none focus:border-[var(--border-glow)]"
                  />
                  <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0" aria-live="polite">
                    {chatSearchQuery.trim()
                      ? chatSearchMatches.length
                        ? AR.chat.searchCounter(chatSearchIndex + 1, chatSearchMatches.length)
                        : AR.chat.searchNoResults
                      : ''}
                  </span>
                  <IconButton
                    onClick={() => chatSearchMatches.length && goToSearchMatch((chatSearchIndex - 1 + chatSearchMatches.length) % chatSearchMatches.length)}
                    disabled={!chatSearchMatches.length}
                    aria-label={AR.chat.searchPrev}
                    className="h-9 w-9 min-h-0 rounded-lg [@media(hover:none)]:min-h-0"
                    icon={<ChevronUp className="w-4 h-4" />}
                  />
                  <IconButton
                    onClick={() => chatSearchMatches.length && goToSearchMatch((chatSearchIndex + 1) % chatSearchMatches.length)}
                    disabled={!chatSearchMatches.length}
                    aria-label={AR.chat.searchNext}
                    className="h-9 w-9 min-h-0 rounded-lg [@media(hover:none)]:min-h-0"
                    icon={<ChevronDown className="w-4 h-4" />}
                  />
                  <IconButton
                    onClick={() => { setChatSearchOpen(false); setChatSearchQuery(''); }}
                    aria-label={AR.common.close}
                    className="h-9 w-9 min-h-0 rounded-lg [@media(hover:none)]:min-h-0"
                    icon={<X className="w-4 h-4" />}
                  />
                </div>
              )}

              {/* 📌 شريط الرسائل المثبتة أعلى المحادثة (حتى 5) — X يخفي مؤقتاً ولا يلغي التثبيت */}
              {activeConversation && !pinsBarDismissed[activeConversation.id] && (pinnedMessagesMap[activeConversation.id]?.length || 0) > 0 && (() => {
                const pins = pinnedMessagesMap[activeConversation.id];
                const curPin = pins[pinnedIndex % pins.length] || pins[0];
                return (
                  <div className="bg-gradient-to-r from-purple-950/90 via-n-900/95 to-purple-950/90 border-b border-purple-500/30 px-4 py-2 flex items-center justify-between text-xs text-white shrink-0 shadow-md">
                    <div
                      className="flex items-center gap-2.5 cursor-pointer hover:text-purple-300 transition-colors flex-1 min-w-0"
                      onClick={() => {
                        const el = document.getElementById(`msg-${curPin.id}`);
                        const box = messagesContainerRef.current;
                        if (el && box) {
                          // توسيط الرسالة داخل حاوية الرسائل فقط — بلا تمرير أسلاف حتى لا يتحرك المستند
                          const delta = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
                          box.scrollTo({ top: box.scrollTop + delta - (box.clientHeight - el.clientHeight) / 2, behavior: 'smooth' });
                        }
                      }}
                      title="اضغط للانتقال المباشر إلى مكان الرسالة المثبتة"
                    >
                      <Pin className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0 rotate-45" />
                      <span className="font-bold text-amber-300 shrink-0">
                        رسالة مثبتة ({((pinnedIndex % pins.length) + 1)}/{pins.length}):
                      </span>
                      <span className="text-purple-300 font-semibold shrink-0">{curPin.sender_name}:</span>
                      <span className="truncate text-n-300">{curPin.body || curPin.file_name || 'مرفق وسائط'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 mr-3">
                      {pins.length > 1 && (
                        <>
                          <IconButton
                            onClick={() => setPinnedIndex((prev) => (prev > 0 ? prev - 1 : pins.length - 1))}
                            className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg bg-white/5 hover:bg-white/15 hover:text-n-300 text-n-300"
                            title="الرسالة المثبتة السابقة"
                            aria-label="الرسالة المثبتة السابقة"
                            icon={<ChevronRight className="w-3.5 h-3.5" />}
                          />
                          <IconButton
                            onClick={() => setPinnedIndex((prev) => (prev < pins.length - 1 ? prev + 1 : 0))}
                            className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg bg-white/5 hover:bg-white/15 hover:text-n-300 text-n-300"
                            title="الرسالة المثبتة التالية"
                            aria-label="الرسالة المثبتة التالية"
                            icon={<ChevronLeft className="w-3.5 h-3.5" />}
                          />
                        </>
                      )}
                      <IconButton
                        onClick={() => setPinsBarDismissed((prev) => ({ ...prev, [activeConversation.id]: true }))}
                        className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg hover:bg-white/10 text-n-400 hover:text-n-200"
                        title="إخفاء الشريط مؤقتاً — التثبيت يبقى محفوظاً"
                        aria-label="إخفاء شريط الرسائل المثبتة مؤقتاً"
                        icon={<X className="w-3.5 h-3.5" />}
                      />
                      <IconButton
                        onClick={() => handleUnpinMessage(curPin.id)}
                        className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg hover:bg-rose-500/20 text-n-400 hover:text-rose-400"
                        title="إلغاء تثبيت هذه الرسالة نهائياً"
                        aria-label="إلغاء تثبيت هذه الرسالة نهائياً"
                        icon={<PinOff className="w-3.5 h-3.5" />}
                      />
                    </div>
                  </div>
                );
              })()}
              {activeConversation && pinsBarDismissed[activeConversation.id] && (pinnedMessagesMap[activeConversation.id]?.length || 0) > 0 && (
                <Button
                  variant="ghost"
                  onClick={() => setPinsBarDismissed((prev) => ({ ...prev, [activeConversation.id]: false }))}
                  className="h-auto w-full justify-start gap-1.5 rounded-none bg-purple-950/60 border-b border-purple-500/30 px-4 py-1 text-[10px] text-purple-300 hover:text-purple-200 hover:bg-purple-950/60"
                  title="إظهار شريط الرسائل المثبتة مجدداً"
                >
                  <Pin className="w-3 h-3" />
                  إظهار الشريط المثبت ({pinnedMessagesMap[activeConversation.id].length})
                </Button>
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
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-n-500">
              <User className="w-12 h-12 mb-3 text-purple-900/40" />
              <p className="text-sm font-medium text-n-400">اختر محادثة من القائمة للمراسلة</p>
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

      {/* --- حارس المخاطر: نافذة تأكيد الإرسال في ساعات الهدوء (Modal الموحدة) --- */}
      {quietConfirmOpen && (
        <Modal
          open
          onClose={() => {
            setQuietConfirmOpen(false);
            setPendingSendText('');
          }}
          contained
          ariaLabel="تأكيد الإرسال في ساعات الهدوء"
          panelClassName="border border-amber-500/50 rounded-2xl max-w-md p-6 space-y-4 text-right"
        >
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                <Moon className="w-6 h-6 animate-pulse" />
              </div>
              <div>
                <h3 className="font-bold text-base text-amber-300">تحذير حارس المخاطر: ساعات الهدوء نشطة!</h3>
                <p className="text-xs text-n-300">توقيت مكة المكرمة الآن بين 01:00 ص و 07:00 ص</p>
              </div>
            </div>

            <p className="text-xs text-n-300 leading-relaxed bg-amber-950/30 p-3 rounded-xl border border-amber-900/40">
              أنت على وشك إرسال رسالة إلى العميل في وقت متأخر. قد يتسبب ذلك في إزعاج العميل أو تلقي بلاغات سبام قد تؤدي لحظر رقمك على واتساب.
            </p>

            <div className="p-3 bg-[var(--bg-main)] rounded-xl border border-purple-900/40 text-xs text-purple-200 font-mono">
              &quot;{pendingSendText}&quot;
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setQuietConfirmOpen(false);
                  setPendingSendText('');
                }}
                className="h-auto px-4 py-2 text-xs"
              >
                إلغاء والانتظار حتى الصباح
              </Button>
              <Button
                variant="primary"
                onClick={() => executeSendMessage(pendingSendText)}
                className="h-auto px-4 py-2 text-xs font-bold bg-amber-600 hover:bg-amber-500 text-white shadow-lg shadow-amber-950/50"
              >
                تأكيد الإرسال الاستثنائي الآن
              </Button>
            </div>
        </Modal>
      )}

      {/* --- نافذة «الرقم غير متواجد في المجموعة / يلزم إذن» --- */}
      {lineBlockModal && (
        <Modal
          open
          onClose={() => setLineBlockModal(null)}
          contained
          ariaLabel="تنبيه خط الإرسال"
          panelClassName="border border-amber-500/50 rounded-2xl max-w-md p-6 space-y-4 text-right"
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Ban className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-bold text-base text-amber-300">
                {lineBlockModal.reason.includes('عضو')
                  ? `🚫 الرقم «${getLineDisplayTitle(lineBlockModal.line)}» ليس عضواً في المجموعة`
                  : `⚠️ الرقم «${getLineDisplayTitle(lineBlockModal.line)}» يحتاج إذن الإرسال`}
              </h3>
              <p className="text-[11px] text-n-400 font-mono mt-0.5">
                <bdi dir="ltr">{lineBlockModal.line}</bdi>
              </p>
            </div>
          </div>

          <p className="text-xs text-n-300 leading-relaxed bg-amber-950/30 p-3 rounded-xl border border-amber-900/40">
            {lineBlockModal.reason.includes('عضو')
              ? `الخط «${getLineDisplayTitle(lineBlockModal.line)}» غير مشارك في مجموعة «${activeConversation?.title}». واتساب لا يسمح بالإرسال إلى مجموعة إلا من رقم عضو فيها. اختر رقماً آخر مشاركاً، أو اطلب إضافة هذا الرقم.`
              : `العميل تواصل عبر «${getLineDisplayTitle(lastIncomingLine || activeConversation?.line_id || '')}». الرد من رقم مختلف قد يُربك العميل أو يتسبب في رفضه للرسالة. يلزم إذن صريح من المدير.`}
          </p>

          <div className="flex flex-col gap-2 pt-1">
            {/* الخيار الأول: اختيار خط آخر مناسب */}
            <Button
              variant="primary"
              onClick={() => {
                const firstAllowed = allowedSendInstances.find((i) => sendLineStatus.get(i.name)?.allowed);
                if (firstAllowed) {
                  setSendingLineInstance(firstAllowed.name);
                  toast({ title: `✅ تم اختيار: ${getLineDisplayTitle(firstAllowed.name)}`, kind: 'success' });
                } else {
                  toast({ title: 'لا يوجد خط آخر متاح حالياً', kind: 'error' });
                }
                setLineBlockModal(null);
              }}
              className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white gap-2"
            >
              <PhoneCall className="w-4 h-4" />
              {lineBlockModal.reason.includes('عضو') ? 'اختيار رقم آخر مشارك في المجموعة' : 'العودة لخط الوارد الأصلي (موصى به)'}
            </Button>

            {/* الخيار الثاني: super_admin → تصرف مباشر | الموظف → رفع طلب */}
            {isSuperAdmin ? (
              lineBlockModal.reason.includes('عضو') ? (
                <Button
                  variant="primary"
                  onClick={() => {
                    // super_admin: فتح صفحة إدارة المجموعة مباشرة
                    router.push(`/module/groups?group=${encodeURIComponent(activeConversation?.chat_jid || '')}`);
                    setLineBlockModal(null);
                  }}
                  className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-emerald-600/90 hover:bg-emerald-500 text-white gap-2"
                >
                  <Users className="w-4 h-4" />
                  إضافة الرقم للمجموعة مباشرة (صلاحية مدير أعلى)
                </Button>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => {
                    // super_admin: منح إذن فوري لنفسه
                    if (activeConversation) {
                      const grantKey = `${activeConversation.chat_jid}|${lineBlockModal.line}`;
                      setConvGrants((prev) => new Set(Array.from(prev).concat([grantKey])));
                      setSendingLineInstance(lineBlockModal.line);
                      toast({ title: `✅ منحت نفسك إذن الإرسال من «${getLineDisplayTitle(lineBlockModal.line)}»`, kind: 'success' });
                    }
                    setLineBlockModal(null);
                  }}
                  className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-emerald-600/90 hover:bg-emerald-500 text-white gap-2"
                >
                  <Zap className="w-4 h-4" />
                  منح إذن الإرسال الآن (صلاحية مدير أعلى)
                </Button>
              )
            ) : lineBlockModal.reason.includes('عضو') ? (
              <Button
                variant="primary"
                onClick={() => {
                  submitPermissionRequest('group_join', lineBlockModal.line);
                  setLineBlockModal(null);
                }}
                disabled={reqSentType === 'group_join-sending' || reqSentType === 'group_join-sent'}
                className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-amber-600/90 hover:bg-amber-500 disabled:opacity-60 text-white gap-2"
              >
                <ShieldAlert className="w-4 h-4" />
                {reqSentType === 'group_join-sent' ? '✅ تم إرسال طلب الانضمام' : 'رفع طلب للمشرف لضم هذا الرقم إلى المجموعة'}
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={() => {
                  submitPermissionRequest('line_reply', lineBlockModal.line);
                  setLineBlockModal(null);
                }}
                disabled={reqSentType === 'line_reply-sending' || reqSentType === 'line_reply-sent'}
                className="w-full h-auto px-4 py-2.5 text-xs font-bold bg-amber-600/90 hover:bg-amber-500 disabled:opacity-60 text-white gap-2"
              >
                <ShieldAlert className="w-4 h-4" />
                {reqSentType === 'line_reply-sent' ? '✅ تم إرسال طلب الإذن' : 'طلب ترخيص الرد من هذا الخط من المدير'}
              </Button>
            )}

            <Button
              variant="secondary"
              onClick={() => setLineBlockModal(null)}
              className="w-full h-auto px-4 py-2 text-xs"
            >
              إلغاء
            </Button>
          </div>
        </Modal>
      )}

      {/* نافذة اختيار وجهة التحويل الجماعي للرسائل المحددة */}
      {forwardBulkTargetOpen && (
        <Modal
          open
          onClose={() => setForwardBulkTargetOpen(false)}
          contained
          ariaLabel="تحويل الرسائل المحددة"
          panelClassName="border border-purple-500/40 rounded-3xl max-w-xl p-6 space-y-4 text-right"
        >
          <div className="flex items-center justify-between border-b border-purple-900/40 pb-3">
            <h3 className="font-bold text-base text-[var(--text-main)]">
              تحويل {selectedMessages.length} رسالة محددة إلى محادثة أخرى
            </h3>
            <IconButton
              onClick={() => setForwardBulkTargetOpen(false)}
              className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10"
              aria-label="إغلاق"
              icon={<X className="w-5 h-5" />}
            />
          </div>
          <p className="text-xs text-n-400 leading-relaxed">
            التحويل يتم رسمياً من نفس الخط الذي وردت منه كل رسالة — لكل الرسائل النصية والوسائط.
          </p>
          <div className="max-h-72 overflow-y-auto space-y-1.5 pl-1">
            {conversations
              .filter((c) => c.chat_jid !== activeConversation?.chat_jid)
              .slice(0, 60)
              .map((c) => (
                <Button
                  variant="ghost"
                  key={c.id}
                  onClick={() => {
                    setForwardBulkTargetOpen(false);
                    handleBulkForward(c.id);
                  }}
                  className="w-full h-auto justify-start gap-2.5 p-2.5 rounded-xl border border-[var(--border-subtle)] hover:border-purple-500/50 hover:bg-purple-950/20 text-right font-normal"
                >
                  <Users className="w-4 h-4 text-purple-400 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-bold text-[var(--text-main)] truncate">{c.title}</div>
                    <div className="text-[10px] text-[var(--text-muted)] font-mono truncate" dir="ltr">{getLineDisplayTitle(c.line_id || '')}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0 rotate-180" />
                </Button>
              ))}
          </div>
        </Modal>
      )}

      {/* --- نافذة معاينة وإرسال المرفقات --- */}
      {attachmentModalOpen && selectedAttachment && (
        <Modal
          open
          onClose={() => {
            setAttachmentModalOpen(false);
            setSelectedAttachment(null);
          }}
          contained
          ariaLabel="إرسال مرفق عبر واتساب"
          panelClassName="border border-purple-500/40 rounded-3xl max-w-lg p-6 space-y-4 text-right"
        >
            <div className="flex items-center justify-between border-b border-purple-900/40 pb-3">
              <div className="flex items-center gap-2">
                <FileUp className="w-5 h-5 text-purple-400" />
                <h3 className="font-bold text-base text-[var(--text-main)]">إرسال مرفق عبر واتساب</h3>
              </div>
              <IconButton
                onClick={() => {
                  setAttachmentModalOpen(false);
                  setSelectedAttachment(null);
                }}
                className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10"
                aria-label="إغلاق"
                icon={<X className="w-5 h-5" />}
              />
            </div>

            {/* Preview of file */}
            <div className="rounded-2xl bg-black/40 border border-purple-900/40 p-4 flex flex-col items-center justify-center">
              {selectedAttachment.mediaType === 'image' ? (
                <div className="max-h-64 overflow-hidden rounded-xl">
                  <img
                    src={selectedAttachment.previewUrl}
                    alt={selectedAttachment.fileName}
                    className="max-h-64 object-contain rounded-xl"
                  />
                </div>
              ) : selectedAttachment.mediaType === 'audio' ? (
                <div className="flex items-center gap-3 p-4 text-purple-300">
                  <Music className="w-10 h-10" />
                  <audio controls src={selectedAttachment.previewUrl} className="h-8" />
                </div>
              ) : selectedAttachment.mediaType === 'video' ? (
                <video controls src={selectedAttachment.previewUrl} className="max-h-64 rounded-xl" />
              ) : (
                <div className="flex items-center gap-3 p-4 text-purple-300">
                  <FileText className="w-10 h-10 text-purple-400" />
                  <div className="text-right">
                    <div className="font-semibold text-[var(--text-main)] text-sm">{selectedAttachment.fileName}</div>
                    <div className="text-xs text-n-400 font-mono mt-0.5">
                      {(selectedAttachment.file.size / 1024).toFixed(1)} KB • {selectedAttachment.mimeType}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Caption Input */}
            <div className="space-y-1.5">
              <label className="text-xs text-n-300 font-medium">الوصف المصاحب:</label>
              <input
                type="text"
                value={selectedAttachment.caption}
                onChange={(e) =>
                  setSelectedAttachment((prev) => (prev ? { ...prev, caption: e.target.value } : null))
                }
                placeholder="اكتب تعليقاً على المرفق (اختياري)..."
                className="w-full bg-[var(--bg-main)] text-sm text-[var(--text-main)] px-4 py-2.5 rounded-xl border border-purple-900/60 focus:border-purple-500 outline-none placeholder:text-n-500"
              />
            </div>

            {/* Recipient summary */}
            <div className="text-xs text-n-400 flex items-center justify-between px-1">
              <span>المستلم: <strong className="text-purple-300">{activeConversation?.title}</strong></span>
              <span>الخط: <strong className="text-emerald-400 font-mono">{selectedInstanceName}</strong></span>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setAttachmentModalOpen(false);
                  setSelectedAttachment(null);
                }}
                disabled={isSendingMedia}
                className="h-auto px-4 py-2 text-xs"
              >
                إلغاء
              </Button>
              <Button
                variant="primary"
                onClick={handleSendAttachment}
                disabled={isSendingMedia}
                className="h-auto px-5 py-2 bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white text-xs font-bold shadow-lg shadow-purple-950/50 gap-2 disabled:opacity-50"
              >
                {isSendingMedia ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري الرفع والإرسال...</span>
                  </>
                ) : (
                  <>
                    <span>إرسال المرفق الآن</span>
                    <Send className="w-3.5 h-3.5 rotate-180" />
                  </>
                )}
              </Button>
            </div>
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════════
          🖼️ Lightbox — نافذة عرض الصور/الفيديو بشاشة كاملة
          اضغط على الخلفية أو زر X أو Esc لإغلاقها
         ════════════════════════════════════════════════════════ */}
      {/* ════════════════════════════════════════════════════════
          🖼️ Lightbox المتطور — نافذة عرض الصور والفيديو بالدقة الكاملة
          مع زر تنزيل مباشر وإغلاق بالضغط على الخلفية
         ════════════════════════════════════════════════════════ */}
      {lightboxMedia && (
        <div
          className="fixed inset-0 z-[200] bg-black/94 flex flex-col items-center justify-between p-4 cursor-zoom-out select-none"
          onClick={() => setLightboxMedia(null)}
        >
          {/* شريط أدوات Lightbox العلوي */}
          <div
            className="w-full max-w-5xl flex items-center justify-between px-4 py-3 z-[210]"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-sm font-semibold text-[var(--text-main)]/90">
              {lightboxMedia.type === 'video' ? 'عرض مقطع الفيديو' : 'معاينة الصورة'}
            </span>
            <div className="flex items-center gap-3">
              <a
                href={lightboxMedia.src.includes('?') ? `${lightboxMedia.src}&download=true` : `${lightboxMedia.src}?download=true`}
                download
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-lg transition-all"
                title="تنزيل الملف باسمه الأصلي"
              >
                <Download className="w-4 h-4" />
                <span>حفظ إلى الجهاز المحلي</span>
              </a>
              <IconButton
                onClick={() => setLightboxMedia(null)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 hover:text-[var(--text-main)] text-[var(--text-main)]"
                title="إغلاق"
                aria-label="إغلاق"
                icon={<X className="w-5 h-5" />}
              />
            </div>
          </div>

          {/* الحاوية الداخلية — لا تقتطع الصورة أو الفيديو وتسمح بكامل الحجم */}
          <div
            className="relative flex-1 flex flex-col items-center justify-center max-w-[94vw] max-h-[82vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {lightboxMedia.type === 'image' ? (
              <img
                src={lightboxMedia.src}
                alt="عرض كامل"
                className="max-w-[92vw] max-h-[80vh] w-auto h-auto rounded-2xl object-contain shadow-2xl border border-white/10"
              />
            ) : (
              <video
                src={lightboxMedia.src}
                controls
                autoPlay
                className="max-w-[92vw] max-h-[80vh] w-auto h-auto rounded-2xl shadow-2xl bg-black border border-white/10"
              />
            )}

            {lightboxMedia.caption && (
              <div className="mt-3 text-center text-sm text-white bg-black/80 px-5 py-2 rounded-2xl backdrop-blur-md max-w-2xl border border-white/10 shadow-lg">
                {lightboxMedia.caption}
              </div>
            )}
          </div>

          <div className="text-[11px] text-n-400 py-1">
            اضغط على الخلفية أو مفتاح Esc للإغلاق الفوري
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════
          📤 نافذة إرسال الوسائط المتعددة (حتى 25 صورة و 5 فيديو و 5 ملفات)
          مع اختيار جودة HD أو عادية
         ════════════════════════════════════════════════════════ */}
      {multiSendModalOpen && batchAttachments.length > 0 && (
        <Modal open onClose={() => { setMultiSendModalOpen(false); }} contained ariaLabel="معاينة وإرسال دفعة الوسائط" panelClassName="border border-purple-500/40 rounded-3xl max-w-2xl p-6 space-y-4 text-right">
            <div className="flex items-center justify-between border-b border-purple-900/40 pb-3">
              <div className="flex items-center gap-2">
                <FileUp className="w-5 h-5 text-purple-400" />
                <h3 className="font-bold text-base text-[var(--text-main)]">
                  معاينة وإرسال دفعة الوسائط ({batchAttachments.length} عناصر)
                </h3>
              </div>
              <IconButton
                onClick={() => {
                  setMultiSendModalOpen(false);
                  setBatchAttachments([]);
                }}
                className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10"
                aria-label="إغلاق"
                icon={<X className="w-5 h-5" />}
              />
            </div>

            {/* شبكة معاينة العناصر */}
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5 max-h-64 overflow-y-auto p-2 rounded-2xl bg-black/40 border border-purple-900/40">
              {batchAttachments.map((item, idx) => (
                <div key={item.id} className="relative group/thumb rounded-xl overflow-hidden border border-white/10 bg-n-900 aspect-square flex items-center justify-center">
                  {item.mediaType === 'image' ? (
                    <img src={item.previewUrl} alt={item.fileName} className="w-full h-full object-cover" />
                  ) : item.mediaType === 'video' ? (
                    <div className="flex flex-col items-center justify-center text-purple-300 p-1 text-center">
                      <Video className="w-6 h-6" />
                      <span className="text-[9px] mt-1 font-mono">فيديو</span>
                    </div>
                  ) : item.mediaType === 'audio' ? (
                    <div className="flex flex-col items-center justify-center text-purple-300 p-1 text-center">
                      <Music className="w-6 h-6" />
                      <span className="text-[9px] mt-1 font-mono">صوت</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center text-purple-300 p-1 text-center">
                      <FileText className="w-6 h-6" />
                      <span className="text-[8px] mt-0.5 truncate max-w-full px-1">{item.fileName}</span>
                    </div>
                  )}

                  <IconButton
                    onClick={() => setBatchAttachments((prev) => prev.filter((_, i) => i !== idx))}
                    className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 absolute top-1 right-1 w-5 h-5 p-0 rounded-full bg-rose-600 hover:bg-rose-500 hover:text-white text-white opacity-0 group-hover/thumb:opacity-100"
                    title="حذف هذا العنصر"
                    aria-label="حذف هذا العنصر"
                    icon={<X className="w-3 h-3" />}
                  />
                </div>
              ))}
            </div>

            {/* تبديل الجودة HD يظهر فقط إذا كانت المرفقات تحتوي على صور */}
            {batchAttachments.some((b) => b.mediaType === 'image') && (
            <div className="flex items-center justify-between bg-n-900/60 p-3 rounded-2xl border border-purple-900/40">
              <span className="text-xs text-n-300 font-medium">جودة إرسال الصور:</span>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  onClick={() => setIsHdQuality(false)}
                  className={`h-auto px-3 py-1.5 text-xs font-semibold ${
                    !isHdQuality
                      ? 'bg-purple-600 text-white shadow'
                      : 'bg-n-800 text-n-400 hover:text-white'
                  }`}
                >
                  دقة قياسية (سريع)
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => setIsHdQuality(true)}
                  className={`h-auto px-3 py-1.5 text-xs font-semibold gap-1 ${
                    isHdQuality
                      ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-n-950 font-bold shadow'
                      : 'bg-n-800 text-n-400 hover:text-white'
                  }`}
                >
                  <span>🌟 دقة فائقة</span>
                </Button>
              </div>
            </div>
            )}

            {/* الوصف المصاحب */}
            <div className="space-y-1.5">
              <label className="text-xs text-n-300 font-medium">نص الرسالة المصاحب للدفعة:</label>
              <input
                type="text"
                value={batchCaption}
                onChange={(e) => setBatchCaption(e.target.value)}
                placeholder="اكتب وصفاً للدفعة (اختياري)..."
                className="w-full bg-[var(--bg-main)] text-sm text-[var(--text-main)] px-4 py-2.5 rounded-xl border border-purple-900/60 focus:border-purple-500 outline-none placeholder:text-n-500"
              />
            </div>

            {/* الأزرار */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setMultiSendModalOpen(false);
                  setBatchAttachments([]);
                }}
                disabled={isSendingMedia}
                className="h-auto px-4 py-2 text-xs"
              >
                إلغاء
              </Button>
              <Button
                variant="primary"
                onClick={handleSendBatchAttachments}
                disabled={isSendingMedia || batchAttachments.length === 0}
                className="h-auto px-5 py-2 bg-gradient-to-r from-purple-600 to-violet-600 hover:from-purple-500 hover:to-violet-500 text-white text-xs font-bold shadow-lg gap-2 disabled:opacity-50"
              >
                {isSendingMedia ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري إرسال الدفعة...</span>
                  </>
                ) : (
                  <>
                    <span>إرسال ({batchAttachments.length}) الآن</span>
                    <Send className="w-3.5 h-3.5 rotate-180" />
                  </>
                )}
              </Button>
            </div>
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════════
          📌 نافذة اختيار مدة تثبيت الرسالة (خيارات واتساب)
         ════════════════════════════════════════════════════════ */}
      {pinModalMsg && (
        <Modal open onClose={() => setPinModalMsg(null)} contained ariaLabel="اختيار مدة تثبيت الرسالة" panelClassName="border border-amber-500/40 rounded-3xl max-w-sm p-5 space-y-4 text-right">
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2 text-amber-300 font-bold text-sm">
                <Pin className="w-4 h-4 rotate-45" />
                <span>تثبيت الرسالة في المحادثة</span>
              </div>
              <IconButton onClick={() => setPinModalMsg(null)} className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-0 text-n-400 hover:text-[var(--text-main)] hover:bg-transparent" aria-label="إغلاق" icon={<X className="w-4 h-4" />} />
            </div>
            <p className="text-xs text-n-300">
              اختر مدة تثبيت الرسالة كما في واتساب الرسمي:
            </p>
            <div className="space-y-2">
              <Button
                variant="ghost"
                onClick={() => handlePinMessage(pinModalMsg, '24h')}
                className="w-full h-auto justify-between text-right p-3 bg-n-900 hover:bg-purple-900/40 hover:text-white border border-white/10 hover:border-purple-500/40 text-xs text-white"
              >
                <span>24 ساعة (يوم واحد)</span>
                <span className="text-n-400 font-mono text-[11px]">24h</span>
              </Button>
              <Button
                variant="ghost"
                onClick={() => handlePinMessage(pinModalMsg, '7d')}
                className="w-full h-auto justify-between text-right p-3 bg-purple-950/40 hover:bg-purple-900/50 hover:text-purple-200 border border-purple-500/40 text-xs text-purple-200 font-bold shadow"
              >
                <span>7 أيام (أسبوع - الخيار الافتراضي)</span>
                <span className="text-purple-300 font-mono text-[11px]">7d</span>
              </Button>
              <Button
                variant="ghost"
                onClick={() => handlePinMessage(pinModalMsg, '30d')}
                className="w-full h-auto justify-between text-right p-3 bg-n-900 hover:bg-purple-900/40 hover:text-white border border-white/10 hover:border-purple-500/40 text-xs text-white"
              >
                <span>30 يوماً (شهر كامل)</span>
                <span className="text-n-400 font-mono text-[11px]">30d</span>
              </Button>
            </div>
        </Modal>
      )}

      {/* ════════════════════════════════════════════════════════
          ↪️ نافذة تحويل الرسالة إلى محادثة أخرى
         ════════════════════════════════════════════════════════ */}
      {forwardModalMsg && (
        <Dialog
          open
          onClose={() => setForwardModalMsg(null)}
          contained
          ariaLabel={AR.chat.forwardTitle}
          panelClassName="border border-[var(--border-glow)] rounded-3xl max-w-xl p-6 space-y-4 text-right"
          title={
            <div className="border-b border-[var(--border-subtle)] pb-2.5">
              <div className="flex items-center gap-2 text-[var(--accent-text)] font-bold text-sm">
                <Share2 className="w-4 h-4" />
                <span>{AR.chat.forwardTitle}</span>
              </div>
              {/* م8: توضيح خط المصدر — التحويل يتم من نفس الرقم الذي وردت منه الرسالة */}
              <p className="text-[10px] text-[var(--text-muted)] leading-relaxed mt-1">
                سيتم التحويل من خط <b className="text-[var(--accent-text)]">{getLineDisplayTitle(forwardModalMsg.line_id || selectedInstanceName)}</b>{' '}
                (الخط الذي وردت منه الرسالة) إلى المحادثة الهدف — للإرسال لمجموعة يجب أن يكون رقم المصدر عضواً فيها.
              </p>
            </div>
          }
        >
            <div className="relative">
              <Search className="w-4 h-4 absolute right-3 top-3 text-n-400" />
              <input
                type="text"
                value={forwardSearch}
                onChange={(e) => setForwardSearch(e.target.value)}
                placeholder="ابحث عن اسم العميل أو المجموعة..."
                className="w-full bg-[var(--bg-main)] pr-9 pl-3 py-2 text-xs rounded-xl border border-white/10 text-[var(--text-main)] outline-none focus:border-purple-500"
              />
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1.5">
              {conversations
                .filter((c) => c.chat_jid !== forwardModalMsg.chat_jid) // استبعاد محادثة المصدر
                .filter((c) => !forwardSearch || c.title.toLowerCase().includes(forwardSearch.toLowerCase()))
                .map((conv) => (
                  <Button
                    variant="ghost"
                    key={conv.id}
                    onClick={() => handleForwardMessage(conv)}
                    className="w-full h-auto justify-between text-right p-2.5 bg-n-900/60 hover:bg-purple-900/40 border border-white/5 hover:border-purple-500/30 font-normal"
                  >
                    <div>
                      <div className="font-semibold text-[var(--text-main)] text-xs">{conv.title}</div>
                      <div className="text-[10px] text-n-400 font-mono">{conv.phone_or_jid}</div>
                    </div>
                    <span className="text-[11px] text-purple-400 font-bold">إرسال ↵</span>
                  </Button>
                ))}
            </div>
        </Dialog>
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
          left: Math.min(senderMenu?.x ?? 0, (typeof window !== 'undefined' ? window.innerWidth - 240 : 400)),
          top: Math.min((senderMenu?.y ?? 0) + 6, (typeof window !== 'undefined' ? window.innerHeight - 160 : 600)),
        }}
      >
        {senderMenu && (
          <>
            <div className="px-3 py-2 text-[11px] font-bold text-purple-300 border-b border-[var(--border-subtle)] mb-1 truncate">
              {senderMenu.name}
            </div>
            {(() => {
              // أولوية الرقم الحقيقي (participantAlt) أو المعرف الرقمي، مع استخلاص الرقم من أعضاء المجموعة إن كان LID
              const cleanPhoneJid = senderMenu.altJid?.endsWith('@s.whatsapp.net')
                ? senderMenu.altJid
                : (senderMenu.jid?.endsWith('@s.whatsapp.net') ? senderMenu.jid : '');
              let digits = cleanPhoneJid.replace(/@.*$/, '').replace(/\D/g, '');

              return (
                <>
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
                      navigator.clipboard.writeText(senderMenu.jid);
                      toast({ title: 'تم نسخ المعرف', kind: 'success' });
                      setSenderMenu(null);
                    }}
                    className="w-full h-auto justify-start gap-2 px-3 py-2 text-xs font-semibold text-[var(--text-muted)] hover:bg-[var(--card-elevated)] hover:text-[var(--text-main)]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    نسخ معرف المرسل
                  </Button>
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
        <div className="fixed inset-0 z-[170] bg-black/60 backdrop-blur-sm flex justify-start">
          <div className="w-full max-w-md bg-[var(--card-bg)] border-l border-purple-500/30 h-full p-5 flex flex-col shadow-2xl text-right animate-in slide-in-from-left duration-200">
            <div className="flex items-center justify-between border-b border-purple-900/40 pb-3">
              <div className="flex items-center gap-2">
                <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
                <h3 className="font-bold text-[var(--text-main)] text-sm">المفضلة المركزية للموظف</h3>
              </div>
              <IconButton
                onClick={() => setFavoritesDrawerOpen(false)}
                className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10"
                aria-label="إغلاق"
                icon={<X className="w-5 h-5" />}
              />
            </div>

            {/* الـ 6 تبويبات المتخصصة */}
            <div className="grid grid-cols-3 gap-1.5 my-3">
              {[
                { key: 'messages', label: 'الرسائل' },
                { key: 'files', label: 'المستندات والملفات' },
                { key: 'media', label: 'الصور والفيديو' },
                { key: 'direct', label: 'محادثات فردية' },
                { key: 'groups', label: 'المجموعات' },
                { key: 'contacts', label: 'جهات الاتصال' },
              ].map((t) => (
                <Button
                  variant="ghost"
                  key={t.key}
                  onClick={() => setFavTab(t.key as any)}
                  className={`h-auto py-1.5 px-2 text-[11px] font-semibold ${
                    favTab === t.key
                      ? 'bg-purple-600 text-white shadow'
                      : 'bg-n-900/80 text-n-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </Button>
              ))}
            </div>

            {/* محتوى التبويب */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {favoritesList.filter((f) => {
                if (favTab === 'messages') return f.category === 'message';
                if (favTab === 'files') return f.category === 'file';
                if (favTab === 'media') return f.category === 'media';
                if (favTab === 'direct') return f.category === 'direct_chat';
                if (favTab === 'groups') return f.category === 'group';
                return f.category === 'contact';
              }).length === 0 ? (
                <div className="flex flex-col items-center justify-center h-48 text-n-500 text-xs">
                  <Star className="w-8 h-8 stroke-1 text-n-600 mb-2" />
                  <span>لا توجد عناصر محفوظة في هذا التبويب حتى الآن</span>
                </div>
              ) : (
                favoritesList
                  .filter((f) => {
                    if (favTab === 'messages') return f.category === 'message';
                    if (favTab === 'files') return f.category === 'file';
                    if (favTab === 'media') return f.category === 'media';
                    if (favTab === 'direct') return f.category === 'direct_chat';
                    if (favTab === 'groups') return f.category === 'group';
                    return f.category === 'contact';
                  })
                  .map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-2xl bg-n-900/70 border border-white/5 hover:border-purple-500/40 flex items-start justify-between gap-3 group transition-all"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="text-[var(--text-main)] text-xs font-semibold truncate">{item.title}</div>
                        {item.subtitle && (
                          <div className="text-[10px] text-n-400 mt-0.5 truncate">{item.subtitle}</div>
                        )}
                        <div className="text-[9px] text-purple-400/80 mt-1">{item.createdAt}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        {/* م8-ج3: فتح العنصر — يضبط الرابط العميق مباشرة (نبضة فورية) أو يفتح جهات الاتصال */}
                        <IconButton
                          onClick={() => {
                            const meta: any = (item as any).meta || {};
                            const jid = meta.chat_jid || meta.chatJid;
                            setFavoritesDrawerOpen(false);
                            if (jid) {
                              pendingChatDeepLink.current = jid;
                              setDeepLinkTick((t) => t + 1);
                              // مهلة فشل مطابقة للمراقب
                              setTimeout(() => {
                                if (pendingChatDeepLink.current === jid) {
                                  pendingChatDeepLink.current = null;
                                  toast({ title: 'لم تُوجد المحادثة في نطاق صندوقك الحالي — افتح صندوقها أو خطها', kind: 'error' });
                                }
                              }, 5000);
                            } else if (item.category === 'contact') {
                              router.push('/module/contacts');
                            } else {
                              toast({ title: 'لا يوجد رابط محادثة محفوظ لهذا العنصر (مفضل قديم قبل التسجيل)', kind: 'info' });
                            }
                          }}
                          className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1.5 rounded-lg bg-purple-600/20 text-purple-300 hover:bg-purple-600/40 hover:text-purple-300"
                          title="فتح في المحادثة"
                          aria-label="فتح في المحادثة"
                          icon={<ExternalLink className="w-3.5 h-3.5" />}
                        />
                        <IconButton
                          onClick={() => {
                            setFavoritesList((prev) => prev.filter((x) => x.id !== item.id));
                            try {
                              localStorage.setItem('hub_favorites_v1', JSON.stringify(favoritesList.filter((x) => x.id !== item.id)));
                            } catch {}
                            fetch(`/api/favorites?item_id=${encodeURIComponent(item.id)}&category=${item.category}`, { method: 'DELETE' }).catch(() => {});
                          }}
                          className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 text-n-500 hover:text-rose-400 hover:bg-transparent p-1 opacity-60 group-hover:opacity-100"
                          title="إزالة من المفضلة"
                          aria-label="إزالة من المفضلة"
                          icon={<Trash2 className="w-3.5 h-3.5" />}
                        />
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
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
      {pinModalOpen && (
        <Modal open onClose={closePinModal} contained ariaLabel="قفل المحادثة" panelClassName="border border-purple-500/30 rounded-3xl p-6 max-w-sm space-y-4 shadow-2xl" >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[var(--text-main)]">
                    {pinModalMode === 'setup' ? 'تعيين رمز قفل شخصي' : 'فك قفل المحادثة'}
                  </h4>
                  <p className="text-[11px] text-n-400">
                    {pinModalMode === 'setup'
                      ? 'رمز واحد لكل محادثاتك المقفلة — يُحفظ مشفّراً على الخادم ويعمل على كل أجهزتك'
                      : 'فكّ القفل يفتح المحادثة 30 دقيقة ثم تُقفل تلقائياً'}
                  </p>
                </div>
              </div>
              <IconButton
                onClick={closePinModal}
                className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10"
                aria-label="إغلاق"
                icon={<X className="w-4 h-4" />}
              />
            </div>

            <div className="space-y-2">
              {(pinModalMode === 'setup' || lockIdentity.pin_set) && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value.replace(/\D/g, ''));
                    setPinError('');
                  }}
                  placeholder={pinModalMode === 'setup' ? 'الرمز الجديد (4–6 أرقام)' : 'أدخل رمز قفلك الشخصي...'}
                  aria-label="رمز القفل"
                  className="w-full text-center tracking-[0.5em] text-lg font-mono py-2.5 px-4 bg-n-950 border border-purple-500/40 rounded-xl text-white outline-none focus:border-purple-400 transition-colors"
                  autoFocus
                />
              )}
              {pinModalMode === 'setup' && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinConfirmInput}
                  onChange={(e) => {
                    setPinConfirmInput(e.target.value.replace(/\D/g, ''));
                    setPinError('');
                  }}
                  placeholder="تأكيد الرمز الجديد"
                  aria-label="تأكيد رمز القفل"
                  className="w-full text-center tracking-[0.5em] text-lg font-mono py-2.5 px-4 bg-n-950 border border-purple-500/40 rounded-xl text-white outline-none focus:border-purple-400 transition-colors"
                />
              )}
              {pinModalMode === 'unlock' && !lockIdentity.pin_set && (
                <p className="text-xs text-n-300 text-center leading-relaxed">
                  لا رمز قفل معيّناً لحسابك — فكّ ببصمتك، أو عيّن رمزاً من «ملفي ← قفل المحادثات والبصمة».
                </p>
              )}
              {pinError && <p className="text-xs text-rose-400 text-center font-medium">{pinError}</p>}
            </div>

            {pinModalMode === 'setup' ? (
              <div className="flex items-center gap-2 pt-2">
                <Button
                  variant="primary"
                  onClick={() => void handlePinSetupConfirm()}
                  disabled={pinBusy}
                  className="flex-1 h-auto py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-900/30"
                >
                  {pinModalBulk ? 'تعيين الرمز وقفل المحدد' : 'تعيين الرمز وقفل المحادثة'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={closePinModal}
                  className="h-auto px-4 py-2.5 text-xs"
                >
                  إلغاء
                </Button>
              </div>
            ) : (
              <div className="space-y-2 pt-2">
                <div className="flex items-center gap-2">
                  {lockIdentity.pin_set && (
                    <Button
                      variant="primary"
                      onClick={() => void handlePinUnlockConfirm()}
                      disabled={pinBusy}
                      className="flex-1 h-auto py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-md shadow-purple-900/30"
                    >
                      فك القفل بالرمز
                    </Button>
                  )}
                  {lockIdentity.credentials.length > 0 && (
                    <Button
                      variant={lockIdentity.pin_set ? 'secondary' : 'primary'}
                      onClick={() => void handleFingerprintUnlock()}
                      disabled={pinBusy}
                      className="flex-1 h-auto py-2.5 text-xs font-bold"
                    >
                      <Fingerprint className="w-4 h-4" />
                      فك القفل بالبصمة
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    onClick={closePinModal}
                    className="h-auto px-4 py-2.5 text-xs"
                  >
                    إلغاء
                  </Button>
                </div>
                <div className="flex items-center justify-center gap-2">
                  {lockIdentity.pin_set && (
                    <Button
                      variant="ghost"
                      onClick={() => void handleRemoveLockWithPin()}
                      disabled={pinBusy}
                      className="h-auto px-3 py-1.5 text-[11px] text-rose-300 hover:text-rose-200"
                    >
                      إزالة القفل نهائياً (بالرمز المدخل)
                    </Button>
                  )}
                  {lockIdentity.credentials.length > 0 && (
                    <Button
                      variant="ghost"
                      onClick={() => void handleRemoveLockWithFingerprint()}
                      disabled={pinBusy}
                      className="h-auto px-3 py-1.5 text-[11px] text-rose-300 hover:text-rose-200"
                    >
                      إزالة القفل نهائياً (بالبصمة)
                    </Button>
                  )}
                </div>
              </div>
            )}
        </Modal>
      )}

      {/* 🛡️ نافذة طلب ترخيص الوصول والإسناد من المشرف أو صاحب القفل */}
      {requestAccessModalOpen && (
        <Modal open onClose={() => setRequestAccessModalOpen(false)} contained ariaLabel="طلب ترخيص الوصول" panelClassName="border border-amber-500/30 rounded-3xl p-6 max-w-md space-y-4 shadow-2xl text-right" >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[var(--text-main)]">
                    طلب ترخيص وصول / إسناد
                  </h4>
                  <p className="text-[11px] text-n-400">
                    يذهب الطلب للمشرف العام لاعتماده
                  </p>
                </div>
              </div>
              <IconButton
                onClick={() => setRequestAccessModalOpen(false)}
                className="h-auto w-auto min-h-0 [@media(hover:none)]:h-auto [@media(hover:none)]:w-auto [@media(hover:none)]:min-h-0 p-1 rounded-lg text-n-400 hover:text-[var(--text-main)] hover:bg-white/10"
                aria-label="إغلاق"
                icon={<X className="w-4 h-4" />}
              />
            </div>

            {requestAccessSent ? (
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-center space-y-2">
                <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-400" />
                <p className="text-xs font-bold">تم إرسال طلب الترخيص والمبررات بنجاح!</p>
                <p className="text-[11px] text-n-400">
                  تم إشعار الجهة المسؤولة بالطلب وسيتم فتح المحادثة تلقائياً فور اعتمادها.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                <p className="text-xs text-n-300 leading-relaxed">
                  المحادثة المستهدفة: <strong className="text-[var(--text-main)] font-mono">{activeConversation?.title}</strong>
                </p>

                {/* خيارات نوع الطلب الثلاثية */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold text-purple-300">حدد نوع الصلاحية المطلوبة:</label>
                  <div className="grid grid-cols-1 gap-1.5 text-xs">
                    <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                      requestAccessType === 'read' ? 'bg-purple-950/60 border-purple-500 text-white' : 'bg-n-950/50 border-white/5 text-n-400 hover:text-n-200'
                    }`}>
                      <input
                        type="radio"
                        name="accessType"
                        value="read"
                        checked={requestAccessType === 'read'}
                        onChange={() => setRequestAccessType('read')}
                        className="text-purple-600 focus:ring-0"
                      />
                      <div>
                        <span className="font-bold block">1. طلب قراءة فقط</span>
                        <span className="text-[10px] text-n-400">للاطلاع على السياق وسجل المحادثة دون إرسال</span>
                      </div>
                    </label>

                    <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                      requestAccessType === 'reply' ? 'bg-purple-950/60 border-purple-500 text-white' : 'bg-n-950/50 border-white/5 text-n-400 hover:text-n-200'
                    }`}>
                      <input
                        type="radio"
                        name="accessType"
                        value="reply"
                        checked={requestAccessType === 'reply'}
                        onChange={() => setRequestAccessType('reply')}
                        className="text-purple-600 focus:ring-0"
                      />
                      <div>
                        <span className="font-bold block">2. طلب قراءة وتعديل مؤقت</span>
                        <span className="text-[10px] text-n-400">للتدخل السريع والرد على استفسار عاجل</span>
                      </div>
                    </label>

                    <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                      requestAccessType === 'reassign' ? 'bg-purple-950/60 border-purple-500 text-white' : 'bg-n-950/50 border-white/5 text-n-400 hover:text-n-200'
                    }`}>
                      <input
                        type="radio"
                        name="accessType"
                        value="reassign"
                        checked={requestAccessType === 'reassign'}
                        onChange={() => setRequestAccessType('reassign')}
                        className="text-purple-600 focus:ring-0"
                      />
                      <div>
                        <span className="font-bold block">3. طلب إسناد كامل ودائم</span>
                        <span className="text-[10px] text-n-400">نقل مسؤولية العميل والمتابعة بالكامل إليك</span>
                      </div>
                    </label>

                    <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                      requestAccessType === 'participate' ? 'bg-purple-950/60 border-purple-500 text-white' : 'bg-n-950/50 border-white/5 text-n-400 hover:text-n-200'
                    }`}>
                      <input
                        type="radio"
                        name="accessType"
                        value="participate"
                        checked={requestAccessType === 'participate'}
                        onChange={() => setRequestAccessType('participate')}
                        className="text-purple-600 focus:ring-0"
                      />
                      <div>
                        <span className="font-bold block">4. طلب مشاركة بالمحادثة</span>
                        <span className="text-[10px] text-n-400">تنضم كمشارك نشط: ترى المحتوى وترد مع زميلك دون أن تصبح المسند إليه، وتبقى مشاركتك حتى بعد إسناد المحادثة لغيرك</span>
                      </div>
                    </label>

                    <label className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-all ${
                      requestAccessType === 'transfer' ? 'bg-purple-950/60 border-purple-500 text-white' : 'bg-n-950/50 border-white/5 text-n-400 hover:text-n-200'
                    }`}>
                      <input
                        type="radio"
                        name="accessType"
                        value="transfer"
                        checked={requestAccessType === 'transfer'}
                        onChange={() => setRequestAccessType('transfer')}
                        className="text-purple-600 focus:ring-0"
                      />
                      <div>
                        <span className="font-bold block">5. طلب نقل الإسناد إلى زميل</span>
                        <span className="text-[10px] text-n-400">تنتقل مسؤولية المحادثة ومتابعتها إلى الزميل الذي تختاره فور اعتماد المشرف، ويُوثَّق النقل في سجل المحادثة</span>
                      </div>
                    </label>
                  </div>
                </div>

                {/* منتقي هدف النقل — من قائمة موظفي القاعدة نفسها (availableStaff) */}
                {requestAccessType === 'transfer' && (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-purple-300">الزميل المستهدف بالنقل:</label>
                    <select
                      value={requestTransferTargetId}
                      onChange={(e) => setRequestTransferTargetId(e.target.value)}
                      className="w-full text-xs p-2.5 bg-n-950 border border-white/10 rounded-xl text-white outline-none focus:border-purple-400"
                    >
                      <option value="">— اختر زميلاً —</option>
                      {availableStaff.filter((s) => s.id && s.id !== user?.id).map((s) => (
                        <option key={s.id} value={s.id}>{s.name} — {s.role}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* حقل كتابة المبررات وسبب الطلب */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-amber-300">سبب ومبررات الطلب (مهم لاعتماد المشرف):</label>
                  <textarea
                    value={requestAccessReason}
                    onChange={(e) => setRequestAccessReason(e.target.value)}
                    placeholder="اكتب هنا سبب طلبك بالتفصيل ليتمكن المشرف أو صاحب القفل من الموافقة..."
                    className="w-full text-xs p-3 bg-n-950 border border-white/10 rounded-xl text-white outline-none focus:border-purple-400 resize-none h-20 placeholder:text-n-600"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-2">
              {!requestAccessSent ? (
                <div className="flex-1 space-y-2">
                  {requestAccessError && (
                    <div className="p-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px] font-bold text-center">
                      {requestAccessError}
                    </div>
                  )}
                  <Button
                    variant="primary"
                    onClick={submitAccessRequest}
                    disabled={requestAccessSending || !activeConversation}
                    className={`w-full h-auto py-2.5 text-white text-xs font-bold shadow-md shadow-purple-900/40 ${
                      requestAccessSending
                        ? 'bg-n-600 cursor-not-allowed opacity-60'
                        : 'bg-gradient-to-r from-amber-600 to-purple-600 hover:from-amber-500 hover:to-purple-500'
                    }`}
                  >
                    {requestAccessSending ? '...جارٍ إرسال الطلب' : 'إرسال الطلب والمبررات الآن'}
                  </Button>
                </div>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => setRequestAccessModalOpen(false)}
                  className="flex-1 h-auto py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold"
                >
                  إغلاق
                </Button>
              )}
            </div>
        </Modal>
      )}

      {/* CSAT-1: لوحة طلبات اعتماد الحلّ (طابور المشرف + طلباتي) */}
      <ResolutionQueue
        open={resolutionQueueOpen}
        onClose={() => setResolutionQueueOpen(false)}
        canApprove={can('inbox.approve_resolution')}
      />

    </div>
  );
}
