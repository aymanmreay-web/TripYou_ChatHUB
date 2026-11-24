'use client';

/**
 * عارض الوسائط بملء الشاشة — مستخرج من NativeChatInbox في WP10 على
 * مكوّن Lightbox الموحّد (components/overlay). المحتوى (صورة/فيديو +
 * الوصف) وزر التنزيل والتلميح حرفياً كما كانت؛ أُغلق سابقاً بطبقة يدوية عليا بلا حبس تركيز — الآن على الرمز الموحّد --z-lightbox مع
 * useFocusTrap (Esc + قفل التمرير + استعادة التركيز).
 */
import React from 'react';
import { Download } from 'lucide-react';
import { Lightbox } from '../overlay/Lightbox';

export interface MediaLightboxProps {
  lightboxMedia: { type: 'image' | 'video'; src: string; caption?: string };
  setLightboxMedia: React.Dispatch<React.SetStateAction<MediaLightboxProps['lightboxMedia'] | null>>;
}

export function MediaLightbox({ lightboxMedia, setLightboxMedia }: MediaLightboxProps) {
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
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-lg transition-all"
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
            className="max-w-[92vw] max-h-[80vh] w-auto h-auto rounded-2xl object-contain shadow-2xl border border-white/10"
          />
        ) : (
          <video
            src={lightboxMedia.src}
            controls
            autoPlay
            className="max-w-[92vw] max-h-[80vh] w-auto h-auto rounded-2xl shadow-2xl bg-black border border-white/10"
          />
        )}
        {lightboxMedia.caption && (
          <div className="mt-3 text-center text-sm text-white bg-black/80 px-5 py-2 rounded-2xl backdrop-blur-md max-w-2xl border border-white/10 shadow-lg">
            {lightboxMedia.caption}
          </div>
        )}
      </div>
    </Lightbox>
  );
}
