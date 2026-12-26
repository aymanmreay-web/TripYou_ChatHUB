'use client';

/**
 * فقاعة ألبوم صور واحدة (تسليم ChatHUB v2، البند 1): تجمع صور الألبوم
 * المتتالية في شبكة واحدة كما في واتساب (2 بجانب بعض، 3 كبيرة + اثنتان،
 * 4 فأكثر شبكة 2×2 مع عدّاد +N على الخلية الأخيرة)، والضغط على أي صورة
 * يفتح MediaLightbox بقائمة الألبوم كاملة مع تنقّل سابق/لاحق.
 * التوقيع — عند وجوده — كتلة منفصلة في الفردية الصادرة فقط كما في
 * الفقاعة المفردة حرفياً، وسطر التعريف من آخر صورة في الألبوم.
 */
import React, { useMemo } from 'react';
import { Image as ImageIcon } from 'lucide-react';
import { getProxiedUrl } from '../../../lib/inbox/messages';
import { resolveDisplayMessage, parseSignatureLine } from '../../../lib/inbox/messageDisplay';
import { renderWhatsAppText } from '../../../lib/inbox/whatsappText';
import { senderAvatarSrc } from '../../../lib/inbox/senderAvatar';
import { MessageStatusTicks } from './MessageStatus';
import { Avatar } from '../../ui';
import type { ChatMessage } from '../../../types';
import type { MessageBubbleActions, MessageGroupPosition } from './MessageBubble';

export interface AlbumBubbleProps {
  messages: ChatMessage[];
  convLineId?: string;
  convIsGroup: boolean;
  fallbackInstance: string;
  actions: MessageBubbleActions;
  /** موضع الألبوم داخل مجموعته البصرية — الاسم على الأول والتعريف على الأخير */
  groupPosition?: MessageGroupPosition;
  /** WP6: أول وحدة في سلسلة مرسل واحد داخل مجموعة (لصورة المرسل) */
  isGroupFirst?: boolean;
}

interface AlbumItem {
  msg: ChatMessage;
  src: string | null;
}

