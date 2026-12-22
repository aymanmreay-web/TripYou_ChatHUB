/**
 * @task عمود المحادثة في الواجهة الجديدة: شريط علوي موحّد، بحث بعدّاد، شريط مثبتة، تحديد متعدد، منتقي موحّد، ومعاينة وسائط
 */
'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Ban, Check, CheckCheck, ChevronDown, ChevronUp, Copy, Info, ListChecks, Paperclip, Phone, Pin, Search, SendHorizontal, Smile, Trash2, User, Users, X } from 'lucide-react';
import type { V2ConvItem, V2LineOption, V2Message } from './types';
import { CallMenuPopover } from '../inbox/CallMenuPopover';
import { V2UnifiedPicker } from './V2UnifiedPicker';
import { V2MediaPreviewModal } from './V2MediaPreviewModal';
import { V2ScheduleCallModal } from './V2ScheduleCallModal';

interface Props {
  conv: V2ConvItem | null;
  messages: V2Message[];
  lines: V2LineOption[];
  loading: boolean;
  onSend: (text: string, line: string) => Promise<boolean>;
  onDeleteForMe: (msg: V2Message) => Promise<boolean>;
  onDeleteForEveryone: (msg: V2Message) => Promise<boolean>;
  onOpenDetails: () => void;
  onBack?: () => void;
  onCloseChat: () => void;
}

