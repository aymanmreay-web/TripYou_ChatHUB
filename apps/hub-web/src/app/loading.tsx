'use client';

/**
 * Next.js App Router — Global Loading UI
 * يظهر تلقائياً بين انتقالات الصفحات حتى يجهز المحتوى.
 */
export default function GlobalLoading() {
  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-[var(--bg-main)]/90 backdrop-blur-sm"
    >
      <picture>
        <source
          srcSet="/icons/tripyou_master_loader_dark.svg"
          media="(prefers-color-scheme: dark)"
        />
        <img
          src="/icons/tripyou_master_loader.svg"
          alt="TripYou ChatHUB"
          width={96}
          height={96}
          className="drop-shadow-xl animate-pulse"
        />
      </picture>
      <p className="text-[var(--text-muted)] text-xs tracking-widest animate-pulse">
        جاري التحميل…
      </p>
    </div>
  );
}
