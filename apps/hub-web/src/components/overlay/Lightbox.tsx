'use client';

/**
 * Lightbox — عارض الوسائط بالشاشة الكاملة (معيار WP10).
 *
 * التراكب الرابع في النظام الموحّد بجانب Dialog/Panel/Menu: شاشة كاملة
 * بخلفية سوداء شبه معتمة، طبقته من --z-lightbox، يُغلق بالنقر على
 * الخلفية أو زر الإغلاق القياسي أو Escape (عبر useFocusTrap الذي يحبس
 * التركيز ويرجعه للفاتح ويقفل تمرير الصفحة). شريط أدواته العلوي بترتيب
 * المعيار: العنوان في البداية، ثم إجراءات المستدعي (تنزيل…)، ثم زر
 * الإغلاق القياسي (44px) في النهاية. المحتوى نفسه (صورة/فيديو/تعليق)
 * يبقى ملك المستدعي في المنتصف دون اقتطاع.
 */
import React from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from './useFocusTrap';
import { OVERLAY_TEXTS } from '../../lib/overlay/texts';

export interface LightboxProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  /** عنوان العارض في شريط الأدوات (مثل «معاينة الصورة»). */
  title?: React.ReactNode;
  /** إجراءات إضافية في شريط الأدوات قبل زر الإغلاق (مثل زر التنزيل). */
  actions?: React.ReactNode;
  /** تذييل اختياري أسفل الشاشة (تلميح إغلاق…). */
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function Lightbox({ open, onClose, ariaLabel, title, actions, footer, children }: LightboxProps) {
  const panelRef = useFocusTrap(open, () => onClose());
  if (!open) return null;
  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      tabIndex={-1}
      className="overlay-lightbox-bg fixed inset-0 flex cursor-zoom-out select-none flex-col items-center justify-between p-4 outline-none"
      style={{ zIndex: 'var(--z-lightbox)' }}
      onClick={() => onClose()}
    >
      {/* شريط الأدوات العلوي — ترتيب المعيار: عنوان، إجراءات، إغلاق */}
      <div
        className="z-10 flex w-full max-w-5xl items-center justify-between px-4 py-3"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm font-semibold text-white/90">{title}</span>
        <div className="flex items-center gap-3">
          {actions}
          <button
            type="button"
            onClick={() => onClose()}
            aria-label={OVERLAY_TEXTS.close}
            title={OVERLAY_TEXTS.close}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
      </div>

      {/* المحتوى — في المنتصف بلا اقتطاع، ونقره لا يغلق */}
      <div
        className="relative flex max-h-[82vh] max-w-[94vw] flex-1 flex-col items-center justify-center overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>

      {footer ? (
        <div className="py-1 text-[11px] text-white/50" onClick={(e) => e.stopPropagation()}>
          {footer}
        </div>
      ) : null}
    </div>
  );
}
