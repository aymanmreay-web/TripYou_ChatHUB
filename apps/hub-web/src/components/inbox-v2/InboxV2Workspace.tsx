/**
 * @task حاوية واجهة المحادثات الجديدة: سطح مكتب ثلاثي الأعمدة وموبايل مخصص
 * بتنقل سفلي حقيقي لمسارات المنصة القائمة (جهات/مهام/ملفي) وكتم صوت ومبدّل عرض.
 */
'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CheckSquare, Menu, MessageSquare, Monitor, Smartphone, Users, Volume2, VolumeX } from 'lucide-react';
import { useInboxV2Data } from './useInboxV2Data';
import { V2ConversationList } from './V2ConversationList';
import { V2ChatPane } from './V2ChatPane';
import { V2DetailsPane } from './V2DetailsPane';
import type { V2MobileNav } from './types';
import { isSoundMuted, toggleSoundMuted } from '../../design-system/services/soundService';

const MOBILE_NAV: Array<{ key: V2MobileNav; label: string; icon: typeof MessageSquare; href?: string }> = [
  { key: 'chats', label: 'المحادثات', icon: MessageSquare },
  { key: 'contacts', label: 'جهات الاتصال', icon: Users, href: '/module/contacts' },
  { key: 'tasks', label: 'المهام', icon: CheckSquare, href: '/module/tasks' },
  { key: 'more', label: 'المزيد', icon: Menu, href: '/profile' },
];

export function InboxV2Workspace() {
  const router = useRouter();
  const data = useInboxV2Data();
  const [showDetails, setShowDetails] = useState(false);
  const [listHidden, setListHidden] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [mobileView, setMobileView] = useState<'list' | 'chat' | 'details'>('list');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [muted, setMuted] = useState(() => isSoundMuted());

  const selectConv = (id: string) => { data.selectConv(id); setMobileView('chat'); };
  const openDetails = () => {
    setShowDetails(true);
    if (!pinnedOpen) setListHidden(true);
    setMobileView('details');
  };
  const closeDetails = () => { setShowDetails(false); setListHidden(false); setMobileView('chat'); };

  const listProps = {
    conversations: data.conversations, channelConvs: data.channelConvs, lines: data.lines,
    selectedId: data.selectedId, loading: data.loadingList, error: data.listError,
    onSelect: selectConv, onRowAction: data.rowAction, onRetry: data.reloadList,
    pinnedOpen, onTogglePinned: () => setPinnedOpen((v) => !v),
  };
  const chatProps = {
    conv: data.activeConv, messages: data.messages, lines: data.lines, loading: data.loadingChat,
    onSend: data.sendMessage, onSendMedia: data.sendMediaFile, onSendSticker: data.sendStickerBlob,
    onReact: data.react, onDeleteForMe: data.deleteForMe, onDeleteForEveryone: data.deleteForEveryone,
    onOpenDetails: openDetails,
  };
  const detailsProps = {
    conv: data.activeConv, messages: data.messages,
    onRowAction: data.rowAction, onReload: data.reloadList,
  };

  const renderMobile = (inFrame: boolean) => (
    <div
      className={inFrame
        ? 'mx-auto flex h-full w-full max-w-[400px] flex-col overflow-hidden rounded-[28px] border-4 p-2 shadow-2xl'
        : 'flex h-full flex-col'}
      style={{ borderColor: inFrame ? 'var(--ds-border)' : 'transparent', background: 'var(--ds-bg)' }}>
      <div className="min-h-0 flex-1">
        {mobileView === 'list' && <V2ConversationList {...listProps} onHideList={() => {}} isMobile />}
        {mobileView === 'chat' && (
          <V2ChatPane {...chatProps} onBack={() => setMobileView('list')} onCloseChat={() => setMobileView('list')} />
        )}
        {mobileView === 'details' && <V2DetailsPane {...detailsProps} onClose={() => setMobileView('chat')} />}
      </div>
      {mobileView === 'list' && (
        <nav aria-label="التنقل السفلي" className="mt-2 grid grid-cols-4 gap-1 rounded-2xl border p-1.5"
          style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          {MOBILE_NAV.map((item) => {
            const Icon = item.icon;
            const active = item.key === 'chats';
            return (
              <button key={item.key} type="button"
                onClick={() => { if (item.href) router.push(item.href); }}
                className="relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-bold transition-opacity duration-200 hover:opacity-80"
                style={{
                  color: active ? 'var(--ds-accent)' : 'var(--ds-text-muted)',
                  background: active ? 'var(--ds-accent-soft)' : 'transparent',
                }}>
                <Icon className="h-5 w-5" strokeWidth={1.75} />
                <span>{item.label}</span>
                {item.key === 'chats' && data.counts.unread > 0 && (
                  <span className="absolute left-2 top-1 grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold tabular-nums"
                    style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
                    <bdi dir="ltr">{data.counts.unread}</bdi>
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      )}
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
