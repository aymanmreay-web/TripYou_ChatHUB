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
}

export function Menu({ open, onClose, ariaLabel, children, style, className = '', flush = false }: MenuProps) {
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
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={ariaLabel}
      style={{ zIndex: 'var(--z-menu)', ...style }}
      className={`overlay-dialog-in fixed min-w-[180px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-2xl ${flush ? '' : 'p-1.5 [&_button]:min-h-[44px]'} ${className}`}
    >
      {children}
    </div>
  );
}
