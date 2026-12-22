/**
 * @task نافذة معاينة الوسائط الإلزامية قبل الإرسال (تدوير، جودة HD، تعليق، عرض مرة واحدة)
 */
'use client';

import React, { useEffect, useState } from 'react';
import { RotateCw, Send, Sparkles, X } from 'lucide-react';
import { rotateImageBlob } from '../../lib/inbox/imageCanvas';

interface Props {
  file: File;
  onCancel: () => void;
  onSend: (editedFile: File, caption: string, isHd: boolean) => Promise<void>;
}

export function V2MediaPreviewModal({ file, onCancel, onSend }: Props) {
  const [currentBlob, setCurrentBlob] = useState<Blob>(file);
  const [previewUrl, setPreviewUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [isHd, setIsHd] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const u = URL.createObjectURL(currentBlob);
    setPreviewUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [currentBlob]);

  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');
  const isAudio = file.type.startsWith('audio/');

  const rotate = async () => {
    if (!isImage) return;
    const rotated = await rotateImageBlob(currentBlob, 90);
    setCurrentBlob(rotated);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const outFile = currentBlob instanceof File ? currentBlob : new File([currentBlob], file.name, { type: currentBlob.type || file.type });
      await onSend(outFile, caption, isHd);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 grid place-items-center p-4"
      style={{ background: 'color-mix(in srgb, var(--ds-bg) 82%, transparent)' }}
      onClick={onCancel}
    >
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-lg flex-col gap-3 rounded-2xl border p-4 shadow-2xl"
        style={{ background: 'var(--ds-surface)', borderColor: 'var(--ds-border)', color: 'var(--ds-text)' }}
      >
        <div className="flex items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--ds-border)' }}>
          <h3 className="text-sm font-extrabold">معاينة الوسيط قبل الإرسال</h3>
          <div className="flex items-center gap-1.5">
            {isImage && (
              <button type="button" onClick={rotate} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold" style={{ borderColor: 'var(--ds-border)' }}>
                <RotateCw className="h-3.5 w-3.5" /> تدوير
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsHd((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold"
              style={{
                borderColor: isHd ? 'var(--ds-accent)' : 'var(--ds-border)',
                color: isHd ? 'var(--ds-accent)' : 'var(--ds-text-muted)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" /> HD
            </button>
            <button type="button" onClick={onCancel} aria-label="إغلاق المعاينة" className="p-1" style={{ color: 'var(--ds-text-muted)' }}>
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid max-h-72 place-items-center overflow-hidden rounded-xl border p-2" style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}>
          {isImage && previewUrl && <img src={previewUrl} alt={file.name} className="max-h-64 rounded-lg object-contain" />}
          {isVideo && previewUrl && <video src={previewUrl} controls className="max-h-64 rounded-lg" />}
          {isAudio && previewUrl && <audio src={previewUrl} controls className="w-full" />}
          {!isImage && !isVideo && !isAudio && <div className="py-8 text-xs font-bold">{file.name}</div>}
        </div>

        <div className="flex gap-2">
          <input
            dir="rtl"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="أضف تعليقاً (اختياري)..."
            className="min-w-0 flex-1 rounded-xl border px-3 py-2 text-sm text-right"
            style={{ background: 'var(--ds-surface-muted)', borderColor: 'var(--ds-border)' }}
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold"
            style={{ background: 'var(--ds-accent)', color: 'var(--ds-on-accent)' }}
          >
            <Send className="h-4 w-4" />
            <span>{sending ? 'جارٍ الإرسال...' : 'إرسال'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
