/**
 * @task عمود المحادثة: شريط علوي، بحث بعدّاد، تحديد متعدد، قائمة رسالة ذكية
 * كاملة الظهور، تفاعلات، حذف عندي/للجميع/مشرف بشواهد، مؤلف عائم، منتقي
 * موحد، معاينة وسائط إلزامية، واتصال رباعي.
 */
'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check, Copy, ListChecks,
  Pin, Trash2, X,
} from 'lucide-react';
import type { V2ConvItem, V2LineOption, V2Message } from './types';
import { V2UnifiedPicker } from './V2UnifiedPicker';
import { V2MediaPreviewModal } from './V2MediaPreviewModal';
import { V2ScheduleCallModal } from './V2ScheduleCallModal';
import { V2MessageBubble } from './V2MessageBubble';
import { V2MenuItem, V2SmartMenu } from './V2SmartMenu';
import { V2Composer } from './V2Composer';
import { V2ChatHeader } from './V2ChatHeader';
import { canDeleteForEveryone } from '../../lib/inbox-v2/mapMessages';

interface Props {
  conv: V2ConvItem | null;
  messages: V2Message[];
  lines: V2LineOption[];
  loading: boolean;
  onSend: (text: string, line: string) => Promise<boolean>;
  onSendMedia: (file: File, caption: string, line: string) => Promise<boolean>;
  onSendSticker: (blob: Blob, line: string) => Promise<boolean>;
  onReact: (msg: V2Message, emoji: string) => Promise<boolean>;
  onDeleteForMe: (msg: V2Message) => Promise<boolean>;
  onDeleteForEveryone: (msg: V2Message) => Promise<boolean>;
  onOpenDetails: () => void;
  onBack?: () => void;
  onCloseChat: () => void;
}

const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];

