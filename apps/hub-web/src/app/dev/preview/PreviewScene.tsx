'use client';

/**
 * مشاهد حزام المعاينة WP0 (خطة التنفيذ v2، القسم 3-أ).
 *
 * يركّب مكوّنات الإنتاج الحقيقية نفسها — AppShell (Sidebar/
 * MobileNav) + ConversationList + ConversationHeader + MessageList +
 * Composer + ConversationInfoPanel — على البيانات الثابتة في fixtures/,
 * عبر سياق AppContext الحقيقي بقيم ثابتة (بلا Supabase).
 *
 * ما ليس مكوّناً مستخرجاً في الإنتاج بعد: الصف العلوي المدمج داخل
 * NativeChatInbox (اختيار الصندوق/الخطوط/الوسوم/جديدة) — يُرسم هنا
 * كبديل ثابت بنفس الفئات والبنية (44px فوق عمود القائمة، WP2) حتى
 * تُقاس أبعاده. NativeChatInbox نفسه منسّق بيانات حية
 * (Supabase/Evolution) فلا يُرسم مباشرة؛ مكوّناته المستخرجة هي السطح.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PhoneCall, Tags, Plus } from 'lucide-react';
import { AppContext, type AppTheme, type AppMode } from '../../../context/AppContext';
import { THEME_KEYS } from '../../../lib/themes';
import { AppShell } from '../../../components/layout/AppShell';
import { ConversationList } from '../../../components/desktop/inbox/ConversationList';
import { BulkActionBar } from '../../../components/desktop/inbox/BulkActionBar';
import { NewChatDialog } from '../../../components/desktop/inbox/NewChatDialog';
import { ConversationHeader } from '../../../components/desktop/inbox/ConversationHeader';
import { ContactCard } from '../../../components/desktop/inbox/ContactCard';
import { isQuietHoursNow } from '../../../lib/inbox/time';
import { MessageList } from '../../../components/desktop/inbox/MessageList';
import { Composer } from '../../../components/desktop/inbox/Composer';
import { ConversationInfoPanel } from '../../../components/desktop/inbox/ConversationInfoPanel';
import { UpcomingTasksCard } from '../../../components/tasks/UpcomingTasksCard';
import type { ComposerInputHandle } from '../../../components/desktop/inbox/ComposerInput';
import type { MessageBubbleActions } from '../../../components/desktop/inbox/MessageBubble';
import {
  computeConversationCounts,
  type ConversationFilterTab,
} from '../../../lib/inbox/conversationList';
import type { ChatMessage, ConversationItem } from '../../../types';
import {
  FIXTURE_CONVERSATIONS,
  FIXTURE_ACTIVE_GROUP_ID,
  FIXTURE_ACTIVE_DIRECT_ID,
  getFixtureConversation,
  fixtureLineDisplayTitle,
} from './fixtures/conversations';
import { FIXTURE_GROUP_MESSAGES, FIXTURE_DIRECT_MESSAGES } from './fixtures/messages';
import { MATCH_CONVERSATION, MATCH_MESSAGES } from './fixtures/matchConversation';
import { buildFixtureContextValue, FIXTURE_USER, FIXTURE_LINES } from './fixtures/context';
import { lineKindBadgeColor } from '../../../lib/inbox/uiMaps';

import type { PreviewSceneName } from './scenes';
export type { PreviewSceneName } from './scenes';
import { MobilePreviewScene } from './MobilePreviewScene';
import { MobileStage2Scene } from './MobileStage2Scene';
import { MobileStage3Scene } from './MobileStage3Scene';
import { Toaster } from '../../../components/common/Toaster';
import { MeetingsPreviewScene } from './MeetingsPreviewScene';
import { OverlayProvider } from '../../../components/overlay/OverlayProvider';
/* WP3: مشهد ui-kit يعرض مجموعة components/ui الموحّدة بلا بوابة
   مصادقة (صفحة design-kit الحقيقية خلف AppShell) */
