/* نسخة شجرة الجوال المستقلة (المرحلة صفر): مطابقة سلوكياً لنسخة اللابتوب عند الفصل، وتتباعد لاحقاً بقياسات التخيلية. لا تستورد من شجرة اللابتوب. */
'use client';

/**
 * معرض وسائط المحادثة (مطابقة واتساب — بند 1): قسم موحّد لسطح
 * المكتب والجوال يعرض وسائط المحادثة ومستنداتها وروابطها وصوتياتها
 * من الرسائل المخزّنة (مسار /api/conversations/media-gallery)
 * بتبويبات وعدّادات — لا من الرسائل المحمّلة في الشاشة فقط.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Image as ImageIcon, Link2, Music, Video } from 'lucide-react';
import { Segmented } from '../../ui';
import {
  mediaFileName, type ConversationGallery, type GalleryMediaItem,
} from '../../../lib/inbox/mediaGallery';
import type { PanelMediaItem } from './ConversationInfoPanel';

type GalleryTab = 'media' | 'docs' | 'links' | 'audio';

export function MediaGallerySection({
  chatJid,
  onMediaItemClick,
}: {
  chatJid: string;
  onMediaItemClick?: (item: PanelMediaItem) => void;
}) {
  const [gallery, setGallery] = useState<ConversationGallery | null>(null);
  const [state, setState] = useState<'loading' | 'error' | 'done'>('loading');
  const [tab, setTab] = useState<GalleryTab>('media');
  const requestedFor = React.useRef<string | null>(null);

  useEffect(() => {
    if (!chatJid || requestedFor.current === chatJid) return;
    requestedFor.current = chatJid;
    let alive = true;
    setState('loading');
    setGallery(null);
    setTab('media');
    fetch(`/api/conversations/media-gallery?chat_jid=${encodeURIComponent(chatJid)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!alive) return;
        if (json?.gallery) {
          setGallery(json.gallery);
          setState('done');
        } else {
          setState('error');
        }
      })
      .catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
  }, [chatJid]);

  const counts = gallery?.counts;
  const tabs = useMemo(
    () => [
      { value: 'media', label: `وسائط${counts ? ` (${counts.media})` : ''}` },
      { value: 'docs', label: `مستندات${counts ? ` (${counts.docs})` : ''}` },
      { value: 'links', label: `روابط${counts ? ` (${counts.links})` : ''}` },
      { value: 'audio', label: `صوتيات${counts ? ` (${counts.audio})` : ''}` },
    ],
    [counts]
  );

  const mediaCell = (m: GalleryMediaItem) => {
    const clickable = (m.kind === 'image' || m.kind === 'video') && !!onMediaItemClick;
    const inner =
      m.kind === 'image' ? (
        <img src={m.url} alt="" className="w-full h-full object-cover" loading="lazy" />
      ) : (
        <span className="w-full h-full flex items-center justify-center bg-[var(--card-surface)] text-[var(--text-muted)]">
          {m.kind === 'video' ? <Video className="w-5 h-5" /> : m.kind === 'document' ? <FileText className="w-5 h-5" /> : m.kind === 'audio' ? <Music className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}
        </span>
      );
    const cls = 'aspect-square overflow-hidden rounded-lg block w-full';
    return clickable ? (
      <button
        key={m.id}
        type="button"
        aria-label={m.kind === 'video' ? 'فيديو' : 'صورة'}
        onClick={() => onMediaItemClick?.({ id: m.id, kind: m.kind, url: m.url })}
        className={`${cls} p-0 cursor-pointer`}
      >
        {inner}
      </button>
    ) : (
      <div key={m.id} className={cls}>{inner}</div>
    );
  };

  return (
    <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-1">
        <h3 className="flex items-center gap-1.5 text-list font-bold text-[var(--text-main)]">
          <span className="text-[var(--text-muted)]"><ImageIcon className="w-4 h-4" /></span>
          الوسائط والروابط والمستندات
          {counts && counts.total > 0 ? ` (${counts.total})` : ''}
        </h3>
      </div>
      <div className="px-3.5 pb-3 pt-1">
        {state === 'loading' && (
          <p className="py-3 text-meta text-[var(--text-muted)] text-center">جارٍ تحميل المعرض…</p>
        )}
        {state === 'error' && (
          <p className="py-3 text-meta text-[var(--text-muted)] text-center">تعذّر تحميل المعرض</p>
        )}
        {state === 'done' && gallery && (
          <>
            <Segmented
              block
              ariaLabel="أقسام المعرض"
              value={tab}
              onChange={(v) => setTab(v as GalleryTab)}
              options={tabs}
            />
            <div className="mt-2.5">
              {tab === 'media' &&
                (gallery.media.length > 0 ? (
                  <div className="grid grid-cols-4 gap-1.5">{gallery.media.slice(0, 60).map(mediaCell)}</div>
                ) : (
                  <p className="py-3 text-meta text-[var(--text-muted)] text-center">لا وسائط في هذه المحادثة بعد</p>
                ))}
              {tab === 'docs' &&
                (gallery.docs.length > 0 ? (
                  <div className="space-y-1.5">
                    {gallery.docs.slice(0, 60).map((d) => (
                      <a
                        key={d.id}
                        href={d.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2 rounded-xl bg-[var(--card-surface)] border border-[var(--border-subtle)] px-2.5 py-2"
                      >
                        <FileText className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                        <span className="flex-1 min-w-0">
                          <span className="block truncate text-list text-[var(--text-main)]">
                            <bdi dir="ltr">{mediaFileName(d.url)}</bdi>
                          </span>
                          <span className="block text-meta text-[var(--text-muted)]">
                            {d.senderName || ''} · {new Date(d.createdAt).toLocaleDateString('ar-SY-u-nu-latn')}
                          </span>
                        </span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="py-3 text-meta text-[var(--text-muted)] text-center">لا مستندات في هذه المحادثة بعد</p>
                ))}
              {tab === 'links' &&
                (gallery.links.length > 0 ? (
                  <div className="space-y-1.5">
                    {gallery.links.slice(0, 60).map((l) => (
                      <a
                        key={l.id}
                        href={l.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-2 rounded-xl bg-[var(--card-surface)] border border-[var(--border-subtle)] px-2.5 py-2"
                      >
                        <Link2 className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                        <span className="flex-1 min-w-0">
                          <span className="block truncate text-list text-[var(--primary)]">
                            <bdi dir="ltr">{l.host}</bdi>
                          </span>
                          <span className="block truncate text-meta text-[var(--text-muted)]">
                            <bdi dir="ltr">{l.url}</bdi>
                          </span>
                        </span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="py-3 text-meta text-[var(--text-muted)] text-center">لا روابط في هذه المحادثة بعد</p>
                ))}
              {tab === 'audio' &&
                (gallery.audio.length > 0 ? (
                  <div className="grid grid-cols-4 gap-1.5">{gallery.audio.slice(0, 60).map(mediaCell)}</div>
                ) : (
                  <p className="py-3 text-meta text-[var(--text-muted)] text-center">لا صوتيات في هذه المحادثة بعد</p>
                ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
