/**
 * @task عمود المحادثة بمقياس المحاكاة المعتمدة (الجولة 15) وترتيبها: ترويسة، مثبتة، بحث،
 * رسائل مرتبة زمنياً بفواصل أيام على خلفية المحادثة، تحديد عائم، مؤلف ملتصق بالأسفل.
 * كل وظيفة محفوظة، ومقياس الجوال يتبع عرض النافذة نفسها لا الشاشة.
 */
'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react'; import { Check, MessageCircle } from 'lucide-react';
import type { V2ConvItem, V2LineOption, V2Message } from './types'; import { V2UnifiedPicker } from './V2UnifiedPicker';
import { V2MediaPreviewModal } from './V2MediaPreviewModal'; import { V2ScheduleCallModal } from './V2ScheduleCallModal';
import { V2MessageBubble } from './V2MessageBubble'; import { V2MessageMenu } from './V2MessageMenu';
import { V2Composer, type AttachKind } from './V2Composer'; import { V2AttachDialog } from './V2AttachDialog';
import { V2ChatHeader, V2ChatSearchBar } from './V2ChatHeader'; import { V2LockGate } from './V2LockGate';
import { V2BulkBar, V2DayDivider, V2PinnedBar } from './V2ChatBars'; import { V2MenuItem, V2SmartMenu } from './V2SmartMenu';
import { canDeleteForEveryone } from '../../lib/inbox-v2/mapMessages'; import { forwardMessageApi, pinMessageApi } from '../../lib/inbox-v2/actions';
import { useGroupMeta } from './useGroupMeta'; import { MEETING_PROVIDERS_LIST } from '../../lib/inbox/callMenuSpec';
import { notify } from '../overlay/notify';
interface Props { conv: V2ConvItem | null; messages: V2Message[]; lines: V2LineOption[]; conversations: V2ConvItem[]; loading: boolean; typingLabel?: string | null;
  onSend: (text: string, line: string, quoted?: V2Message | null) => Promise<boolean>; onSendMedia: (file: File, caption: string, line: string) => Promise<boolean>;
  onSendSticker: (blob: Blob, line: string) => Promise<boolean>; onReact: (msg: V2Message, emoji: string) => Promise<boolean>;
  onDeleteForMe: (msg: V2Message) => Promise<boolean>; onDeleteForEveryone: (msg: V2Message) => Promise<boolean>;
  onOpenDetails: () => void; onUnlocked: () => void; onBack?: () => void; onCloseChat: () => void;
}
const dayKey = (ts?: number) => (ts ? new Date(ts).toDateString() : '');
function dayLabel(ts: number) { const d = new Date(ts); const today = new Date();
  const yday = new Date(today); yday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'اليوم';
  if (d.toDateString() === yday.toDateString()) return 'أمس';
  return d.toLocaleDateString('ar-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
export function V2ChatPane(props: Props) { const { conv, messages, lines, loading } = props;
  const [text, setText] = useState(''); const [sendLine, setSendLine] = useState('');
  const [callOpen, setCallOpen] = useState(false); const [scheduleMode, setScheduleMode] = useState<'schedule_whatsapp' | 'schedule_meeting' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false); const [searchQuery, setSearchQuery] = useState(''); const [matchIdx, setMatchIdx] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false); const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [selectMode, setSelectMode] = useState(false); const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ msg: V2Message; x: number; y: number } | null>(null); const [quoted, setQuoted] = useState<V2Message | null>(null);
  const [pinnedOpen, setPinnedOpen] = useState(true); const [pinnedIdx, setPinnedIdx] = useState(0);
  const [forwardAt, setForwardAt] = useState<{ x: number; y: number } | null>(null); const [compact, setCompact] = useState(() => typeof window !== 'undefined' && window.innerWidth < 1024);
  const { isGroupAdmin, mentionNames, pinned, setPinned } = useGroupMeta(conv, messages.length);
  const [attachKind, setAttachKind] = useState<Extract<AttachKind, 'contact' | 'poll' | 'location'> | null>(null); const [providerPick, setProviderPick] = useState<'voice_instant' | 'video_instant' | null>(null);
  const [recording, setRecording] = useState(false); const recorder = useRef<MediaRecorder | null>(null); const recDiscard = useRef(false); const endRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement>(null); const msgRefs = useRef(new Map<string, HTMLDivElement>());
  useEffect(() => { const el = paneRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setCompact(e.contentRect.width < 500));
    ro.observe(el);
    return () => ro.disconnect();
  }, [conv?.id]);
  useEffect(() => { if (conv?.lineId && lines.some((l) => l.instanceName === conv.lineId)) setSendLine(conv.lineId);
    else if (lines[0]) setSendLine(lines[0].instanceName);
    setQuoted(null); setSelectMode(false); setSelectedIds(new Set());
    setSearchOpen(false); setSearchQuery(''); setPinnedIdx(0); setPinnedOpen(true);
  }, [conv?.id, conv?.lineId, lines]);
  useEffect(() => { const onSel = () => setSelectMode(true);
    window.addEventListener('v2-select-messages', onSel);
    return () => window.removeEventListener('v2-select-messages', onSel); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.length, conv?.id]);
  const sorted = useMemo(() => { let carry = 0;
    return messages
      .map((m, i) => { if (m.ts) carry = m.ts; return { m, i, key: m.ts || carry }; })
      .sort((a, b) => a.key - b.key || a.i - b.i)
      .map((x) => x.m);
  }, [messages]);
  const matches = useMemo(() => { const q = searchQuery.trim();
    return q ? sorted.filter((m) => !m.isDeleted && m.body.toLowerCase().includes(q.toLowerCase())).map((m) => m.id) : [];
  }, [sorted, searchQuery]);
  const currentMatch = matches.length ? matches[((matchIdx % matches.length) + matches.length) % matches.length] : null;
  useEffect(() => { if (currentMatch) msgRefs.current.get(currentMatch)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [currentMatch]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && conv) { e.preventDefault(); setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [conv]);
  if (!conv) {
    return (
      <section ref={paneRef} dir="rtl" className="grid h-full place-items-center border p-6 text-center" style={{ background: 'var(--ds-chat-bg)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)', borderRadius: compact ? 0 : 16 }}>
        <div>
          <MessageCircle className="mx-auto mb-3 h-11 w-11" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />
          <p className="text-base font-bold" style={{ color: 'var(--ds-text)' }}>لا محادثة مفتوحة الآن</p>
          <p className="mt-1 text-sm">اختر أي محادثة من القائمة لفتحها من جديد</p> </div> </section> );
  }
  const effectiveLine = sendLine || conv.lineId || ''; const canSend = lines.some((l) => l.instanceName === effectiveLine); const locked = conv.isLocked && !conv.lockUnlocked;
  const submit = async (e: React.FormEvent) => { e.preventDefault();
    if (text.trim() && canSend && await props.onSend(text.trim(), effectiveLine, quoted)) { setText(''); setQuoted(null);
    }
  };
  const instantMeeting = async (provider: string) => { setProviderPick(null); const r = await fetch('/api/meetings/instant-link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider_key: provider, title: conv.title }),
    });
    const j = await r.json().catch(() => ({}));
    if (j.url) await props.onSend(`رابط الاجتماع الفوري: ${j.url}`, effectiveLine);
    else notify({ kind: 'error', title: j.error || 'تعذّر إنشاء رابط الاجتماع الفوري.' });
  };
  const handleCallAction = (id: string) => { setCallOpen(false);
    if (id === 'schedule_whatsapp' || id === 'schedule_meeting') { setScheduleMode(id); return; }
    if (id === 'voice_instant' || id === 'video_instant') setProviderPick(id);
  };
  const toggleSelect = (id: string) => setSelectedIds((prev) => {
    const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next;
  });
  const bulkDelete = async (everyone: boolean) => {
    for (const m of sorted) { if (!selectedIds.has(m.id)) continue;
      if (everyone && canDeleteForEveryone(m, conv, isGroupAdmin)) await props.onDeleteForEveryone(m);
      else await props.onDeleteForMe(m);
    }
    setSelectedIds(new Set()); setSelectMode(false);
  };
  const bulkForward = async (target: V2ConvItem) => { setForwardAt(null); let okCount = 0;
    for (const m of sorted) { if (!selectedIds.has(m.id)) continue;
      const { ok } = await forwardMessageApi(conv, m, target.chatJid);
      if (ok) okCount += 1;
    }
    notify(okCount
      ? { kind: 'success', title: `حُوّلت ${okCount} رسالة إلى ${target.title}` }
      : { kind: 'error', title: 'تعذّر تحويل الرسائل المحددة.' });
    setSelectedIds(new Set()); setSelectMode(false);
  };
  const toggleRecord = async () => {
    if (recording) { recDiscard.current = false; recorder.current?.stop(); setRecording(false); return; }
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
    if (!stream) { notify({ kind: 'error', title: 'تعذّر الوصول إلى الميكروفون.' }); return; }
    const chunks: Blob[] = []; const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => { stream.getTracks().forEach((t) => t.stop());
      if (!recDiscard.current) { const mt = rec.mimeType || 'audio/webm';
        const ext = mt.includes('mp4') ? 'm4a' : mt.includes('ogg') ? 'ogg' : 'webm';
        setPendingFile(new File(chunks, `voice-note.${ext}`, { type: mt })); }
    };
    recorder.current = rec; rec.start(); setRecording(true);
  };
  const cyclePinned = () => {
    if (!pinned.length) return;
    const next = (pinnedIdx + 1) % pinned.length;
    setPinnedIdx(next);
    const row = pinned[next]; const target = sorted.find((m) => m.keyId === row.message_id || m.id === row.message_id);
    if (target) msgRefs.current.get(target.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  const unpin = async (row: any) => { const { ok } = await pinMessageApi(conv, { keyId: row.message_id } as V2Message, false);
    if (ok) { setPinned((prev) => prev.filter((p) => p.id !== row.id)); setPinnedIdx(0); }
  };
  let prevDay = ''; let prevSender = '';
  return (
    <section ref={paneRef} dir="rtl" className="relative flex h-full min-h-0 flex-col overflow-hidden border" style={{  background: 'var(--ds-chat-bg)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)', borderRadius: compact ? 0 : 16,  }}>
      <V2ChatHeader conv={conv} compact={compact} callOpen={callOpen} typingLabel={props.typingLabel} onBack={props.onBack} onOpenDetails={props.onOpenDetails} onCloseChat={props.onCloseChat} onToggleSearch={() => setSearchOpen((v) => !v)}
        onToggleSelect={() => setSelectMode((v) => !v)}
        onToggleCall={() => setCallOpen((v) => !v)} onCallAction={handleCallAction} />
      {locked ? (
        <V2LockGate conv={conv} onUnlocked={props.onUnlocked} />
      ) : (
        <>
          <V2PinnedBar pinned={pinned} open={pinnedOpen} index={pinnedIdx} compact={compact} onCycle={cyclePinned} onToggle={() => setPinnedOpen((v) => !v)} onUnpin={unpin} />
          {searchOpen && (
            <V2ChatSearchBar compact={compact} query={searchQuery} matchLabel={matches.length ? `${(((matchIdx % matches.length) + matches.length) % matches.length) + 1} / ${matches.length}` : '0 / 0'} onSearch={(q) => { setSearchQuery(q); setMatchIdx(0); }}
              onPrev={() => setMatchIdx((i) => i - 1)}
              onNext={() => setMatchIdx((i) => i + 1)}
              onClose={() => { setSearchOpen(false); setSearchQuery(''); }} />
          )}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto"
            style={{  padding: compact ? '16px 10px 10px' : '16px 18px 8px', gap: compact ? 8 : 7, backgroundImage: 'radial-gradient(color-mix(in srgb, var(--ds-text) 13%, transparent) 1px, transparent 1.4px)', backgroundSize: '22px 22px', overscrollBehavior: 'contain',  }}>
            {loading && <p className="text-center text-xs" style={{ color: 'var(--ds-text-muted)' }}>جارٍ تحميل الرسائل...</p>}
            {!loading && sorted.map((m) => { const dk = dayKey(m.ts);
              const newDay = Boolean(dk && dk !== prevDay);
              if (dk) prevDay = dk;
              const senderKey = m.fromMe ? '' : (m.participant || m.senderName); const showSender = Boolean(senderKey && (newDay || senderKey !== prevSender));
              prevSender = senderKey;
              return (
                <React.Fragment key={m.id}>
                  {newDay && m.ts && <V2DayDivider label={dayLabel(m.ts)} />}
                  <div ref={(el) => { if (el) msgRefs.current.set(m.id, el); }}
                    className={`flex w-full items-center gap-2 px-[6px] py-[2px] ${m.fromMe ? 'justify-end' : 'justify-start'}`}>
                    {selectMode && !m.isDeleted && (
                      <button type="button" onClick={() => toggleSelect(m.id)} aria-label="تحديد"
                        className="grid h-7 w-7 shrink-0 place-items-center rounded-full border"
                        style={{  background: selectedIds.has(m.id) ? 'var(--ds-accent)' : 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-on-accent)',  }}>
                        {selectedIds.has(m.id) && <Check className="h-3.5 w-3.5" strokeWidth={1.75} />} </button>
                    )}
                    <V2MessageBubble msg={m} isGroup={conv.isGroup} compact={compact} showSender={showSender} highlighted={selectedIds.has(m.id) || currentMatch === m.id} onMenu={(msg, x, y) => setMenu({ msg, x: x - 272, y })} />
                  </div>
                </React.Fragment> );
            })}
            <div ref={endRef} /> </div>
          {selectMode && (
            <V2BulkBar count={selectedIds.size} compact={compact} onForward={(x, y) => setForwardAt({ x, y })} onDelete={bulkDelete}
              onCancel={() => { setSelectMode(false); setSelectedIds(new Set()); }} />
          )}
          {forwardAt && (
            <V2SmartMenu x={forwardAt.x} y={forwardAt.y} width={260} onClose={() => setForwardAt(null)}>
              <div className="px-2 py-1 text-[11px] font-extrabold" style={{ color: 'var(--ds-text-muted)' }}>تحويل إلى</div>
              {props.conversations.filter((c) => c.id !== conv.id).slice(0, 12).map((c) => (
                <V2MenuItem key={c.id} label={c.title} onClick={() => bulkForward(c)} />
              ))} </V2SmartMenu>
          )}
          {menu && (
            <V2MessageMenu conv={conv} msg={menu.msg} x={menu.x} y={menu.y} isGroupAdmin={isGroupAdmin} conversations={props.conversations} onClose={() => setMenu(null)} onReact={props.onReact} onReply={setQuoted}
              onSelect={(m) => { setSelectMode(true); toggleSelect(m.id); }}
              onDeleteForMe={props.onDeleteForMe} onDeleteForEveryone={props.onDeleteForEveryone} />
          )}
          {providerPick && (
            <V2SmartMenu x={window.innerWidth - 300} y={90} width={260} onClose={() => setProviderPick(null)}>
              <div className="px-2 py-1 text-[11px] font-extrabold" style={{ color: 'var(--ds-text-muted)' }}>
                {providerPick === 'voice_instant' ? 'اتصال صوتي فوري عبر' : 'اتصال فيديو فوري عبر'} </div>
              {MEETING_PROVIDERS_LIST.map((p) => (
                <V2MenuItem key={p.key} label={p.label} onClick={() => instantMeeting(p.key)} />
              ))} </V2SmartMenu>
          )}
          {pickerOpen && (
            <div className="absolute z-40 max-h-[calc(100dvh-24px)] overflow-y-auto" style={{ bottom: compact ? 124 : 118, insetInlineStart: compact ? 8 : 14 }}>
              <V2UnifiedPicker onPickEmoji={(em) => setText((t) => `${t}${em}`)}
                onSendSticker={async (blob) => { await props.onSendSticker(blob, effectiveLine); }}
                onPickGifUrl={async (url) => { await props.onSend(url, effectiveLine); }}
                onClose={() => setPickerOpen(false)} /> </div>
          )}
          {pendingFile && (
            <V2MediaPreviewModal file={pendingFile} onCancel={() => setPendingFile(null)}
              onSend={async (file, caption) => { const okSend = await props.onSendMedia(file, caption, effectiveLine); if (okSend) setPendingFile(null); }} />
          )}
          {attachKind && (
            <V2AttachDialog kind={attachKind} conv={conv} line={effectiveLine} onClose={() => setAttachKind(null)} onSent={() => {}} />
          )}
          {scheduleMode && (
            <V2ScheduleCallModal mode={scheduleMode} convTitle={conv.title} onClose={() => setScheduleMode(null)}
              onConfirm={async (summary) => { await props.onSend(summary, effectiveLine); }} />
          )}
          <V2Composer text={text} setText={setText} lines={lines} sendLine={sendLine} setSendLine={setSendLine} canSend={canSend} recording={recording} compact={compact} quoted={quoted} onCancelQuote={() => setQuoted(null)}
            mentionNames={conv.isGroup ? mentionNames : undefined}
            onSubmit={submit} onTogglePicker={() => setPickerOpen((v) => !v)}
            onPickFile={setPendingFile} onToggleRecord={toggleRecord}
            onCancelRecord={() => { recDiscard.current = true; recorder.current?.stop(); setRecording(false); }}
            onPauseRecord={(paused) => {
              if (!recorder.current) return;
              if (paused && recorder.current.state === 'recording') recorder.current.pause();
              if (!paused && recorder.current.state === 'paused') recorder.current.resume(); }}
            onAttachKind={(kind) => { if (kind === 'contact' || kind === 'poll' || kind === 'location') setAttachKind(kind);
            }} />
        </>
      )} </section> );
}
