/**
 * @task مؤلف المحادثة وشريط إرساله كما المحاكاة: شريط 40px بحبة خط وملصقات وردود جاهزة،
 * كبسولة 27px بارتفاع 56px وميكروفون/إرسال 44/50px، إرفاق بمعاينة إلزامية ومنشن ولوحة تسجيل.
 */
'use client';
import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3, Camera, ChevronDown, FileText, Image as ImageIcon, MapPin, Mic,
  AudioLines, Paperclip, Pause, Play, SendHorizontal, Smile, Sticker, Trash2, UserRound, X, Zap,
} from 'lucide-react';
import type { V2LineOption, V2Message } from './types';
import { V2MenuItem, V2SheetItem, V2SmartMenu } from './V2SmartMenu';
export type AttachKind = 'document' | 'media' | 'camera' | 'audio' | 'contact' | 'poll' | 'sticker' | 'location';
interface Props {
  text: string; setText: (v: string) => void;
  lines: V2LineOption[]; sendLine: string; setSendLine: (v: string) => void;
  canSend: boolean; recording: boolean; compact: boolean;
  quoted?: V2Message | null; onCancelQuote?: () => void;
  mentionNames?: string[];
  onSubmit: (e: React.FormEvent) => void;
  onTogglePicker: () => void; onPickFile: (f: File) => void; onToggleRecord: () => void;
  onCancelRecord?: () => void; onPauseRecord?: (paused: boolean) => void;
  onAttachKind?: (kind: AttachKind) => void;
}
const ACCEPT: Record<string, string> = { document: '*/*', media: 'image/*,video/*', camera: 'image/*', audio: 'audio/*' };
interface Canned { id: string; title: string; body: string }
export function V2Composer(props: Props) {
  const { compact } = props;
  const [attachAt, setAttachAt] = useState<{ x: number; y: number } | null>(null); const [quickAt, setQuickAt] = useState<{ x: number; y: number } | null>(null);
  const [canned, setCanned] = useState<Canned[] | null>(null); const [mentionIdx, setMentionIdx] = useState(0);
  const [mentionOff, setMentionOff] = useState(false); const [recSecs, setRecSecs] = useState(0); const [recPaused, setRecPaused] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [accept, setAccept] = useState('*/*'); const [capture, setCapture] = useState(false);
  useEffect(() => {
    if (!props.recording) { setRecSecs(0); setRecPaused(false); return; }
    if (recPaused) return;
    const t = setInterval(() => setRecSecs((v) => v + 1), 1000);
    return () => clearInterval(t);
  }, [props.recording, recPaused]);
  const pickFileKind = (kind: AttachKind) => {
    setAttachAt(null); if (kind === 'sticker') { props.onTogglePicker(); return; }
    if (kind === 'contact' || kind === 'poll' || kind === 'location') { props.onAttachKind?.(kind); return; }
    // ضبط السمات على العنصر نفسه والنقر فوراً داخل إيماءة المستخدم:
    // تأجيل النقر بإطار رسوم كان يحجب منتقي الملفات على الجوال.
    const input = fileRef.current;
    if (!input) return;
    input.accept = ACCEPT[kind] || '*/*';
    if (kind === 'camera') input.setAttribute('capture', 'environment');
    else input.removeAttribute('capture');
    setAccept(input.accept); setCapture(kind === 'camera');
    input.click();
  };
  const mentionQuery = /(?:^|\s)@([\w\u0600-\u06FF]*)$/.exec(props.text)?.[1];
  const mentions = !mentionOff && mentionQuery !== undefined && props.mentionNames
    ? props.mentionNames.filter((n) => n.includes(mentionQuery)).slice(0, 6) : [];
  useEffect(() => { setMentionIdx(0); setMentionOff(false); }, [mentionQuery]); useEffect(() => { if (!props.text && textRef.current) textRef.current.style.height = 'auto'; }, [props.text]);
  const applyMention = (name: string) => props.setText(props.text.replace(/@([\w\u0600-\u06FF]*)$/, `@${name} `));
  const openQuick = async (x: number, y: number) => {
    setQuickAt({ x, y });
    if (canned) return;
    const rows = await fetch('/api/canned-responses')
      .then((r) => r.json()).then((j) => (Array.isArray(j.data) ? j.data : []))
      .catch(() => []);
    setCanned(rows);
  };
  const insertCanned = (row: Canned) => {
    setQuickAt(null);
    props.setText(props.text.trim() ? `${props.text.trim()} ${row.body}` : row.body);
    void fetch('/api/canned-responses', { method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: row.id, action: 'use' }) }).catch(() => {});
    textRef.current?.focus();
  };
  const side = compact ? 8 : 14;
  const sbBtn: React.CSSProperties = {
    minHeight: compact ? 40 : 32, padding: '0 10px', gap: 5, fontSize: 12, fontWeight: 700,
    borderRadius: 999, color: 'var(--ds-text-muted)', background: 'transparent',
  };
  const capBtn = 'grid shrink-0 place-items-center rounded-full';
  const capBtnStyle: React.CSSProperties = { width: 40, height: 40, color: 'var(--ds-text-muted)' };
  const sendSize = compact ? 50 : 44;
  const recTime = `${Math.floor(recSecs / 60)}:${String(recSecs % 60).padStart(2, '0')}`;
  return (
    <div className="relative shrink-0" style={{ background: 'var(--ds-chat-bg)', paddingBottom: `calc(${compact ? 8 : 12}px + env(safe-area-inset-bottom))` }}>
      {mentions.length > 0 && (
        <div role="listbox" aria-label="اختيار عضو لذكره"
          className="absolute z-[48] overflow-y-auto border p-1.5"
          style={{  insetInline: side, bottom: 'calc(100% + 2px)', maxHeight: 264, borderRadius: 16, background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', boxShadow: '0 18px 44px color-mix(in srgb, var(--ds-text) 28%, transparent)',  }}>
          {mentions.map((name, i) => (
            <button key={name} type="button" role="option" aria-selected={i === mentionIdx} onMouseEnter={() => setMentionIdx(i)} onClick={() => applyMention(name)}
              className="flex w-full items-center gap-2.5 text-right"
              style={{  minHeight: compact ? 56 : 48, padding: '6px 9px', borderRadius: 11, background: i === mentionIdx ? 'var(--ds-accent-soft)' : 'transparent',  }}>
              <span aria-hidden className="grid shrink-0 place-items-center rounded-full font-bold" style={{ width: 36, height: 36, background: 'var(--ds-accent-soft)', color: 'var(--ds-accent)' }}>
                {name.trim().charAt(0)}
              </span>
              <span className="truncate text-[13.5px] font-bold">@{name}</span>
            </button>
          ))}
        </div>
      )}
      {props.quoted && (
        <div className="flex items-center gap-2 border"
          style={{  margin: `8px ${compact ? 12 : 16}px 0`, padding: '6px 11px', borderRadius: 14, borderInlineStart: '3px solid var(--ds-accent)', fontSize: 12, background: 'color-mix(in srgb, var(--ds-surface) 90%, transparent)', borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)',  }}>
          <b className="shrink-0" style={{ color: 'var(--ds-accent)' }}>
            {props.quoted.fromMe ? 'أنت' : props.quoted.senderName}
          </b>
          <span className="min-w-0 flex-1 truncate">{props.quoted.body || 'وسيط'}</span>
          <button type="button" onClick={props.onCancelQuote} aria-label="إلغاء الرد المقتبس" className="grid shrink-0 place-items-center rounded-full" style={{ width: 28, height: 28, color: 'var(--ds-text-muted)' }}>
            <X className="h-[15px] w-[15px]" strokeWidth={1.75} />
          </button>
        </div>
      )}
      {/* شريط الإرسال الضيق كما في المحاكاة: خط، فاصل، ملصقات، ردود جاهزة، تلميح */}
      <div role="toolbar" aria-label="شريط عناصر الإرسال"
        className="flex items-center overflow-x-auto border"
        style={{  margin: `8px ${compact ? 10 : 16}px 0`, marginInlineEnd: 'auto', width: 'fit-content', maxWidth: `calc(100% - ${compact ? 20 : 32}px)`, padding: '2px 5px', gap: 2, minHeight: 40, borderRadius: 999, borderColor: 'color-mix(in srgb, var(--ds-border) 75%, transparent)', background: 'color-mix(in srgb, var(--ds-surface) 82%, transparent)', boxShadow: '0 4px 16px color-mix(in srgb, var(--ds-text) 10%, transparent)',  }}>
        <span className="inline-flex shrink-0 items-center border font-bold" style={{  gap: 6, padding: '0 11px', minHeight: 32, borderRadius: 999, fontSize: 12, background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)',  }}>
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: props.canSend ? 'var(--ds-success)' : 'var(--ds-danger)' }} />
          <select dir="rtl" value={props.sendLine} aria-label="خط الإرسال" title="خط الإرسال — اضغط لاختيار الخط الذي تُرسل منه" onChange={(e) => props.setSendLine(e.target.value)}
            className="max-w-[150px] cursor-pointer appearance-none truncate bg-transparent font-bold outline-none"
            style={{ fontSize: 12, color: 'var(--ds-text)' }}>
            {props.lines.length === 0 && <option value="">لا خط متصل</option>}
            {props.lines.map((l) => <option key={l.instanceName} value={l.instanceName}>{l.title}</option>)}
          </select>
          <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-text-muted)' }} />
        </span>
        <span aria-hidden className="shrink-0" style={{ width: 1, height: 20, margin: '0 3px', background: 'var(--ds-border)' }} />
        <button type="button" title="الملصقات" aria-haspopup="true" className="inline-flex shrink-0 items-center" style={sbBtn} onClick={props.onTogglePicker}>
          <Sticker className="h-5 w-5" strokeWidth={1.75} />
          {!compact && <span>ملصقات</span>}
        </button>
        <button type="button" title="الردود الجاهزة" aria-haspopup="true" className="inline-flex shrink-0 items-center" style={sbBtn} onClick={(e) => openQuick(e.clientX - 280, e.clientY)}>
          <Zap className="h-5 w-5" strokeWidth={1.75} />
          {!compact && <span>ردود جاهزة</span>}
        </button>
      </div>
      {props.recording ? (
        <div role="group" aria-label="جارٍ تسجيل رسالة صوتية"
          className="flex items-center border"
          style={{  margin: `8px ${side}px 0`, padding: '5px 6px', gap: 8, minHeight: 56, borderRadius: 27, background: 'var(--ds-surface)', borderColor: 'var(--ds-border)',  }}>
          <button type="button" aria-label="إلغاء التسجيل" title="إلغاء التسجيل" className={capBtn} style={{ ...capBtnStyle, color: 'var(--ds-danger)' }} onClick={props.onCancelRecord}>
            <Trash2 className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </button>
          <span aria-hidden className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full" style={{ background: 'var(--ds-danger)' }} />
          <span className="shrink-0 text-sm font-bold tabular-nums"><bdi dir="ltr">{recTime}</bdi></span>
          <span className="min-w-0 flex-1 truncate text-xs" style={{ color: 'var(--ds-text-muted)' }}>
            {recPaused ? 'التسجيل متوقف مؤقتاً' : 'جارٍ التسجيل...'}
          </span>
          <button type="button" aria-label={recPaused ? 'استئناف التسجيل' : 'إيقاف مؤقت'}
            title={recPaused ? 'استئناف التسجيل' : 'إيقاف مؤقت'} className={capBtn} style={capBtnStyle}
            onClick={() => { const v = !recPaused; setRecPaused(v); props.onPauseRecord?.(v); }}>
            {recPaused
              ? <Play className="h-[22px] w-[22px]" strokeWidth={1.75} fill="currentColor" />
              : <Pause className="h-[22px] w-[22px]" strokeWidth={1.75} fill="currentColor" />}
          </button>
          <button type="button" aria-label="إيقاف وإرسال" title="إيقاف وإرسال"
            className="grid shrink-0 place-items-center rounded-full"
            style={{ width: sendSize, height: sendSize, background: 'var(--ds-success)', color: 'var(--ds-on-accent)' }}
            onClick={props.onToggleRecord}>
            <SendHorizontal className="h-[22px] w-[22px] -scale-x-100" strokeWidth={1.75} />
          </button>
        </div>
      ) : (
        <form onSubmit={props.onSubmit} className="flex items-end border"
          style={{  margin: `8px ${side}px 0`, padding: '5px 6px', gap: 3, minHeight: 56, borderRadius: 27, background: 'var(--ds-surface)', borderColor: 'color-mix(in srgb, var(--ds-border) 80%, transparent)', boxShadow: '0 10px 30px color-mix(in srgb, var(--ds-text) 16%, transparent)',  }}>
          {props.text.trim() ? (
            <button type="submit" aria-label="إرسال" title="إرسال" disabled={!props.canSend}
              className="grid shrink-0 place-items-center rounded-full disabled:opacity-50"
              style={{ width: sendSize, height: sendSize, background: 'var(--ds-success)', color: 'var(--ds-on-accent)' }}>
              <SendHorizontal className="h-[22px] w-[22px] -scale-x-100" strokeWidth={1.75} />
            </button>
          ) : (
            <button type="button" aria-label="تسجيل رسالة صوتية" title="تسجيل رسالة صوتية"
              className="grid shrink-0 place-items-center rounded-full"
              style={{ width: sendSize, height: sendSize, background: 'var(--ds-success)', color: 'var(--ds-on-accent)' }}
              onClick={props.onToggleRecord}>
              <Mic className="h-[22px] w-[22px]" strokeWidth={1.75} />
            </button>
          )}
          <textarea ref={textRef} dir="rtl" rows={1} value={props.text} placeholder={compact ? 'اكتب رسالتك...' : 'اكتب رسالتك... ( / للردود الجاهزة )'} aria-label="نص الرسالة" onChange={(e) => {
              const v = e.target.value;
              if (v === '/' && !props.text) {
                const r = e.target.getBoundingClientRect();
                openQuick(r.left, r.top);
                return;
              }
              props.setText(v);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 118)}px`;
            }}
            onKeyDown={(e) => {
              if (mentions.length > 0) {
                if (e.key === 'ArrowDown') { e.preventDefault(); setMentionIdx((i) => (i + 1) % mentions.length); return; }
                if (e.key === 'ArrowUp') { e.preventDefault(); setMentionIdx((i) => (i - 1 + mentions.length) % mentions.length); return; }
                if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); applyMention(mentions[mentionIdx]); return; }
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMentionOff(true); return; }
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                (e.target as HTMLTextAreaElement).form?.requestSubmit();
              }
            }}
            className="min-w-0 flex-1 resize-none bg-transparent text-right outline-none"
            style={{  minHeight: 42, maxHeight: 118, padding: '10px 8px', borderRadius: 20, fontSize: compact ? 16 : 13.4, lineHeight: 1.55, color: 'var(--ds-text)',  }} />
          <button type="button" aria-label="الإيموجي والملصقات وGIF" title="الإيموجي والملصقات وGIF" className={capBtn} style={capBtnStyle} onClick={props.onTogglePicker}>
            <Smile className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </button>
          <button type="button" aria-label="إرفاق" title="إرفاق" aria-haspopup="true" className={capBtn} style={capBtnStyle} onClick={(e) => setAttachAt({ x: e.clientX - 240, y: e.clientY })}>
            <Paperclip className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </button>
          <input ref={fileRef} type="file" accept={accept} {...(capture ? { capture: 'environment' as const } : {})} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) props.onPickFile(f); e.target.value = ''; }} />
        </form>
      )}
      {attachAt && (
        <V2SmartMenu x={attachAt.x} y={attachAt.y} width={300} onClose={() => setAttachAt(null)}>
          <div className="px-2 pb-1 pt-1 text-[15px] font-extrabold" style={{ color: 'var(--ds-text-muted)' }}>إرفاق</div>
          {([
            ['document', 'مستند', 'معاينة واعتماد قبل الإرسال', 'var(--ds-sheet-violet)', FileText],
            ['media', 'صور وفيديو', 'معاينة وتعديل وتعليق قبل الإرسال', 'var(--ds-sheet-blue)', ImageIcon],
            ['camera', 'كاميرا', 'التقاط ومعاينة قبل الإرسال', 'var(--ds-sheet-pink)', Camera],
            ['audio', 'صوت', 'ملف صوتي أو رسالة صوتية', 'var(--ds-sheet-orange)', AudioLines],
            ['contact', 'جهة اتصال', 'مشاركة بطاقة جهة اتصال', 'var(--ds-sheet-cyan)', UserRound],
            ['poll', 'استطلاع رأي', 'سؤال وخيارات للتصويت', 'var(--ds-sheet-amber)', BarChart3],
            ['sticker', 'ملصق جديد', 'اختر ملصقاً لإرساله', 'var(--ds-sheet-green)', Sticker],
          ] as const).map(([kind, label, desc, color, Icon]) => (
            <V2SheetItem key={kind} label={label} desc={desc} color={color} onClick={() => pickFileKind(kind)}>
              <Icon className="h-[22px] w-[22px]" strokeWidth={1.75} />
            </V2SheetItem>
          ))}
          <div aria-hidden className="mx-2 my-1 border-t" style={{ borderColor: 'var(--ds-border)' }} />
          <V2SheetItem label="الموقع" desc="مشاركة موقع الفندق" color="var(--ds-sheet-location)" onClick={() => pickFileKind('location')}>
            <MapPin className="h-[22px] w-[22px]" strokeWidth={1.75} />
          </V2SheetItem>
        </V2SmartMenu>
      )}
      {quickAt && (
        <V2SmartMenu x={quickAt.x} y={quickAt.y} width={280} onClose={() => setQuickAt(null)}>
          {canned === null && <div className="px-2 py-1.5 text-xs" style={{ color: 'var(--ds-text-muted)' }}>جارٍ التحميل...</div>}
          {canned?.length === 0 && <div className="px-2 py-1.5 text-xs" style={{ color: 'var(--ds-text-muted)' }}>لا ردود جاهزة بعد</div>}
          {canned?.map((row) => (
            <V2MenuItem key={row.id} label={row.title} onClick={() => insertCanned(row)}>
              <Zap className="h-4 w-4 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-warning)' }} />
            </V2MenuItem>
          ))}
        </V2SmartMenu>
      )}
    </div>
  );
}
