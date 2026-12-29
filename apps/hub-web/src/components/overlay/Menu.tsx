'use client';

/**
 * Menu/Popover — تراكب الخيارات السريعة (وسوم، إيموجي، ردود جاهزة،
 * خط الإرسال، قوائم الصفوف والصناديق).
 * يُعرض غير المرساة (fixed) عبر React Portal إلى document.body حتى
 * لا تُقصّ أي قائمة داخل أعمدة overflow-hidden أبداً.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface MenuProps {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  children: React.ReactNode;
  /** موضع حرّ يحسبه المستدعي بجانب عنصر الفتح. */
  style?: React.CSSProperties;
  className?: string;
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
  const [mounted, setMounted] = useState(false);
  const [clampedPos, setClampedPos] = useState<React.CSSProperties | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) {
      setClampedPos(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        ref.current &&
        !ref.current.contains(target) &&
        !(anchorRef?.current && anchorRef.current.contains(target))
      ) {
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKey, true);
    // تأخير ربط مستمع النقر الخارجي لدورة واحدة حتى لا يُغلق القائمة
    // نفس حدث النقر/اللمس الذي فتحها.
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', onDown, true);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open, anchorRef]);

  // إبقاء القائمة الثابتة داخل حدود الشاشة دائماً (لا قصّ يميناً أو يساراً أو أسفل)
  useLayoutEffect(() => {
    if (!open || anchored || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 8;
    const next: React.CSSProperties = {};

    if (rect.left < pad) {
      next.left = pad;
      next.right = 'auto';
    } else if (rect.right > vw - pad) {
      next.right = pad;
      next.left = 'auto';
    }

    if (rect.bottom > vh - pad) {
      next.top = Math.max(pad, vh - rect.height - pad);
      next.bottom = 'auto';
    } else if (rect.top < pad) {
      next.top = pad;
      next.bottom = 'auto';
    }

    setClampedPos(Object.keys(next).length > 0 ? next : null);
  }, [open, anchored, style?.top, style?.left, style?.right, style?.bottom]);

  if (!open) return null;

  const anchorClass =
    anchored === 'bottom'
      ? 'absolute top-full right-0 mt-2'
      : anchored
        ? 'absolute bottom-full right-0 mb-2'
        : 'fixed';

  const node = (
    <div
      ref={ref}
      role="menu"
      aria-label={ariaLabel}
      dir="rtl"
      style={{
        zIndex: 9999,
        backgroundColor: 'var(--card-bg, #ffffff)',
        ...style,
        ...(clampedPos || {}),
      }}
      className={`overlay-dialog-in ${anchorClass} min-w-[200px] max-w-[calc(100vw-16px)] max-h-[calc(100dvh-var(--bottom-inset,0px)-16px)] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-[0_18px_44px_rgba(10,20,40,0.28)] ${flush ? '' : 'p-1.5 [&_button]:min-h-[38px]'} ${className}`}
    >
      {children}
    </div>
  );

  // القوائم الثابتة تُنقل عبر Portal إلى body فلا يقصّها أي overflow: hidden
  if (!anchored && mounted && typeof document !== 'undefined') {
    return createPortal(node, document.body);
  }
  return node;
}
