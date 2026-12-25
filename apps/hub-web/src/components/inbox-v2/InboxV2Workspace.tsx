/**
 * @task حاوية واجهة المحادثات مطابقة لمحاكاة الجولة 15: سطح مكتب ثلاثي
 * الأعمدة (قائمة 412px وتفاصيل 340px وحشوة وفجوات 12px وأعمدة بيضاء
 * بزوايا 16px وظل خفيف) وجوال مخصص بتنقل سفلي من هيكل المنصة وحده.
 * لا شريط معاينة سطح/موبايل داخل التطبيق، وكتم الصوت أيقونة في رأس
 * القائمة، وعدادات الفلاتر وشارة التنقل من مصدر حساب واحد هنا.
 */
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useInboxV2Data } from './useInboxV2Data';
import { V2ConversationList } from './V2ConversationList';
import { V2ChatPane } from './V2ChatPane';
import { V2DetailsPane } from './V2DetailsPane';
import type { V2FilterTab } from './types';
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
  const [muted, setMuted] = useState(() => isSoundMuted());

  // مصدر العدادات الوحيد: نفس شروط فلاتر القائمة، و«غير مقروء» عدد
  // المحادثات غير المقروءة كما المحاكاة غير المؤرشفة وغير المكتومة، وهو نفسه شارة
  // التنقل السفلي، فلا يتناقض العدادان أبداً.
  const counts = useMemo<Record<V2FilterTab, number>>(() => {
    const live = data.conversations.filter((c) => !c.isArchived);
    return {
      all: live.length,
      unread: live.filter((c) => !c.isMuted && (c.unreadCount || 0) > 0).length,
      mine: live.filter((c) => c.assigneeId === user?.id).length,
      unassigned: live.filter((c) => !c.assigneeId).length,
      pinned: live.filter((c) => c.isPinned).length,
      archived: data.conversations.filter((c) => c.isArchived).length,
      channels: data.channelConvs.length,
    };
  }, [data.conversations, data.channelConvs, user?.id]);

  // جسر هيكل الجوال: داخل محادثة/تفاصيل يختفي شريط تبويبات المنصة
  // ويحل المؤلف محله، وشارة غير المقروء من مصدر العدادات أعلاه.
  const { setInConversation, setChatsUnreadTotal } = shell;
  useEffect(() => {
    setInConversation(mobileView !== 'list');
    return () => setInConversation(false);
  }, [mobileView, setInConversation]);
  useEffect(() => { setChatsUnreadTotal(counts.unread); }, [counts.unread, setChatsUnreadTotal]);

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
    counts, muted, onToggleMute: () => setMuted(toggleSoundMuted()),
    accountName: user?.full_name || '', accountAvatarUrl: user?.avatar_url,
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

  // عمود أبيض بزوايا 16px وظل خفيف؛ الحد نفسه على مكوّن العمود.
  const column = 'h-full min-h-0 rounded-[16px]';
  const columnStyle = { boxShadow: 'var(--ds-shadow-sm)' } as const;

  return (
    <div dir="rtl" className="flex h-full w-full flex-col overflow-hidden text-[15px] lg:p-[12px] lg:text-[14px]"
      style={{
        background: 'var(--ds-bg)', color: 'var(--ds-text)',
        fontFamily: 'var(--ds-font-ui)',
      }}>
      {/* سطح المكتب: قائمة 412px، محادثة مرنة، تفاصيل 340px، فجوات 12px */}
      <div className="hidden min-h-0 flex-1 gap-[12px] lg:grid"
        style={{
          gridTemplateColumns: `${listHidden ? '0px' : '412px'} minmax(0, 1fr) ${showDetails && data.activeConv ? '340px' : '0px'}`,
        }}>
        <div className={listHidden ? 'hidden' : column} style={columnStyle}>
          <V2ConversationList {...listProps} onHideList={() => setListHidden(true)} />
        </div>
        <div className={`relative ${column}`} style={columnStyle}>
          {listHidden && (
            <button type="button" onClick={() => setListHidden(false)}
              className="absolute right-[12px] top-[12px] z-10 inline-flex h-[40px] items-center gap-[6px] rounded-[10px] border px-[12px] text-[13px] font-bold"
              style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)', boxShadow: 'var(--ds-shadow-sm)' }}>
              <ChevronRight className="h-[18px] w-[18px]" strokeWidth={1.75} />
              <span>إظهار القائمة</span>
            </button>
          )}
          <V2ChatPane {...chatProps} onCloseChat={() => data.setSelectedId(null)} />
        </div>
        {showDetails && data.activeConv && (
          <div className={column} style={columnStyle}>
            <V2DetailsPane {...detailsProps} onClose={closeDetails} />
          </div>
        )}
      </div>

      {/* الجوال: قائمة أو محادثة أو تفاصيل بملء الشاشة، والتنقل السفلي
          (أزرار 56px وحشوة علوية 6px) من هيكل المنصة، فيُحجز ارتفاعه تحت القائمة فقط */}
      <div className="min-h-0 flex-1 lg:hidden">
        <div className={mobileView === 'list'
          ? 'h-full pb-[calc(62px+env(safe-area-inset-bottom))]' : 'h-full'}>
          {mobileView === 'list' && <V2ConversationList {...listProps} onHideList={() => {}} isMobile />}
          {mobileView === 'chat' && (
            <V2ChatPane {...chatProps} onBack={() => setMobileView('list')} onCloseChat={() => setMobileView('list')} />
          )}
          {mobileView === 'details' && <V2DetailsPane {...detailsProps} onClose={() => setMobileView('chat')} />}
        </div>
      </div>
    </div>
  );
}
