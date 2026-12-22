/**
 * @task فقاعة رسالة الواجهة الجديدة: نص ووسائط وصوت وملصق وتفاعلات وحالة إيصال
 * وشاهد حذف بنوعه ووقته. العرض ثابت لا يهتز بطول الاسم أو الكلمة.
 */
'use client';

import React, { useState } from 'react';
import { Ban, Check, CheckCheck, FileText, Forward, MapPin, UserRound } from 'lucide-react';
import type { V2Message } from './types';

interface Props {
  msg: V2Message;
  isGroup: boolean;
  highlighted: boolean;
  onMenu: (msg: V2Message, x: number, y: number) => void;
}

function StatusIcon({ msg }: { msg: V2Message }) {
  if (!msg.fromMe) return null;
  if (msg.status === 'read' || msg.status === 'played') {
    return <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />;
  }
  if (msg.status === 'delivered') return <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />;
  if (msg.status === 'failed') return <span style={{ color: 'var(--ds-danger)' }}>فشل الإرسال</span>;
  return <Check className="h-3.5 w-3.5" strokeWidth={1.75} />;
}

export function V2MessageBubble({ msg, isGroup, highlighted, onMenu }: Props) {
  const openMenu = (x: number, y: number) => { if (!msg.isDeleted) onMenu(msg, x, y); };
  const pressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showReactors, setShowReactors] = useState(false);

  if (msg.isDeleted) {
    return (
      <div
        data-deleted-kind={msg.deletedKind}
        className="max-w-[82%] rounded-2xl border border-dashed px-3.5 py-2 text-xs italic"
        style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)', background: 'var(--ds-surface-muted)' }}
      >
        <span className="flex items-center gap-1.5">
          <Ban className="h-3.5 w-3.5" strokeWidth={1.75} />
          {msg.deletedKind === 'for_me' ? 'حذفتَ هذه الرسالة عندك' : 'حُذفت هذه الرسالة لدى الجميع'}
        </span>
        <div className="mt-1 text-left text-[10px] tabular-nums"><bdi dir="ltr">{msg.timeLabel}</bdi></div>
      </div>
    );
  }

  const trimmed = msg.body.trim();
  const jumbo = trimmed.length > 0 && trimmed.length <= 8 && !/[\w\u0600-\u06FF]/.test(trimmed);

  return (
    <div
      onContextMenu={(e) => { e.preventDefault(); openMenu(e.clientX, e.clientY); }}
      onTouchStart={(e) => {
        const t = e.touches[0];
        pressTimer.current = setTimeout(() => openMenu(t.clientX, t.clientY), 550);
      }}
      onTouchEnd={() => { if (pressTimer.current) clearTimeout(pressTimer.current); }}
      onTouchMove={() => { if (pressTimer.current) clearTimeout(pressTimer.current); }}
      className={msg.mediaType === 'sticker'
        ? 'relative max-w-[82%] select-none'
        : 'relative w-[340px] max-w-[82%] select-none rounded-2xl border px-3.5 py-2.5 shadow-sm'}
      style={msg.mediaType === 'sticker' ? { color: 'var(--ds-text)' } : {
        background: highlighted ? 'var(--ds-accent-soft)' : msg.fromMe ? 'var(--ds-accent-soft)' : 'var(--ds-surface)',
        borderColor: highlighted ? 'var(--ds-accent)' : 'var(--ds-border)',
        color: 'var(--ds-text)',
      }}
    >
      {isGroup && !msg.fromMe && (
        <button type="button" className="mb-1 block max-w-full truncate text-right text-xs font-bold"
          style={{ color: 'var(--ds-accent)' }}
          onClick={(e) => openMenu(e.clientX, e.clientY)}>{msg.senderName}</button>
      )}
      {msg.quoted && (
        <div className="mb-1.5 rounded-xl border-r-4 px-2.5 py-1.5 text-[11px]"
          style={{ borderColor: 'var(--ds-accent)', background: 'var(--ds-surface-muted)', color: 'var(--ds-text-muted)' }}>
          <div className="truncate font-bold" style={{ color: 'var(--ds-accent)' }}>{msg.quoted.senderName}</div>
          <div className="line-clamp-2 break-words">{msg.quoted.body}</div>
        </div>
      )}
      {msg.isForwarded && (
        <div className="mb-1 flex items-center gap-1 text-[11px] italic" style={{ color: 'var(--ds-text-muted)' }}>
          <Forward className="h-3 w-3" strokeWidth={1.75} /> محوّلة
        </div>
      )}
      {msg.mediaType === 'sticker' && msg.mediaUrl && (
        <img src={msg.mediaUrl} alt="ملصق" className="h-[140px] w-[140px] object-contain" />
      )}
      {msg.mediaType === 'image' && msg.mediaUrl && (
        <img src={msg.mediaUrl} alt={msg.body || 'صورة'} className="mb-1.5 max-h-72 w-full rounded-xl object-cover" />
      )}
      {msg.mediaType === 'video' && msg.mediaUrl && (
        <video src={msg.mediaUrl} controls className="mb-1.5 max-h-72 w-full rounded-xl" />
      )}
      {msg.mediaType === 'audio' && msg.mediaUrl && (
        <audio src={msg.mediaUrl} controls className="mb-1.5 w-full" />
      )}
      {msg.mediaType === 'document' && (
        <a href={msg.mediaUrl || undefined} target="_blank" rel="noreferrer"
          className="mb-1.5 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold"
          style={{ borderColor: 'var(--ds-border)', background: 'var(--ds-surface-muted)' }}>
          <FileText className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span className="truncate">{msg.fileName || msg.body || 'مستند'}</span>
        </a>
      )}
      {msg.mediaType === 'location' && (
        <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
          <MapPin className="h-4 w-4" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} /> موقع مُشارك
        </div>
      )}
      {msg.mediaType === 'contact' && (
        <div className="mb-1 flex items-center gap-1.5 text-xs font-bold">
          <UserRound className="h-4 w-4" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} /> جهة اتصال مُشاركة
        </div>
      )}
      {msg.body && (
        <p className={`whitespace-pre-wrap break-words leading-relaxed ${jumbo ? 'text-4xl' : 'text-sm'}`}>{msg.body}</p>
      )}
      {!msg.body && !msg.mediaUrl && msg.mediaType !== 'document' && (
        <p className="text-sm" style={{ color: 'var(--ds-text-muted)' }}>رسالة</p>
      )}
      {msg.signature && (
        <div className="mt-1 text-[11px]" style={{ color: 'var(--ds-text-muted)' }}>{msg.signature}</div>
      )}
      {!!msg.reactions?.length && (
        <div className="mt-1.5">
          <div className="flex flex-wrap gap-1">
            {msg.reactions.map((r) => (
              <button key={r.emoji} type="button" onClick={() => setShowReactors((v) => !v)}
                title={r.names?.join('، ') || undefined}
                className="inline-flex min-h-[28px] items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]"
                style={{ borderColor: r.mine ? 'var(--ds-accent)' : 'var(--ds-border)', background: 'var(--ds-surface)' }}>
                <span>{r.emoji}</span><bdi dir="ltr" className="tabular-nums">{r.count}</bdi>
              </button>
            ))}
          </div>
          {showReactors && (
            <div className="mt-1 space-y-0.5 text-[11px]" style={{ color: 'var(--ds-text-muted)' }}>
              {msg.reactions.map((r) => (
                <div key={r.emoji}>{r.emoji} {r.names?.length ? r.names.join('، ') : 'تفاعل'}</div>
              ))}
            </div>
          )}
        </div>
      )}
      <div className={msg.mediaType === 'sticker'
        ? 'mt-1 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] tabular-nums'
        : 'mt-1.5 flex items-center justify-end gap-1.5 text-[10px] tabular-nums'}
        style={{ color: 'var(--ds-text-muted)', borderColor: 'var(--ds-border)', background: 'var(--ds-surface)' }}>
        {msg.isEdited && <span>معدّلة</span>}
        <bdi dir="ltr">{msg.timeLabel}</bdi>
        <StatusIcon msg={msg} />
      </div>
    </div>
  );
}
