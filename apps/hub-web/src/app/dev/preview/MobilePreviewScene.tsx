'use client';

/**
 * مشهد معاينة صندوق الجوال (PWA-1): يركّب مكوّنات الجوال الإنتاجية
 * نفسها (القائمة + المحادثة + ورقة التفاصيل + بطاقة جهة الاتصال)
 * فوق بيانات الحزام الثابتة — للتحقق البصري والنقر عند عرض 390px.
 * كائن البيانات هنا بديل معاينة فقط؛ الإنتاج يستخدم
 * useMobileInboxData بنفس مسارات سطح المكتب حرفياً.
 */
import React, { useMemo, useState } from 'react';
import type { ChatMessage, ConversationItem } from '../../../types';
import {
  buildSourceList,
  computeConversationCounts,
  countConversationsByLine,
  filterConversationList,
  scopeConversations,
  type ConversationFilterTab,
} from '../../../lib/inbox/conversationList';
import { OverlayProvider } from '../../../components/overlay/OverlayProvider';
import { MobileShellProvider, useMobileShell } from '../../../components/mobile/MobileShellContext';
import { MobileTabBar } from '../../../components/mobile/MobileTabBar';
import { MobileConversationList } from '../../../components/mobile/MobileConversationList';
import { MobileConversation } from '../../../components/mobile/MobileConversation';
import type { MobileInboxData } from '../../../components/mobile/useMobileInboxData';
import { FIXTURE_USER } from './fixtures/context';
import {
  FIXTURE_ACTIVE_DIRECT_ID,
  FIXTURE_ACTIVE_GROUP_ID,
  FIXTURE_CONVERSATIONS,
  fixtureLineDisplayTitle,
} from './fixtures/conversations';
import { FIXTURE_DIRECT_MESSAGES, FIXTURE_GROUP_MESSAGES } from './fixtures/messages';
import { familyBaseColor } from '../../../lib/tags/palette';

/* ألوان الوسوم الوهمية من لوحة الوسوم الإنتاجية نفسها (لا قيم حرفية) */
const FIXTURE_TAGS = [
  { id: 'fx-t1', name: 'حجز مؤكد', hex_color: familyBaseColor('booking_stage'), scope: 'both', count: 3, category_key: 'booking_stage' },
  { id: 'fx-t2', name: 'عميل VIP', hex_color: familyBaseColor('client_type'), scope: 'both', count: 2, category_key: 'client_type' },
  { id: 'fx-t3', name: 'متابعة اليوم', hex_color: familyBaseColor('follow_up'), scope: 'conversation', count: 4, category_key: 'follow_up' },
];
const FIXTURE_TAG_CATEGORIES = [
  { key: 'booking_stage', title_ar: 'مرحلة الحجز', color: familyBaseColor('booking_stage'), sort: 1 },
  { key: 'client_type', title_ar: 'نوع العميل', color: familyBaseColor('client_type'), sort: 2 },
  { key: 'follow_up', title_ar: 'المتابعة', color: familyBaseColor('follow_up'), sort: 3 },
];

