/**
 * @task عمود المحادثة: شريط علوي وبحث وتحديد وقائمة رسالة ورد مقتبس
 * بوابة قفل برمز وبصمة، شريط مثبتات، كتابة لحظية، مؤلف عائم ومنتقي
 * موحد ومعاينة إلزامية واتصال رباعي باختيار مزود الاجتماع الفوري.
 */
'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { V2ConvItem, V2LineOption, V2Message } from './types';
import { V2UnifiedPicker } from './V2UnifiedPicker';
import { V2MediaPreviewModal } from './V2MediaPreviewModal';
import { V2ScheduleCallModal } from './V2ScheduleCallModal';
import { V2MessageBubble } from './V2MessageBubble';
import { V2MessageMenu } from './V2MessageMenu';
import { V2Composer, type AttachKind } from './V2Composer';
import { V2AttachDialog } from './V2AttachDialog';
import { V2ChatHeader } from './V2ChatHeader';
import { V2LockGate } from './V2LockGate';
import { V2BulkBar, V2PinnedBar } from './V2ChatBars';
import { V2MenuItem, V2SmartMenu } from './V2SmartMenu';
import { canDeleteForEveryone } from '../../lib/inbox-v2/mapMessages';
import { pinMessageApi } from '../../lib/inbox-v2/actions';
import { useGroupMeta } from './useGroupMeta';
import { MEETING_PROVIDERS_LIST } from '../../lib/inbox/callMenuSpec';
import { notify } from '../overlay/notify';

interface Props {
  conv: V2ConvItem | null; messages: V2Message[]; lines: V2LineOption[];
  conversations: V2ConvItem[]; loading: boolean; typingLabel?: string | null;
  onSend: (text: string, line: string, quoted?: V2Message | null) => Promise<boolean>;
  onSendMedia: (file: File, caption: string, line: string) => Promise<boolean>;
  onSendSticker: (blob: Blob, line: string) => Promise<boolean>;
  onReact: (msg: V2Message, emoji: string) => Promise<boolean>;
  onDeleteForMe: (msg: V2Message) => Promise<boolean>;
  onDeleteForEveryone: (msg: V2Message) => Promise<boolean>;
  onOpenDetails: () => void; onUnlocked: () => void;
  onBack?: () => void; onCloseChat: () => void;
}

