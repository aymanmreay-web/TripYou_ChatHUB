/**
 * @task مؤلف المحادثة العائم: خط إرسال مؤهل، رد مقتبس، قائمة إرفاق كاملة
 * مستند وصور وفيديو وكاميرا وصوت وجهة اتصال واستطلاع وموقع، وكل ملف
 * يمر بمعاينة إلزامية قبل الإرسال. منشن أعضاء المجموعة بعلامة @.
 */
'use client';

import React, { useState } from 'react';
import {
  BarChart3, Camera, FileText, Image as ImageIcon, MapPin, Mic, Paperclip,
  SendHorizontal, Smile, Square, UserRound, X,
} from 'lucide-react';
import type { V2LineOption, V2Message } from './types';
import { V2MenuItem, V2SmartMenu } from './V2SmartMenu';

export type AttachKind = 'document' | 'media' | 'camera' | 'audio' | 'contact' | 'poll' | 'location';

interface Props {
  text: string; setText: (v: string) => void;
  lines: V2LineOption[]; sendLine: string; setSendLine: (v: string) => void;
  canSend: boolean; recording: boolean;
  quoted?: V2Message | null; onCancelQuote?: () => void;
  mentionNames?: string[];
  onSubmit: (e: React.FormEvent) => void;
  onTogglePicker: () => void; onPickFile: (f: File) => void; onToggleRecord: () => void;
  onAttachKind?: (kind: AttachKind) => void;
}

const ACCEPT: Record<string, string> = {
  document: '*/*', media: 'image/*,video/*', camera: 'image/*', audio: 'audio/*',
};

export function V2Composer(props: Props) {
  const [attachAt, setAttachAt] = useState<{ x: number; y: number } | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [accept, setAccept] = useState('*/*');
  const [capture, setCapture] = useState(false);

  const pickFileKind = (kind: AttachKind) => {
    setAttachAt(null);
    if (kind === 'contact' || kind === 'poll' || kind === 'location') {
      props.onAttachKind?.(kind);
      return;
    }
    setAccept(ACCEPT[kind] || '*/*');
    setCapture(kind === 'camera');
    requestAnimationFrame(() => fileRef.current?.click());
  };

  const mentionQuery = /(?:^|\s)@([\w\u0600-\u06FF]*)$/.exec(props.text)?.[1];
  const mentions = mentionQuery !== undefined && props.mentionNames
    ? props.mentionNames.filter((n) => n.includes(mentionQuery)).slice(0, 6) : [];

  return (
    <div className="p-3 pt-1">
      {props.quoted && (
        <div className="mb-1.5 flex items-start gap-2 rounded-2xl border-r-4 px-3 py-2 text-xs"
          style={{ borderColor: 'var(--ds-accent)', background: 'var(--ds-surface)', color: 'var(--ds-text-muted)' }}>
          <div className="min-w-0 flex-1">
            <div className="truncate font-bold" style={{ color: 'var(--ds-accent)' }}>
              رد على {props.quoted.fromMe ? 'رسالتك' : props.quoted.senderName}
            </div>
            <div className="line-clamp-2 break-words">{props.quoted.body || 'وسيط'}</div>
          </div>
          <button type="button" onClick={props.onCancelQuote} aria-label="إلغاء الرد المقتبس"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border" style={{ borderColor: 'var(--ds-border)' }}>
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      )}
      {mentions.length > 0 && (
        <div className="mb-1.5 flex flex-wrap gap-1.5">
          {mentions.map((name) => (
            <button key={name} type="button"
              onClick={() => props.setText(props.text.replace(/@([\w\u0600-\u06FF]*)$/, `@${name} `))}
              className="min-h-[36px] rounded-full border px-3 py-1 text-xs font-bold"
              style={{ borderColor: 'var(--ds-accent)', color: 'var(--ds-accent)', background: 'var(--ds-surface)' }}>
              @{name}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={props.onSubmit}>
        <div className="flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 shadow-md"
          style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)' }}>
          <select dir="rtl" value={props.sendLine} onChange={(e) => props.setSendLine(e.target.value)} aria-label="خط الإرسال"
            className="min-h-[36px] max-w-[125px] truncate rounded-full border px-2.5 py-1 text-xs font-semibold"
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}>
            {props.lines.map((l) => <option key={l.instanceName} value={l.instanceName}>{l.title}</option>)}
          </select>
          <button type="button" onClick={() => props.onTogglePicker()} aria-label="ملصق وإيموجي"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ color: 'var(--ds-text-muted)' }}>
            <Smile className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </button>
          <button type="button" aria-label="إرفاق"
            onClick={(e) => setAttachAt({ x: e.clientX - 240, y: e.clientY - 380 })}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full" style={{ color: 'var(--ds-text-muted)' }}>
            <Paperclip className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </button>
          <input ref={fileRef} type="file" accept={accept} {...(capture ? { capture: 'environment' as const } : {})}
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) props.onPickFile(f); e.target.value = ''; }} />
          <input dir="rtl" value={props.text} onChange={(e) => props.setText(e.target.value)} placeholder="اكتب رسالتك..."
            className="min-w-0 flex-1 bg-transparent text-right text-sm outline-none" />
          {props.text.trim() ? (
            <button type="submit" aria-label="إرسال" disabled={!props.canSend}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full disabled:opacity-50"
              style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
              <SendHorizontal className="h-4 w-4 rotate-180" strokeWidth={1.75} />
            </button>
          ) : (
            <button type="button" onClick={props.onToggleRecord} aria-label={props.recording ? 'إيقاف التسجيل' : 'تسجيل صوتي'}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full"
              style={{ background: props.recording ? 'var(--ds-danger)' : 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
              {props.recording ? <Square className="h-4 w-4" strokeWidth={1.75} /> : <Mic className="h-4 w-4" strokeWidth={1.75} />}
            </button>
          )}
        </div>
      </form>
      {attachAt && (
        <V2SmartMenu x={attachAt.x} y={attachAt.y} width={240} onClose={() => setAttachAt(null)}>
          <V2MenuItem label="مستند" onClick={() => pickFileKind('document')}><FileText className="h-4 w-4" strokeWidth={1.75} /></V2MenuItem>
          <V2MenuItem label="صور وفيديو" onClick={() => pickFileKind('media')}><ImageIcon className="h-4 w-4" strokeWidth={1.75} /></V2MenuItem>
          <V2MenuItem label="كاميرا" onClick={() => pickFileKind('camera')}><Camera className="h-4 w-4" strokeWidth={1.75} /></V2MenuItem>
          <V2MenuItem label="صوت" onClick={() => pickFileKind('audio')}><Mic className="h-4 w-4" strokeWidth={1.75} /></V2MenuItem>
          <V2MenuItem label="جهة اتصال" onClick={() => pickFileKind('contact')}><UserRound className="h-4 w-4" strokeWidth={1.75} /></V2MenuItem>
          <V2MenuItem label="استطلاع رأي" onClick={() => pickFileKind('poll')}><BarChart3 className="h-4 w-4" strokeWidth={1.75} /></V2MenuItem>
          <V2MenuItem label="موقع" onClick={() => pickFileKind('location')}><MapPin className="h-4 w-4" strokeWidth={1.75} /></V2MenuItem>
        </V2SmartMenu>
      )}
    </div>
  );
}
