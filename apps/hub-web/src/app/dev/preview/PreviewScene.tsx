'use client';

/**
 * مشاهد حزام المعاينة WP0 (خطة التنفيذ v2، القسم 3-أ).
 *
 * يركّب مكوّنات الإنتاج الحقيقية نفسها — AppShell (Sidebar/Header/
 * MobileNav) + ConversationList + ConversationHeader + MessageList +
 * Composer + ConversationInfoPanel — على البيانات الثابتة في fixtures/,
 * عبر سياق AppContext الحقيقي بقيم ثابتة (بلا Supabase).
 *
 * ما ليس مكوّناً مستخرجاً في الإنتاج بعد: الشريط العلوي داخل
 * NativeChatInbox (اختيار الصندوق/الخطوط/الوسوم) — يُرسم هنا كبديل
 * ثابت بنفس الفئات والبنية حتى تُقاس أبعاده في الخط المرجعي، وهو
 * موثّق كذلك في تقرير WP0. NativeChatInbox نفسه منسّق بيانات حية
 * (Supabase/Evolution) فلا يُرسم مباشرة؛ مكوّناته المستخرجة هي السطح.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AppContext, type AppTheme, type AppMode } from '../../../context/AppContext';
import { THEME_KEYS } from '../../../lib/themes';
import { AppShell } from '../../../components/layout/AppShell';
import { ConversationList } from '../../../components/inbox/ConversationList';
import { ConversationHeader } from '../../../components/inbox/ConversationHeader';
import { MessageList } from '../../../components/inbox/MessageList';
import { Composer } from '../../../components/inbox/Composer';
import { ConversationInfoPanel } from '../../../components/inbox/ConversationInfoPanel';
import type { ComposerInputHandle } from '../../../components/inbox/ComposerInput';
import type { MessageBubbleActions } from '../../../components/inbox/MessageBubble';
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
import { buildFixtureContextValue, FIXTURE_USER } from './fixtures/context';

import type { PreviewSceneName } from './scenes';
export type { PreviewSceneName } from './scenes';

const noop = () => {};
const noopAsync = async () => {};
const noopDispatch = (() => {}) as React.Dispatch<React.SetStateAction<any>>;

const FIXTURE_DB_TAGS = [
  { id: 'tag-1', name: 'حجوزات', hex_color: '#8b5cf6' },
  { id: 'tag-2', name: 'VIP', hex_color: '#f59e0b' },
  { id: 'tag-3', name: 'عمليات', hex_color: '#0ea5e9' },
];

function applyRootAppearance(theme: AppTheme, mode: AppMode, density: 'comfortable' | 'compact') {
  try {
    localStorage.setItem('tripyou_theme', theme);
    localStorage.setItem('tripyou_mode', mode);
  } catch { /* ignore */ }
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
}: {
  scene: PreviewSceneName;
  theme: AppTheme;
  mode: AppMode;
  density: 'comfortable' | 'compact';
  width?: number;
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
  const [showMobileChat, setShowMobileChat] = useState(true);
  const [infoPanelOpen, setInfoPanelOpen] = useState(scene === 'shell-inbox');
  const [contactMenuOpen, setContactMenuOpen] = useState(false);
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
      />
      <MessageList
        messagesContainerRef={messagesContainerRef}
        handleMessagesScroll={noop}
        messagesEndRef={messagesEndRef}
        activeConversation={activeConversation}
        lockedChatsPinMap={{}}
        unlockedSessionChats={{}}
        isSuperAdmin={true}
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
    />
  );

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
          <div className="flex flex-col inbox-root-h rounded-3xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-2xl relative transition-colors duration-200">
            {/* الشريط العلوي — بديل ثابت عن منطقة NativeChatInbox غير المستخرجة (نفس الفئات) */}
            <div className="bg-[var(--card-bg)] border-b border-[var(--border-subtle)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-[var(--text-muted)]">الصندوق:</span>
                  <select
                    className="bg-[var(--card-elevated)] text-xs text-[var(--text-main)] border border-[var(--border-subtle)] rounded-xl px-3 py-1.5 outline-none font-bold"
                    defaultValue="all"
                  >
                    <option value="all">كل الصناديق (عرض مجمّع للإشراف)</option>
                  </select>
                </div>
                <span className="text-slate-600 hidden sm:inline">|</span>
                <div className="flex items-center gap-1 bg-[var(--card-elevated)] p-1 rounded-xl border border-[var(--border-subtle)] text-xs max-w-full overflow-x-auto scrollbar-none">
                  <button type="button" className="px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 bg-[var(--primary)] text-white shadow">
                    جميع الخطوط ({FIXTURE_CONVERSATIONS.length})
                  </button>
                  <button type="button" className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-[var(--text-muted)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <bdi dir="ltr">الرئيسي</bdi>
                    <span className="text-[10px] opacity-70 font-mono">(5)</span>
                  </button>
                  <button type="button" className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 text-[var(--text-muted)]">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <bdi dir="ltr">المبيعات 1</bdi>
                    <span className="text-[10px] opacity-70 font-mono">(4)</span>
                  </button>
                </div>
                <span className="hidden lg:flex items-center gap-1 text-[10px] text-[var(--text-muted)] bg-[var(--card-elevated)] border border-[var(--border-subtle)] px-2 py-0.5 rounded-full">
                  <ShieldAlert className="w-3 h-3 text-purple-400" />
                  <span>حارس المخاطر: تسخين آمن (50 رسالة/يوم)</span>
                </span>
              </div>
            </div>

            {/* مساحة العمل الرئيسية — نفس بنية NativeChatInbox */}
            <div className="flex flex-1 min-h-0 overflow-hidden relative">
              {scene !== 'conversation-only' && listColumn}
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
                />
              )}
            </div>
          </div>
        </AppShell>
      </div>
    </AppContext.Provider>
  );
}
