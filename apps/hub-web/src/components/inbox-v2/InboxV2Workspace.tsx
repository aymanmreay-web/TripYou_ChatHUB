/**
 * @task حاوية واجهة المحادثات الجديدة: سطح مكتب ثلاثي الأعمدة وموبايل مخصص
 * مربوط بهيكل المنصة: شريط تبويبات الجوال في AppShell هو التنقل السفلي
 * الوحيد (يختفي داخل المحادثة وشارة غير المقروء من هنا)، وكتم صوت ومبدّل عرض.
 */
'use client';

import React, { useEffect, useState } from 'react';
import { Monitor, Smartphone, Volume2, VolumeX } from 'lucide-react';
import { useInboxV2Data } from './useInboxV2Data';
import { V2ConversationList } from './V2ConversationList';
import { V2ChatPane } from './V2ChatPane';
import { V2DetailsPane } from './V2DetailsPane';
import { isSoundMuted, toggleSoundMuted } from '../../design-system/services/soundService';
import { useApp } from '../../context/AppContext';
import { useMobileShell } from '../mobile/MobileShellContext';


export function InboxV2Workspace() {
  const { user } = useApp();
  const shell = useMobileShell();
  const data = useInboxV2Data();
  const [showDetails, setShowDetails] = useState(false);
  const [listHidden, setListHidden] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [mobileView, setMobileView] = useState<'list' | 'chat' | 'details'>('list');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [muted, setMuted] = useState(() => isSoundMuted());

  // جسر هيكل الجوال: داخل محادثة/تفاصيل يختفي شريط تبويبات المنصة
  // ويحل المؤلف محله، وشارة غير المقروء من مجموع القائمة الحقيقي.
  const { setInConversation, setChatsUnreadTotal } = shell;
  const unreadTotal = data.conversations.reduce((sum, c) => sum + (c.isArchived ? 0 : c.unreadCount), 0);
  useEffect(() => {
    setInConversation(mobileView !== 'list');
    return () => setInConversation(false);
  }, [mobileView, setInConversation]);
  useEffect(() => { setChatsUnreadTotal(unreadTotal); }, [unreadTotal, setChatsUnreadTotal]);

  const selectConv = (id: string) => {
    data.selectConv(id); setMobileView('chat');
    if (!pinnedOpen) setTimeout(() => setListHidden(true), 2000);
  };
  const startedChat = async (chatJid: string) => {
    await data.reloadList();
    const target = [...data.conversations, ...data.channelConvs].find((c) => c.chatJid === chatJid);
    if (target) selectConv(target.id);
  };
  const openDetails = () => {
    setShowDetails(true);
    if (!pinnedOpen) setListHidden(true);
    setMobileView('details');
  };
  const closeDetails = () => { setShowDetails(false); setListHidden(false); setMobileView('chat'); };
  const openDetailsFor = (conv: { id: string }) => { selectConv(conv.id); openDetails(); };

  const listProps = {
    conversations: data.conversations, channelConvs: data.channelConvs, lines: data.lines,
    selectedId: data.selectedId, loading: data.loadingList, error: data.listError,
    onSelect: selectConv, onRowAction: data.rowAction, onRetry: data.reloadList,
    pinnedOpen, onTogglePinned: () => setPinnedOpen((v) => !v),
    currentUserId: user?.id,
    canTrash: user?.role === 'super_admin' || Boolean(user?.permissions?.includes('inbox.delete')),
    onOpenDetails: openDetailsFor, onStartedChat: startedChat,
  };
  const chatProps = {
    conv: data.activeConv, messages: data.messages, lines: data.lines, loading: data.loadingChat,
    conversations: data.conversations, typingLabel: data.typing?.label || null,
    onUnlocked: () => { void data.reloadList(); },
    onSend: data.sendMessage, onSendMedia: data.sendMediaFile, onSendSticker: data.sendStickerBlob,
    onReact: data.react, onDeleteForMe: data.deleteForMe, onDeleteForEveryone: data.deleteForEveryone,
    onOpenDetails: openDetails,
  };
  const detailsProps = {
    conv: data.activeConv, messages: data.messages,
    onRowAction: data.rowAction, onReload: data.reloadList,
    onSendText: async (text: string) => {
      const line = data.activeConv?.lineId || data.lines[0]?.instanceName || '';
      return line ? data.sendMessage(text, line) : false;
    },
  };

  const renderMobile = (inFrame: boolean) => (
    <div
      className={inFrame
        ? 'mx-auto flex h-full w-full max-w-[400px] flex-col overflow-hidden rounded-[28px] border-4 p-2 shadow-2xl'
        : 'flex h-full flex-col'}
      style={{ borderColor: inFrame ? 'var(--ds-border)' : 'transparent', background: 'var(--ds-bg)' }}>
      <div className={mobileView === 'list' && !inFrame ? 'min-h-0 flex-1 pb-[calc(52px+env(safe-area-inset-bottom))]' : 'min-h-0 flex-1'}>
        {mobileView === 'list' && <V2ConversationList {...listProps} onHideList={() => {}} isMobile />}
        {mobileView === 'chat' && (
          <V2ChatPane {...chatProps} onBack={() => setMobileView('list')} onCloseChat={() => setMobileView('list')} />
        )}
        {mobileView === 'details' && <V2DetailsPane {...detailsProps} onClose={() => setMobileView('chat')} />}
      </div>
    </div>
  );

  return (
    <div dir="rtl" className="flex h-[calc(100dvh-16px)] w-full flex-col gap-2 overflow-hidden p-3"
      style={{ background: 'var(--ds-bg)', color: 'var(--ds-text)', fontFamily: 'var(--ds-font-ui)', fontSize: 'var(--ds-font-size)' }}>
      <div className="hidden items-center justify-between gap-2 lg:flex">
        <div className="inline-flex rounded-xl border p-1" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          {([['desktop', 'سطح المكتب', Monitor], ['mobile', 'الموبايل', Smartphone]] as const).map(([mode, label, Icon]) => (
            <button key={mode} type="button" onClick={() => setPreviewMode(mode)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold"
              style={{
                background: previewMode === mode ? 'var(--ds-accent)' : 'transparent',
                color: previewMode === mode ? 'var(--ds-on-accent)' : 'var(--ds-text-muted)',
              }}>
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} /> {label}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setMuted(toggleSoundMuted())}
          aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold"
          style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: muted ? 'var(--ds-danger)' : 'var(--ds-text)' }}>
          {muted ? <VolumeX className="h-4 w-4" strokeWidth={1.75} /> : <Volume2 className="h-4 w-4" strokeWidth={1.75} />}
          <span>{muted ? 'الصوت مكتوم' : 'الصوت مفعل'}</span>
        </button>
      </div>

      {previewMode === 'desktop' ? (
        <div className="hidden min-h-0 flex-1 gap-3 lg:grid"
          style={{ gridTemplateColumns: `${listHidden ? '0px' : 'minmax(320px, 390px)'} minmax(0, 1fr) ${showDetails && data.activeConv ? '340px' : '0px'}` }}>
          <div className={listHidden ? 'hidden' : 'min-h-0'}>
            <V2ConversationList {...listProps} onHideList={() => setListHidden(true)} />
          </div>
          <div className="relative flex min-h-0 flex-col">
            {listHidden && (
              <button type="button" onClick={() => setListHidden(false)}
                className="mb-2 min-h-[36px] self-start rounded-xl border px-3 py-1.5 text-xs font-bold"
                style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>إظهار القائمة</button>
            )}
            <div className="min-h-0 flex-1">
              <V2ChatPane {...chatProps} onCloseChat={() => data.setSelectedId(null)} />
            </div>
          </div>
          {showDetails && data.activeConv && (
            <div className="min-h-0"><V2DetailsPane {...detailsProps} onClose={closeDetails} /></div>
          )}
        </div>
      ) : (
        <div className="hidden min-h-0 flex-1 lg:block">{renderMobile(true)}</div>
      )}
      <div className="min-h-0 flex-1 lg:hidden">{renderMobile(false)}</div>
    </div>
  );
}
