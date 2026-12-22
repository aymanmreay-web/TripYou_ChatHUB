/**
 * @task مؤلف المحادثة العائم: خط إرسال مؤهل فقط، منتقي، إرفاق بمعاينة، تسجيل صوتي
 */
'use client';

import React from 'react';
import { Mic, Paperclip, SendHorizontal, Smile, Square } from 'lucide-react';
import type { V2LineOption } from './types';

interface Props {
  text: string; setText: (v: string) => void;
  lines: V2LineOption[]; sendLine: string; setSendLine: (v: string) => void;
  canSend: boolean; recording: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onTogglePicker: () => void; onPickFile: (f: File) => void; onToggleRecord: () => void;
}

export function V2Composer(props: Props) {
  return (
      <form onSubmit={props.onSubmit} className="p-3 pt-1">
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
          <label className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full"
            style={{ color: 'var(--ds-text-muted)' }} aria-label="إرفاق وسيط">
            <Paperclip className="h-[22px] w-[22px]" strokeWidth={1.75} />
            <input type="file" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) props.onPickFile(f); e.target.value = ''; }} />
          </label>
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
  );
}