export function V2ChatPane(props: Props) {
  const { conv, messages, lines, loading } = props;
  const [text, setText] = useState('');
  const [sendLine, setSendLine] = useState('');
  const [callOpen, setCallOpen] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'schedule_whatsapp' | 'schedule_meeting' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState(''); const [matchIdx, setMatchIdx] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ msg: V2Message; x: number; y: number } | null>(null);
  const [quoted, setQuoted] = useState<V2Message | null>(null);
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const { isGroupAdmin, mentionNames, pinned, setPinned } = useGroupMeta(conv, messages.length);
  const [attachKind, setAttachKind] = useState<Extract<AttachKind, 'contact' | 'poll' | 'location'> | null>(null);
  const [providerPick, setProviderPick] = useState<'voice_instant' | 'video_instant' | null>(null);
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (conv?.lineId && lines.some((l) => l.instanceName === conv.lineId)) setSendLine(conv.lineId);
    else if (lines[0]) setSendLine(lines[0].instanceName);
    setQuoted(null); setSelectMode(false); setSelectedIds(new Set());
  }, [conv?.id, conv?.lineId, lines]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.length, conv?.id]);
  const matches = useMemo(() => {
    const q = searchQuery.trim();
    return q ? messages.filter((m) => !m.isDeleted && m.body.includes(q)).map((m) => m.id) : [];
  }, [messages, searchQuery]);

  if (!conv) {
    return (
      <section dir="rtl" className="grid h-full place-items-center rounded-2xl border p-6 text-center"
        style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
        <p className="text-base font-bold" style={{ color: 'var(--ds-text)' }}>اختر محادثة للبدء</p>
      </section>
    );
  }

  const effectiveLine = sendLine || conv.lineId || '';
  const canSend = lines.some((l) => l.instanceName === effectiveLine);
  const locked = conv.isLocked && !conv.lockUnlocked;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim() && canSend && await props.onSend(text.trim(), effectiveLine, quoted)) {
      setText(''); setQuoted(null);
    }
  };
  const instantMeeting = async (provider: string) => {
    setProviderPick(null);
    const r = await fetch('/api/meetings/instant-link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider_key: provider, title: conv.title }),
    });
    const j = await r.json().catch(() => ({}));
    if (j.url) await props.onSend(`رابط الاجتماع الفوري: ${j.url}`, effectiveLine);
    else notify({ kind: 'error', title: j.error || 'تعذّر إنشاء رابط الاجتماع الفوري.' });
  };
  const handleCallAction = (id: string) => {
    setCallOpen(false);
    if (id === 'schedule_whatsapp' || id === 'schedule_meeting') { setScheduleMode(id); return; }
    if (id === 'voice_instant' || id === 'video_instant') setProviderPick(id);
  };
  const toggleSelect = (id: string) => setSelectedIds((prev) => {
    const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next;
  });
  const bulkDelete = async (everyone: boolean) => {
    for (const m of messages) {
      if (!selectedIds.has(m.id)) continue;
      if (everyone && canDeleteForEveryone(m, conv, isGroupAdmin)) await props.onDeleteForEveryone(m);
      else await props.onDeleteForMe(m);
    }
    setSelectedIds(new Set()); setSelectMode(false);
  };
  const toggleRecord = async () => {
    if (recording) { recorder.current?.stop(); setRecording(false); return; }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
    if (!stream) { notify({ kind: 'error', title: 'تعذّر الوصول إلى الميكروفون.' }); return; }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setPendingFile(new File(chunks, 'voice-note.webm', { type: 'audio/webm' }));
    };
    recorder.current = rec; rec.start(); setRecording(true);
  };
  const unpin = async (row: any) => {
    const { ok } = await pinMessageApi(conv, { keyId: row.message_id } as V2Message, false);
    if (ok) setPinned((prev) => prev.filter((p) => p.id !== row.id));
  };

  return (
    <section dir="rtl" className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border"
      style={{ background: 'var(--ds-bg)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
      <V2ChatHeader conv={conv} callOpen={callOpen} searchOpen={searchOpen}
        searchQuery={searchQuery} typingLabel={props.typingLabel}
        matchLabel={matches.length ? `${(matchIdx % matches.length) + 1}/${matches.length}` : '0/0'}
        onBack={props.onBack} onOpenDetails={props.onOpenDetails} onCloseChat={props.onCloseChat}
        onToggleSearch={() => setSearchOpen((v) => !v)}
        onToggleSelect={() => setSelectMode((v) => !v)}
        onToggleCall={() => setCallOpen((v) => !v)} onCallAction={handleCallAction}
        onSearch={(q) => { setSearchQuery(q); setMatchIdx(0); }}
        onPrevMatch={() => setMatchIdx((i) => Math.max(0, i - 1))}
        onNextMatch={() => setMatchIdx((i) => i + 1)}
        onCloseSearch={() => { setSearchOpen(false); setSearchQuery(''); }} />

      {locked ? (
        <V2LockGate conv={conv} onUnlocked={props.onUnlocked} />
      ) : (
        <>
          <V2PinnedBar pinned={pinned} open={pinnedOpen} onToggle={() => setPinnedOpen((v) => !v)} onUnpin={unpin} />

          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
            {loading ? <p className="text-center text-xs" style={{ color: 'var(--ds-text-muted)' }}>جارٍ تحميل الرسائل...</p>
              : messages.map((m) => (
                <div key={m.id} className={`flex items-center gap-2 ${m.fromMe ? 'justify-end' : 'justify-start'}`}>
                  {selectMode && !m.isDeleted && (
                    <button type="button" onClick={() => toggleSelect(m.id)} aria-label="تحديد"
                      className="grid h-7 w-7 shrink-0 place-items-center rounded-full border"
                      style={{ background: selectedIds.has(m.id) ? 'var(--ds-accent)' : 'transparent', borderColor: 'var(--ds-border)', color: 'var(--ds-on-accent)' }}>
                      {selectedIds.has(m.id) && <Check className="h-3.5 w-3.5" strokeWidth={1.75} />}
                    </button>
                  )}
                  <V2MessageBubble msg={m} isGroup={conv.isGroup}
                    highlighted={selectedIds.has(m.id) || matches[matchIdx % Math.max(1, matches.length)] === m.id}
                    onMenu={(msg, x, y) => setMenu({ msg, x: x - 272, y })} />
                </div>
              ))}
            <div ref={endRef} />
          </div>

          {selectMode && (
            <V2BulkBar count={selectedIds.size} onDelete={bulkDelete}
              onCancel={() => { setSelectMode(false); setSelectedIds(new Set()); }} />
          )}

          {menu && (
            <V2MessageMenu conv={conv} msg={menu.msg} x={menu.x} y={menu.y}
              isGroupAdmin={isGroupAdmin} conversations={props.conversations}
              onClose={() => setMenu(null)} onReact={props.onReact}
              onReply={setQuoted}
              onSelect={(m) => { setSelectMode(true); toggleSelect(m.id); }}
              onDeleteForMe={props.onDeleteForMe} onDeleteForEveryone={props.onDeleteForEveryone} />
          )}

          {providerPick && (
            <V2SmartMenu x={window.innerWidth - 300} y={90} width={260} onClose={() => setProviderPick(null)}>
              <div className="px-2 py-1 text-[11px] font-extrabold" style={{ color: 'var(--ds-text-muted)' }}>
                {providerPick === 'voice_instant' ? 'اتصال صوتي فوري عبر' : 'اتصال فيديو فوري عبر'}
              </div>
              {MEETING_PROVIDERS_LIST.map((p) => (
                <V2MenuItem key={p.key} label={p.label} onClick={() => instantMeeting(p.key)} />
              ))}
            </V2SmartMenu>
          )}

          {pickerOpen && (
            <div className="absolute bottom-20 right-4 z-40 max-h-[calc(100dvh-24px)] overflow-y-auto">
              <V2UnifiedPicker
                onPickEmoji={(em) => setText((t) => `${t}${em}`)}
                onSendSticker={async (blob) => { await props.onSendSticker(blob, effectiveLine); }}
                onPickGifUrl={async (url) => { await props.onSend(url, effectiveLine); }}
                onClose={() => setPickerOpen(false)} />
            </div>
          )}
          {pendingFile && (
            <V2MediaPreviewModal file={pendingFile} onCancel={() => setPendingFile(null)}
              onSend={async (file, caption) => { await props.onSendMedia(file, caption, effectiveLine); setPendingFile(null); }} />
          )}
          {attachKind && (
            <V2AttachDialog kind={attachKind} conv={conv} line={effectiveLine}
              onClose={() => setAttachKind(null)} onSent={() => {}} />
          )}
          {scheduleMode && (
            <V2ScheduleCallModal mode={scheduleMode} convTitle={conv.title}
              onClose={() => setScheduleMode(null)}
              onConfirm={async (summary) => { await props.onSend(summary, effectiveLine); }} />
          )}

          <V2Composer text={text} setText={setText} lines={lines} sendLine={sendLine}
            setSendLine={setSendLine} canSend={canSend} recording={recording}
            quoted={quoted} onCancelQuote={() => setQuoted(null)}
            mentionNames={conv.isGroup ? mentionNames : undefined}
            onSubmit={submit} onTogglePicker={() => setPickerOpen((v) => !v)}
            onPickFile={setPendingFile} onToggleRecord={toggleRecord}
            onAttachKind={(kind) => {
              if (kind === 'contact' || kind === 'poll' || kind === 'location') setAttachKind(kind);
            }} />
        </>
      )}
    </section>
  );
}
