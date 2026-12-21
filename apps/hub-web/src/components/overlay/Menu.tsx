'use client';

/**
 * Menu/Popover — تراكب الخيارات السريعة (وسوم، إيموجي، ردود جاهزة،
 * خط الإرسال). يطفو فوق التراكب الأولي ولا يستبدله، وطبقته --z-menu،
 * ويغلق بـEscape أو النقر خارجه، وأهداف لمسه 44px.
 */
import React, { useEffect, useRef } from 'react';

export interface MenuProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: React.ReactNode;
  /** موضع حرّ يحسبه المستدعي بجانب عنصر الفتح. */
  style?: React.CSSProperties;
  className?: string;
  /**
   * محتوى غني يدير حشوته وأهداف لمسه بنفسه (منتقي إيموجي، منتقي ردود
   * جاهزة ببحث): يُسقِط حشوة القائمة القياسية وقاعدة أزرار 44px، وتبقى
   * قشرة القائمة (الطبقة والإغلاق والحركة) كما هي. قوائم الخيارات
   * القياسية لا تستخدمه — أهدافها 44px بمعيار النظام.
   */
  flush?: boolean;
  /** تموضع نسبي فوق أو تحت زر الفتح داخل حاوية relative بدل fixed */
  anchored?: boolean | 'top' | 'bottom';
  /** مرجع زر الفتح لتجاهل نقرة التبديل في مستمع الإغلاق */
  anchorRef?: React.RefObject<HTMLElement | null>;
}

export function Menu({
  open,
  onClose,
  ariaLabel,
  children,
  style,
  className = '',
  flush = false,
  anchored = false,
  anchorRef,
}: MenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        ref.current &&
        !ref.current.contains(target) &&
        !(anchorRef?.current && anchorRef.current.contains(target))
      ) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;
  const anchorClass =
    anchored === 'bottom'
      ? 'absolute top-full right-0 mt-2'
      : anchored
        ? 'absolute bottom-full right-0 mb-2'
        : 'fixed';
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={ariaLabel}
      style={{ zIndex: 'var(--z-menu)', ...style }}
      className={`overlay-dialog-in ${anchorClass} min-w-[180px] max-h-[calc(100dvh-var(--bottom-inset)-16px)] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border-subtle)] bg-n-900 shadow-2xl ${flush ? '' : 'p-1.5 [&_button]:min-h-[44px]'} ${className}`}
    >
      {children}
    </div>
  );
}
