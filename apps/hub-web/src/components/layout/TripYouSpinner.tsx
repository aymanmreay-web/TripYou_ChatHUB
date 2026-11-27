'use client';

/**
 * TripYouSpinner — بديل موحّد لـ Loader2 في شاشات التحميل الكاملة.
 * للأيقونات الصغيرة داخل الأزرار: استخدم Loader2 من lucide كما هو.
 *
 * الاستخدام:
 *   import { TripYouSpinner } from '../layout/TripYouSpinner';
 *   <TripYouSpinner />                   // حجم افتراضي 64px
 *   <TripYouSpinner size={96} label="جاري الحفظ…" />
 */

interface TripYouSpinnerProps {
  /** حجم الصورة بالبكسل — افتراضي 64 */
  size?: number;
  /** نص اختياري تحت الشعار */
  label?: string;
  /** فئات CSS إضافية على الحاوية */
  className?: string;
}

export function TripYouSpinner({
  size = 64,
  label,
  className = '',
}: TripYouSpinnerProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 py-10 ${className}`}
      dir="rtl"
    >
      <picture>
        <source
          srcSet="/icons/tripyou_master_loader_dark.svg"
          media="(prefers-color-scheme: dark)"
        />
        <img
          src="/icons/tripyou_master_loader.svg"
          alt=""
          width={size}
          height={size}
          aria-hidden
          className="drop-shadow-md animate-pulse"
        />
      </picture>
      {label && (
        <p className="text-[var(--text-muted)] text-xs animate-pulse">{label}</p>
      )}
    </div>
  );
}
