'use client';

/**
 * عارض الوسائط بملء الشاشة — مستخرج من NativeChatInbox في WP10 على
 * مكوّن Lightbox الموحّد (components/overlay). المحتوى (صورة/فيديو +
 * الوصف) وزر التنزيل والتلميح حرفياً كما كانت؛ أُغلق سابقاً بطبقة يدوية عليا بلا حبس تركيز — الآن على الرمز الموحّد --z-lightbox مع
 * useFocusTrap (Esc + قفل التمرير + استعادة التركيز).
 */
import React, { useCallback, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { Lightbox } from '../../overlay/Lightbox';

export interface LightboxMediaItem {
  type: 'image' | 'video';
  src: string;
  caption?: string;
}

export interface MediaLightboxProps {
  lightboxMedia: LightboxMediaItem & {
    /** قائمة ألبوم كاملة عند الفتح من فقاعة ألبوم — تفعّل التنقّل */
    items?: LightboxMediaItem[];
    /** موضع العنصر الحالي داخل items */
    index?: number;
  };
  setLightboxMedia: React.Dispatch<React.SetStateAction<MediaLightboxProps['lightboxMedia'] | null>>;
}

export function MediaLightbox({ lightboxMedia, setLightboxMedia }: MediaLightboxProps) {
  const items = lightboxMedia.items;
  const index = lightboxMedia.index ?? 0;
  const hasNav = !!items && items.length > 1;

  const goTo = useCallback(
    (next: number) => {
      if (!items || items.length === 0) return;
      const wrapped = ((next % items.length) + items.length) % items.length;
      const it = items[wrapped];
      setLightboxMedia({ ...lightboxMedia, type: it.type, src: it.src, caption: it.caption, index: wrapped });
    },
    [items, lightboxMedia, setLightboxMedia]
  );

  // تنقّل الأسهم — في RTL: السهم الأيسر = التالي، الأيمن = السابق
  useEffect(() => {
    if (!hasNav) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goTo(index + 1);
      else if (e.key === 'ArrowRight') goTo(index - 1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hasNav, goTo, index]);

  return (
    <Lightbox
      open
      onClose={() => setLightboxMedia(null)}
      ariaLabel={lightboxMedia.type === 'video' ? 'عرض مقطع الفيديو' : 'معاينة الصورة'}
      title={lightboxMedia.type === 'video' ? 'عرض مقطع الفيديو' : 'معاينة الصورة'}
      actions={
        <a
          href={lightboxMedia.src.includes('?') ? `${lightboxMedia.src}&download=true` : `${lightboxMedia.src}?download=true`}
          download
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent)] text-[var(--ds-on-accent)] text-xs font-semibold shadow-lg transition-all"
          title="تنزيل الملف باسمه الأصلي"
        >
          <Download className="w-4 h-4" />
          <span>حفظ إلى الجهاز المحلي</span>
        </a>
      }
      footer="اضغط على الخلفية أو مفتاح Esc للإغلاق الفوري"
    >
      <div className="relative flex flex-col items-center justify-center max-w-[94vw] max-h-[82vh] overflow-hidden">
        {lightboxMedia.type === 'image' ? (
          <img
            src={lightboxMedia.src}
            alt="عرض كامل"
            className="max-w-[92vw] max-h-[80vh] w-auto h-auto rounded-2xl object-contain shadow-2xl border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)]"
          />
        ) : (
          <video
            src={lightboxMedia.src}
            controls
            autoPlay
            className="max-w-[92vw] max-h-[80vh] w-auto h-auto rounded-2xl shadow-2xl bg-[var(--bg-main)] border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)]"
          />
        )}
        {lightboxMedia.caption && (
          <div className="mt-3 text-center text-sm text-[var(--ds-on-accent)] bg-[color-mix(in_srgb,var(--bg-main)_80%,transparent)] px-5 py-2 rounded-2xl backdrop-blur-md max-w-2xl border border-[color-mix(in_srgb,var(--ds-on-accent)_10%,transparent)] shadow-lg">
            {lightboxMedia.caption}
          </div>
        )}
        {hasNav && (
          <>
            <button
              type="button"
              onClick={() => goTo(index - 1)}
              aria-label="السابق"
              className="absolute top-1/2 -translate-y-1/2 right-2 sm:right-4 w-11 h-11 rounded-full bg-[color-mix(in_srgb,var(--bg-main)_60%,transparent)] hover:bg-[color-mix(in_srgb,var(--bg-main)_80%,transparent)] text-[var(--ds-on-accent)] flex items-center justify-center border border-[color-mix(in_srgb,var(--ds-on-accent)_20%,transparent)] shadow-lg transition-colors"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => goTo(index + 1)}
              aria-label="التالي"
              className="absolute top-1/2 -translate-y-1/2 left-2 sm:left-4 w-11 h-11 rounded-full bg-[color-mix(in_srgb,var(--bg-main)_60%,transparent)] hover:bg-[color-mix(in_srgb,var(--bg-main)_80%,transparent)] text-[var(--ds-on-accent)] flex items-center justify-center border border-[color-mix(in_srgb,var(--ds-on-accent)_20%,transparent)] shadow-lg transition-colors"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <div className="absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[color-mix(in_srgb,var(--bg-main)_60%,transparent)] border border-[color-mix(in_srgb,var(--ds-on-accent)_15%,transparent)] text-[var(--ds-on-accent)] text-xs font-bold tabular-nums" aria-live="polite">
              {index + 1} / {items!.length}
            </div>
          </>
        )}
      </div>
    </Lightbox>
  );
}