export function AlbumBubble({
  messages, convLineId, convIsGroup, fallbackInstance, actions,
  groupPosition = 'single', isGroupFirst,
}: AlbumBubbleProps) {
  const { setLightboxMedia } = actions;
  const first = messages[0];
  const last = messages[messages.length - 1];
  const isOut = last.direction === 'out';
  const showSenderName = groupPosition === 'single' || groupPosition === 'first';
  const showMeta = groupPosition === 'single' || groupPosition === 'last';

  const items: AlbumItem[] = useMemo(
    () =>
      messages.map((msg) => {
        const effectiveInstance = msg.line_id || convLineId || fallbackInstance;
        const proxied = msg.msg_key_id
          ? (getProxiedUrl(undefined, effectiveInstance, msg.msg_key_id, msg.body || 'image.jpg') ?? null)
          : (msg.media_url || null);
        return { msg, src: proxied };
      }),
    [messages, convLineId, fallbackInstance]
  );

  // التعليق المرافق للألبوم: نص آخر صورة تحمل نصاً (كما يصل من واتساب)
  const caption = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const body = resolveDisplayMessage(messages[i]).body?.trim();
      if (body) return resolveDisplayMessage(messages[i]);
    }
    return null;
  }, [messages]);

  const lastDisplay = useMemo(() => resolveDisplayMessage(last), [last]);
  const sigParts = useMemo(
    () => parseSignatureLine(caption?.signature ?? lastDisplay.signature),
    [caption, lastDisplay]
  );

  const openAt = (idx: number) => {
    const playable = items.filter((it) => it.src);
    if (playable.length === 0) return;
    const clicked = items[idx];
    const start = Math.max(0, playable.findIndex((it) => it.msg.id === clicked.msg.id));
    const list = playable.map((it) => ({
      type: 'image' as const,
      src: it.src as string,
      caption: it.msg.body,
    }));
    setLightboxMedia({
      type: 'image',
      src: list[start].src,
      caption: list[start].caption,
      items: list,
      index: start,
    });
  };

  const visible = items.slice(0, 4);
  const extra = items.length - 4;

  return (
    <div
      id={`msg-${first.id}`}
      className={`flex flex-col ${isOut ? 'items-end' : 'items-start'} group/msg relative select-none`}
    >
      <div className={`msg-row w-full flex items-end gap-2 ${isOut ? 'flex-row-reverse' : ''}`}>
        {convIsGroup && !isOut && isGroupFirst ? (
          <Avatar
            name={first.sender_name || ''}
            seed={first.key_participant || first.sender_name || ''}
            size={32}
            shape="circle"
            src={senderAvatarSrc(first, convLineId, fallbackInstance)}
            className="bubble-avatar shrink-0"
          />
        ) : convIsGroup && !isOut ? (
          <div className="bubble-avatar h-8 w-8 shrink-0" aria-hidden="true" />
        ) : null}

        <div
          className={`msg-body min-w-[84px] max-w-bubble bubble-pad text-base-ui leading-[1.55] ${
            isOut ? 'bubble-user' : 'bubble-peer'
          }`}
        >
          {!isOut && convIsGroup && showSenderName && (
            <div className="bubble-sender-name text-[11px] font-bold text-[var(--accent)] mb-1">{first.sender_name}</div>
          )}

          {/* شبكة الألبوم — حتى 4 خلايا مرئية والباقي بعدّاد +N */}
          <div
            className={`grid gap-1 w-[min(260px,100%)] max-w-full overflow-hidden rounded-2xl ${
              items.length === 2 ? 'grid-cols-2 h-48' : 'grid-cols-2 grid-rows-2 h-52'
            }`}
            role="group"
            aria-label={`ألبوم صور — ${items.length} صور`}
          >
            {visible.map((it, i) => {
              const isLastVisible = i === visible.length - 1;
              return (
                <button
                  key={it.msg.id}
                  type="button"
                  onClick={() => openAt(i)}
                  title="اضغط لعرض الألبوم كاملاً"
                  className={`relative overflow-hidden bg-[color-mix(in_srgb,var(--bg-main)_30%,transparent)] border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] cursor-pointer hover:opacity-95 transition-opacity ${
                    items.length === 3 && i === 0 ? 'row-span-2' : ''
                  }`}
                >
                  {it.src ? (
                    <img
                      src={it.src}
                      alt={`صورة ${i + 1} من الألبوم`}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      onError={(e) => {
                        const img = e.target as HTMLImageElement;
                        if (it.msg.media_url && img.src !== it.msg.media_url) {
                          img.src = it.msg.media_url;
                        } else {
                          img.style.display = 'none';
                        }
                      }}
                    />
                  ) : (
                    <span className="w-full h-full flex items-center justify-center text-[var(--accent)]">
                      <ImageIcon className="w-6 h-6" />
                    </span>
                  )}
                  {isLastVisible && extra > 0 && (
                    <span className="absolute inset-0 bg-[color-mix(in_srgb,var(--bg-main)_60%,transparent)] text-[var(--ds-on-accent)] flex items-center justify-center text-lg font-bold tabular-nums">
                      +{extra}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* تعليق الألبوم (نص آخر صورة حاملة للنص) */}
          {caption && (
            <p dir="auto" className="whitespace-pre-wrap mt-1">{renderWhatsAppText(caption.body)}</p>
          )}

          {/* التوقيع المنفصل — الفردية الصادرة فقط، أبداً في المجموعات */}
          {!convIsGroup && isOut && sigParts && (
            <div className="mt-2 px-2.5 py-2 rounded-xl bg-[color-mix(in_srgb,var(--ds-on-accent)_15%,transparent)] border-t border-dashed border-[color-mix(in_srgb,var(--ds-on-accent)_40%,transparent)] text-[11.5px] leading-snug text-right">
              <div className="flex items-center gap-1.5 font-bold text-[var(--ds-on-accent)]">
                <span>✓</span>
                <span>{sigParts.name}</span>
              </div>
              {sigParts.lineLabel && (
                <div className="text-[11px] opacity-90 mt-0.5">{sigParts.lineLabel}</div>
              )}
            </div>
          )}

          {showMeta && (
            <div className="flex items-center justify-end gap-1.5 text-[10px] mt-1.5 opacity-75 tabular-nums">
              {sigParts && (
                <span className="flex items-center gap-1.5 text-micro opacity-90 flex-1 min-w-0">
                  <Avatar name={sigParts.name} size={18} shape="circle" className="shrink-0" />
                  <span className="truncate font-medium">{sigParts.name}</span>
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--primary)]" aria-hidden />
                  {sigParts.lineLabel && <span className="truncate">{sigParts.lineLabel}</span>}
                </span>
              )}
              <span>{last.created_at}</span>
              {isOut && <MessageStatusTicks status={last.status} />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
