/**
 * @task فقاعة رسالة بمقياس المحاكاة المعتمدة (الجولة 15) حرفياً:
 * عرض موحد min(500px,70%) سطحاً و86% جوالاً، واردة مجموعة تنقص
 * 38/36px لصورة مرسل 28/30px بجانبها واسم ملون لا يتكرر متتالياً،
 * حشوة 7px 11px 5px وزوايا 12px وجهة المرسل 3px، خط 13.4/15.5px
 * بارتفاع سطر 1.65، واردة بيضاء وصادرة خضراء فاتحة، وقت وصحّان
 * أسفلها، وشاهد حذف بنوعه ووقته. الرسالة بلا نص تعرض نوعها الحقيقي
 * (صورة/فيديو/صوت/مستند/ملصق/موقع/جهة/استطلاع) لا كلمة «رسالة».
 */
'use client';

import React, { useState } from 'react';
import {
  Ban, BarChart3, Check, CheckCheck, ChevronDown, FileText, Forward,
  Image as ImageIcon, MapPin, Mic, Sticker, UserRound, Video,
} from 'lucide-react';
import { V2Avatar } from './V2Avatar';
import { WaText, cleanDisplayName } from '../../lib/inbox-v2/waText';
import { V2ContactCard, V2StickerArt } from './V2MessageExtras';
import type { V2Message } from './types';

interface Props {
  msg: V2Message;
  isGroup: boolean;
  compact: boolean;
  showSender: boolean;
  highlighted: boolean;
  onMenu: (msg: V2Message, x: number, y: number) => void;
}

const SENDER_COLORS = ['var(--ds-accent)', 'var(--ds-success)', 'var(--ds-warning)', 'var(--ds-danger)'];
export const senderColor = (key: string) =>
  SENDER_COLORS[key.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % SENDER_COLORS.length];

const TYPE_LABEL: Record<string, { label: string; icon: typeof FileText }> = {
  image: { label: 'صورة', icon: ImageIcon },
  video: { label: 'فيديو', icon: Video },
  audio: { label: 'رسالة صوتية', icon: Mic },
  document: { label: 'مستند', icon: FileText },
  sticker: { label: 'ملصق', icon: Sticker },
  location: { label: 'موقع', icon: MapPin },
  contact: { label: 'جهة اتصال', icon: UserRound },
  poll: { label: 'استطلاع رأي', icon: BarChart3 },
};

function StatusIcon({ msg }: { msg: V2Message }) {
  if (!msg.fromMe) return null;
  if (msg.status === 'read' || msg.status === 'played') {
    return <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />;
  }
  if (msg.status === 'delivered') return <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />;
  if (msg.status === 'failed') return <span style={{ color: 'var(--ds-danger)' }}>فشل الإرسال</span>;
  return <Check className="h-3.5 w-3.5" strokeWidth={1.75} />;
}

