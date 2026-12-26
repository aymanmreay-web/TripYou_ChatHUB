'use client';

/**
 * عمليات المحادثة (WP10 — استخراج بنيوي من NativeChatInbox): منح
 * الخطوط وصلاحيات الإرسال وطبقات رؤية المحتوى، فحص جهة الاتصال،
 * تحديث الحالة/الإسناد وطلبات الحلّ والترخيص، الحفظ السريع، التحديد
 * الجماعي وعملياته، قفل المحادثات (LOCK-DB)، وتحديد الرسائل وعملياتها
 * الجماعية — حرفياً كما كانت. تسجيل القراءة يصل عبر markReadRef
 * (يملكه خطاف الاستطلاع) كسراً لحلقة التبعية بين الخطافين.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as bulk from '../../../lib/inbox/bulkActions';
import { isMuteActive, muteUntilFor, type MuteDuration } from '../../../lib/inbox/personalLists';
import { lineKindBadgeColor } from '../../../lib/inbox/uiMaps';
import { lockApi } from '../../../lib/profile/lockSecurityClient';
import { toast } from '../../common/Toaster';
import { notify } from '../../overlay/notify';
import { AR } from '../../../lib/i18n/ar';
import type { ChatMessage, ConversationItem, ConversationStatus } from '../../../types';
import type { PanelContactInfo, PanelMediaItem } from './ConversationInfoPanel';

export interface UseConversationOpsParams {
  user: any;
  activeConversation: ConversationItem | null;
  conversations: ConversationItem[];
  setConversations: React.Dispatch<React.SetStateAction<ConversationItem[]>>;
  filteredConversations: ConversationItem[];
  selectedInstanceName: string;
  sendingLineInstance: string;
  setSendingLineInstance: React.Dispatch<React.SetStateAction<string>>;
  allowedSendInstances: { name: string }[];
  instances: { name: string; ownerJid?: string | null }[];
  isSuperAdmin: boolean;
  isManager: boolean;
  isManagerInCurrentInbox: boolean;
  currentInbox: { id: string } | undefined;
  locksByJid: Record<string, { unlocked: boolean; expires_at: string | null }>;
  lockIdentity: { pin_set: boolean; credentials: { id: string; device_label: string }[] };
  loadPersonalLists: () => Promise<void>;
  fetchMessagesForChat: (chatJid: string, instanceName: string, opts?: any) => Promise<void>;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
  markReadRef: React.MutableRefObject<(chatJid: string) => void>;
  pinsRef: React.MutableRefObject<Set<string>>;
  archivesRef: React.MutableRefObject<Set<string>>;
  mutesRef: React.MutableRefObject<Map<string, string>>;
  unreadFlagsRef: React.MutableRefObject<Set<string>>;
  setActiveConvId: React.Dispatch<React.SetStateAction<string>>;
  selectedInboxId: string;
  readChatsSet: React.MutableRefObject<Set<string>>;
  lastReadAtRef: React.MutableRefObject<Map<string, number>>;
  setReadChatJids: React.Dispatch<React.SetStateAction<Set<string>>>;
  availableStaff: { id: string; name: string; role: string }[];
  ask: (opts: any) => Promise<any>;
  conversationsRef: React.MutableRefObject<ConversationItem[]>;
  getLineDisplayTitle: (name: string) => string;
  pinnedMessagesMap: Record<string, ChatMessage[]>;
  setPinnedMessagesMap: React.Dispatch<React.SetStateAction<Record<string, ChatMessage[]>>>;
  lockedLinesMap: Record<string, string>;
  setConsecutiveErrors: React.Dispatch<React.SetStateAction<number>>;
  setIsBreakerTripped: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useConversationOps({
  user, activeConversation, conversations, setConversations, filteredConversations,
  selectedInstanceName, sendingLineInstance, setSendingLineInstance,
  allowedSendInstances, instances, isSuperAdmin, isManager, isManagerInCurrentInbox,
  currentInbox, locksByJid, lockIdentity, loadPersonalLists, fetchMessagesForChat,
  messages, setMessages, markReadRef,
  pinsRef, archivesRef, mutesRef, unreadFlagsRef, setActiveConvId,
  selectedInboxId, readChatsSet, lastReadAtRef,
  setReadChatJids, availableStaff, ask, conversationsRef, getLineDisplayTitle,
  pinnedMessagesMap, setPinnedMessagesMap, lockedLinesMap, setConsecutiveErrors, setIsBreakerTripped,
}: UseConversationOpsParams) {
  // ─── حالة فحص جهة الاتصال الحالية في الداتابيز ───
  const [isContactSaved, setIsContactSaved] = useState<boolean>(false);
  // WP7: الجهة المحفوظة المحلولة من فحص /api/contacts/check + الرقم المحلول للمعرّفات المشفّرة @lid
  const [contactInfo, setContactInfo] = useState<PanelContactInfo | null>(null);
  const [resolvedPhone, setResolvedPhone] = useState<string | null>(null);

  // نافذة «الرقم غير متواجد في المجموعة» — تظهر عند محاولة اختيار خط غير عضو في مجموعة (اختيار حر + خيارا الحل)
  const [lineBlockModal, setLineBlockModal] = useState<{ line: string; reason: string } | null>(null);
  // قائمة خط الإرسال المدمجة (منسدلة صغيرة بدل select كبير يأكل مساحة الكتابة)
  const [sendLineMenuOpen, setSendLineMenuOpen] = useState(false);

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

  const [pinModalOpen, setPinModalOpen] = useState<boolean>(false);
  const [pinModalMode, setPinModalMode] = useState<'setup' | 'unlock'>('unlock');
  // ChatHUB v2 (مهمة 9): غرض الإعداد — «lock» قفلٌ بعد التعيين (الأصل)،
  // و«unlock» استرداد محادثة مقفلة بلا هوية: التعيين يتبعه فكّ فوري.
  const [pinSetupPurpose, setPinSetupPurpose] = useState<'lock' | 'unlock'>('lock');
  const [fpAvailable, setFpAvailable] = useState<boolean>(false);
  useEffect(() => {
    let alive = true;
    void lockApi.fingerprintAvailable().then((v) => { if (alive) setFpAvailable(v); }).catch(() => {});
    return () => { alive = false; };
  }, []);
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
  const [requestAccessModalOpen, setRequestAccessModalOpen] = useState<boolean>(false);
  const [requestAccessSent, setRequestAccessSent] = useState<boolean>(false);
  const [requestAccessSending, setRequestAccessSending] = useState<boolean>(false);
  const [requestAccessError, setRequestAccessError] = useState<string | null>(null);
  const [requestAccessType, setRequestAccessType] = useState<'read' | 'reply' | 'reassign' | 'participate' | 'transfer'>('read');
  const [requestAccessReason, setRequestAccessReason] = useState<string>('');
  // ASSIGN-B-TRANSFER (Q-021): الزميل المستهدف بطلب نقل الإسناد
  const [requestTransferTargetId, setRequestTransferTargetId] = useState<string>('');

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
          const ownerDigits = (instances.find((i) => i.name === name)?.ownerJid || '').replace(/[:@].*$/, '').replace(/\D/g, '');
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

  // م8: وضع التحديد المتعدد للرسائل + شريط الإجراءات الجماعية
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
  // مشاركة الرسائل المحددة خارج المنصة عبر مشاركة النظام فقط — بلا أي نسخ
  // إلى الحافظة (قاعدة المالك: لا قنوات نسخ لنصوص المحادثات)
  const handleBulkShare = async () => {
    const text = selectedMessages
      .map((m) => (m.body ? m.body : `[${m.media_type || 'وسائط'}]`))
      .join('\n---\n');
    try {
      if (navigator.share) {
        await navigator.share({ title: `${selectedMessages.length} رسالة من المحادثة`, text });
        toast({ title: 'تم فتح مشاركة النظام', kind: 'success' });
      } else {
        toast({ title: 'المشاركة غير مدعومة في متصفحك', kind: 'info' });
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


  const patchConversationDb = useCallback(async (
    chatJid: string,
    instance: string,
    patch: { status?: ConversationStatus; staff_id?: string | null; mark_read?: boolean }
  ): Promise<boolean> => {
    try {
      const res = await fetch('/api/conversations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_jid: chatJid, instance, ...patch }),
      });
      if (!res.ok) {
        console.warn('[conversations PATCH] server error:', res.status);
        return false;
      }
      return true;
    } catch (err) {
      console.warn('[conversations PATCH] non-critical:', err);
      return false;
    }
  }, []);

  // --- م3/م8: دمج وسوم وحالات القاعدة في قائمة المحادثات — بلا فليكر ---
  // يُعيد نفس الكائن إن لم يتغير شيء (React يتخطى إعادة الرسم) ولا يلمس unread_count إطلاقاً
  // FIX-INBOX-2: الجلب مُجزّأ (≤100 معرّف/طلب) عبر lib/inbox/mergeBatch —
  // الطلب الواحد الشامل كان يتجاوز حدّ ترويسات Node عند القوائم الكبيرة
  // فيفشل كلياً وبصمت. الفشل الآن يُعلَن للمستخدم (مرة واحدة لكل سلسلة
  // فشل) وتُدمج نتائج الدفعات الناجحة رغم فشل غيرها.
  // WP9: تحميل القوائم الشخصية للموظف الحالي من نقاطها الخادمية (مثبتات
  // وأرشيف WP8 + كتم الموظف + أعلام «غير مقروء» اليدوية) — تُستدعى في رأس
  // كل دورة دمج حتى تعكس القائمة أحدث حالة دون آلية تحديث موازية.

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

  const openPinSetup = (bulkMode: boolean, purpose: 'lock' | 'unlock' = 'lock') => {
    setPinModalBulk(bulkMode);
    setPinSetupPurpose(purpose);
    setPinModalMode('setup');
    setPinInput('');
    setPinConfirmInput('');
    setPinError('');
    setPinModalOpen(true);
  };

  // من نافذة الفكّ بلا أي هوية: التبديل إلى الإعداد بغرض الفكّ — لا تُقفل
  // محادثة أبداً على مستخدم لا يملك وسيلة فتحها (مهمة 9).
  const openPinSetupForUnlock = () => openPinSetup(false, 'unlock');

  const openPinUnlock = () => {
    setPinModalBulk(false);
    setPinModalMode('unlock');
    setPinInput('');
    setPinError('');
    setPinModalOpen(true);
  };

  const handleLockConversation = async (conv: ConversationItem) => {
    // مهمة 9: فحص الهوية عند العميل أولاً (كما في القفل الجماعي وزر
    // اللوحة) — أول قفل بلا رمز/بصمة يفتح إعداد الرمز قبل أي قفل، ولا
    // يبقى مصير التجربة معلّقاً على وصول رمز خطأ الخادم 412 وحده.
    if (!lockIdentity.pin_set && lockIdentity.credentials.length === 0) {
      openPinSetup(false);
      return;
    }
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

  // P12: فتح قسري بصلاحية المدير الأعلى (قرار المالك 2026-12-01) —
  // تأكيد موحّد عبر ask() ثم مسار خادمي يرفض أي دور آخر أصلاً (403).
  // النجاح يزيل القفل نهائياً (لا منحة 30 دقيقة) فتُعاد جلب الرسائل
  // فوراً؛ رمز صاحب القفل لا يُمسّ ويمكنه القفل مجدداً بعدها.
  const handleAdminForceUnlock = async (conv: ConversationItem) => {
    if (!isSuperAdmin) return;
    const res = await ask({
      title: 'فتح القفل — مدير أعلى',
      body: 'سيُفتح قفل هذه المحادثة نهائياً بصلاحيتك كمدير أعلى، دون رمز صاحب القفل. يُسجَّل هذا الإجراء في سجل التدقيق باسمك وباسم من قفلها.',
      confirmLabel: 'فتح القفل نهائياً',
      danger: true,
    });
    if (!res?.confirmed) return;
    try {
      await lockApi.forceUnlock(conv.chat_jid, lockInstanceOf(conv));
      await loadPersonalLists();
      void fetchMessagesForChat(conv.chat_jid, lockInstanceOf(conv), conv.available_lines);
      notify({ title: 'فُتح قفل المحادثة نهائياً — صلاحية المدير الأعلى', kind: 'success' });
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر فتح قفل المحادثة', kind: 'error' });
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

  const runPinSetup = async (withFingerprint: boolean) => {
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
      // مهمة 9: عرض البصمة عند أول إعداد حيث يدعمها الجهاز — فشلها لا
      // يمنع القفل/الفكّ (الرمز قائم)، بل يُبلَّغ عنه فقط.
      if (withFingerprint) {
        try {
          await lockApi.registerFingerprint('بصمة هذا الجهاز', { pin: pinInput });
          notify({ title: 'سُجّلت بصمة هذا الجهاز لفكّ القفل', kind: 'success' });
        } catch (e: any) {
          notify({ title: e?.message || 'تعذّر تسجيل البصمة — الرمز وحده يعمل', kind: 'info' });
        }
      }
      await loadPersonalLists();
      if (pinSetupPurpose === 'unlock') {
        // استرداد: المحادثة مقفلة أصلاً — فكّها بالرمز الجديد فوراً.
        const conv = activeConversation;
        if (conv) {
          await lockApi.unlockWithPin(conv.chat_jid, lockInstanceOf(conv), pinInput);
          await afterUnlockSuccess();
        } else {
          closePinModal();
        }
        return;
      }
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

  const handlePinSetupConfirm = async () => { await runPinSetup(false); };
  const handlePinSetupWithFingerprint = async () => { await runPinSetup(true); };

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

  /** بند 7 (مطابقة واتساب): مسح جماعي لمحتوى المحادثات المحددة —
   *  نفس تأكيد ask() ونفس صلاحية inbox.delete في مسار المسح الفردي */
  const handleBulkClear = async () => {
    const targets = selectedTargets();
    if (targets.length === 0 || bulkBusy) return;
    const res = await ask({
      title: 'مسح رسائل المحادثات المحددة؟',
      body: `سيُحذف محتوى ${targets.length} محادثة نهائياً من المنصة. تبقى المحادثات نفسها وجهات الاتصال كما هي، ولا يمكن التراجع.`,
      confirmLabel: 'مسح الرسائل',
      danger: true,
    });
    if (!res.confirmed) return;
    setBulkBusy(true);
    try {
      const outcome = await bulk.clearConversations(fetch, targets);
      notifyBulkResult('مسح الرسائل', outcome);
      if (activeConversation && targets.some((t) => t.chat_jid === activeConversation.chat_jid)) {
        setMessages([]);
      }
      exitSelectMode();
    } catch (e: any) {
      notify({ title: e?.message || 'تعذّر مسح المحادثات', kind: 'error' });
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
          phones.map((m: string) => m.replace(/[:@].*$/, '').replace(/\D/g, '')).filter(Boolean)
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
                  created_at: p.pinned_at ? new Date(p.pinned_at).toLocaleTimeString('ar-SY-u-nu-latn', { hour: '2-digit', minute: '2-digit' }) : '',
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
      const isLid = activeConversation.chat_jid.endsWith('@lid');
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: activeConversation.title,
          // الرقم الحقيقي المحلول أو لا رقم إطلاقاً (قرار المالك
          // 2026-12-01): أرقام المعرّف المشفّر لا تُحفَظ كرقم أبداً —
          // الجهة تُربط بمعرّفها wa_jid حتى يُحلّ رقمها.
          primary_phone: isGroup
            ? activeConversation.chat_jid
            : resolvedPhone || (isLid ? undefined : activeConversation.phone_or_jid || undefined),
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
  const handleAssignStaff = async (staffName: string) => {
    if (!activeConversation || !isManager) return;
    const staffMember = availableStaff.find((s) => s.name === staffName);
    const prevName = activeConversation.assigned_staff_name;
    const prevId = activeConversation.assigned_staff_id;
    const prevStatus = activeConversation.status;
    const targetLine =
      activeConversation.line_id ||
      activeConversation.available_lines?.[0] ||
      (selectedInstanceName && selectedInstanceName !== 'all' ? selectedInstanceName : '');

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              assigned_staff_name: staffName,
              assigned_staff_id: staffMember?.id,
              status:
                staffMember?.id && (c.status === 'open' || c.status === 'resolved')
                  ? 'in_progress'
                  : c.status,
            }
          : c
      )
    );
    // حفظ في القاعدة والتحقق من الاستجابة — الإسناد يولّد إشعاراً للموظف المختار
    const ok = await patchConversationDb(activeConversation.chat_jid, targetLine, {
      staff_id: staffMember?.id || null,
    });
    if (ok) {
      toast({
        title: staffMember?.id ? `أُسندت المحادثة إلى ${staffName}` : 'أُلغي الإسناد — عادت للصندوق العام',
        kind: 'success',
      });
    } else {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, assigned_staff_name: prevName, assigned_staff_id: prevId, status: prevStatus }
            : c
        )
      );
      toast({
        title: 'تعذر حفظ الإسناد على الخادم — تأكد من الصلاحية أو الخط',
        kind: 'error',
      });
    }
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


  return {
    isContactSaved, setIsContactSaved, contactInfo, setContactInfo, resolvedPhone, setResolvedPhone,
    lineBlockModal, setLineBlockModal, sendLineMenuOpen, setSendLineMenuOpen,
    grantedLines, grantRequestState, groupMemberDigits, lineIdMap, lineKindMap,
    convGrants, setConvGrants, refreshGrants, getLineBadgeColor,
    pinModalOpen, pinModalMode, pinInput, setPinInput, pinConfirmInput, setPinConfirmInput,
    pinSetupPurpose, fpAvailable, openPinSetupForUnlock, handlePinSetupWithFingerprint,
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
    handleBulkLock, handleBulkTrash, handleBulkClear,
    lockInstanceOf, openPinSetup, openPinUnlock, closePinModal,
    handleLockConversation, handleRelockConversation, handleAdminForceUnlock, handlePinSetupConfirm,
    handlePinUnlockConfirm, handleFingerprintUnlock, handleRemoveLockWithPin, handleRemoveLockWithFingerprint,
    requestResolution, handleUpdateStatus, handleAssignStaff, submitAccessRequest, waitForConversationItem,
    setPinModalMode, setPinModalOpen, setRequestAccessSent, setRequestAccessSending, setRequestAccessError, setGrantRequestState, handleResetCircuitBreaker,
    handleChooseSendLine, handleQuickSaveContact,
  };
}
