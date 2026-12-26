'use client';

/**
 * خط بيانات صندوق محادثات الجوال (PWA-1) — نفس مسارات بيانات سطح
 * المكتب حرفياً، بلا أي مصدر موازٍ:
 *  - القائمة: /api/evolution/instances + /api/lines ثم chats/groups لكل
 *    خط مفتوح، بنفس رسم ConversationItem داخل NativeChatInbox.
 *  - الترطيب: سجلات القراءة /api/inboxes/read قبل أول جلب.
 *  - الدمج: lib/inbox/mergeBatch المُجزّأ (≤100) + القوائم الشخصية
 *    (pins/archives/mutes/unread-flags) — نفس FIX-INBOX-2/WP9.
 *  - الاشتقاق: useConversationList نفسه (مصدر العدّ الوحيد WP4).
 *  - الرسائل: useMessages نفسه؛ الإرسال: نفس بوابات NativeChatInbox
 *    (خط الإرسال/قاطع الدائرة/ساعات الهدوء/التوقيع عبر
 *    lib/inbox/signatureSend) ونفس نقاط الإرسال.
 *  - الوصول: نفس اشتقاق contentAccess (server_access أولاً) ومنح
 *    /api/permission-requests.
 *
 * ما ليس هنا عمداً (نوافذ لاحقة في خطة الجوال): بحث داخل المحادثة،
 * تحديد الرسائل الجماعي، قفل PIN للمحادثات، الردود الجاهزة المرسلة
 * جماعياً — إجراءات الرسالة المفردة (رد/تفاعل/حذف/مفضلة/تصويت) هنا.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';
import { AR } from '../../lib/i18n/ar';
import { notify } from '../overlay/notify';
import { toast } from '../common/Toaster';
import { useOverlay } from '../overlay/OverlayProvider';
import type { ChatMessage, ConversationItem, ConversationStatus } from '../../types';
import { fetchTags } from '../../lib/hubDb';
import { fetchConversationsBatch, pickDbId, pickDbRow, unionDbTagNames, realtimeUpdateAppliesTo } from '../../lib/inbox/mergeBatch';
import {
  readChatDeepLinkParam,
  resolveChatDeepLink,
  stripChatDeepLinkParam,
  DEEP_LINK_OUT_OF_SCOPE_MESSAGE,
} from '../../lib/inbox/deepLink';
import { isMuteActive } from '../../lib/inbox/personalLists';
import { personalFlagKey } from '../../lib/inbox/displayGroups'; import { classifyChat } from '../../lib/inbox/chatKind'; import { eligibleLines } from '../../lib/inbox/lineEligibility'; import { safeChatName } from '../../lib/contacts/nameSyncPlan';
import { planContactFavoriteToggle } from '../../lib/inbox/contactFavorite';
import { realPhoneDigitsFromChat } from '../../lib/contacts/phoneMatch';
import { lockApi } from '../../lib/profile/lockSecurityClient';
import { isQuietHoursNow, ensureQuietHoursPolicy } from '../../lib/inbox/time';
import { attemptTextSend, MemorySendQueue } from '../../lib/inbox/sendQueue';
import { resolveSendText, composeMediaCaption } from '../../lib/inbox/signatureSend';
import {
  hasTextStyling,
  styleSignatureText,
  type SignatureAppearance,
} from '../../lib/signatures/appearance';
import { setDynamicStatuses, type DynamicStatusDef } from '../../lib/inbox/uiMaps';
import type { TagCategoryDef } from '../../lib/tags/grouping';
import { useConversationList } from '../../lib/inbox/useConversationList';
import { useMessages } from '../../lib/inbox/useMessages';
import { INBOX_NUDGE_CHANNEL, INBOX_NUDGE_EVENT, INBOX_TYPING_CHANNEL, INBOX_TYPING_EVENT, jidKey } from '../../lib/inboxNudge';
import { IDLE_TYPING, parseTypingPayload, type TypingInfo } from '../../lib/inbox/typingLabel';
import type { ConversationFilterTab } from '../../lib/inbox/conversationList';

export interface EvolutionInstanceSummary {
  id: string;
  name: string;
  connectionStatus: string;
  ownerJid: string | null;
  profileName: string | null;
  profilePicUrl: string | null;
  _count?: { Message?: number; Contact?: number; Chat?: number };
}

export interface DbTag {
  id: string;
  name: string;
  hex_color: string;
  scope?: string;
  category_key?: string | null;
  count?: number;
}

const GROUP_NAMES_KEY = 'hub_group_names_v1';
const CHATS_CACHE_KEY = 'hub_chats_cache_v1';
const AVAILABLE_STAFF_FALLBACK = [{ id: '', name: 'غير مسند (عام)', role: 'صندوق عام' }];

export type MobileContentAccess = 'full' | 'shell' | 'unassigned_locked' | 'learning' | 'readonly' | 'none';

export function useMobileInboxData() {
  const { user, authStatus } = useApp();
  const { ask } = useOverlay();

  /* ─── الحالات الأساسية (نفس أسماء/أشكال NativeChatInbox) ─── */
  const [instances, setInstances] = useState<EvolutionInstanceSummary[]>([]);
  const [customLineTitles, setCustomLineTitles] = useState<Record<string, string>>({});
  const [selectedInstanceName, setSelectedInstanceName] = useState<string>('Master');
  const [sendingLineInstance, setSendingLineInstance] = useState<string>('');
  const [loadingInstances, setLoadingInstances] = useState<boolean>(true);

  const [inboxesList, setInboxesList] = useState<{ id: string; name_ar: string; color_hex: string; filter_type: string; line_ids: string[] }[]>([]);
  const [selectedInboxId, setSelectedInboxId] = useState<string>('all');
  const [lineFilter, setLineFilter] = useState<string>('all');
  const [tagFilter, setTagFilter] = useState<string>('');

  const readChatsSet = useRef<Set<string>>(new Set());
  const lastReadAtRef = useRef<Map<string, number>>(new Map());
  const [readChatJids, setReadChatJids] = useState<Set<string>>(new Set());
  const readChatJidsRef = useRef<Set<string>>(new Set());
  readChatJidsRef.current = readChatJids;

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const conversationsRef = useRef<ConversationItem[]>([]);
  conversationsRef.current = conversations;
  const [loadingChats, setLoadingChats] = useState<boolean>(false);
  const [chatsLoadError, setChatsLoadError] = useState<boolean>(false);
  const [activeConvId, setActiveConvId] = useState<string>('');

  /* ─── P16: الرابط العميق ?chat=<jid> (إشعار إسناد/مفضلة) — نفس عقد سطح
     المكتب عبر lib/inbox/deepLink: التقاط عند الإقلاع + مراقبة حيّة للرابط
     (router.push من الإشعارات لا يعيد تحميل المكوّن)، وحسم بعد اكتمال
     تحميل القائمة — بلا مهلة قاتلة. كان غائباً كلياً عن طبقة الجوال فلا
     تفتح المحادثة المسندة على الهاتف رغم وصول الإشعار. ─── */
  const chatsLoadCompletedRef = useRef(false);
  const pendingChatDeepLink = useRef<string | null>(readChatDeepLinkParam());
  const [deepLinkTick, setDeepLinkTick] = useState(0);

  const instancesRef = useRef<EvolutionInstanceSummary[]>([]);
  instancesRef.current = instances;

  const groupNameBookRef = useRef<Map<string, { subject: string; size?: number; pictureUrl?: string }>>(new Map());
  const groupNamesDbFetchedAtRef = useRef<number>(0);

  const [signatureConfig, setSignatureConfig] = useState<any>(null);
  const [staffSignaturesList, setStaffSignaturesList] = useState<any[]>([]);
  const [includeSignature, setIncludeSignature] = useState<boolean>(true);

  const [availableStaff, setAvailableStaff] = useState<{ id: string; name: string; role: string }[]>(AVAILABLE_STAFF_FALLBACK);
  const [dbTags, setDbTags] = useState<DbTag[]>([]);
  const [tagCategories, setTagCategories] = useState<TagCategoryDef[]>([]);
  const [statusDefs, setStatusDefs] = useState<DynamicStatusDef[]>([]);

  const [favoritesList, setFavoritesList] = useState<{ id: string; category: string; title: string; subtitle?: string; createdAt: string; meta?: any }[]>([]);

  const [lineIdMap, setLineIdMap] = useState<Record<string, string>>({});
  const [lineKindMap, setLineKindMap] = useState<Record<string, string>>({});
  const [convGrants, setConvGrants] = useState<Set<string>>(new Set());

  const [consecutiveErrors, setConsecutiveErrors] = useState<number>(0);
  const [isBreakerTripped, setIsBreakerTripped] = useState<boolean>(false);

  const [groupMemberDigits, setGroupMemberDigits] = useState<Set<string> | null>(null);
  const [hiddenMsgIds, setHiddenMsgIds] = useState<Set<string>>(new Set());

  const pinsRef = useRef<Set<string>>(new Set());
  const archivesRef = useRef<Set<string>>(new Set());
  const mutesRef = useRef<Map<string, string>>(new Map());
  const unreadFlagsRef = useRef<Set<string>>(new Set());

  /* ─── LOCK-DB (Q-029): قفل المحادثات الخادمي — الحالة من الخادم حصراً
     عبر lockApi نفسه الذي يستخدمه سطح المكتب. لا localStorage ولا رموز
     في المتصفح: الخريطة بمفتاح chat_jid من GET /api/conversations/locks
     في دورة القوائم الشخصية، وunlocked = منحة فكّ سارية (30 دقيقة). */
  const locksRef = useRef<Record<string, { unlocked: boolean; expires_at: string | null }>>({});
  const [locksByJid, setLocksByJid] = useState<
    Record<string, { unlocked: boolean; expires_at: string | null }>
  >({});
  const [lockIdentity, setLockIdentity] = useState<{
    pin_set: boolean;
    credentials: { id: string; device_label: string }[];
  }>({ pin_set: false, credentials: [] });

  const { messages, setMessages, loadingMessages, fetchMessagesForChat, ownPhoneDigitsRef } = useMessages();
  const [linePhoneDigits, setLinePhoneDigits] = useState<string[]>([]);

  // قاعدة مجموعة العرض (نفس سطح المكتب): مجموعة «خطوطنا» = أرقام
  // hub.lines + أرقام مالكي نسخ Evolution — بها تُحسَم جهة أي رسالة من
  // خطوطنا ولو وصلت عبر الخط الآخر. غيابها هنا كان يجعل نسخة الخط
  // الآخر تُرسم واردة بيضاء باسم الخط (دليل المالك 20:03).
  useEffect(() => {
    const digits = new Set<string>(linePhoneDigits);
    for (const inst of instances) {
      const d = (inst.ownerJid || '').replace(/[:@].*$/, '').replace(/\D/g, '');
      if (d) digits.add(d);
    }
    ownPhoneDigitsRef.current = digits;
  }, [instances, linePhoneDigits, ownPhoneDigitsRef]);

  /* ─── الهوية والصلاحيات (نفس اشتقاقات NativeChatInbox) ─── */
  const currentInbox = useMemo(
    () => inboxesList.find((ib) => ib.id === selectedInboxId),
    [inboxesList, selectedInboxId]
  );
  const isSuperAdmin = useMemo(
    () => user?.role === 'super_admin',
    [user]
  );
  const can = useCallback(
    (perm: string) => isSuperAdmin || (user?.permissions || []).includes(perm),
    [isSuperAdmin, user]
  );
  const isManager = useMemo(
    () => isSuperAdmin || user?.role === 'manager' || user?.role === 'admin' || user?.role === 'sales_lead',
    [isSuperAdmin, user]
  );
  const isManagerInCurrentInbox = useMemo(() => {
    if (isSuperAdmin) return true;
    if (user?.role === 'sales_lead' || user?.role === 'manager' || user?.role === 'admin') {
      if (!currentInbox) return false;
      return user?.assigned_inbox_ids?.includes(currentInbox.id) ?? false;
    }
    return false;
  }, [isSuperAdmin, user, currentInbox]);
  const isStaffWithoutInboxes = useMemo(() => {
    if (isManager) return false;
    if (authStatus === 'loading') return false;
    return inboxesList.length === 0;
  }, [isManager, authStatus, inboxesList]);

  const getLineDisplayTitle = useCallback((name: string) => {
    if (!name) return 'الخط الرئيسي (Master)';
    if (customLineTitles[name]) return customLineTitles[name];
    if (name === 'Master') return 'الخط الرئيسي (Master)';
    if (name === 'Sells_2') return 'المبيعات الخط الثاني (Sells_2)';
    if (name === 'Sells_1') return 'المبيعات الخط الأول (Sells_1)';
    return name;
  }, [customLineTitles]);

  /* ─── تحميلات تأسيسية ─── */
  const loadInboxes = useCallback(async () => {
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
        const isMgr = user?.role === 'manager' || user?.role === 'admin' || user?.role === 'super_admin';
        if (!isMgr && inboxes.length > 0) setSelectedInboxId(inboxes[0].id);
      }
    } catch (e) {
      console.warn('Failed to load inboxes:', e);
    }
  }, [user, authStatus]);
  useEffect(() => { loadInboxes(); }, [loadInboxes]);

  const hydratedReadsRef = useRef<Promise<void> | null>(null);
  const loadReadReceipts = useCallback(async () => {
    if (!user?.id) return;
    const doLoad = async () => {
      try {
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
  useEffect(() => { loadReadReceipts(); }, [loadReadReceipts]);

  useEffect(() => {
    fetch('/api/signatures')
      .then((r) => r.json())
      .then((data) => {
        if (data.global) {
          const g = data.global;
          setSignatureConfig({
            ...g,
            part1: { enabled: g.part1_enabled ?? true, label_ar: g.part1_label_ar, editable_by: g.part1_editable_by, required: g.part1_required },
            part2: { enabled: g.part2_enabled ?? true, label_ar: g.part2_label_ar, editable_by: g.part2_editable_by, required: g.part2_required },
            part3: { enabled: g.part3_enabled ?? true, label_ar: g.part3_label_ar, editable_by: g.part3_editable_by, required: g.part3_required },
            separator: g.separator || ' — ',
            send_mode: g.send_mode || 'always',
            // مظهر التوقيع من سياسة المدير (يقرأه buildSignature)
            appearance: data.appearance || null,
          });
        }
        if (Array.isArray(data.staff)) setStaffSignaturesList(data.staff);
      })
      .catch(() => {});
  }, []);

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

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/tags/categories');
        const j = await res.json();
        if (Array.isArray(j.categories) && j.categories.length > 0) setTagCategories(j.categories);
      } catch { /* صامت */ }
      try {
        const res = await fetch('/api/statuses');
        const j = await res.json();
        const defs: DynamicStatusDef[] = Array.isArray(j.statuses) ? j.statuses : [];
        if (defs.length > 0) {
          setStatusDefs(defs);
          setDynamicStatuses(defs);
        }
      } catch { /* صامت */ }
    })();
  }, []);

  const loadFavoritesFromServer = useCallback(async () => {
    try {
      const res = await fetch('/api/favorites');
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.data)) {
          setFavoritesList(
            json.data.map((f: any) => ({
              id: f.item_id || f.id,
              category: f.category,
              title: f.title,
              subtitle: f.subtitle,
              createdAt: f.created_at ? new Date(f.created_at).toLocaleDateString('ar-SY-u-nu-latn') : 'سابقاً',
              meta: f.meta,
            }))
          );
          return;
        }
      }
    } catch { /* يبقى الكاش المحلي */ }
    try {
      const raw = localStorage.getItem('hub_favorites_v1');
      if (raw) setFavoritesList(JSON.parse(raw));
    } catch { /* صامت */ }
  }, []);
  useEffect(() => { loadFavoritesFromServer(); }, [loadFavoritesFromServer]);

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

  /* ─── الخطوط ─── */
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
          const phones: string[] = [];
          linesData.lines.forEach((l: any) => {
            if (l.instance_name && l.title_ar) map[l.instance_name] = l.title_ar;
            const d = String(l.phone_e164 || '').replace(/\D/g, '');
            if (d) phones.push(d);
          });
          setCustomLineTitles(map);
          setLinePhoneDigits(phones);
        }
      }
      if (resInst.status === 'fulfilled' && resInst.value.ok) {
        const data = await resInst.value.json();
        if (Array.isArray(data) && data.length > 0) {
          setInstances(data);
          const masterInst = data.find((i: any) => i.name === 'Master' && i.connectionStatus === 'open');
          const anyOpenInst = data.find((i: any) => i.connectionStatus === 'open');
          const defaultInst = masterInst || anyOpenInst || data[0];
          if (defaultInst) setSelectedInstanceName(defaultInst.name);
        }
      }
    } catch (err) {
      console.error('Failed to load instances:', err);
    } finally {
      setLoadingInstances(false);
    }
  }, []);
  useEffect(() => { fetchInstances(); }, [fetchInstances]);

  /* ─── القوائم الشخصية + دمج القاعدة (FIX-INBOX-2/WP9 — نفس سطح المكتب) ─── */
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
    // مفاتيح هوية الأعلام (تصحيح المالك 2026-12-01 21:14): المجموعات
    // بمفتاح jid (كل النسخ)، والفردية بمفتاح jid+خطّها — كما في سطح المكتب.
    if (Array.isArray(pinsRes?.data)) {
      pinsRef.current = new Set(
        pinsRes.data.map((p: any) => (p.chat_jid ? personalFlagKey(p.chat_jid, p.instance) : '')).filter(Boolean)
      );
    }
    if (Array.isArray(archRes?.data)) {
      archivesRef.current = new Set(
        archRes.data.map((p: any) => (p.chat_jid ? personalFlagKey(p.chat_jid, p.instance) : '')).filter(Boolean)
      );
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
    // أمر المالك 2026-12-01: فشل دمج الحالات صامت نهائيًا — لا يُعرض أي إشعار
    // للمستخدم إطلاقًا؛ الدمج يكتمل تلقائيًا مع دورة الجلب/اللحظي التالية.
    void failedChunks;
    if (items.length === 0) return;
    // السلة بمفتاح الهوية لا بالـjid وحده (تصحيح المالك 2026-12-01 21:14)
    const trashedKeys = new Set(
      items.filter((x) => x.trashed).map((x) => personalFlagKey(x.chat_jid, x.instance_name))
    );
    setConversations((prev) => {
      let changed = false;
      const next = prev.map((c) => {
        // P5: صف حاكم حتمي لكل عنصر (خطّه أولاً) بدل فائز اعتباطي بمفتاح jid
        const db = pickDbRow(items, c.chat_jid, c.line_id);
        if (!db) return c;
        const dbTagNames = unionDbTagNames(items, c.chat_jid);
        const mergedTags = Array.from(new Set([...(c.tags || []), ...dbTagNames]));
        // Q-016: حالة القاعدة هي الحقيقة ولو كانت null (بلا حالة) — لا بديل «open» احتياطياً
        const newStatus = (db.status ?? undefined) as ConversationStatus;
        const newAssignee = db.assigned_staff_name || c.assigned_staff_name;
        const newAssigneeId = db.assigned_staff_id || (c as any).assigned_staff_id;
        const newServerAccess = db.access_level || (c as any).server_access;
        const newServerVia = db.access_via ?? (c as any).server_via;
        const newServerKeepOptions = db.access_keep_options ?? (c as any).server_keep_options ?? true;
        const newAvatar = db.avatar_url || c.avatar_url || undefined;
        const newTitle = db.resolved_title || c.title;
        const newDbId = pickDbId(items, c.chat_jid, c.line_id) || c.db_id;
        const flagKey = personalFlagKey(c.chat_jid, c.line_id);
        const newIsPinned = pinsRef.current.has(flagKey);
        const newIsArchived = archivesRef.current.has(flagKey);
        const muteUntil = mutesRef.current.get(c.chat_jid);
        const newIsMuted = muteUntil ? isMuteActive(muteUntil, Date.now()) : false;
        const newIsTrashed = trashedKeys.has(flagKey);
        const newUnreadCount = unreadFlagsRef.current.has(c.chat_jid)
          ? Math.max(c.unread_count || 0, 1)
          : c.unread_count;
        // LOCK-DB: علم القفل من حالتي الخادمية؛ المحجوب (مقفل بلا منحة)
        // معاينته «محادثة مقفلة» — والحمولة منزوعة من الخادم أصلاً.
        const lockEntry = locksRef.current[c.chat_jid];
        const newIsLocked = !!lockEntry;
        const newLastText =
          lockEntry && !lockEntry.unlocked ? 'محادثة مقفلة' : c.last_message_text;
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

  /* ─── جلب المحادثات (نفس رسم NativeChatInbox حرفياً) ─── */
  const fetchChats = useCallback(async (targetInstances?: string[]) => {
    const silent = conversationsRef.current.length > 0;
    try {
      if (!silent) setLoadingChats(true);
      if (hydratedReadsRef.current) await hydratedReadsRef.current;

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
                // الرقم الحقيقي فقط (قرار المالك 2026-12-01): معرّف مشفّر
                // @lid بلا بديل حقيقي ← لا رقم إطلاقاً، لا أرقام المعرّف.
                const cleanPhone = realPhoneDigitsFromChat(jid, altPhoneJid) || '';
                const groupInfo = groupMap.get(jid);

                let title = '';
                if (isGroup) {
                  title = groupInfo?.subject || c.subject || c.name || groupNameBookRef.current.get(jid)?.subject || (cleanPhone ? `مجموعة (${cleanPhone.slice(-6)})` : 'مجموعة واتساب');
                } else {
                  title = safeChatName(c) || (cleanPhone ? `+${cleanPhone}` : 'محادثة عميل');
                }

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

                const isReadLocally = readChatJidsRef.current.has(jid) || readChatsSet.current.has(jid);
                const lastRead = lastReadAtRef.current.get(jid);
                const readByTime = lastRead != null && rawTimestamp <= lastRead;
                const unread = isReadLocally || readByTime ? 0 : (c.unreadCount || 0);

                return {
                  id: `${instanceName}__${jid}`,
                  chat_jid: jid,
                  title: title,
                  phone_or_jid: isGroup ? jid : cleanPhone ? `+${cleanPhone}` : '',
                  avatar_letter: title.charAt(0) || '؟',
                  avatar_url: groupInfo?.pictureUrl || c.profilePictureUrl || (isGroup ? groupNameBookRef.current.get(jid)?.pictureUrl : undefined) || undefined,
                  avatar_color: isGroup ? 'from-indigo-600 to-purple-600' : 'from-emerald-600 to-teal-600',
                  unread_count: unread,
                  is_group: isGroup, chat_kind: classifyChat(c),
                  participant_count: groupInfo?.size ?? (isGroup ? groupNameBookRef.current.get(jid)?.size : undefined),
                  line_id: instanceName,
                  line_title: instanceName === 'Master' ? 'الرقم الرئيسي (Master)' : instanceName === 'Sells_2' ? 'المبيعات 2 (Sells_2)' : instanceName,
                  // LOCK-DB: الخادم نزع lastMessage وعلّم locked — المعاينة
                  // «محادثة مقفلة» ولا نص يغادر الخادم.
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

      const isFallbackGroupTitle = (c: ConversationItem) => c.is_group && /^مجموعة (\(\d+\)|واتساب)$/.test(c.title || '');
      if (allMerged.some(isFallbackGroupTitle) && Date.now() - groupNamesDbFetchedAtRef.current > 60 * 1000) {
        groupNamesDbFetchedAtRef.current = Date.now();
        try {
          const r = await fetch('/api/groups');
          if (r.ok) {
            const j = await r.json();
            (Array.isArray(j?.groups) ? j.groups : []).forEach((g: any) => {
              const name = g?.display_name || g?.subject;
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
        const realNamesOnly = Object.fromEntries(
          Array.from(groupNameBookRef.current.entries()).filter(
            ([, v]) => v.subject && !/^مجموعة (\(\d+\)|واتساب)$/.test(v.subject)
          )
        );
        localStorage.setItem(GROUP_NAMES_KEY, JSON.stringify(realNamesOnly));
      } catch { /* غير حرج */ }

      allMerged.sort((a, b) => (b.last_customer_message_timestamp || 0) - (a.last_customer_message_timestamp || 0));

      try {
        localStorage.setItem(CHATS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), conversations: allMerged.slice(0, 400) }));
      } catch { /* غير حرج */ }

      setConversations((prev) => {
        if (prev.length === allMerged.length) {
          const prevSig = prev.map((c) => `${c.id}:${c.title}:${c.unread_count}:${c.last_message_text?.slice(0, 30)}:${c.status}`).join('|');
          const newSig = allMerged.map((c) => `${c.id}:${c.title}:${c.unread_count}:${c.last_message_text?.slice(0, 30)}:${c.status}`).join('|');
          if (prevSig === newSig) return prev;
        }
        return allMerged;
      });
      mergeDbTagsAndStatus(allMerged);
      setChatsLoadError(false);
      // P16: تحميل مكتمل — نبّض مستهلك الرابط العميق إن كان هدف معلّقاً (قد لا
      // تتغير القائمة مرجعياً إن تطابقت التوقيعات فيبقى الهدف بلا حسم)
      chatsLoadCompletedRef.current = true;
      if (pendingChatDeepLink.current) setDeepLinkTick((t) => t + 1);
      setActiveConvId((curr) => {
        if (curr && allMerged.some((c) => c.id === curr || curr === `unified__${c.chat_jid}`)) return curr;
        return '';
      });
    } catch (err) {
      console.error('Failed to load chats:', err);
      if (!silent) setChatsLoadError(true);
    } finally {
      if (!silent) setLoadingChats(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (instances.length > 0) {
      const openNames = instances.filter((i) => i.connectionStatus === 'open').map((i) => i.name);
      fetchChats(openNames.length > 0 ? openNames : ['Master', 'Sells_2']);
    }
  }, [instances.length, fetchChats]);

  // تحديث صامت دوري + عند عودة التبويب (نفس إيقاع سطح المكتب: 45 ثانية)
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

  // الصور الناقصة تُجلب تدريجياً (نفس سلوك سطح المكتب)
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

  // Realtime: تغييرات الحالة/الإسناد بين الموظفين
  useEffect(() => {
    const channel = supabase
      .channel('conversations-realtime-mobile')
      .on(
        'postgres_changes',
        { event: '*', schema: 'hub', table: 'conversations' },
        (payload) => {
          const updated = payload.new as any;
          if (!updated?.chat_jid) return;
          setConversations((prev) => {
            // P5: مطابقة صفّية بمعرّف الصف متى توفّر (كما في سطح المكتب)
            const knownDbIds = new Set(
              prev.filter((c) => c.chat_jid === updated.chat_jid && c.db_id).map((c) => c.db_id as string)
            );
            const applies = (c: (typeof prev)[number]) => realtimeUpdateAppliesTo(updated, knownDbIds, c);
            const changed = prev.some(
              (c) =>
                applies(c) &&
                (c.status !== (updated.status ?? c.status) ||
                  c.assigned_staff_name !== (updated.assigned_staff_name ?? c.assigned_staff_name) ||
                  c.assigned_staff_id !== (updated.assigned_staff_id ?? c.assigned_staff_id))
            );
            if (!changed) return prev;
            return prev.map((c) => {
              if (applies(c)) {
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

  /* ─── تصفية القائمة (نفس useConversationList — مصدر العدّ الوحيد) ─── */
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<ConversationFilterTab>('all');
  const { filteredConversations, counts, lineCounts, sourceList } = useConversationList({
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

  /* ─── المحادثة النشطة ─── */
  const activeConversation = useMemo(() => {
    if (!activeConvId) return null;
    return (
      conversations.find((c) => c.id === activeConvId) ||
      conversations.find((c) => activeConvId === `unified__${c.chat_jid}`) ||
      null
    );
  }, [conversations, activeConvId]);
  const activeConvRef = useRef<typeof activeConversation>(null);
  activeConvRef.current = activeConversation;
  const messagesRef = useRef<ChatMessage[]>([]);
  messagesRef.current = messages;

  const markAsReadLocallyAndInDb = useCallback(
    (chatJid: string) => {
      const now = Date.now();
      readChatsSet.current.add(chatJid);
      lastReadAtRef.current.set(chatJid, now);
      setReadChatJids((prev) => {
        const next = new Set(prev);
        next.add(chatJid);
        return next;
      });
      setConversations((prev) => {
        const target = prev.find((c) => c.chat_jid === chatJid);
        if (target && target.unread_count === 0) return prev;
        return prev.map((c) => (c.chat_jid === chatJid ? { ...c, unread_count: 0 } : c));
      });
      if (user?.id) {
        fetch('/api/inboxes/read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: user.id, inbox_id: selectedInboxId || 'all', chat_jid: chatJid }),
        }).catch((e) => console.warn('Failed saving read receipt in DB:', e));
      }
      const conv = conversationsRef.current.find((c) => c.chat_jid === chatJid);
      if (conv) {
        fetch('/api/conversations', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_jid: chatJid, instance: conv.line_id || selectedInstanceName, mark_read: true }),
        }).catch(() => {});
      }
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

  const selectConversation = useCallback(
    (item: ConversationItem) => {
      setActiveConvId(item.id);
      markAsReadLocallyAndInDb(item.chat_jid);
      if (item.line_id) setSendingLineInstance(item.line_id);
    },
    [markAsReadLocallyAndInDb]
  );

  const closeConversation = useCallback(() => setActiveConvId(''), []);

  /* ─── P16: مراقبة حيّة لرابط العمق — router.push من أسطح الإشعارات (أنت
     أصلاً في /inbox) لا يعيد تحميل المكوّن، فلا يُلتقط الباراميتر الجديد
     بوسيلة الإقلاع. لا مهلة قاتلة: الحسم في المستهلك أدناه عند اكتمال
     تحميل القائمة. ─── */
  useEffect(() => {
    const interval = setInterval(() => {
      const fromUrl = readChatDeepLinkParam();
      if (fromUrl && fromUrl !== pendingChatDeepLink.current) {
        pendingChatDeepLink.current = fromUrl;
        setDeepLinkTick((t) => t + 1);
      }
    }, 600);
    return () => clearInterval(interval);
  }, []);

  /* ─── P16: استهلاك الرابط العميق ?chat=<jid> — عقد سطح المكتب نفسه:
     مطابقة (jid كامل → معرّف → لاحقة موحّدة → أرقام) ثم فتح عبر
     selectConversation نفسها التي يستخدمها فتح القائمة، وحذف الباراميتر
     من الرابط؛ وعند غياب الهدف بعد اكتمال التحميل: رسالة خارج النطاق
     نفسها — لا صمت أبداً. ─── */
  useEffect(() => {
    const wanted = pendingChatDeepLink.current;
    if (!wanted) return;
    const res = resolveChatDeepLink({
      wanted,
      loadingChats,
      listLoaded: chatsLoadCompletedRef.current,
      conversations,
    });
    if (res.action === 'open') {
      pendingChatDeepLink.current = null; // استُهلك — لا يعيد الانتقاء مرة أخرى
      setDeepLinkTick((t) => t + 1);
      selectConversation(res.target);
      stripChatDeepLinkParam(); // تنظيف الرابط دون إعادة تحميل الصفحة
    } else if (res.action === 'miss') {
      pendingChatDeepLink.current = null;
      setDeepLinkTick((t) => t + 1);
      stripChatDeepLinkParam();
      notify({ title: DEEP_LINK_OUT_OF_SCOPE_MESSAGE, kind: 'error' });
    }
    // wait: يبقى الهدف معلّقاً حتى يكتمل التحميل — يُعاد التقييم مع تغيّر القائمة/النبضة
  }, [conversations, loadingChats, deepLinkTick, selectConversation]);

  // إعادة تعليم القراءة بعد 400ms إن بقي العداد (نفس سلوك سطح المكتب)
  useEffect(() => {
    if (!activeConversation || activeConversation.unread_count === 0) return;
    const chatJid = activeConversation.chat_jid;
    const timer = setTimeout(() => markAsReadLocallyAndInDb(chatJid), 400);
    return () => clearTimeout(timer);
  }, [activeConversation?.chat_jid, activeConversation?.unread_count, markAsReadLocallyAndInDb]);

  /* ─── تحميل رسائل المحادثة المفتوحة + الرسائل المخفية ─── */
  useEffect(() => {
    const conv = activeConversation;
    if (!conv) return;
    if ((conv as any).server_access === 'shell' || (conv as any).server_access === 'none') {
      // هيكل فقط: لا تُجلب الرسائل أصلاً (بوابة المحتوى على الخادم أيضاً)
      setMessages([]);
      return;
    }
    fetchMessagesForChat(conv.chat_jid, conv.line_id || selectedInstanceName, conv.available_lines);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, activeConversation?.line_id, (activeConversation as any)?.server_access]);

  useEffect(() => {
    const jid = activeConversation?.chat_jid;
    if (!jid) { setHiddenMsgIds(new Set()); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/inbox/hidden-messages?chat_jid=${encodeURIComponent(jid)}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.hidden)) setHiddenMsgIds(new Set(data.hidden as string[]));
      } catch { /* صامت */ }
    })();
    return () => { cancelled = true; };
  }, [activeConversation?.chat_jid]);

  // تنبيه لحظي لرسائل المحادثة المفتوحة + فحص دوري احتياطي (نفس سطح المكتب)
  const pollInFlightRef = useRef(false);
  const checkNewMessages = useCallback(() => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (pollInFlightRef.current) return;
    const conv = activeConvRef.current;
    if (!conv) return;
    if ((conv as any).server_access === 'shell' || (conv as any).server_access === 'none') return;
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

  useEffect(() => {
    let ticks = 0;
    const interval = setInterval(() => {
      ticks += 1;
      if (realtimeOkRef.current && ticks % 5 !== 0) return;
      checkNewMessagesRef.current();
    }, 6000);
    return () => clearInterval(interval);
  }, []);

  // كتابة العميل (presence من الويب هوك — نفس قناة سطح المكتب)
  // wave-2.1/6.3: الحالة الموسّعة (من يكتب/يسجّل + هوياتهم) بجانب العلم
  const [customerTypingInfo, setCustomerTypingInfo] = useState<TypingInfo>(IDLE_TYPING);
  const customerTyping = customerTypingInfo.active;
  const customerTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setCustomerTypingInfo(IDLE_TYPING);
    const channel = supabase
      .channel(INBOX_TYPING_CHANNEL)
      .on('broadcast', { event: INBOX_TYPING_EVENT }, (msg: any) => {
        const jid = activeConvRef.current?.chat_jid;
        if (!jid || !msg?.payload) return;
        if (msg.payload.k !== jidKey(jid)) return;
        if (customerTypingTimerRef.current) clearTimeout(customerTypingTimerRef.current);
        if (msg.payload.c === 1) {
          setCustomerTypingInfo(parseTypingPayload(msg.payload));
          customerTypingTimerRef.current = setTimeout(() => setCustomerTypingInfo(IDLE_TYPING), 6000);
        } else {
          setCustomerTypingInfo(IDLE_TYPING);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeConversation?.chat_jid]);

  /* ─── صلاحيات الإرسال والوصول (نفس اشتقاقات NativeChatInbox) ─── */
  const allowedSendInstances = useMemo(() => eligibleLines(instances, {
    role: user?.role,
    assigned_instances: user?.assigned_instances,
    inbox_line_names: inboxesList.flatMap((ib: any) => ib.line_ids || []),
  }), [instances, user, inboxesList]);

  const lastIncomingLine = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].direction === 'in' && messages[i].line_id) return messages[i].line_id;
    }
    return activeConversation?.line_id || null;
  }, [messages, activeConversation?.line_id]);

  // عضوية المجموعة عند فتح محادثة مجموعة (C4)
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
        const phones: string[] = json.phones || [];
        const fromPhones = new Set<string>(
          phones.map((m: string) => m.replace(/@.*$/, '').replace(/\D/g, '')).filter(Boolean)
        );
        if (alive) setGroupMemberDigits(fromPhones.size > 0 ? fromPhones : null);
      } catch { if (alive) setGroupMemberDigits(null); }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, activeConversation?.is_group]);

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
          member = !ownerDigits || groupMemberDigits.has(ownerDigits);
          if (!member) reason = 'الخط ليس عضوًا في هذه المجموعة';
        }
        map.set(name, { allowed: member, reason });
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
    if (isGroup && map.size > 0 && Array.from(map.values()).every((v) => !v.allowed)) {
      for (const key of Array.from(map.keys())) {
        map.set(key, { allowed: true, reason: 'متاح (عضوية غير قابلة للتحقق)' });
      }
    }
    return map;
  }, [allowedSendInstances, lastIncomingLine, activeConversation, convGrants, groupMemberDigits, instances]);

  const effectiveSendInstance = useMemo(() => {
    if (sendingLineInstance) {
      const st = sendLineStatus.get(sendingLineInstance);
      if (isSuperAdmin || st?.allowed) return sendingLineInstance;
    }
    const incoming = lastIncomingLine || activeConversation?.line_id || '';
    if (incoming) {
      const st = sendLineStatus.get(incoming);
      if (isSuperAdmin || st?.allowed) return incoming;
    }
    const firstAllowed = allowedSendInstances.find((i) => isSuperAdmin || sendLineStatus.get(i.name)?.allowed);
    return firstAllowed?.name || '';
  }, [sendingLineInstance, sendLineStatus, isSuperAdmin, lastIncomingLine, activeConversation, allowedSendInstances]);

  const contentAccess: MobileContentAccess = useMemo(() => {
    if (!activeConversation) return 'none';
    if (isSuperAdmin) return 'full';
    const assignedId = (activeConversation as any).assigned_staff_id;
    const assignedName = activeConversation.assigned_staff_name;
    const serverAccess = (activeConversation as any).server_access as string | undefined;
    if (serverAccess === 'full') return 'full';
    if (serverAccess === 'learning') return 'learning';
    if (serverAccess === 'readonly') return 'readonly';
    if (isManagerInCurrentInbox) return 'full';
    if (serverAccess === 'shell' || serverAccess === 'none') {
      return assignedId ? 'shell' : 'unassigned_locked';
    }
    if (assignedId && user?.id && assignedId === user.id) return 'full';
    if (!assignedId && assignedName && assignedName !== 'غير مسند' && assignedName === user?.full_name) return 'full';
    if (!assignedId && (!assignedName || assignedName === 'غير مسند')) return 'unassigned_locked';
    const jid = activeConversation.chat_jid;
    const hasRead = Array.from(convGrants).some((k) => k.startsWith(jid + '|'));
    if (hasRead) return 'full';
    return 'shell';
  }, [activeConversation, isSuperAdmin, isManagerInCurrentInbox, user, convGrants]);

  /* ─── التوقيع (نفس buildSignature) ─── */
  const buildSignature = useCallback((lineName: string, isGroup = false): string => {
    // قاعدة المالك المطلقة: لا توقيع في المجموعات أبداً
    if (isGroup) return '';
    if (!includeSignature) return '';
    // مظهر التوقيع (قرار المالك 2026-12-01 21:57): نفس منطق سطح
    // المكتب حرفياً — انظر useSendPipeline.buildSignature.
    const appearance = (signatureConfig as any)?.appearance as SignatureAppearance | undefined;
    const styling = !!appearance && hasTextStyling(appearance);
    if (signatureConfig && signatureConfig.send_mode !== 'disabled') {
      const parts: string[] = [];
      const staffSig = staffSignaturesList.find(
        (s) => s.id === user?.id || s.name === user?.full_name
      );
      if (signatureConfig.part1?.enabled) {
        parts.push(
          staffSig?.custom_part1 ||
            (styling ? `${user?.full_name || 'خدمة العملاء'}` : `*${user?.full_name || 'خدمة العملاء'}*`)
        );
      }
      if (signatureConfig.part2?.enabled) {
        parts.push(staffSig?.custom_part2 || (staffSig as any)?.department || 'قسم خدمة العملاء');
      }
      if (signatureConfig.part3?.enabled) {
        parts.push(`واتساب ${getLineDisplayTitle(lineName)}`);
      }
      if (parts.length > 0) {
        const joined = parts.join(signatureConfig.separator || ' — ');
        return styling ? `\n\n${styleSignatureText(joined, appearance!)}` : `\n\n${joined}`;
      }
      return '';
    }
    return `\n\n*${user?.full_name || 'خدمة العملاء'}* — ${getLineDisplayTitle(lineName)}`;
  }, [includeSignature, signatureConfig, staffSignaturesList, user, getLineDisplayTitle]);

  /* ─── كتابة القاعدة: حالة/إسناد/وسوم ─── */
  const patchConversationDb = useCallback(async (
    chatJid: string,
    instance: string,
    patch: { status?: ConversationStatus; staff_id?: string | null; mark_read?: boolean; all_lines?: boolean }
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

  const requestResolution = useCallback(async () => {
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
  }, [activeConversation, selectedInstanceName]);

  const updateStatus = useCallback((newStatus: ConversationStatus) => {
    if (!activeConversation) return;
    if (newStatus === 'resolved' && activeConversation.status !== 'resolved') {
      void requestResolution();
      return;
    }
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, status: newStatus } : c))
    );
    patchConversationDb(activeConversation.chat_jid, activeConversation.line_id || selectedInstanceName, { status: newStatus, all_lines: true });
  }, [activeConversation, selectedInstanceName, patchConversationDb, requestResolution]);

  const assignStaff = useCallback((staffName: string) => {
    if (!activeConversation || !isManager) return;
    const staffMember = availableStaff.find((s) => s.name === staffName);
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, assigned_staff_name: staffName, assigned_staff_id: staffMember?.id } : c))
    );
    patchConversationDb(activeConversation.chat_jid, activeConversation.line_id || selectedInstanceName, {
      staff_id: staffMember?.id || null,
    });
    toast({
      title: staffMember?.id ? `أُسندت المحادثة إلى ${staffName}` : 'أُلغي الإسناد — عادت للصندوق العام',
      kind: 'success',
    });
  }, [activeConversation, isManager, availableStaff, selectedInstanceName, patchConversationDb]);

  const [activeConvTagIds, setActiveConvTagIds] = useState<string[]>([]);
  // P11: تسميات واتساب الأصلية للمحادثة — عرض فقط كما في سطح المكتب
  const [activeWaTags, setActiveWaTags] = useState<{ id: string; name: string; color: string }[]>([]);
  useEffect(() => {
    if (!activeConversation?.chat_jid) { setActiveConvTagIds([]); setActiveWaTags([]); return; }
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
        setActiveWaTags(
          (data.tags || [])
            .filter((t: any) => t.kind === 'whatsapp' && (t.name_ar || '').trim().length > 0)
            .map((t: any) => ({ id: t.id, name: (t.name_ar || '').trim(), color: t.color }))
        );
      } catch { /* صامت */ }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConversation?.chat_jid, activeConversation?.line_id]);

  const toggleConversationTag = useCallback(async (tagId: string) => {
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
          all_lines: true,
        }),
      });
    } catch (err) {
      console.warn('[toggle tag] non-critical:', err);
    }
  }, [activeConversation, activeConvTagIds, dbTags, selectedInstanceName]);

  /* ─── المفضلة (نفس مسار سطح المكتب: كاش محلي + /api/favorites) ─── */
  const handleToggleFavorite = useCallback(async (
    item: { id: string; title: string; subtitle?: string; meta?: any },
    category: 'message' | 'file' | 'media' | 'direct_chat' | 'group' | 'contact'
  ) => {
    // مفضلة جهة الاتصال (قرار المالك 2026-12-01): هوية موحّدة عبر
    // الخطوط كما في سطح المكتب — انظر useFavorites.
    if ((category === 'direct_chat' || category === 'group') && item.meta?.chat_jid) {
      const plan = planContactFavoriteToggle(favoritesList, {
        chatJid: item.meta.chat_jid,
        isGroup: category === 'group',
        resolvedPhone: item.meta.resolved_phone || null,
      });
      if (plan.add) {
        const newFav = {
          id: plan.add.id,
          category: plan.add.category as typeof category,
          title: item.title,
          subtitle: item.subtitle,
          meta: { ...item.meta, ...plan.add.meta },
          createdAt: new Date().toLocaleDateString('ar-SY-u-nu-latn'),
        };
        const updated = [newFav, ...favoritesList];
        setFavoritesList(updated);
        try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch { /* صامت */ }
        try {
          await fetch('/api/favorites', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ category: plan.add.category, title: item.title, subtitle: item.subtitle, item_id: plan.add.id, meta: newFav.meta }),
          });
        } catch (err) {
          console.warn('Failed to save favorite to server:', err);
        }
      } else {
        const removeKeys = new Set(plan.remove.map((r) => `${r.category}:${r.id}`));
        const updated = favoritesList.filter((f) => !removeKeys.has(`${f.category}:${f.id}`));
        setFavoritesList(updated);
        try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch { /* صامت */ }
        for (const r of plan.remove) {
          try {
            await fetch(`/api/favorites?item_id=${encodeURIComponent(r.id)}&category=${r.category}`, { method: 'DELETE' });
          } catch (err) {
            console.warn('Failed to delete favorite from server:', err);
          }
        }
      }
      return;
    }
    const exists = favoritesList.some((f) => f.id === item.id && f.category === category);
    if (exists) {
      const updated = favoritesList.filter((f) => !(f.id === item.id && f.category === category));
      setFavoritesList(updated);
      try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch { /* صامت */ }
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
        createdAt: new Date().toLocaleDateString('ar-SY-u-nu-latn'),
      };
      const updated = [newFav, ...favoritesList];
      setFavoritesList(updated);
      try { localStorage.setItem('hub_favorites_v1', JSON.stringify(updated)); } catch { /* صامت */ }
      try {
        await fetch('/api/favorites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category, title: item.title, subtitle: item.subtitle, item_id: item.id, meta: item.meta }),
        });
      } catch (err) {
        console.warn('Failed to save favorite to server:', err);
      }
    }
  }, [favoritesList]);

  /* ─── طلبات الوصول (نظام الطلبات الموحد — نفس submitAccessRequest) ─── */
  const submitAccessRequest = useCallback(async (
    type: 'read' | 'reply' | 'reassign' | 'participate' | 'transfer',
    opts?: { targetStaffId?: string; reason?: string }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!activeConversation || !user?.id) return { ok: false, error: 'لا محادثة نشطة' };
    if (type === 'transfer' && !opts?.targetStaffId) {
      return { ok: false, error: 'اختر الزميل المستهدف لنقل الإسناد إليه أولاً' };
    }
    const typeMap: Record<string, string> = { read: 'read', reply: 'read_write', reassign: 'assignment', participate: 'participate', transfer: 'transfer' };
    const lineName = activeConversation.available_lines?.[0] || activeConversation.line_id;
    try {
      const res = await fetch('/api/permission-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request',
          type: typeMap[type] || 'read',
          staff_id: user.id,
          line_id: lineName ? (lineIdMap[lineName] || null) : null,
          chat_jid: activeConversation.chat_jid,
          inbox_id: currentInbox?.id || null,
          reason: opts?.reason || 'طلب من واجهة الصندوق',
          ...(type === 'transfer' ? { target_staff_id: opts?.targetStaffId } : {}),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: json.error || 'تعذّر إرسال الطلب' };
      refreshGrants();
      return { ok: true };
    } catch {
      return { ok: false, error: 'خطأ في الاتصال بالخادم، يرجى المحاولة لاحقاً' };
    }
  }, [activeConversation, user?.id, lineIdMap, currentInbox, refreshGrants]);

  /* ─── حارس خط الإرسال: منح الذات (مدير أعلى) + طلب إذن خط (نفس سطح المكتب) ─── */
  const grantSelfLine = useCallback((lineName: string) => {
    const conv = activeConvRef.current;
    if (!conv) return;
    const grantKey = `${conv.chat_jid}|${lineName}`;
    setConvGrants((prev) => new Set(Array.from(prev).concat([grantKey])));
    setSendingLineInstance(lineName);
    toast({ title: `✅ منحت نفسك إذن الإرسال من «${getLineDisplayTitle(lineName)}»`, kind: 'success' });
  }, [getLineDisplayTitle]);

  const submitLineReplyRequest = useCallback(async (lineName: string): Promise<boolean> => {
    const conv = activeConvRef.current;
    if (!user?.id || !conv) return false;
    try {
      const res = await fetch('/api/permission-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request',
          type: 'line_reply',
          staff_id: user.id,
          line_id: lineIdMap[lineName] || null,
          chat_jid: conv.chat_jid,
          inbox_id: currentInbox?.id || null,
          reason: 'طلب من واجهة الصندوق',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        toast({ title: json.already_pending ? 'طلبك معلق بالفعل — تم إشعار المشرف سابقاً' : 'أُرسل الطلب للمشرف — سيُصعَّد للمدير بعد 10 دقائق بلا رد', kind: 'success' });
        refreshGrants();
        return true;
      }
      toast({ title: json.error || 'تعذر إرسال الطلب، يرجى المحاولة لاحقاً', kind: 'error' });
      return false;
    } catch {
      toast({ title: 'خطأ في الاتصال بالخادم، يرجى المحاولة لاحقاً', kind: 'error' });
      return false;
    }
  }, [user?.id, lineIdMap, currentInbox, refreshGrants]);

  /* ─── المسودات الخادمية (WP6 — نفس /api/inbox/drafts) ─── */
  const draftsRef = useRef<Record<string, string>>({});
  const draftSaveTimerRef = useRef<number | null>(null);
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
  const persistDraft = useCallback((jid: string, text: string) => {
    fetch('/api/inbox/drafts', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_jid: jid, text }),
    }).catch(() => {});
  }, []);
  const scheduleDraftSave = useCallback((jid: string, text: string) => {
    draftsRef.current = { ...draftsRef.current, ...(text.trim() ? { [jid]: text } : {}) };
    if (!text.trim()) delete draftsRef.current[jid];
    if (draftSaveTimerRef.current) window.clearTimeout(draftSaveTimerRef.current);
    draftSaveTimerRef.current = window.setTimeout(() => persistDraft(jid, text), 700);
  }, [persistDraft]);
  const getDraft = useCallback((jid: string) => draftsRef.current[jid] || '', []);

  /* ─── الإرسال (نفس بوابات NativeChatInbox وترتيبها) ─── */
  // P8: السياسة الموحّدة تُجلب عند الإقلاع ويُعاد الحساب بوصولها
  const [quietHoursTick, setQuietHoursTick] = useState(0);
  useEffect(() => {
    let alive = true;
    void ensureQuietHoursPolicy().then(() => { if (alive) setQuietHoursTick((t) => t + 1); });
    return () => { alive = false; };
  }, []);
  const isQuietHoursActive = useMemo(() => isQuietHoursNow(), [quietHoursTick]);
  const [isSending, setIsSending] = useState(false);

  const resetBreaker = useCallback(() => {
    setConsecutiveErrors(0);
    setIsBreakerTripped(false);
  }, []);

  const chooseSendLine = useCallback((lineName: string): { blocked?: { line: string; reason: string } } => {
    const st = sendLineStatus.get(lineName);
    if (!isSuperAdmin && st && !st.allowed) {
      return { blocked: { line: lineName, reason: st.reason } };
    }
    setSendingLineInstance(lineName);
    toast({ title: `سيتم الإرسال عبر: ${getLineDisplayTitle(lineName)}`, kind: 'success' });
    return {};
  }, [sendLineStatus, isSuperAdmin, getLineDisplayTitle]);

  // حارس الرد عبر الخطوط (أمر المالك 2026-12-01 21:14) — مرآة سطح
  // المكتب حرفياً: فردية من غير خطّها ⇒ منع للموظف بتنبيه واضح،
  // وتأكيد التنبيه الصارم عبر ask() لحامل inbox.cross_line_send،
  // والختم يُمرَّر في جسم الإرسال فيفرضه الخادم أيضاً. المجموعات معفاة.
  const resolveCrossLineSend = useCallback(async (
    conv: ConversationItem | null,
    sendInstance: string
  ): Promise<{ proceed: boolean; confirmed: boolean }> => {
    if (!conv || conv.is_group || !conv.line_id || !sendInstance || sendInstance === conv.line_id) {
      return { proceed: true, confirmed: false };
    }
    const convLineTitle = getLineDisplayTitle(conv.line_id);
    const sendLineTitle = getLineDisplayTitle(sendInstance);
    if (!can('inbox.cross_line_send')) {
      notify({
        title: '⛔ تنبيه صارم: الرد من خط آخر يحتاج إذن المدير',
        body: `هذه المحادثة الفردية على خط «${convLineTitle}» وأنت تحاول الرد عليها من خط «${sendLineTitle}». الرد على العميل من غير خط محادثته ممنوع — أعد اختيار خط المحادثة نفسه، أو اطلب إذن المدير.`,
        kind: 'error',
        durationMs: 8000,
      });
      return { proceed: false, confirmed: false };
    }
    const res = await ask({
      title: '⚠️ تنبيه صارم — الرد من خط آخر',
      body: `أنت ترد على هذا العميل من خط «${sendLineTitle}» بينما محادثته قائمة على خط «${convLineTitle}». الرسالة ستصله من الرقم الآخر، وستُحفظ في محادثة ذلك الخط لا في هذه المحادثة. هذا الإجراء بصلاحيتك كمدير وسيُسجَّل في سجل التدقيق باسمك. هل أنت متأكد؟`,
      confirmLabel: 'أرسل من الخط الآخر',
      danger: true,
    });
    return res?.confirmed
      ? { proceed: true, confirmed: true }
      : { proceed: false, confirmed: false };
  }, [can, ask, getLineDisplayTitle]);

  /** التنفيذ الفعلي — يُستدعى بعد بوابة ساعات الهدوء (أو تأكيدها) */
  // ─── P10: طابور الإرسال الذاكري (كما في سطح المكتب) ───
  const sendQueueRef = useRef(new MemorySendQueue());
  const flushingRef = useRef(false);
  const flushSendQueue = useCallback(async () => {
    if (flushingRef.current) return;
    flushingRef.current = true;
    try {
      for (const item of sendQueueRef.current.list()) {
        const attempt = await attemptTextSend(fetch as any, item.url, item.body);
        if (attempt.kind === 'ok') {
          sendQueueRef.current.remove(item.id);
          setMessages((prev) => prev.map((m) => (m.id === item.id ? { ...m, status: 'sent' as const, msg_key_id: attempt.waId || m.msg_key_id } : m)));
        } else if (attempt.kind === 'rejected') {
          sendQueueRef.current.remove(item.id);
          setMessages((prev) => prev.map((m) => (m.id === item.id ? { ...m, status: 'failed' as const } : m)));
        } else {
          break;
        }
      }
    } finally {
      flushingRef.current = false;
    }
  }, [setMessages]);

  useEffect(() => {
    const onOnline = () => { void flushSendQueue(); };
    window.addEventListener('online', onOnline);
    const iv = setInterval(() => {
      if (sendQueueRef.current.size > 0) void flushSendQueue();
    }, 20000);
    return () => {
      window.removeEventListener('online', onOnline);
      clearInterval(iv);
    };
  }, [flushSendQueue]);

  const executeSendMessage = useCallback(async (
    textToSendRaw: string,
    replyingTo: ChatMessage | null,
    onSent: () => void,
    opts?: { quietOverride?: boolean }
  ): Promise<boolean> => {
    const conv = activeConvRef.current;
    if (!conv || isSending) return false;
    const text = textToSendRaw.trim();
    if (!text) return false;
    const effectiveLine = effectiveSendInstance || conv.line_id || selectedInstanceName;

    // C4: حارس خط الإرسال — لا إرسال من خط غير مصرح (نفس نص سطح المكتب)
    if (!isSuperAdmin && sendLineStatus.get(effectiveLine)?.allowed === false) {
      toast({
        title: '⛔ الإرسال من هذا الخط محظور — يلزم إذن المدير',
        body: 'استخدم خط الوارد، أو اطلب إذناً من المدير عبر التنبيه أعلى صندوق الإرسال',
        kind: 'error',
      });
      return false;
    }
    // حارس الرد عبر الخطوط (21:14) — منع للموظف، تأكيد صارم للمدير
    const crossLine = await resolveCrossLineSend(conv, effectiveLine);
    if (!crossLine.proceed) return false;
    // تدقيق قاطع الدائرة
    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل! تم تعليق الإرسال التلقائي لحماية الخط من الحظر. يرجى إعادة الضبط يدوياً بعد التأكد من صحة الرقم والاتصال.', kind: 'error', durationMs: 8000 });
      return false;
    }

    setIsSending(true);
    try {
      // التوقيع الموحد: تركيب الخادم أولاً، وتراجع صامت للمحلي (lib/inbox/signatureSend)
      const isGroup = !!conv.is_group;
      const legacySignature = buildSignature(effectiveLine, isGroup);
      const resolvedSend = await resolveSendText({
        text,
        line: effectiveLine,
        staffId: user?.id,
        legacySignature,
        isGroup,
        staffOptOut: !includeSignature,
      });
      // P10: الجسم يُبنى مرة واحدة — إعادة غسل الطابور ترسله حرفياً كما هو
      const sendUrl = `/api/evolution/instances/${effectiveLine}/messages`;
      const sendBody: Record<string, any> = {
        to: conv.chat_jid,
        text: resolvedSend.textToSend,
        // حارس الرد عبر الخطوط (21:14): تصريح خط المحادثة + تأكيد العبور
        ...(conv.line_id ? { conversation_instance: conv.line_id } : {}),
        ...(crossLine.confirmed ? { cross_line_confirmed: true } : {}),
        // P8: التجاوز الصريح بعد ورقة تأكيد الهدوء — الحارس الخادمي يرفض بدونه
        ...(opts?.quietOverride ? { override_quiet: true } : {}),
        ...(resolvedSend.storedSignature ? { signature: resolvedSend.storedSignature, staff_id: user?.id } : {}),
        // الرد المقتبس — مع كافة بيانات الاقتباس الرسمي لواتساب
        ...(replyingTo
          ? {
              quoted_message_id: replyingTo.msg_key_id || replyingTo.id,
              quoted_body: replyingTo.body || '',
              quoted_from_me: replyingTo.key_from_me || replyingTo.direction === 'out',
              quoted_participant: replyingTo.key_participant,
            }
          : {}),
      };
      const attempt =
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? ({ kind: 'offline' } as const)
          : await attemptTextSend(fetch as any, sendUrl, sendBody);
      if (attempt.kind === 'offline') {
        // P10: انقطاع شبكة — متفائلة queued في الطابور، تُغسل عند عودة الاتصال
        const queuedMsg: ChatMessage = {
          id: `queued-${Date.now()}`,
          ts: Date.now(),
          conversation_id: conv.id,
          chat_jid: conv.chat_jid,
          direction: 'out',
          body: text,
          signature: resolvedSend.localSignature,
          media_type: 'text',
          sender_name: user?.full_name || 'أنت',
          status: 'queued',
          line_id: effectiveLine,
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
          reply_to: replyingTo
            ? {
                id: replyingTo.msg_key_id || replyingTo.id,
                sender_name: replyingTo.sender_name,
                body: replyingTo.body || '',
              }
            : undefined,
        };
        sendQueueRef.current.add({ id: queuedMsg.id, url: sendUrl, body: sendBody });
        setMessages((prev) => [...prev, queuedMsg]);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conv.id
              ? {
                  ...c,
                  last_message_text: text,
                  last_message_at: 'الآن',
                  status: c.status === 'open' ? ('in_progress' as ConversationStatus) : c.status,
                }
              : c
          )
        );
        delete draftsRef.current[conv.chat_jid];
        persistDraft(conv.chat_jid, '');
        toast({ title: 'لا اتصال بالشبكة — حُفظت الرسالة في طابور الإرسال وستُرسل تلقائياً عند عودة الاتصال', kind: 'info', durationMs: 6000 });
        onSent();
        return true;
      }
      if (attempt.kind === 'ok') {
        setConsecutiveErrors(0);
        const newMsg: ChatMessage = {
          id: `msg-${Date.now()}`,
          // هوية واتساب الحقيقية من ردّ الإرسال — مطابقة الهوية عند الجلب
          // التالي حتى لا تبقى الفقاعة شبحاً مكرراً (ازدواج 20:03)
          msg_key_id: attempt.waId,
          ts: Date.now(),
          conversation_id: conv.id,
          chat_jid: conv.chat_jid,
          direction: 'out',
          body: text,
          signature: resolvedSend.localSignature,
          media_type: 'text',
          sender_name: user?.full_name || 'أنت',
          status: 'sent',
          line_id: effectiveLine,
          created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
          reply_to: replyingTo
            ? {
                id: replyingTo.msg_key_id || replyingTo.id,
                sender_name: replyingTo.sender_name,
                body: replyingTo.body || '',
              }
            : undefined,
        };
        setMessages((prev) => [...prev, newMsg]);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conv.id
              ? {
                  ...c,
                  last_message_text: text,
                  last_message_at: 'الآن',
                  status: c.status === 'open' ? ('in_progress' as ConversationStatus) : c.status,
                }
              : c
          )
        );
        // WP6: الإرسال الناجح يمسح مسودة هذه المحادثة من الخادم والذاكرة
        delete draftsRef.current[conv.chat_jid];
        persistDraft(conv.chat_jid, '');
        onSent();
        return true;
      }
      const newErrCount = consecutiveErrors + 1;
      setConsecutiveErrors(newErrCount);
      if (newErrCount >= 3) {
        setIsBreakerTripped(true);
        toast({ title: '⚡ تحذير قاطع الدائرة (Circuit Breaker): تم إيقاف الإرسال بعد 3 أخطاء متتالية لحماية خط واتساب من الحظر!', kind: 'error', durationMs: 8000 });
      } else {
        toast({ title: `فشل الإرسال عبر واتساب (محاولة ${newErrCount}/3): ${attempt.kind === 'rejected' ? attempt.error || `HTTP ${attempt.status}` : ''}`, kind: 'error' });
      }
      return false;
    } catch (err: any) {
      const newErrCount = consecutiveErrors + 1;
      setConsecutiveErrors(newErrCount);
      if (newErrCount >= 3) setIsBreakerTripped(true);
      toast({ title: `خطأ في الاتصال أثناء الإرسال: ${err?.message || ''}`, kind: 'error' });
      return false;
    } finally {
      setIsSending(false);
    }
  }, [isSending, effectiveSendInstance, selectedInstanceName, isSuperAdmin, sendLineStatus, isBreakerTripped, buildSignature, user, consecutiveErrors, persistDraft, setMessages]);

  /** إرسال غني (ملصق/موقع/جهة اتصال) — نفس مسار سطح المكتب /rich،
      يُستخدم من صينية مرفقات مؤلّف الجوال (بند 5، 2026-12-01) */
  const handleSendRich = useCallback(async (kind: 'sticker' | 'location' | 'contact', payload: Record<string, any>): Promise<boolean> => {
    const conv = activeConvRef.current;
    if (!conv || isBreakerTripped) return false;
    const effectiveLine = effectiveSendInstance || conv.line_id || selectedInstanceName;
    const crossLine = await resolveCrossLineSend(conv, effectiveLine);
    if (!crossLine.proceed) return false;
    try {
      const res = await fetch(`/api/evolution/instances/${encodeURIComponent(effectiveLine)}/rich`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: conv.chat_jid,
          kind,
          ...payload,
          ...(conv.line_id ? { conversation_instance: conv.line_id } : {}),
          ...(crossLine.confirmed ? { cross_line_confirmed: true } : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({ title: err.error || 'تعذر الإرسال عبر واتساب', kind: 'error' });
        return false;
      }
      toast({
        title: kind === 'location' ? 'تم إرسال الموقع الجغرافي' : kind === 'contact' ? 'تم إرسال جهة الاتصال' : 'تم إرسال الملصق',
        kind: 'success',
      });
      await fetchMessagesForChat(conv.chat_jid, conv.line_id || effectiveLine, conv.available_lines);
      return true;
    } catch {
      toast({ title: 'فشل الاتصال بالخادم', kind: 'error' });
      return false;
    }
  }, [isBreakerTripped, effectiveSendInstance, selectedInstanceName, resolveCrossLineSend, fetchMessagesForChat]);

  /** بوابة الإرسال: القاطع ثم ساعات الهدوء ثم التنفيذ (ترتيب سطح المكتب) */
  const requestSendMessage = useCallback(async (
    text: string,
    replyingTo: ChatMessage | null,
    onSent: () => void
  ): Promise<'sent' | 'quiet' | 'blocked'> => {
    if (isBreakerTripped) {
      toast({ title: 'قاطع الدائرة مفعل حالياً! اضغط على زر إعادة ضبط القاطع في الأعلى بعد مراجعة اتصال الخط.', kind: 'error', durationMs: 8000 });
      return 'blocked';
    }
    if (isQuietHoursActive) return 'quiet';
    const ok = await executeSendMessage(text, replyingTo, onSent);
    return ok ? 'sent' : 'blocked';
  }, [isBreakerTripped, isQuietHoursActive, executeSendMessage]);

  /** إرسال مرفق واحد — نفس حمولة سطح المكتب إلى /media */
  const sendMediaFile = useCallback(async (file: File, caption: string): Promise<boolean> => {
    const conv = activeConvRef.current;
    if (!conv || isBreakerTripped) {
      if (isBreakerTripped) toast({ title: 'قاطع الدائرة مفعل حالياً! لا يمكن إرسال المرفقات قبل إعادة الضبط.', kind: 'error', durationMs: 8000 });
      return false;
    }
    const effectiveLine = effectiveSendInstance || conv.line_id || selectedInstanceName;
    // حارس الرد عبر الخطوط (21:14) — قبل القراءة والإرسال
    const crossLine = await resolveCrossLineSend(conv, effectiveLine);
    if (!crossLine.proceed) return false;
    const mediaType = file.type.startsWith('image/')
      ? 'image'
      : file.type.startsWith('video/')
        ? 'video'
        : file.type.startsWith('audio/')
          ? 'audio'
          : 'document';
    const base64: string = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    // توقيع الوسائط (21:40): التعليق يُركَّب بالتوقيع كالنص تماماً —
    // وبلا تعليق يصبح التوقيع هو التعليق (سياسة الخادم تحكم المجموعات)
    let captionToSend = caption;
    let mediaSignature: string | undefined;
    if (mediaType !== 'audio') {
      const composed = await composeMediaCaption({
        caption: caption || '',
        line: effectiveLine,
        staffId: user?.id,
        legacySignature: buildSignature(effectiveLine, !!conv.is_group),
        isGroup: !!conv.is_group,
        staffOptOut: !includeSignature,
      });
      captionToSend = composed.caption;
      mediaSignature = composed.signature;
    }
    try {
      const res = await fetch(`/api/evolution/instances/${effectiveLine}/media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: conv.chat_jid,
          mediaType,
          mimeType: file.type,
          media: base64,
          caption: captionToSend,
          ...(mediaSignature ? { signature: mediaSignature, staff_id: user?.id } : {}),
          fileName: file.name,
          ...(conv.line_id ? { conversation_instance: conv.line_id } : {}),
          ...(crossLine.confirmed ? { cross_line_confirmed: true } : {}),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        toast({ title: `فشل إرسال المرفق: ${errData.error || res.statusText}`, kind: 'error' });
        return false;
      }
      setConsecutiveErrors(0);
      const sentData = await res.json().catch(() => ({}));
      const sentKeyId: string | undefined = sentData?.key?.id || undefined;
      const newMsg: ChatMessage = {
        id: sentKeyId || `media-${Date.now()}`,
        msg_key_id: sentKeyId,
        ts: Date.now(),
        conversation_id: conv.id,
        chat_jid: conv.chat_jid,
        direction: 'out',
        body: captionToSend || (mediaType === 'image' ? '📷 صورة' : `📄 ${file.name}`),
        signature: mediaSignature,
        media_type: mediaType as ChatMessage['media_type'],
        // بلا معرّف خادمي بعد: معاينة محلية فورية من الملف نفسه (كما في سطح المكتب)
        media_url: sentKeyId ? undefined : URL.createObjectURL(file),
        file_name: file.name,
        sender_name: user?.full_name || 'أنت',
        status: 'sent',
        line_id: effectiveLine,
        created_at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
      } as ChatMessage;
      setMessages((prev) => [...prev, newMsg]);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conv.id
            ? { ...c, last_message_text: caption || (mediaType === 'image' ? '📷 صورة' : `📄 ${file.name}`), last_message_at: 'الآن' }
            : c
        )
      );
      return true;
    } catch (err: any) {
      toast({ title: `خطأ في الاتصال أثناء إرسال المرفق: ${err?.message || ''}`, kind: 'error' });
      return false;
    }
  }, [isBreakerTripped, effectiveSendInstance, selectedInstanceName, user, setMessages]);

  /* ─── إجراءات الرسالة المفردة (WP6 — نفس نقاط سطح المكتب) ─── */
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

  const handleVotePoll = useCallback((msgId: string, optionId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.poll_data) return m;
        const opts = m.poll_data.options.map((opt) => {
          if (opt.id === optionId) {
            return { ...opt, votes: opt.userVoted ? Math.max(0, opt.votes - 1) : opt.votes + 1, userVoted: !opt.userVoted };
          }
          return opt;
        });
        const total = opts.reduce((sum, o) => sum + o.votes, 0);
        return { ...m, poll_data: { ...m.poll_data, options: opts, totalVotes: total } };
      })
    );
  }, [setMessages]);

  const visibleMessages = useMemo(
    () => messages.map((m) => (m.msg_key_id && hiddenMsgIds.has(m.msg_key_id) ? { ...m, is_deleted: true, deleted_kind: 'for_me' as const, body: '', media_url: undefined } : m)),
    [messages, hiddenMsgIds]
  );

  /* ── LOCK-DB (Q-029): إجراءات القفل — نفس lockApi سطح المكتب حرفياً.
     القفل/الفكّ/إعادة القفل/الإزالة كلها خادمية؛ بعد كل إجراء تُعاد
     دورة القوائم الشخصية فتنعكس الحالة من الخادم وحده. */
  const lockInstanceOf = useCallback(
    (conv: ConversationItem) => conv.line_id || selectedInstanceName,
    [selectedInstanceName]
  );
  const isLockedJid = useCallback((jid: string) => !!locksByJid[jid], [locksByJid]);
  const isWithheldJid = useCallback(
    (jid: string) => !!locksByJid[jid] && !locksByJid[jid].unlocked,
    [locksByJid]
  );
  const lockConversation = useCallback(
    async (conv: ConversationItem) => {
      await lockApi.lock(conv.chat_jid, lockInstanceOf(conv), conv.title);
      await loadPersonalLists();
    },
    [lockInstanceOf, loadPersonalLists]
  );
  const relockConversation = useCallback(
    async (conv: ConversationItem) => {
      await lockApi.relock(conv.chat_jid, lockInstanceOf(conv));
      await loadPersonalLists();
    },
    [lockInstanceOf, loadPersonalLists]
  );
  const unlockConversationWithPin = useCallback(
    async (conv: ConversationItem, pin: string) => {
      await lockApi.unlockWithPin(conv.chat_jid, lockInstanceOf(conv), pin);
      await loadPersonalLists();
      fetchMessagesForChat(conv.chat_jid, lockInstanceOf(conv), conv.available_lines);
    },
    [lockInstanceOf, loadPersonalLists, fetchMessagesForChat]
  );
  const unlockConversationWithFingerprint = useCallback(
    async (conv: ConversationItem) => {
      await lockApi.unlockWithFingerprint(conv.chat_jid, lockInstanceOf(conv));
      await loadPersonalLists();
      fetchMessagesForChat(conv.chat_jid, lockInstanceOf(conv), conv.available_lines);
    },
    [lockInstanceOf, loadPersonalLists, fetchMessagesForChat]
  );
  const setLockPin = useCallback(
    async (pin: string) => {
      await lockApi.setPin(pin);
      await loadPersonalLists();
    },
    [loadPersonalLists]
  );
  const removeLock = useCallback(
    async (conv: ConversationItem, proof: { pin?: string; stepup_token?: string }) => {
      await lockApi.removeLock(conv.chat_jid, lockInstanceOf(conv), proof);
      await loadPersonalLists();
    },
    [lockInstanceOf, loadPersonalLists]
  );
  /* P12: فتح قسري بصلاحية المدير الأعلى — الخادم يرفض أي دور آخر (403)؛
     النجاح يزيل القفل نهائياً فتُعاد جلب الرسائل فوراً */
  const forceUnlockConversation = useCallback(
    async (conv: ConversationItem) => {
      await lockApi.forceUnlock(conv.chat_jid, lockInstanceOf(conv));
      await loadPersonalLists();
      fetchMessagesForChat(conv.chat_jid, lockInstanceOf(conv), conv.available_lines);
    },
    [lockInstanceOf, loadPersonalLists, fetchMessagesForChat]
  );
  const refreshLocks = loadPersonalLists;

  return {
    user, authStatus, can, isSuperAdmin, isManager, isManagerInCurrentInbox, isStaffWithoutInboxes,
    instances, loadingInstances, selectedInstanceName, getLineDisplayTitle, lineKindMap, lineIdMap,
    inboxesList, selectedInboxId, setSelectedInboxId, currentInbox,
    lineFilter, setLineFilter,
    tagFilter, setTagFilter,
    conversations, setConversations, loadingChats, chatsLoadError, fetchChats,
    searchQuery, setSearchQuery, filterTab, setFilterTab,
    filteredConversations, counts, lineCounts, sourceList,
    activeConvId, activeConversation, selectConversation, closeConversation, setActiveConvId,
    messages: visibleMessages, setMessages, loadingMessages, customerTyping, customerTypingInfo,
    contentAccess, sendLineStatus, effectiveSendInstance, allowedSendInstances,
    sendingLineInstance, chooseSendLine,
    includeSignature, setIncludeSignature, buildSignature,
    isBreakerTripped, consecutiveErrors, resetBreaker, isQuietHoursActive,
    requestSendMessage, executeSendMessage, sendMediaFile, handleSendRich, isSending,
    handleReactToMessage, handleDeleteForMe, handleDeleteForEveryone, handleVotePoll,
    handleToggleFavorite, favoritesList,
    dbTags, tagCategories, statusDefs, activeConvTagIds, activeWaTags, toggleConversationTag,
    availableStaff, updateStatus, assignStaff, patchConversationDb,
    submitAccessRequest, refreshGrants, grantSelfLine, submitLineReplyRequest, setSendingLineInstance,
    getDraft, scheduleDraftSave, persistDraft,
    markAsReadLocallyAndInDb,
    locksByJid, lockIdentity, isLockedJid, isWithheldJid, lockConversation, relockConversation,
    unlockConversationWithPin, unlockConversationWithFingerprint, setLockPin, removeLock, forceUnlockConversation, refreshLocks,
  };
}

export type MobileInboxData = ReturnType<typeof useMobileInboxData>;