export function V2MessageBubble({ msg, isGroup, compact, showSender, highlighted, onMenu }: Props) {
  const openMenu = (x: number, y: number) => { if (!msg.isDeleted) onMenu(msg, x, y); };
  const pressTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showReactors, setShowReactors] = useState(false);
  const groupIn = isGroup && !msg.fromMe;
  const avatar = compact ? 30 : 28;
  // عرض الفقاعة حرفياً من المحاكاة: جوالاً 86% والواردة مجموعة تنقص
  // 36px لصورة المرسل وفجوته، وسطحاً min(500px,70%) وتنقص 38px.
  const bubbleWidth = compact
    ? (groupIn ? 'calc(86% - 36px)' : '86%')
    : (groupIn ? 'min(500px, calc(70% - 38px))' : 'min(500px, 70%)');
  const senderLabel = cleanDisplayName(msg.senderName);
  const fontSize = compact ? 15.5 : 13.4;
  const senderKey = msg.participant || msg.senderName;
  const color = senderColor(senderKey);

  const timeRow = (
    <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] leading-none tabular-nums"
      style={{ color: 'var(--ds-text-muted)' }}>
      {msg.isEdited && <span>معدّلة</span>}
      <bdi dir="ltr">{msg.timeLabel}</bdi>
      <StatusIcon msg={msg} />
    </div>
  );

  if (msg.isDeleted) {
    return (
      <div className={`flex min-w-0 flex-1 items-end ${msg.fromMe ? 'justify-end' : 'justify-start'}`} style={{ gap: compact ? 6 : 10 }}>
        {groupIn && <span className="shrink-0" style={{ width: avatar }} />}
        <div data-deleted-kind={msg.deletedKind} className="min-w-0 border border-dashed italic"
          style={{
            width: bubbleWidth,
            padding: '7px 11px 5px', fontSize, lineHeight: 1.65,
            borderRadius: msg.fromMe ? '12px 12px 12px 3px' : '3px 12px 12px 12px',
            borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)', background: 'var(--ds-surface)',
          }}>
          <span className="flex items-center gap-1.5">
            <Ban className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            {msg.deletedKind === 'for_me' ? 'حذفتَ هذه الرسالة عندك' : 'حُذفت هذه الرسالة لدى الجميع'}
          </span>
          {timeRow}
        </div>
      </div>
    );
  }

  const raw = msg.body.trim();
  const placeholder = raw === '' || raw === 'رسالة' || raw === '(رسالة)';
  const body = placeholder ? '' : msg.body;
  const type = TYPE_LABEL[msg.mediaType || 'text'];
  const jumbo = body.trim().length > 0 && body.trim().length <= 8 && !/[\w\u0600-\u06FF]/.test(body.trim());
  const sticker = msg.mediaType === 'sticker' && msg.mediaUrl;

  return (
    <div className={`flex min-w-0 flex-1 items-end ${msg.fromMe ? 'justify-end' : 'justify-start'}`} style={{ gap: compact ? 6 : 10 }}>
      {groupIn && (
        <span className="shrink-0 self-start" style={{ marginTop: 2 }}>
          <V2Avatar title={senderLabel} size={avatar} fontSize={compact ? 12 : 11} />
        </span>
      )}
      <div
        onContextMenu={(e) => { e.preventDefault(); openMenu(e.clientX, e.clientY); }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          pressTimer.current = setTimeout(() => openMenu(t.clientX, t.clientY), 550);
        }}
        onTouchEnd={() => { if (pressTimer.current) clearTimeout(pressTimer.current); }}
        onTouchMove={() => { if (pressTimer.current) clearTimeout(pressTimer.current); }}
        className="relative min-w-0 select-none"
        style={{
          width: msg.mediaType === 'contact' ? bubbleWidth : 'fit-content',
          maxWidth: bubbleWidth, flex: 'none',
          padding: sticker ? 0 : '7px 11px 5px', paddingInlineEnd: sticker ? 0 : 26, fontSize, lineHeight: 1.65,
          borderRadius: msg.fromMe ? '12px 12px 12px 3px' : '3px 12px 12px 12px',
          background: sticker ? 'transparent'
            : highlighted ? 'var(--ds-accent-soft)'
            : msg.fromMe ? 'var(--ds-bubble-out)' : 'var(--ds-surface)',
          boxShadow: sticker ? 'none' : highlighted ? 'inset 0 0 0 1.5px var(--ds-accent)' : '0 1px 1px color-mix(in srgb, var(--ds-text) 14%, transparent)',
          color: 'var(--ds-text)',
        }}
      >
        {!sticker && !msg.isDeleted && (
          <button type="button" aria-label="قائمة الرسالة" title="قائمة الرسالة"
            onClick={(e) => { e.stopPropagation(); openMenu(e.clientX, e.clientY); }}
            className="absolute top-[2px] z-[2] grid h-[26px] w-[26px] place-items-center rounded-full"
            style={{
              insetInlineEnd: 3,
              background: 'color-mix(in srgb, var(--ds-surface) 72%, transparent)',
              color: 'var(--ds-text-muted)',
            }}>
            <ChevronDown className="h-[14px] w-[14px]" strokeWidth={1.75} />
          </button>
        )}
        {groupIn && showSender && (
          <button type="button" className="block max-w-full truncate text-right font-bold leading-tight"
            style={{ color, fontSize: compact ? 13.5 : 12.5 }}
            onClick={(e) => openMenu(e.clientX, e.clientY)}>{senderLabel}</button>
        )}
        {msg.quoted && (
          <div className="mb-1 rounded-lg border-r-4 px-2 py-1 text-[11.5px] leading-snug"
            style={{ borderColor: 'var(--ds-accent)', background: 'var(--ds-surface-muted)', color: 'var(--ds-text-muted)' }}>
            <div className="truncate font-bold" style={{ color: 'var(--ds-accent)' }}>{msg.quoted.senderName}</div>
            <div className="line-clamp-2 break-words"><WaText text={msg.quoted.body} /></div>
          </div>
        )}
        {msg.isForwarded && (
          <div className="flex items-center gap-1 text-[11px] italic leading-snug" style={{ color: 'var(--ds-text-muted)' }}>
            <Forward className="h-3 w-3" strokeWidth={1.75} /> محوّلة
          </div>
        )}
        {sticker && <V2StickerArt msg={msg} onMenu={openMenu} />}
        {msg.mediaType === 'image' && msg.mediaUrl && (
          <img src={msg.mediaUrl} alt={body || 'صورة'} className="mb-1 max-h-72 w-full rounded-lg object-cover" onError={(e) => { e.currentTarget.outerHTML = '<div style="padding:18px;text-align:center;font-weight:700">صورة غير متاحة حالياً</div>'; }} />
        )}
        {msg.mediaType === 'video' && msg.mediaUrl && (
          <video src={msg.mediaUrl} controls className="mb-1 max-h-72 w-full rounded-lg" />
        )}
        {msg.mediaType === 'audio' && msg.mediaUrl && (
          <audio src={msg.mediaUrl} controls className="mb-1 w-full" />
        )}
        {msg.mediaType === 'document' && (
          <a href={msg.mediaUrl || undefined} target="_blank" rel="noreferrer"
            className="mb-1 flex items-center gap-2 rounded-lg px-2.5 py-2 font-bold"
            style={{ background: 'var(--ds-surface-muted)' }}>
            <FileText className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{msg.fileName || body || 'مستند'}</span>
          </a>
        )}
        {msg.mediaType === 'contact' && <V2ContactCard msg={msg} />}
        {(msg.mediaType === 'location' || msg.mediaType === 'poll') && (
          <div className="flex items-center gap-1.5 font-bold">
            {type && <type.icon className="h-4 w-4 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />}
            <span className="min-w-0 break-words"><WaText text={body || type?.label || ''} /></span>
          </div>
        )}
        {body && msg.mediaType !== 'document' && msg.mediaType !== 'location'
          && msg.mediaType !== 'contact' && msg.mediaType !== 'poll' && (
          <p className={`whitespace-pre-wrap break-words ${jumbo ? 'text-4xl leading-tight' : ''}`}><WaText text={body} /></p>
        )}
        {!body && !msg.mediaUrl && msg.mediaType !== 'document'
          && msg.mediaType !== 'location' && msg.mediaType !== 'contact' && msg.mediaType !== 'poll' && (
          <p className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--ds-text-muted)' }}>
            {type
              ? <><type.icon className="h-4 w-4 shrink-0" strokeWidth={1.75} style={{ color: 'var(--ds-accent)' }} />{type.label}</>
              : 'محتوى غير مدعوم'}
          </p>
        )}
        {msg.signature && (
          <div className="mt-1.5 border-t border-dashed pt-1 text-[11px] leading-snug"
            style={{ borderColor: 'color-mix(in srgb, var(--ds-text) 25%, transparent)', color: 'var(--ds-text-muted)' }}>
            {msg.signature}
          </div>
        )}
        {!!msg.reactions?.length && (
          <div className="mt-1">
            <div className="flex flex-wrap gap-1">
              {msg.reactions.map((r) => (
                <button key={r.emoji} type="button" onClick={() => setShowReactors((v) => !v)}
                  title={r.names?.join('، ') || undefined}
                  className="inline-flex min-h-[26px] items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-none"
                  style={{ borderColor: r.mine ? 'var(--ds-accent)' : 'var(--ds-border)', background: 'var(--ds-surface)' }}>
                  <span>{r.emoji}</span><bdi dir="ltr" className="tabular-nums">{r.count}</bdi>
                </button>
              ))}
            </div>
            {showReactors && (
              <div className="mt-1 space-y-0.5 text-[11px] leading-snug" style={{ color: 'var(--ds-text-muted)' }}>
                {msg.reactions.map((r) => (
                  <div key={r.emoji}>{r.emoji} {r.names?.length ? r.names.join('، ') : 'تفاعل'}</div>
                ))}
              </div>
            )}
          </div>
        )}
        {sticker ? (
          <div className="mt-1 inline-flex rounded-full px-2.5 py-1 [&_*]:!text-[var(--ds-on-color)]" style={{ background: 'var(--ds-backdrop)', color: 'var(--ds-on-color)' }}>{timeRow}</div>
        ) : timeRow}
      </div>
    </div>
  );
}
