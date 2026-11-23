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
}

export function Menu({ open, onClose, ariaLabel, children, style, className = '' }: MenuProps) {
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
      className={`overlay-dialog-in fixed min-w-[180px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-1.5 shadow-2xl [&_button]:min-h-[44px] ${className}`}
    >
      {children}
    </div>
  );
}