export function V2ChatPane({
  conv, messages, lines, loading, onSend, onDeleteForMe, onDeleteForEveryone, onOpenDetails, onBack, onCloseChat,
}: Props) {
  const [text, setText] = useState('');
  const [sendLine, setSendLine] = useState(lines[0]?.instanceName || '');
  const [callOpen, setCallOpen] = useState(false);
  const [scheduleMode, setScheduleMode] = useState<'schedule_whatsapp' | 'schedule_meeting' | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [matchIdx, setMatchIdx] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [menuMsg, setMenuMsg] = useState<V2Message | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sendLine && lines[0]?.instanceName) setSendLine(lines[0].instanceName);
  }, [lines, sendLine]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conv?.chatJid]);

  const matches = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [];
    return messages.filter((m) => !m.isDeleted && m.body.includes(q)).map((m) => m.id);
  }, [messages, searchQuery]);

  if (!conv) {
    return (
      <section dir="rtl" className="grid h-full place-items-center rounded-2xl border p-6 text-center" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
        <div>
          <p className="text-base font-bold" style={{ color: 'var(--ds-text)' }}>اختر محادثة للبدء</p>
          <p className="mt-1 text-xs">واجهة المحادثات الموحّدة — سطح المكتب والموبايل</p>
        </div>
      </section>
    );
  }

  const effectiveLine = sendLine || conv.lineId || '';
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    if (await onSend(text.trim(), effectiveLine)) setText('');
  };

  const handleCallAction = async (id: string) => {
    setCallOpen(false);
    if (id === 'schedule_whatsapp' || id === 'schedule_meeting') { setScheduleMode(id); return; }
    const r = await fetch('/api/meetings/instant-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider_key: 'jitsi', title: conv.title }) });
    const j = await r.json().catch(() => ({}));
    if (j.url) await onSend(`رابط الاجتماع الفوري: ${j.url}`, effectiveLine);
  };

  const toggleSelect = (id: string) => setSelectedIds((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const bulkDelete = async (everyone: boolean) => {
    for (const m of messages) {
      if (!selectedIds.has(m.id)) continue;
      if (everyone && m.fromMe) await onDeleteForEveryone(m);
      else await onDeleteForMe(m);
    }
    setSelectedIds(new Set());
    setSelectMode(false);
  };

  return (
    <section dir="rtl" className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border" style={{ background: 'var(--ds-bg)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
      <header className="flex items-center justify-between gap-2 border-b px-3.5 py-2.5" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
        <div className="flex min-w-0 items-center gap-2.5 cursor-pointer" onClick={onOpenDetails}>
          {onBack && <button type="button" onClick={(e) => { e.stopPropagation(); onBack(); }} aria-label="رجوع" className="grid h-9 w-9 place-items-center rounded-xl border" style={{ borderColor: 'var(--ds-border)' }}><ArrowRight className="h-5 w-5" strokeWidth={1.75} /></button>}
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>{conv.isGroup ? <Users className="h-5 w-5" /> : <User className="h-5 w-5" />}</span>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-extrabold">{conv.title}</h2>
            <p className="truncate text-xs" style={{ color: 'var(--ds-text-muted)' }}>{conv.isGroup && conv.participantCount ? `${conv.participantCount} عضو` : conv.phone ? <bdi dir="ltr">{conv.phone}</bdi> : 'محادثة'}</p>
          </div>
        </div>
        <div className="relative flex items-center gap-1.5">
          <button type="button" onClick={() => setSearchOpen((v) => !v)} aria-label="بحث داخل المحادثة" className="grid h-9 w-9 place-items-center rounded-xl border" style={{ borderColor: 'var(--ds-border)' }}><Search className="h-[22px] w-[22px]" strokeWidth={1.75} /></button>
          <button type="button" onClick={() => setSelectMode((v) => !v)} aria-label="تحديد الرسائل" className="grid h-9 w-9 place-items-center rounded-xl border" style={{ borderColor: selectMode ? 'var(--ds-accent)' : 'var(--ds-border)' }}><ListChecks className="h-[22px] w-[22px]" strokeWidth={1.75} /></button>
          <button type="button" onClick={() => setCallOpen((v) => !v)} aria-label="خيارات الاتصال" className="grid h-9 w-9 place-items-center rounded-xl border" style={{ borderColor: 'var(--ds-border)' }}><Phone className="h-[22px] w-[22px]" strokeWidth={1.75} /></button>
          <button type="button" onClick={onOpenDetails} aria-label="التفاصيل" className="grid h-9 w-9 place-items-center rounded-xl border" style={{ borderColor: 'var(--ds-border)' }}><Info className="h-[22px] w-[22px]" strokeWidth={1.75} /></button>
          <button type="button" onClick={onCloseChat} aria-label="إغلاق المحادثة" className="grid h-9 w-9 place-items-center rounded-xl border" style={{ borderColor: 'var(--ds-border)' }}><X className="h-[22px] w-[22px]" strokeWidth={1.75} /></button>
          {callOpen && <div className="absolute left-0 top-11 z-40"><CallMenuPopover onSelect={handleCallAction} /></div>}
        </div>
      </header>

      {searchOpen && (
        <div className="flex items-center gap-2 border-b px-3 py-2" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          <input dir="rtl" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setMatchIdx(0); }} placeholder="ابحث داخل الرسائل..." className="flex-1 rounded-xl border px-3 py-1.5 text-sm text-right" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }} />
          <span className="text-xs font-bold tabular-nums" style={{ color: 'var(--ds-text-muted)' }}><bdi dir="ltr">{matches.length ? `${(matchIdx % matches.length) + 1}/${matches.length}` : '0/0'}</bdi></span>
          <button type="button" onClick={() => setMatchIdx((i) => Math.max(0, i - 1))} aria-label="السابق" className="p-1"><ChevronUp className="h-4 w-4" /></button>
          <button type="button" onClick={() => setMatchIdx((i) => i + 1)} aria-label="التالي" className="p-1"><ChevronDown className="h-4 w-4" /></button>
          <button type="button" onClick={() => { setSearchOpen(false); setSearchQuery(''); }} aria-label="إغلاق" className="p-1"><X className="h-4 w-4" /></button>
        </div>
      )}

      {conv.isPinned && (
        <div className="flex items-center justify-between border-b px-3.5 py-1.5 text-xs" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
          <span className="flex items-center gap-1.5 font-semibold"><Pin className="h-3.5 w-3.5" style={{ color: 'var(--ds-accent)' }} /> محادثة مثبّتة</span>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-4">
        {loading ? <p className="text-center text-xs" style={{ color: 'var(--ds-text-muted)' }}>جارٍ تحميل الرسائل...</p> : messages.map((m) => {
          const isMatch = matches.includes(m.id);
          const isSelected = selectedIds.has(m.id);
          return (
            <div key={m.id} className={`flex items-center gap-2 ${m.fromMe ? 'justify-end' : 'justify-start'}`}>
              {selectMode && !m.isDeleted && (
                <button type="button" onClick={() => toggleSelect(m.id)} aria-label="تحديد" className="grid h-6 w-6 shrink-0 place-items-center rounded-full border" style={{ background: isSelected ? 'var(--ds-accent)' : 'transparent', borderColor: isSelected ? 'var(--ds-accent)' : 'var(--ds-border)', color: 'var(--ds-on-accent)' }}>
                  {isSelected && <Check className="h-3.5 w-3.5" />}
                </button>
              )}
              {m.isDeleted ? (
                <div className="max-w-[78%] rounded-2xl border border-dashed px-3.5 py-2 text-xs italic" style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
                  <span className="flex items-center gap-1.5"><Ban className="h-3.5 w-3.5" />{m.deletedKind === 'for_me' ? 'حذفتَ هذه الرسالة عندك' : 'حُذفت هذه الرسالة للجميع'}</span>
                  <div className="mt-1 text-left text-[10px] tabular-nums"><bdi dir="ltr">{m.timeLabel}</bdi></div>
                </div>
              ) : (
                <div onContextMenu={(e) => { e.preventDefault(); setMenuMsg(m); }} className="w-[340px] max-w-[82%] select-none rounded-2xl border px-3.5 py-2.5 shadow-sm" style={{ background: isSelected || isMatch ? 'var(--ds-accent-soft)' : m.fromMe ? 'var(--ds-accent-soft)' : 'var(--ds-surface)', borderColor: isSelected || isMatch ? 'var(--ds-accent)' : 'var(--ds-border)' }}>
                  {conv.isGroup && !m.fromMe && <div className="mb-1 text-xs font-bold" style={{ color: 'var(--ds-accent)' }}>{m.senderName}</div>}
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.body || '—'}</p>
                  <div className="mt-1.5 flex items-center justify-end gap-1.5 text-[10px] tabular-nums" style={{ color: 'var(--ds-text-muted)' }}>
                    <bdi dir="ltr">{m.timeLabel}</bdi>
                    {m.fromMe && <CheckCheck className="h-3.5 w-3.5" style={{ color: 'var(--ds-accent)' }} />}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {selectMode && selectedIds.size > 0 && (
        <div className="mx-3 mb-2 flex items-center justify-between rounded-2xl border px-3 py-2 text-xs font-bold shadow-lg" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          <span>المحددة: <bdi dir="ltr">{selectedIds.size}</bdi></span>
          <div className="flex gap-2">
            <button type="button" onClick={() => bulkDelete(false)} style={{ color: 'var(--ds-danger)' }}>حذف عندي</button>
            <button type="button" onClick={() => bulkDelete(true)} style={{ color: 'var(--ds-danger)' }}>حذف لدى الجميع</button>
            <button type="button" onClick={() => { setSelectMode(false); setSelectedIds(new Set()); }}>إلغاء</button>
          </div>
        </div>
      )}

      {menuMsg && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4" style={{ background: 'color-mix(in srgb, var(--ds-bg) 70%, transparent)' }} onClick={() => setMenuMsg(null)}>
          <div className="w-64 space-y-1 rounded-2xl border p-2 shadow-2xl" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }} onClick={(e) => e.stopPropagation()}>
            {menuMsg.body && <button type="button" onClick={() => { navigator.clipboard?.writeText(menuMsg.body); setMenuMsg(null); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold hover:opacity-80"><Copy className="h-4 w-4" /> <span>نسخ النص</span></button>}
            <button type="button" onClick={async () => { await onDeleteForMe(menuMsg); setMenuMsg(null); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold" style={{ color: 'var(--ds-danger)' }}><Trash2 className="h-4 w-4" /> <span>حذف عندي</span></button>
            {menuMsg.fromMe && <button type="button" onClick={async () => { await onDeleteForEveryone(menuMsg); setMenuMsg(null); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold" style={{ color: 'var(--ds-danger)' }}><Trash2 className="h-4 w-4" /> <span>حذف لدى الجميع</span></button>}
          </div>
        </div>
      )}

      {pickerOpen && (
        <div className="absolute bottom-16 right-4 z-40">
          <V2UnifiedPicker onPickEmoji={(em) => setText((t) => `${t}${em}`)} onSendSticker={async () => { await onSend('[ملصق 512x512 WebP]', effectiveLine); }} onPickGifUrl={async (u) => { await onSend(u, effectiveLine); }} onClose={() => setPickerOpen(false)} />
        </div>
      )}

      {pendingFile && <V2MediaPreviewModal file={pendingFile} onCancel={() => setPendingFile(null)} onSend={async (f, cap) => { await onSend(cap || `[ملف: ${f.name}]`, effectiveLine); setPendingFile(null); }} />}
      {scheduleMode && <V2ScheduleCallModal mode={scheduleMode} convTitle={conv.title} onClose={() => setScheduleMode(null)} onConfirm={async (summary) => { await onSend(summary, effectiveLine); }} />}

      <form onSubmit={submit} className="p-3 pt-1">
        <div className="flex items-center gap-2 rounded-full border px-3 py-1.5 shadow-md" style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          <select dir="rtl" value={sendLine} onChange={(e) => setSendLine(e.target.value)} aria-label="خط الإرسال" className="max-w-[125px] truncate rounded-full border px-2.5 py-1 text-xs font-semibold" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
            {lines.map((l) => <option key={l.instanceName} value={l.instanceName}>{l.title}</option>)}
          </select>
          <button type="button" onClick={() => setPickerOpen((v) => !v)} aria-label="ملصق وإيموجي" className="grid h-8 w-8 place-items-center rounded-full" style={{ color: 'var(--ds-text-muted)' }}><Smile className="h-5 w-5" strokeWidth={1.75} /></button>
          <label className="grid h-8 w-8 cursor-pointer place-items-center rounded-full" style={{ color: 'var(--ds-text-muted)' }} aria-label="إرفاق وسيط">
            <Paperclip className="h-5 w-5" strokeWidth={1.75} />
            <input type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setPendingFile(f); e.target.value = ''; }} />
          </label>
          <input dir="rtl" value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب رسالتك..." className="min-w-0 flex-1 bg-transparent text-sm text-right outline-none" />
          <button type="submit" aria-label="إرسال" className="grid h-9 w-9 place-items-center rounded-full" style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}><SendHorizontal className="h-4 w-4 rotate-180" strokeWidth={1.75} /></button>
        </div>
      </form>
    </section>
  );
}
