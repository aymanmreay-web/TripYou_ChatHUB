/**
 * @task حاوية واجهة المحادثات الجديدة (مبدّل سطح المكتب/الموبايل، كتم الصوت، 3 أعمدة، وتنقل سفلي)
 */
'use client';

import React, { useState } from 'react';
import { CheckSquare, Menu, MessageSquare, Monitor, Smartphone, Users, Volume2, VolumeX } from 'lucide-react';
import { useInboxV2Data } from './useInboxV2Data';
import { V2ConversationList } from './V2ConversationList';
import { V2ChatPane } from './V2ChatPane';
import { V2DetailsPane } from './V2DetailsPane';
import type { V2MobileNav } from './types';
import { isSoundMuted, toggleSoundMuted } from '../../design-system/services/soundService';

export function InboxV2Workspace() {
  const data = useInboxV2Data();
  const [showDetails, setShowDetails] = useState(false);
  const [listHidden, setListHidden] = useState(false);
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const [mobileView, setMobileView] = useState<'list' | 'chat' | 'details'>('list');
  const [mobileNav, setMobileNav] = useState<V2MobileNav>('chats');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [muted, setMuted] = useState(() => isSoundMuted());

  const selectConv = (jid: string) => {
    data.setSelectedJid(jid);
    setMobileView('chat');
  };

  const openDetails = () => {
    setShowDetails(true);
    if (!pinnedOpen) setListHidden(true);
    setMobileView('details');
  };

  const closeDetails = () => {
    setShowDetails(false);
    setListHidden(false);
    setMobileView('chat');
  };

  const renderMobile = (inFrame: boolean) => (
    <div className={inFrame ? 'mx-auto flex h-full w-full max-w-[400px] flex-col overflow-hidden rounded-[28px] border-4 p-2 shadow-2xl' : 'flex h-full flex-col'} style={{ borderColor: inFrame ? 'var(--ds-border)' : 'transparent', background: 'var(--ds-bg)' }}>
      <div className="min-h-0 flex-1">
        {mobileView === 'list' && mobileNav === 'chats' && (
          <V2ConversationList conversations={data.conversations} channelConvs={data.channelConvs} lines={data.lines} selectedJid={data.selectedJid} onSelect={selectConv} pinnedOpen={pinnedOpen} onTogglePinned={() => setPinnedOpen((v) => !v)} onHideList={() => {}} isMobile />
        )}
        {mobileView === 'list' && mobileNav !== 'chats' && (
          <div className="grid h-full place-items-center rounded-2xl border p-6 text-center text-sm" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
            {mobileNav === 'contacts' ? 'جهات الاتصال' : mobileNav === 'tasks' ? 'المهام المجمّعة' : 'المزيد وملفي'}
          </div>
        )}
        {mobileView === 'chat' && (
          <V2ChatPane conv={data.activeConv} messages={data.messages} lines={data.lines} loading={data.loadingChat} onSend={data.sendMessage} onDeleteForMe={data.deleteForMe} onDeleteForEveryone={data.deleteForEveryone} onOpenDetails={openDetails} onBack={() => setMobileView('list')} onCloseChat={() => setMobileView('list')} />
        )}
        {mobileView === 'details' && <V2DetailsPane conv={data.activeConv} onClose={() => setMobileView('chat')} />}
      </div>
      {mobileView === 'list' && (
        <nav className="mt-2 grid grid-cols-4 gap-1 rounded-2xl border p-1.5" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          {[
            { key: 'chats' as const, label: 'المحادثات', icon: MessageSquare },
            { key: 'contacts' as const, label: 'جهات الاتصال', icon: Users },
            { key: 'tasks' as const, label: 'المهام', icon: CheckSquare },
            { key: 'more' as const, label: 'المزيد', icon: Menu },
          ].map((item) => {
            const Icon = item.icon;
            const active = mobileNav === item.key;
            return (
              <button key={item.key} type="button" onClick={() => setMobileNav(item.key)} className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-bold" style={{ color: active ? 'var(--ds-accent)' : 'var(--ds-text-muted)' }}>
                <Icon className="h-5 w-5" strokeWidth={1.75} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );

  return (
    <div dir="rtl" className="flex h-[calc(100dvh-16px)] w-full flex-col gap-2 overflow-hidden p-3" style={{ background: 'var(--ds-bg)', color: 'var(--ds-text)', fontFamily: 'var(--ds-font-ui)', fontSize: 'var(--ds-font-size)' }}>
      {/* شريط مبدّل العرض وكتم الصوت على سطح المكتب */}
      <div className="hidden items-center justify-between gap-2 lg:flex">
        <div className="inline-flex rounded-xl border p-1" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          <button type="button" onClick={() => setPreviewMode('desktop')} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold" style={{ background: previewMode === 'desktop' ? 'var(--ds-accent)' : 'transparent', color: previewMode === 'desktop' ? 'var(--ds-on-accent)' : 'var(--ds-text-muted)' }}>
            <Monitor className="h-3.5 w-3.5" /> سطح المكتب
          </button>
          <button type="button" onClick={() => setPreviewMode('mobile')} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold" style={{ background: previewMode === 'mobile' ? 'var(--ds-accent)' : 'transparent', color: previewMode === 'mobile' ? 'var(--ds-on-accent)' : 'var(--ds-text-muted)' }}>
            <Smartphone className="h-3.5 w-3.5" /> الموبايل
          </button>
        </div>
        <button type="button" onClick={() => setMuted(toggleSoundMuted())} aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'} className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: muted ? 'var(--ds-danger)' : 'var(--ds-text)' }}>
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          <span>{muted ? 'الصوت مكتوم' : 'الصوت مفعل'}</span>
        </button>
      </div>

      {/* سطح المكتب */}
      {previewMode === 'desktop' ? (
        <div className="hidden min-h-0 flex-1 gap-3 lg:grid" style={{ gridTemplateColumns: `${listHidden ? '0px' : 'minmax(320px, 390px)'} minmax(0, 1fr) ${showDetails && data.activeConv ? '340px' : '0px'}` }}>
          <div className={listHidden ? 'hidden' : 'min-h-0'}>
            <V2ConversationList conversations={data.conversations} channelConvs={data.channelConvs} lines={data.lines} selectedJid={data.selectedJid} onSelect={selectConv} pinnedOpen={pinnedOpen} onTogglePinned={() => setPinnedOpen((v) => !v)} onHideList={() => setListHidden(true)} />
          </div>
          <div className="relative min-h-0 flex flex-col">
            {listHidden && <button type="button" onClick={() => setListHidden(false)} className="mb-2 self-start rounded-xl border px-3 py-1.5 text-xs font-bold" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>إظهار القائمة</button>}
            <div className="min-h-0 flex-1">
              <V2ChatPane conv={data.activeConv} messages={data.messages} lines={data.lines} loading={data.loadingChat} onSend={data.sendMessage} onDeleteForMe={data.deleteForMe} onDeleteForEveryone={data.deleteForEveryone} onOpenDetails={openDetails} onCloseChat={() => data.setSelectedJid(null)} />
            </div>
          </div>
          {showDetails && data.activeConv && <div className="min-h-0"><V2DetailsPane conv={data.activeConv} onClose={closeDetails} /></div>}
        </div>
      ) : (
        <div className="hidden min-h-0 flex-1 lg:block">{renderMobile(true)}</div>
      )}

      {/* الموبايل الحقيقي */}
      <div className="min-h-0 flex-1 lg:hidden">{renderMobile(false)}</div>
    </div>
  );
}