/** ينشر للهيكل حالة «داخل محادثة» كما يفعل MobileInbox في الإنتاج */
function ShellStatePublisher({ inConversation }: { inConversation: boolean }) {
  const shell = useMobileShell();
  React.useEffect(() => {
    shell.setInConversation(inConversation);
    return () => shell.setInConversation(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inConversation]);
  return null;
}

export function MobilePreviewScene(props?: {
  /** بوابة مطابقة W-02: فتح محادثة مباشرة عند التهيئة */
  initialActiveId?: string | null;
  fixtureConversations?: ConversationItem[];
  fixtureGroupMessages?: ChatMessage[];
}) {
  const [conversations, setConversations] = useState<ConversationItem[]>(props?.fixtureConversations ?? FIXTURE_CONVERSATIONS);
  const [activeId, setActiveId] = useState<string | null>(props?.initialActiveId ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<ConversationFilterTab>('all');
  const [groupMessages, setGroupMessages] = useState<ChatMessage[]>(props?.fixtureGroupMessages ?? FIXTURE_GROUP_MESSAGES);
  const [directMessages, setDirectMessages] = useState<ChatMessage[]>(FIXTURE_DIRECT_MESSAGES);
  const [tagIds, setTagIds] = useState<string[]>(['fx-t1']);
  /* LOCK-DB: أول محادثة ثابتة مقفلة بقفل المشاهد وبلا منحة — لاختبار
     البوابة وورقة الفكّ؛ الفكّ في المشهد يقلب الحالة محلياً فقط */
  const [fxUnlocked, setFxUnlocked] = useState(false);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId]
  );
  const messages = activeId === FIXTURE_ACTIVE_GROUP_ID ? groupMessages : directMessages;
  const setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>> = (updater) => {
    if (activeId === FIXTURE_ACTIVE_GROUP_ID) setGroupMessages(updater as any);
    else setDirectMessages(updater as any);
  };

  const data = useMemo(() => {
    const LOCKED_FX_JID = '966541112233@s.whatsapp.net';
    const displayConversations = conversations.map((c) =>
      c.chat_jid === LOCKED_FX_JID
        ? {
            ...c,
            is_locked: true,
            last_message_text: fxUnlocked ? c.last_message_text : 'محادثة مقفلة',
          }
        : c
    );
    const scoped = scopeConversations(displayConversations, {
      currentInbox: null,
      inboxesList: [],
      selectedInboxId: '',
      user: FIXTURE_USER,
      isManager: true,
      isStaffWithoutInboxes: false,
      tagFilter: '',
    });
    const sourceList = buildSourceList(scoped, 'all', fixtureLineDisplayTitle);
    const counts = computeConversationCounts(sourceList, FIXTURE_USER, Date.now());
    const stub: Record<string, unknown> = {
      user: FIXTURE_USER,
      authStatus: 'active',
      can: () => true,
      isSuperAdmin: true,
      isManager: true,
      isManagerInCurrentInbox: true,
      isStaffWithoutInboxes: false,
      instances: [
        { name: 'Master', connectionStatus: 'open', profileName: 'الخط الرئيسي (Master)' },
        { name: 'Sells_2', connectionStatus: 'open', profileName: 'المبيعات 2 (Sells_2)' },
      ],
      loadingInstances: false,
      selectedInstanceName: 'Master',
      getLineDisplayTitle: fixtureLineDisplayTitle,
      lineKindMap: {},
      lineIdMap: { Master: 'fx-line-1', Sells_2: 'fx-line-2' },
      inboxesList: [],
      selectedInboxId: '',
      setSelectedInboxId: () => {},
      currentInbox: null,
      lineFilter: 'all',
      setLineFilter: () => {},
      conversations: displayConversations,
      setConversations,
      loadingChats: false,
      chatsLoadError: false,
      fetchChats: async () => {},
      searchQuery,
      setSearchQuery,
      filterTab,
      setFilterTab,
      filteredConversations: filterConversationList(sourceList, {
        searchQuery,
        filterTab,
        user: FIXTURE_USER,
        now: Date.now(),
      }),
      counts,
      lineCounts: countConversationsByLine(scoped),
      sourceList,
      activeConvId: activeId,
      activeConversation,
      selectConversation: (item: ConversationItem) => {
        setActiveId(item.id);
        setConversations((prev) =>
          prev.map((c) => (c.id === item.id ? { ...c, unread_count: 0 } : c))
        );
      },
      closeConversation: () => setActiveId(null),
      setActiveConvId: setActiveId,
      messages,
      setMessages,
      loadingMessages: false,
      customerTyping: false,
      contentAccess: 'full',
      sendLineStatus: new Map([
        ['Master', { allowed: true, reason: 'خط الوارد — متاح' }],
        ['Sells_2', { allowed: true, reason: 'خط الوارد — متاح' }],
      ]),
      effectiveSendInstance: activeConversation?.line_id || 'Master',
      allowedSendInstances: ['Master', 'Sells_2'],
      sendingLineInstance: null,
      chooseSendLine: () => ({}),
      includeSignature: true,
      setIncludeSignature: () => {},
      buildSignature: () => '',
      isBreakerTripped: false,
      consecutiveErrors: 0,
      resetBreaker: () => {},
      isQuietHoursActive: false,
      requestSendMessage: async () => 'sent' as const,
      executeSendMessage: async (text: string) => {
        const now = new Date();
        setMessages((prev) => [
          ...prev,
          {
            id: `fx-sent-${now.getTime()}`,
            conversation_id: activeId || '',
            chat_jid: activeConversation?.chat_jid || '',
            direction: 'out',
            body: text,
            media_type: 'text',
            sender_name: FIXTURE_USER.full_name,
            status: 'sent',
            line_id: activeConversation?.line_id || 'Master',
            created_at: now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
            ts: now.getTime(),
          } as ChatMessage,
        ]);
      },
      sendMediaFile: async () => {},
      isSending: false,
      handleReactToMessage: async () => {},
      handleDeleteForMe: async (msg: ChatMessage) => {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      },
      handleDeleteForEveryone: async () => {},
      handleVotePoll: () => {},
      handleToggleFavorite: () => {},
      favoritesList: [],
      dbTags: FIXTURE_TAGS,
      tagCategories: FIXTURE_TAG_CATEGORIES,
      statusDefs: [],
      activeConvTagIds: tagIds,
      toggleConversationTag: async (tagId: string, action: 'add' | 'remove') => {
        setTagIds((prev) =>
          action === 'add'
            ? prev.includes(tagId)
              ? prev
              : [...prev, tagId]
            : prev.filter((t) => t !== tagId)
        );
      },
      availableStaff: [
        { id: FIXTURE_USER.id, name: FIXTURE_USER.full_name, role: 'مدير النظام' },
        { id: 'fx-staff-2', name: 'موظف المبيعات', role: 'موظف مبيعات' },
      ],
      updateStatus: async () => {},
      assignStaff: async () => {},
      patchConversationDb: async () => true,
      submitAccessRequest: async () => ({ ok: true }),
      refreshGrants: async () => {},
      grantSelfLine: () => {},
      submitLineReplyRequest: async () => {},
      setSendingLineInstance: () => {},
      getDraft: () => '',
      locksByJid: {
        '966541112233@s.whatsapp.net': {
          unlocked: fxUnlocked,
          expires_at: fxUnlocked ? new Date(Date.now() + 30 * 60_000).toISOString() : null,
        },
      },
      lockIdentity: { pin_set: true, credentials: [] },
      isLockedJid: (jid: string) => jid === '966541112233@s.whatsapp.net',
      isWithheldJid: (jid: string) => jid === '966541112233@s.whatsapp.net' && !fxUnlocked,
      lockConversation: async () => {},
      relockConversation: async () => { setFxUnlocked(false); },
      unlockConversationWithPin: async () => { setFxUnlocked(true); },
      unlockConversationWithFingerprint: async () => { setFxUnlocked(true); },
      setLockPin: async () => {},
      removeLock: async () => { setFxUnlocked(true); },
      refreshLocks: async () => {},
      scheduleDraftSave: () => {},
      persistDraft: () => {},
      markAsReadLocallyAndInDb: () => {},
    };
    return stub as unknown as MobileInboxData;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, activeId, activeConversation, messages, searchQuery, filterTab, tagIds, fxUnlocked]);

  return (
    <OverlayProvider>
      <MobileShellProvider>
        <ShellStatePublisher inConversation={!!activeConversation} />
        <div className="fixed inset-0 z-30 flex flex-col bg-[var(--bg-main)] lg:hidden" dir="rtl">
          {activeConversation ? (
            <MobileConversation data={data} onBack={() => setActiveId(null)} onConversationAction={() => {}} />
          ) : (
            <div className="min-h-0 flex-1" style={{ paddingBottom: 'calc(52px + env(safe-area-inset-bottom))' }}>
              <MobileConversationList
                data={data}
                onOpen={(item) => data.selectConversation(item)}
                onNewChat={() => {}}
                onOpenResolutionQueue={() => {}}
                selectMode={false}
                selectedIds={new Set()}
                onToggleSelect={() => {}}
                onEnterSelectMode={() => {}}
                onRowAction={() => {}}
              />
            </div>
          )}
        </div>
        <MobileTabBar />
      </MobileShellProvider>
    </OverlayProvider>
  );
}