export function V2ChatPane(props: Props) {
  const { conv, messages, lines, loading } = props;
  const [text, setText] = useState('');
  const [sendLine, setSendLine] = useState('');
  const [callOpen, setCallOpen] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'schedule_whatsapp' | 'schedule_meeting' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchIdx, setMatchIdx] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ msg: V2Message; x: number; y: number } | null>(null);
  const [isGroupAdmin, setIsGroupAdmin] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (conv?.lineId && lines.some((l) => l.instanceName === conv.lineId)) setSendLine(conv.lineId);
    else if (lines[0]) setSendLine(lines[0].instanceName);
  }, [conv?.id, conv?.lineId, lines]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.length, conv?.id]);
  useEffect(() => {
    setIsGroupAdmin(false);
    if (!conv?.isGroup) return;
    let alive = true;
    fetch(`/api/groups/participants?group_jid=${encodeURIComponent(conv.chatJid)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !Array.isArray(j?.participants)) return;
        setIsGroupAdmin(j.participants.some((p: any) => p.is_our_line && (p.is_admin || p.is_super_admin)));
      }).catch(() => {});
    return () => { alive = false; };
  }, [conv?.chatJid, conv?.isGroup]);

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
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim() && canSend && await props.onSend(text.trim(), effectiveLine)) setText('');
  };
  const handleCallAction = async (id: string) => {
    setCallOpen(false);
    if (id === 'schedule_whatsapp' || id === 'schedule_meeting') { setScheduleMode(id); return; }
    const r = await fetch('/api/meetings/instant-link', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider_key: 'jitsi', title: conv.title }),
    });
    const j = await r.json().catch(() => ({}));
    if (j.url) await props.onSend(`رابط الاجتماع الفوري: ${j.url}`, effectiveLine);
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
    if (!stream) return;
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setPendingFile(new File(chunks, 'voice-note.webm', { type: 'audio/webm' }));
    };
    recorder.current = rec; rec.start(); setRecording(true);
  };

  return (
    <section dir="rtl" className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border"
      style={{ background: 'var(--ds-bg)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
      <V2ChatHeader conv={conv} callOpen={callOpen} searchOpen={searchOpen}
        searchQuery={searchQuery}
        matchLabel={matches.length ? `${(matchIdx % matches.length) + 1}/${matches.length}` : '0/0'}
        onBack={props.onBack} onOpenDetails={props.onOpenDetails} onCloseChat={props.onCloseChat}
        onToggleSearch={() => setSearchOpen((v) => !v)}
        onToggleSelect={() => setSelectMode((v) => !v)}
        onToggleCall={() => setCallOpen((v) => !v)} onCallAction={handleCallAction}
        onSearch={(q) => { setSearchQuery(q); setMatchIdx(0); }}
        onPrevMatch={() => setMatchIdx((i) => Math.max(0, i - 1))}
        onNextMatch={() => setMatchIdx((i) => i + 1)}
        onCloseSearch={() => { setSearchOpen(false); setSearchQuery(''); }} />

      {conv.isPinned && (
        <div className="flex items-center gap-1.5 border-b px-3.5 py-1.5 text-xs font-semibold"
          style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
          <Pin className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} /> محادثة مثبّتة
        </div>
      )}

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
                onMenu={(msg, x, y) => setMenu({ msg, x: x - 240, y })} />
            </div>
          ))}
        <div ref={endRef} />
      </div>

      {selectMode && selectedIds.size > 0 && (
        <div className="mx-3 mb-2 flex items-center justify-between rounded-2xl border px-3 py-2 text-xs font-bold shadow-lg"
          style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          <span>المحددة: <bdi dir="ltr" className="tabular-nums">{selectedIds.size}</bdi></span>
          <div className="flex gap-3">
            <button type="button" className="min-h-[36px]" onClick={() => bulkDelete(false)} style={{ color: 'var(--ds-danger)' }}>حذف عندي</button>
            <button type="button" className="min-h-[36px]" onClick={() => bulkDelete(true)} style={{ color: 'var(--ds-danger)' }}>حذف لدى الجميع</button>
            <button type="button" className="min-h-[36px]" onClick={() => { setSelectMode(false); setSelectedIds(new Set()); }}>إلغاء</button>
          </div>
        </div>
      )}

      {menu && (
        <V2SmartMenu x={menu.x} y={menu.y} width={256} onClose={() => setMenu(null)}>
          <div className="flex items-center justify-between px-2 py-1">
            {REACTIONS.map((emoji) => (
              <button key={emoji} type="button" aria-label={`تفاعل ${emoji}`}
                className="grid h-10 w-10 place-items-center rounded-full text-lg transition-opacity duration-200 hover:opacity-70"
                onClick={async () => { await props.onReact(menu.msg, emoji); setMenu(null); }}>{emoji}</button>
            ))}
          </div>
          {menu.msg.body && (
            <V2MenuItem label="نسخ النص" onClick={() => { navigator.clipboard?.writeText(menu.msg.body); setMenu(null); }}>
              <Copy className="h-4 w-4" strokeWidth={1.75} />
            </V2MenuItem>
          )}
          <V2MenuItem label="تحديد" onClick={() => { setSelectMode(true); toggleSelect(menu.msg.id); setMenu(null); }}>
            <ListChecks className="h-4 w-4" strokeWidth={1.75} />
          </V2MenuItem>
          <V2MenuItem label="حذف عندي" danger onClick={async () => { await props.onDeleteForMe(menu.msg); setMenu(null); }}>
            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
          </V2MenuItem>
          {canDeleteForEveryone(menu.msg, conv, isGroupAdmin) && (
            <V2MenuItem label="حذف لدى الجميع" danger onClick={async () => { await props.onDeleteForEveryone(menu.msg); setMenu(null); }}>
              <Trash2 className="h-4 w-4" strokeWidth={1.75} />
            </V2MenuItem>
          )}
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
      {scheduleMode && (
        <V2ScheduleCallModal mode={scheduleMode} convTitle={conv.title}
          onClose={() => setScheduleMode(null)}
          onConfirm={async (summary) => { await props.onSend(summary, effectiveLine); }} />
      )}

      <V2Composer text={text} setText={setText} lines={lines} sendLine={sendLine}
        setSendLine={setSendLine} canSend={canSend} recording={recording}
        onSubmit={submit} onTogglePicker={() => setPickerOpen((v) => !v)}
        onPickFile={setPendingFile} onToggleRecord={toggleRecord} />
    </section>
  );
}