import {
  Avatar as UiAvatar,
  Button as UiButton,
  IconButton as UiIconButton,
  Badge as UiBadge,
  FilterChip as UiFilterChip,
  TagChip as UiTagChip,
  FavoriteStar as UiFavoriteStar,
  PinLockBadge as UiPinLockBadge,
  ListRow as UiListRow,
} from '../../../components/ui';
import { Bell as UiBell, Plus as UiPlus, Trash2 as UiTrash2 } from 'lucide-react';

const noop = () => {};
const noopAsync = async () => {};
const noopDispatch = (() => {}) as React.Dispatch<React.SetStateAction<any>>;

const FIXTURE_DB_TAGS = [
  { id: 'tag-1', name: 'حجوزات', hex_color: '#8b5cf6' },
  { id: 'tag-2', name: 'VIP', hex_color: '#f59e0b' },
  { id: 'tag-3', name: 'عمليات', hex_color: '#0ea5e9' },
];

function applyRootAppearance(theme: AppTheme, mode: AppMode, density: 'comfortable' | 'compact') {
  // لا كتابة مفاتيح مظهر محلية: المعاينة تطبّق على الجذر فقط (الحزمة الثانية).
  const root = document.documentElement;
  root.classList.remove(...THEME_KEYS, 'theme-violet', 'theme-ocean', 'dark', 'light');
  root.classList.add(theme, mode);
  root.dataset.density = density;
  // يعكس سلوك applyAppearance في الإنتاج (--d inline يتقدّم على قاعدة CSS)
  root.style.setProperty('--d', density === 'compact' ? '0.82' : '1');
}

