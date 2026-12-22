/**
 * @task المنتقي الموحّد (إيموجي / ملصقات + صانع WebP 512x512 / صور GIF) (الحزم 10 و14)
 */
'use client';

import React, { useState } from 'react';
import { Image as ImageIcon, Plus, Smile, Sticker, X } from 'lucide-react';
import { renderStickerWebp } from '../../lib/inbox/imageCanvas';
import { searchGifApi } from '../../lib/inbox-v2/actions';
import type { GifItem } from '../../lib/inbox-v2/gif';

interface Props {
  onPickEmoji: (emoji: string) => void;
  onSendSticker: (blob: Blob) => Promise<void>;
  onPickGifUrl: (url: string) => void;
  onClose: () => void;
}

const PRESET_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '👏', '✅', '🎉', '🤝', '⭐', '💯', '🚀', '✨', '📌', '📞', '💬'];

export function V2UnifiedPicker({ onPickEmoji, onSendSticker, onPickGifUrl, onClose }: Props) {
  const [tab, setTab] = useState<'emoji' | 'stickers' | 'gif'>('emoji');
  const [gifQuery, setGifQuery] = useState('');
  const [gifItems, setGifItems] = useState<GifItem[]>([]);
  const [gifState, setGifState] = useState<'idle' | 'loading' | 'ready' | 'unconfigured' | 'error'>('idle');
  const [gifError, setGifError] = useState('');
  const [stickerShape, setStickerShape] = useState<'square' | 'circle'>('square');
  const [creating, setCreating] = useState(false);
  const [msg, setMsg] = useState('');

  const searchGif = async () => {
    if (!gifQuery.trim()) return;
    setGifState('loading');
    const r = await searchGifApi(gifQuery.trim());
    if (!r.configured) { setGifState('unconfigured'); setGifError(r.error || ''); setGifItems([]); return; }
    setGifItems(r.items);
    setGifState(r.items.length ? 'ready' : 'error');
    setGifError(r.items.length ? '' : 'لا نتائج مطابقة في Giphy وTenor.');
  };

  const handleStickerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCreating(true);
    setMsg('');
    try {
      const webp = await renderStickerWebp(file, stickerShape);
      await onSendSticker(webp);
      onClose();
    } catch {
      setMsg('تعذّر تحويل الصورة إلى ملصق WebP 512x512');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="w-80 max-w-[92vw] rounded-2xl border p-3 shadow-2xl"
      style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}
    >
      <div className="mb-2 flex items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--ds-border)' }}>
        <div className="flex gap-1">
          {[
            { key: 'emoji' as const, label: 'إيموجي', icon: Smile },
            { key: 'stickers' as const, label: 'ملصقات', icon: Sticker },
            { key: 'gif' as const, label: 'GIF', icon: ImageIcon },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className="flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-bold transition-colors"
                style={{
                  background: active ? 'var(--ds-accent)' : 'transparent',
                  color: active ? 'var(--ds-on-accent)' : 'var(--ds-text-muted)',
                }}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onClose} aria-label="إغلاق المنتقي" className="p-1" style={{ color: 'var(--ds-text-muted)' }}>
          <X className="h-4 w-4" />
        </button>
      </div>

      {tab === 'emoji' && (
        <div className="grid grid-cols-6 gap-1.5 py-1">
          {PRESET_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => onPickEmoji(em)}
              className="grid h-10 place-items-center rounded-xl text-xl hover:opacity-80"
              style={{ background: 'var(--ds-surface-muted)' }}
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {tab === 'stickers' && (
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">إنشاء ملصق (<bdi dir="ltr">512x512 WebP</bdi>)</span>
            <div className="flex gap-1">
              {(['square', 'circle'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStickerShape(s)}
                  className="rounded-lg border px-2 py-0.5 font-semibold"
                  style={{
                    borderColor: stickerShape === s ? 'var(--ds-accent)' : 'var(--ds-border)',
                    color: stickerShape === s ? 'var(--ds-accent)' : 'var(--ds-text-muted)',
                  }}
                >
                  {s === 'square' ? 'مربع' : 'دائري'}
                </button>
              ))}
            </div>
          </div>
          <label
            className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed py-4 font-bold"
            style={{ borderColor: 'var(--ds-accent)', color: 'var(--ds-accent)' }}
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? 'جارٍ التحويل والإرسال...' : 'اختر صورة لتحويلها وإرسالها ملصقاً'}</span>
            <input type="file" accept="image/*" className="hidden" onChange={handleStickerFile} disabled={creating} />
          </label>
          {msg && <p style={{ color: 'var(--ds-danger)' }}>{msg}</p>}
        </div>
      )}

      {tab === 'gif' && (
        <div className="space-y-2 text-xs">
          <div className="flex gap-1.5">
            <input
              dir="rtl"
              value={gifQuery}
              onChange={(e) => setGifQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void searchGif(); } }}
              placeholder="ابحث في Giphy وTenor..."
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border px-3 text-right"
              style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}
            />
            <button type="button" onClick={() => void searchGif()} disabled={gifState === 'loading'}
              className="min-h-[44px] rounded-xl px-4 font-bold disabled:opacity-50"
              style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}>
              {gifState === 'loading' ? 'جارٍ البحث...' : 'بحث'}
            </button>
          </div>
          {gifState === 'unconfigured' && (
            <p className="rounded-xl border px-3 py-2" style={{ borderColor: 'var(--ds-border)', color: 'var(--ds-text-muted)' }}>
              {gifError || 'بحث الصور المتحركة غير مهيأ على الخادم بعد.'}
            </p>
          )}
          {gifState === 'error' && <p style={{ color: 'var(--ds-text-muted)' }}>{gifError}</p>}
          {gifItems.length > 0 && (
            <div className="grid max-h-72 grid-cols-3 gap-1.5 overflow-y-auto">
              {gifItems.map((g) => (
                <button key={`${g.source}-${g.id}`} type="button" title={`${g.title} (${g.source})`}
                  onClick={() => { onPickGifUrl(g.sendUrl); onClose(); }}
                  className="relative overflow-hidden rounded-xl border" style={{ borderColor: 'var(--ds-border)' }}>
                  <img src={g.previewUrl} alt={g.title} className="h-20 w-full object-cover" loading="lazy" />
                  <span className="absolute bottom-1 left-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                    style={{ background: 'var(--ds-surface)', color: 'var(--ds-accent)' }}>
                    {g.source === 'giphy' ? 'Giphy' : 'Tenor'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
