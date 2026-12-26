'use client';

/**
 * طبقة بيانات الصندوق (WP10 — استخراج بنيوي من NativeChatInbox):
 * الموظفون، الخطوط، الصناديق، المحادثات وجلبها ودمج وسومها/حالاتها،
 * سجل المقروء، إعدادات التواقيع، القوائم الشخصية (تثبيت/أرشفة/كتم/
 * أقفال)، الارتداد اللحظي، والرابط العميق. كل الدوال والآثار حرفياً
 * كما كانت داخل المكوّن — لا تغيير سلوكياً؛ حالة الأقفال والقوائم
 * الشخصية يملكها الأب ويمرّر مثبّتاتها/مراجعها (personal).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import type { ConversationItem, ConversationStatus } from '../../../types';
import { fetchConversationsBatch, pickDbId, pickDbRow, unionDbTagNames, realtimeUpdateAppliesTo } from '../../../lib/inbox/mergeBatch';
import { isMuteActive } from '../../../lib/inbox/personalLists';
import { personalFlagKey, isRawDisplayTitle } from '../../../lib/inbox/displayGroups'; import { classifyChat } from '../../../lib/inbox/chatKind'; import { safeChatName, meaningfulName } from '../../../lib/contacts/nameSyncPlan';
import { realPhoneDigitsFromChat } from '../../../lib/contacts/phoneMatch';
import { notify } from '../../overlay/notify';
import {
  resolveChatDeepLink,
  stripChatDeepLinkParam,
  DEEP_LINK_OUT_OF_SCOPE_MESSAGE,
} from '../../../lib/inbox/deepLink';

export interface EvolutionInstanceSummary {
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

const AVAILABLE_STAFF_FALLBACK = [{ id: '', name: 'غير مسند (عام)', role: 'صندوق عام' }];

export interface InboxDataPersonal {
  pinsRef: React.MutableRefObject<Set<string>>;
  archivesRef: React.MutableRefObject<Set<string>>;
  mutesRef: React.MutableRefObject<Map<string, string>>;
  unreadFlagsRef: React.MutableRefObject<Set<string>>;
  locksRef: React.MutableRefObject<Record<string, { unlocked: boolean; expires_at: string | null }>>;
  setLocksByJid: React.Dispatch<React.SetStateAction<Record<string, { unlocked: boolean; expires_at: string | null }>>>;
  setLockIdentity: React.Dispatch<React.SetStateAction<{ pin_set: boolean; credentials: { id: string; device_label: string }[] }>>;
}

export interface UseInboxDataParams {
  user: any;
  authStatus: string;
  setDeepLinkTick: React.Dispatch<React.SetStateAction<number>>;
  pendingChatDeepLink: React.MutableRefObject<string | null>;
  deepLinkTick: number;
  selectConvRef: React.MutableRefObject<(id: string) => void>;
  personal: InboxDataPersonal;
}

export function useInboxData({ user, authStatus, setDeepLinkTick, pendingChatDeepLink, deepLinkTick, selectConvRef, personal }: UseInboxDataParams) {
  const { pinsRef, archivesRef, mutesRef, unreadFlagsRef, locksRef, setLocksByJid, setLockIdentity } = personal;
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

  const [customLineTitles, setCustomLineTitles] = useState<Record<string, string>>({});
  // أرقام خطوطنا من hub.lines (phone_e164) بصيغة أرقام فقط — مجموعة
  // «خطوطنا» الحاكمة لجهة المُرسل في قاعدة مجموعة العرض (2026-12-01):
  // أي رسالة مرسلها أي رقم منها صادرة، أيّاً كان خط وصولها/عرضها.
  const [linePhoneDigits, setLinePhoneDigits] = useState<string[]>([]);
  const [selectedInstanceName, setSelectedInstanceName] = useState<string>('Master');
  const [sendingLineInstance, setSendingLineInstance] = useState<string>('');
  const [loadingInstances, setLoadingInstances] = useState<boolean>(true);

  // Inboxes State
  const [inboxesList, setInboxesList] = useState<{ id: string; name_ar: string; color_hex: string; filter_type: string; line_ids: string[] }[]>([]);
  const [selectedInboxId, setSelectedInboxId] = useState<string>('all');
  const [lineFilter, setLineFilter] = useState<string>('all');
  const readChatsSet = useRef<Set<string>>(new Set());
  // م8: مراجع السكرول الذكي + وعي المجموعات

  const [knownGroupJids, setKnownGroupJids] = useState<Set<string>>(new Set());
  const [savedContactJids, setSavedContactJids] = useState<Set<string>>(new Set());
  // م8: عدّاد غير مقروء حقيقي — وقت آخر قراءة لكل محادثة؛ العداد يعود فقط برسالة أحدث من القراءة
  const lastReadAtRef = useRef<Map<string, number>>(new Map());

  // Conversations State (Real)
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const conversationsRef = useRef<ConversationItem[]>([]);
  conversationsRef.current = conversations;
  const [loadingChats, setLoadingChats] = useState<boolean>(false);
  // P16: اكتمل تحميل القائمة مرة واحدة على الأقل (يضبطه fetchChats عند نجاحه) —
  // مرجع حسم الرابط العميق: لا حكم «خارج النطاق» قبل أول تحميل مكتمل.
  const chatsLoadCompletedRef = useRef(false);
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

  // ─── سجل المقروء المحفوظ في الداتابيز للصندوق الحالي والمستخدم ───
  const [readChatJids, setReadChatJids] = useState<Set<string>>(new Set());
  // مرجع مستقر لسجل المقروء — يُقرأ داخل دوال الجلب ذات التبعيات الثابتة دون قفل نسخة قديمة
  const readChatJidsRef = useRef<Set<string>>(readChatJids);
  readChatJidsRef.current = readChatJids;

  // ─── إعدادات التواقيع المحملة من الداتابيز ───
  const [signatureConfig, setSignatureConfig] = useState<any>(null);
  const [staffSignaturesList, setStaffSignaturesList] = useState<any[]>([]);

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
        const isMgr = user?.role === 'manager' || user?.role === 'admin' || user?.role === 'super_admin';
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
            // مظهر التوقيع من سياسة المدير (يقرأه buildSignature)
            appearance: data.appearance || null,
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
          const phones: string[] = [];
          linesData.lines.forEach((l: any) => {
            if (l.instance_name && l.title_ar) {
              map[l.instance_name] = l.title_ar;
            }
            const d = String(l.phone_e164 || '').replace(/\D/g, '');
            if (d) phones.push(d);
          });
          setCustomLineTitles(map);
          if (phones.length > 0) setLinePhoneDigits(phones);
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
                // الرقم الحقيقي فقط (قرار المالك 2026-12-01): معرّف مشفّر
                // @lid بلا بديل حقيقي ← لا رقم إطلاقاً، لا أرقام المعرّف.
                const cleanPhone = realPhoneDigitsFromChat(jid, altPhoneJid) || '';
                const groupInfo = groupMap.get(jid);
                
                let title = '';
                if (isGroup) {
                  title = meaningfulName(groupInfo?.subject) || meaningfulName(c.subject) || meaningfulName(c.name) || meaningfulName(groupNameBookRef.current.get(jid)?.subject) || (cleanPhone ? `مجموعة (${cleanPhone.slice(-6)})` : 'مجموعة واتساب');
                } else {
                  title = safeChatName(c) || (cleanPhone ? `+${cleanPhone}` : 'محادثة عميل');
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
                  phone_or_jid: isGroup ? '' : cleanPhone ? `+${cleanPhone}` : '',
                  avatar_letter: title.charAt(0) || '؟',
                  avatar_url: groupInfo?.pictureUrl || c.profilePictureUrl || (isGroup ? groupNameBookRef.current.get(jid)?.pictureUrl : undefined) || undefined,
                  avatar_color: isGroup ? 'bg-[var(--accent)]' : 'bg-[var(--ok)]',
                  unread_count: unread,
                  is_group: isGroup, chat_kind: classifyChat(c),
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

      // قاعدة مجموعة العرض: كل عنصر مجموعة يحمل خطوطه العضوة كلها
      // (available_lines) حتى من منظور خط واحد — ففتح المجموعة يجلب
      // خيطاً واحداً مدمجاً من كل نسخها أينما عُرضت، لا خيط خط العرض فقط.
      {
        const linesByJid = new Map<string, Set<string>>();
        for (const c of allMerged) {
          if (!c.is_group) continue;
          const set = linesByJid.get(c.chat_jid) || new Set<string>();
          if (c.line_id) set.add(c.line_id);
          linesByJid.set(c.chat_jid, set);
        }
        allMerged = allMerged.map((c) => {
          if (!c.is_group) return c;
          const lines = Array.from(linesByJid.get(c.chat_jid) || []);
          return lines.length > 0 ? { ...c, available_lines: lines } : c;
        });
      }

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
      // P16: تحميل مكتمل — نبّض مستهلك الرابط العميق إن كان هدف معلّقاً (قد لا
      // تتغير القائمة مرجعياً إن تطابقت التوقيعات فيبقى الهدف بلا حسم)
      chatsLoadCompletedRef.current = true;
      if (pendingChatDeepLink.current) setDeepLinkTick((t) => t + 1);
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

  // ─── استهلاك الرابط العميق ?chat=<jid> (من صفحة المفضلة أو إشعار) ───
  // P16: الحسم عبر عقد lib/inbox/deepLink الموحّد مع الجوال — الهدف المعلّق
  // يبقى حياً حتى يكتمل تحميل القائمة مرة واحدة ثم يُحسم: فتح عند الوجود،
  // أو رسالة خارج النطاق عند الغياب. (أُزيلت مهلة الخمس ثوانٍ في مراقب
  // NativeChatInbox التي كانت تُسقط الهدف قبل وصول القائمة المتأخرة.)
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
      setDeepLinkTick((t) => t + 1); // إعادة مزامنة النبضة بعد الاستهلاك
      selectConvRef.current(res.target.id);
      stripChatDeepLinkParam(); // تنظيف الرابط دون إعادة تحميل الصفحة
    } else if (res.action === 'miss') {
      pendingChatDeepLink.current = null;
      setDeepLinkTick((t) => t + 1);
      stripChatDeepLinkParam();
      notify({ title: DEEP_LINK_OUT_OF_SCOPE_MESSAGE, kind: 'error' });
    }
    // wait: نبقي الرابط معلّقاً حتى يكتمل التحميل — يُعاد التقييم مع تغيّر القائمة/النبضة
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, loadingChats, deepLinkTick]);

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
    // بمفتاح jid (كل النسخ)، والفردية بمفتاح jid+خطّها — فتثبيت/أرشفة
    // فردية على خط لا يمسّ فردية نفس العميل على خط آخر أبداً.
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
    // WP9 + تصحيح المالك 2026-12-01 21:14: السلة بمفتاح الهوية لا
    // بالـjid وحده — مجموعة مهملة تُهمل عرضها المدمج كله، وفردية مهملة
    // تُهمل محادثة خطّها فقط (حذف واحدة كان يُخفي توأمها على الخط الآخر).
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
        // مستوى الوصول المحسوب على الخادم (ASSIGN-FIX) — مصدر الحقيقة للرؤية
        const newServerAccess = db.access_level || (c as any).server_access;
        // ASSIGN-C1: درجة الوصول وخيار إبقاء الطلبات من الخادم أيضاً
        const newServerVia = db.access_via ?? (c as any).server_via;
        const newServerKeepOptions = db.access_keep_options ?? (c as any).server_keep_options ?? true;
        // الصورة الحقيقية للجهة (شخص أو مجموعة) من hub.contacts — الخلية المحفوظة أولاً
        const newAvatar = db.avatar_url || c.avatar_url || undefined;
        const newTitle = meaningfulName(db.resolved_title) && !/^مجموعة( \(\d+\))?$/.test(db.resolved_title || '') ? db.resolved_title : c.title;
        // FIX-INBOX-2: معرّف صف القاعدة الحقيقي لخطّ هذا العنصر — لبطاقة المهام
        const newDbId = pickDbId(items, c.chat_jid, c.line_id) || c.db_id;
        // WP9 + تصحيح المالك 2026-12-01 21:14: أعلام التثبيت/الأرشفة/
        // السلة بمفتاح الهوية (personalFlagKey): المجموعة باتحاد نسخها،
        // والفردية بمحادثة خطّها وحدها. الكتم و«غير مقروء» اليدوي يبقيان
        // بمفتاح jid كما هما (سلوك واتساب الشخصي — خارج نطاق هذا التصحيح).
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
        { event: '*', schema: 'hub', table: 'conversations' },
        (payload) => {
          const updated = payload.new as any;
          if (!updated?.chat_jid) return;
          setConversations((prev) => {
            // P5: مطابقة صفّية بمعرّف الصف متى توفّر — لا تُكتب حالة خطّ
            // فوق عنصر خطّ آخر لنفس العميل.
            const knownDbIds = new Set(
              prev.filter((c) => c.chat_jid === updated.chat_jid && c.db_id).map((c) => c.db_id as string)
            );
            const applies = (c: (typeof prev)[number]) => realtimeUpdateAppliesTo(updated, knownDbIds, c);
            // م8: لا نعيد الرسم إلا عند تغير فعلي في الحالة أو الإسناد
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


  return {
    availableStaff, instances, customLineTitles, setCustomLineTitles, linePhoneDigits,
    selectedInstanceName, setSelectedInstanceName, sendingLineInstance, setSendingLineInstance,
    loadingInstances, inboxesList, selectedInboxId, setSelectedInboxId, lineFilter, setLineFilter,
    readChatsSet, knownGroupJids, setKnownGroupJids, savedContactJids, setSavedContactJids,
    lastReadAtRef, conversations, setConversations, conversationsRef, loadingChats, chatsLoadError,
    activeConvId, setActiveConvId, readChatJids, setReadChatJids,
    signatureConfig, staffSignaturesList,
    loadInboxes, loadReadReceipts, fetchInstances, getLineDisplayTitle, fetchChats,
    loadPersonalLists, mergeDbTagsAndStatus, instancesRef,
  };
}