export function PreviewScene({
  scene,
  theme: initialTheme,
  mode: initialMode,
  density,
  width,
  wp9Select = false,
  wp9NewChat = false,
}: {
  scene: PreviewSceneName;
  theme: AppTheme;
  mode: AppMode;
  density: 'comfortable' | 'compact';
  width?: number;
  /** WP9: لقطة وضع التحديد الجماعي (حزام فقط — بلا أي أثر إنتاجي) */
  wp9Select?: boolean;
  /** WP9: لقطة نافذة «محادثة جديدة» مفتوحة (حزام فقط) */
  wp9NewChat?: boolean;
}) {
  const [theme, setTheme] = useState<AppTheme>(initialTheme);
  const [mode, setMode] = useState<AppMode>(initialMode);
  const [selectedLineId, setSelectedLineId] = useState('line-01');
  const [ready, setReady] = useState(false);

  const activeId = scene === 'conversation-only' ? FIXTURE_ACTIVE_DIRECT_ID : FIXTURE_ACTIVE_GROUP_ID;
  const [activeConvId, setActiveConvId] = useState(activeId);
  const activeConversation: ConversationItem = getFixtureConversation(activeConvId);
  const messages: ChatMessage[] =
    activeConvId === FIXTURE_ACTIVE_DIRECT_ID ? FIXTURE_DIRECT_MESSAGES : FIXTURE_GROUP_MESSAGES;

  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<ConversationFilterTab>('all');
  const [visibleCount, setVisibleCount] = useState(50);
  /* WP9: حالة لقطتَي التحديد الجماعي والمحادثة الجديدة (حزام فقط) */
  const [fxSelectMode, setFxSelectMode] = useState(wp9Select);
  const [fxSelected, setFxSelected] = useState<Set<string>>(
    () => new Set(wp9Select ? FIXTURE_CONVERSATIONS.slice(0, 3).map((c) => c.id) : [])
  );
  const [fxNewChatOpen, setFxNewChatOpen] = useState(wp9NewChat);
  const [showMobileChat, setShowMobileChat] = useState(true);
  const [infoPanelOpen, setInfoPanelOpen] = useState(scene === 'shell-inbox');
  const [contactMenuOpen, setContactMenuOpen] = useState(false);
  const [contactCardOpen, setContactCardOpen] = useState(false);
  const [msgSelectionMode, setMsgSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(new Set());
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [cannedOpen, setCannedOpen] = useState(false);
  const [cannedSearch, setCannedSearch] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [sendLineMenuOpen, setSendLineMenuOpen] = useState(false);
  const [grantRequestState, setGrantRequestState] = useState<'none' | 'sending' | 'sent'>('none');
  const [replyingToMessage, setReplyingToMessage] = useState<ChatMessage | null>(null);
  const [hasText, setHasText] = useState(false);
  /* حالة مشهد ui-kit (WP3) */
  const [kitFav, setKitFav] = useState(true);
  const [kitChip, setKitChip] = useState<'all' | 'mine'>('all');

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<ComposerInputHandle | null>(null);

  useLayoutEffect(() => {
    applyRootAppearance(theme, mode, density);
  }, [theme, mode, density]);

  useEffect(() => {
    // إعادة تطبيق بعد تأثيرات AppProvider الجذرية (تُقرأ من localStorage
    // التي بذرتها applyRootAppearance) حتى يستقر المشهد على معاملاته.
    const raf = requestAnimationFrame(() => applyRootAppearance(theme, mode, density));
    const t = setTimeout(() => setReady(true), 400);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [theme, mode, density]);

  useEffect(() => {
    const box = messagesContainerRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messages, activeConvId]);

  const counts = useMemo(
    () => computeConversationCounts(FIXTURE_CONVERSATIONS, FIXTURE_USER, Date.now()),
    []
  );

  const contextValue = useMemo(
    () =>
      buildFixtureContextValue({
        theme,
        mode,
        setTheme,
        setMode,
        selectedLineId,
        setSelectedLineId,
      }),
    [theme, mode, selectedLineId]
  );

  const bubbleActions: MessageBubbleActions = useMemo(
    () => ({
      setReplyingToMessage: (m) => setReplyingToMessage(m),
      setForwardModalMsg: noop,
      setPinModalMsg: noop,
      setSenderMenu: noop,
      setLightboxMedia: noop,
      handleToggleFavorite: noop,
      toggleMsgSelection: noop,
      handleVotePoll: noop,
    }),
    []
  );

  const chatColumn = (
    <div className={`flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--bg-main)] ${showMobileChat ? 'flex' : 'hidden md:flex'}`}>
      <ConversationHeader
        activeConversation={activeConversation}
        contactMenuOpen={contactMenuOpen}
        setContactMenuOpen={setContactMenuOpen}
        isContactSaved={true}
        handleQuickSaveContact={noop}
        handleToggleFavorite={noop}
        selectedInstanceName={activeConversation.line_id === 'line-01' ? 'Master' : 'Sales-1'}
        msgSelectionMode={msgSelectionMode}
        setMsgSelectionMode={setMsgSelectionMode}
        setSelectedMsgIds={setSelectedMsgIds}
        infoPanelOpen={infoPanelOpen}
        setInfoPanelOpen={setInfoPanelOpen}
        setShowMobileChat={setShowMobileChat}
        setTagMenuOpen={setTagMenuOpen}
        onOpenContactCard={() => setContactCardOpen(true)}
      />
      <MessageList
        messagesContainerRef={messagesContainerRef}
        handleMessagesScroll={noop}
        messagesEndRef={messagesEndRef}
        activeConversation={activeConversation}
        lockGate={false}
        contentAccess="full"
        reqSentType=""
        submitPermissionRequest={noop}
        setPinError={noopDispatch}
        setPinInput={noopDispatch}
        setPinModalMode={noopDispatch}
        setPinModalOpen={noopDispatch}
        setRequestAccessSent={noopDispatch}
        setRequestAccessSending={noopDispatch}
        setRequestAccessError={noopDispatch}
        setRequestAccessReason={noopDispatch}
        setRequestAccessType={noopDispatch}
        setRequestAccessModalOpen={noopDispatch}
        loadingMessages={false}
        messages={messages}
        favoriteMsgIds={new Set<string>()}
        msgSelectionMode={msgSelectionMode}
        selectedMsgIds={selectedMsgIds}
        bubbleActions={bubbleActions}
        selectedInstanceName={activeConversation.line_id === 'line-01' ? 'Master' : 'Sales-1'}
      />
      <Composer
        msgSelectionMode={msgSelectionMode}
        selectedMsgIds={selectedMsgIds}
        selectedMessages={[]}
        can={() => true}
        handleBulkShare={noop}
        handleBulkDelete={noop}
        setForwardBulkTargetOpen={noopDispatch}
        setMsgSelectionMode={setMsgSelectionMode}
        setSelectedMsgIds={setSelectedMsgIds}
        activeConversation={activeConversation}
        contentAccess="full"
        ownsConversationLine={true}
        reqSentType=""
        submitPermissionRequest={noop}
        isManager={true}
        user={FIXTURE_USER}
        currentInbox={{ id: 'all' }}
        sendLineStatus={new Map()}
        effectiveSendInstance={activeConversation.line_id === 'line-01' ? 'Master' : 'Sales-1'}
        lineIdMap={{}}
        grantRequestState={grantRequestState}
        setGrantRequestState={setGrantRequestState}
        replyingToMessage={replyingToMessage}
        setReplyingToMessage={setReplyingToMessage}
        isRecordingVoice={false}
        handleCancelVoiceRecording={noop}
        handleStopAndSendVoiceRecording={noopAsync}
        isSendingMedia={false}
        handleSendMessage={(e) => e?.preventDefault()}
        fileInputRef={fileInputRef}
        handleMultiFileInputChange={noopAsync}
        cannedOpen={cannedOpen}
        setCannedOpen={setCannedOpen}
        cannedSearch={cannedSearch}
        setCannedSearch={setCannedSearch}
        cannedList={[]}
        handleInsertCanned={noopAsync}
        expandCannedBody={(b) => b}
        showEmojiPicker={showEmojiPicker}
        setShowEmojiPicker={setShowEmojiPicker}
        handleInsertEmoji={noop}
        sendLineMenuOpen={sendLineMenuOpen}
        setSendLineMenuOpen={setSendLineMenuOpen}
        allowedSendInstances={[{ name: 'Master' }, { name: 'Sales-1' }]}
        handleChooseSendLine={noop}
        getLineDisplayTitle={fixtureLineDisplayTitle}
        composerRef={composerRef}
        handleComposerTextChange={(v) => setHasText(v.trim().length > 0)}
        handleComposerKeyDown={noop}
        isSending={false}
        isBreakerTripped={false}
        hasText={hasText}
        handleStartVoiceRecording={noopAsync}
        isQuietHoursActive={isQuietHoursNow()}
      />
      <ContactCard
        open={contactCardOpen}
        onClose={() => setContactCardOpen(false)}
        jid={activeConversation.chat_jid}
        phoneOrJid={activeConversation.phone_or_jid}
        fallbackName={activeConversation.title}
        avatarUrl={activeConversation.avatar_url}
        isGroup={!!activeConversation.is_group}
      />
    </div>
  );

  const listColumn = (
    <ConversationList
      mobileChatOpen={showMobileChat}
      searchQuery={searchQuery}
      onSearchQueryChange={setSearchQuery}
      filterTab={filterTab}
      onFilterTabChange={setFilterTab}
      counts={counts}
      loadingChats={false}
      hasAnyConversations={true}
      isStaffWithoutInboxes={false}
      conversations={FIXTURE_CONVERSATIONS}
      visibleCount={visibleCount}
      onLoadMore={() => setVisibleCount((c) => c + 50)}
      activeConvId={activeConvId}
      onSelect={(id) => { setActiveConvId(id); setShowMobileChat(true); }}
      getLineDisplayTitle={fixtureLineDisplayTitle}
      multiLine={true}
      getLineBadgeColor={(conv) => lineKindBadgeColor(FIXTURE_LINES.find((l) => l.id === conv.line_id)?.kind)}
      selectMode={fxSelectMode}
      selectedIds={fxSelected}
      onToggleSelect={(id) =>
        setFxSelected((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        })
      }
      onLongPressRow={(id) => {
        setFxSelectMode(true);
        setFxSelected(new Set([id]));
      }}
      onEnterSelectMode={() => setFxSelectMode(true)}
      selectionBar={(
        <BulkActionBar
          count={fxSelected.size}
          busy={false}
          isManager={true}
          isSuperAdmin={true}
          allPinned={false}
          allArchived={false}
          statusOptions={[
            { key: 'open', label: 'مفتوحة' },
            { key: 'in_progress', label: 'قيد المعالجة' },
            { key: 'pending', label: 'بانتظار الموافقة' },
          ]}
          staffOptions={[{ id: 'staff-1', name: 'موظف تجريبي' }]}
          tags={FIXTURE_DB_TAGS.map((t) => ({
            id: t.id,
            name: t.name,
            color: t.hex_color,
            scope: 'both' as const,
            category_key: null,
          }))}
          tagCategories={[{ key: 'general', name_ar: 'عام' }]}
          onExit={() => {
            setFxSelectMode(false);
            setFxSelected(new Set());
          }}
          onSelectAllVisible={() => setFxSelected(new Set(FIXTURE_CONVERSATIONS.map((c) => c.id)))}
          onClear={() => setFxSelected(new Set())}
          onPinToggle={() => undefined}
          onArchiveToggle={() => undefined}
          onMute={() => undefined}
          onUnmute={() => undefined}
          onMarkRead={() => undefined}
          onMarkUnread={() => undefined}
          onAssign={() => undefined}
          onStatus={() => undefined}
          onTags={() => undefined}
          onTask={() => undefined}
          onLock={() => undefined}
          onTrash={() => undefined}
        />
      )}
    />
  );

  /* PWA-1 — مشهد صندوق الجوال: مكوّنات الجوال الإنتاجية فوق بيانات
     الحزام الثابتة (قائمة ← محادثة ← ورقة التفاصيل/المهام ← بطاقة
     جهة الاتصال) للتحقق بالنقر عند عرض الهاتف. */
  if (scene === 'mobile-inbox') {
    return (
      <AppContext.Provider value={contextValue}>
        <div data-preview-scene={scene} data-preview-ready="true">
          <MobilePreviewScene />
          <Toaster />
        </div>
      </AppContext.Provider>
    );
  }

  /* مطابقة الجوال W-02 — نافذة المحادثة الرئيسية مفتوحة مباشرة
     على مرآة محادثة التصميم «test5» لقياس البوابة البصرية. */
  if (scene === 'mobile-conversation') {
    return (
      <AppContext.Provider value={contextValue}>
        <div data-preview-scene={scene} data-preview-ready="true">
          <MobilePreviewScene
            initialActiveId={FIXTURE_ACTIVE_GROUP_ID}
            fixtureConversations={[MATCH_CONVERSATION]}
            fixtureGroupMessages={MATCH_MESSAGES}
          />
          <Toaster />
        </div>
      </AppContext.Provider>
    );
  }

  /* PWA-2 — مشهد نوافذ العمليات اليومية على الجوال (إشعارات/مهام/
     جهات/مفضلة/ردود جاهزة/ملفي) فوق مُعترض fetch ثابت المسارات. */
  if (scene === 'mobile-stage2') {
    return (
      <AppContext.Provider value={contextValue}>
        <div data-preview-scene={scene} data-preview-ready="true">
          <MobileStage2Scene />
        </div>
      </AppContext.Provider>
    );
  }

  /* PWA-3 — مشهد نوافذ الأعمال والإدارة على الجوال فوق مُعترض
     fetch ثابت المسارات. */
  if (scene === 'mobile-stage3') {
    return (
      <AppContext.Provider value={contextValue}>
        <div data-preview-scene={scene} data-preview-ready="true">
          <MobileStage3Scene />
        </div>
      </AppContext.Provider>
    );
  }

  /* VO-2 — مشهد قسم الاجتماعات: مكوّنات الإنتاج (القسم + الغرفة)
     فوق بيانات الحزام، داخل OverlayProvider لأن القسم يستخدم ask(). */
  if (scene === 'meetings') {
    return (
      <OverlayProvider>
        <div data-preview-scene={scene} data-preview-ready="true">
          <MeetingsPreviewScene />
        </div>
      </OverlayProvider>
    );
  }

  /* WP3 — مشهد مجموعة المكوّنات الموحّدة: نفس محتوى قسم WP3 في
     صفحة design-kit لكن داخل الحزام (بلا AppShell/مصادقة) حتى
     تُلقَط المكوّنات الجديدة في الثيمات الأربع. */
  if (scene === 'ui-kit') {
    return (
      <AppContext.Provider value={contextValue}>
        <div
          data-preview-scene={scene}
          data-preview-ready={ready ? 'true' : 'false'}
          style={width ? { width: '100%', maxWidth: `${width}px`, marginInline: 'auto' } : undefined}
        >
          <div dir="rtl" className="min-h-screen bg-[var(--bg-main)] p-6 text-right">
            <div className="mx-auto max-w-3xl space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-5">
              <h2 className="font-semibold text-[var(--text-main)]">المكوّنات الموحّدة (WP3)</h2>
              <div className="flex flex-wrap items-center gap-2">
                <UiButton variant="primary">
                  <UiPlus size={16} aria-hidden="true" />
                  محادثة جديدة
                </UiButton>
                <UiButton variant="secondary">إسناد</UiButton>
                <UiButton variant="danger">
                  <UiTrash2 size={16} aria-hidden="true" />
                  حذف
                </UiButton>
                <UiButton variant="ghost">إلغاء</UiButton>
                <UiIconButton aria-label="التنبيهات" icon={<UiBell size={18} aria-hidden="true" />} />
                <UiFavoriteStar active={kitFav} onToggle={() => setKitFav((v) => !v)} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <UiFilterChip selected={kitChip === 'all'} count={12} onClick={() => setKitChip('all')}>الكل</UiFilterChip>
                <UiFilterChip selected={kitChip === 'mine'} count={4} onClick={() => setKitChip('mine')}>محادثاتي</UiFilterChip>
                <UiBadge tone="brand">قيد المعالجة</UiBadge>
                <UiBadge tone="ok">محلولة</UiBadge>
                <UiBadge tone="warn">متأخرة</UiBadge>
                <UiBadge tone="bad">محظورة</UiBadge>
                <UiBadge tone="neutral">جديدة</UiBadge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <UiTagChip name={FIXTURE_DB_TAGS[0].name} color={FIXTURE_DB_TAGS[0].hex_color} onRemove={() => undefined} />
                <UiTagChip name={FIXTURE_DB_TAGS[2].name} color={FIXTURE_DB_TAGS[2].hex_color} />
                <UiPinLockBadge pinned withLabel />
                <UiPinLockBadge locked withLabel />
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <UiAvatar name="ليلى الغامدي" />
                <UiAvatar name="أبو فهد العنزي" ring />
                <UiAvatar name="م. أيمن مريعي" size={56} />
              </div>
              <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
                <UiListRow
                  start={<UiAvatar name="ليلى الغامدي" size={40} />}
                  title="ليلى الغامدي"
                  description="شكراً لكم، تم تأكيد الحجز بنجاح"
                  meta="10:24"
                  end={<UiPinLockBadge pinned />}
                  onClick={() => undefined}
                />
                <UiListRow
                  start={<UiAvatar name="أبو فهد العنزي" size={40} />}
                  title="أبو فهد العنزي"
                  description="هل يمكن تغيير موعد الرحلة؟"
                  meta="09:58"
                  selected
                  onClick={() => undefined}
                />
              </div>
            </div>
          </div>
        </div>
      </AppContext.Provider>
    );
  }

  return (
    <AppContext.Provider value={contextValue}>
      {/* WP1 — إثبات آلية رمز الكثافة داخل الحزام فقط: صفوف القائمة
          (أزرار أبناء .divide-y مباشرة، وهي ConversationList وحدها
          في المشاهد) تأخذ ارتفاعها من var(--row-h) في globals.css،
          فيقرأ القياس 64 مريحة / 56 مدمجة عند تبديل data-density.
          هذا ليس توصيلاً للإنتاج: مكوّن ConversationRow الحقيقي ما
          زال بارتفاع طبيعي (~82px) وعلى WP4 إعادة بنائه على h-row
          (مع إعادة ترتيب محتواه ليتسع في 64/56) ثم حذف هذا النمط. */}
      <style>{`[data-preview-scene] .divide-y > button { height: var(--row-h); overflow: hidden; }`}</style>
      <div
        data-preview-scene={scene}
        data-preview-ready={ready ? 'true' : 'false'}
        style={width ? { width: '100%', maxWidth: `${width}px`, marginInline: 'auto' } : undefined}
      >
        <AppShell>
          {/* جذر صندوق الوارد بنفس فئات NativeChatInbox */}
          <div className="flex flex-col h-full min-h-0 rounded-3xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-2xl relative transition-colors duration-200">
            {/* مساحة العمل الرئيسية — نفس بنية NativeChatInbox بعد WP2:
                عمود قائمة يعلوه الصف المدمج، ثم عمود المحادثة */}
            <div className="flex flex-1 min-h-0 overflow-hidden relative">
              {scene !== 'conversation-only' && (
                <div
                  className={`w-full md:w-list flex flex-col shrink-0 ${
                    showMobileChat ? 'hidden md:flex' : 'flex'
                  }`}
                >
                  {/* الصف العلوي المدمج — بديل ثابت بنفس فئات الإنتاج (WP2) */}
                  <div
                    data-inbox-top-row
                    className="h-[44px] shrink-0 flex items-center gap-1.5 px-2 bg-[var(--card-bg)] border-b border-l border-[var(--border-subtle)]"
                  >
                    <select
                      className="min-w-0 flex-1 bg-[var(--card-elevated)] text-xs text-[var(--text-main)] border border-[var(--border-subtle)] rounded-xl px-2.5 h-9 outline-none font-bold"
                      defaultValue="all"
                    >
                      <option value="all">كل الصناديق (عرض مجمّع للإشراف)</option>
                    </select>
                    <button
                      type="button"
                      className="relative w-9 h-9 shrink-0 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] flex items-center justify-center"
                      title="تصفية حسب الخط"
                      aria-label="تصفية حسب الخط"
                    >
                      <PhoneCall className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="relative w-9 h-9 shrink-0 rounded-xl border bg-[var(--card-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] flex items-center justify-center"
                      title="فلترة المحادثات حسب الوسم"
                      aria-label="فلترة حسب الوسم"
                    >
                      <Tags className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled
                      className="h-9 shrink-0 px-3 rounded-xl bg-[var(--primary)] text-white text-xs font-bold flex items-center gap-1.5 opacity-60 cursor-not-allowed"
                      title="تُفعَّل مع حزمة المحادثة الجديدة (WP9)"
                    >
                      <Plus className="w-4 h-4" />
                      <span>جديدة</span>
                    </button>
                  </div>
                  {listColumn}
                </div>
              )}
              {scene !== 'list-only' && chatColumn}
              {scene !== 'list-only' && (
                <ConversationInfoPanel
                  open={infoPanelOpen}
                  onClose={() => setInfoPanelOpen(false)}
                  conv={activeConversation}
                  dbTags={FIXTURE_DB_TAGS}
                  isFavoriteChat={false}
                  isContactSaved={true}
                  pinnedCount={1}
                  getLineDisplayTitle={fixtureLineDisplayTitle}
                  currentUserName={FIXTURE_USER.full_name}
                  tasksSection={
                    // FIX-INBOX-2: مرآة توصيل الإنتاج — البطاقة بمعرّف
                    // القاعدة db_id فقط، وتظهر في وضع «مهام المحادثة»
                    activeConversation.db_id ? (
                      <div>
                        <UpcomingTasksCard conversationId={activeConversation.db_id} canCreate />
                      </div>
                    ) : null
                  }
                />
              )}
            </div>
          </div>
        </AppShell>
      </div>
      {/* WP9: لقطة نافذة المحادثة الجديدة (حزام فقط — تُفتح بـ?newchat=1).
          الغلاف fixed لأن نافذة Modal المحتواة تتموضع absolute داخل أقرب
          سلف متموضع — في الإنتاج هو جذر الصندوق (relative)، وهنا الغلاف. */}
      {fxNewChatOpen && (
        <div className="fixed inset-0 z-[90]">
          <NewChatDialog
            open={fxNewChatOpen}
            onClose={() => setFxNewChatOpen(false)}
            lines={[
              { name: 'Master', title: 'الرئيسي', allowed: true },
              { name: 'Sells_2', title: 'المبيعات 2', allowed: true },
              { name: 'Sells_1', title: 'المبيعات 1', allowed: false, reason: 'الخط غير متصل حالياً' },
            ]}
            defaultLine="Master"
            isQuietHoursActive={false}
            breakerTripped={false}
            onStart={async () => undefined}
          />
        </div>
      )}
    </AppContext.Provider>
  );
}
