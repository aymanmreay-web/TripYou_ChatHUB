/**
 * @task نافذة حوار موحدة: أبعاد موحدة أصغر من الصفحة، إغلاق بنقر خارجي
 * وEsc، حبس تركيز داخلها واستعادة التركيز عند الإغلاق. لا نوافذ متصفح.
 */
'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cx, dsFocus, dsFont, dsTransition, pad } from '../shared/ds';
import { DsIcon } from '../shared/DsIcon';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  closeOnBackdrop?: boolean;
}

const widthBySize = { sm: 'min(92vw, 24rem)', md: 'min(92vw, 35rem)', lg: 'min(94vw, 48rem)' };
const focusableSelector =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open, onClose, title, children, footer, size = 'md', closeOnBackdrop = true,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>('[data-autofocus]') ??
      panel?.querySelector<HTMLElement>(focusableSelector);
    (first ?? panel)?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open ]);

  if (!open) return null;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab') return;
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? [],
    ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (items.length === 0) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return createPortal(
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{
        ...dsFont,
        background: 'color-mix(in srgb, var(--ds-text) 45%, transparent)',
        padding: pad(4),
      }}
      onMouseDown={(e) => { if (closeOnBackdrop && e.target === e.currentTarget) onClose(); }}
      onKeyDown={onKeyDown}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[88dvh] flex-col border outline-none"
        style={{
          ...dsTransition,
          width: widthBySize[size],
          background: 'var(--ds-surface)',
          color: 'var(--ds-text)',
          borderColor: 'var(--ds-border)',
          borderRadius: 'var(--ds-radius-lg)',
          boxShadow: 'var(--ds-shadow-md)',
        }}
      >
        <header
          className="flex items-center justify-between gap-3 border-b"
          style={{ borderColor: 'var(--ds-border)', paddingBlock: pad(3), paddingInline: pad(4) }}
        >
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className={cx('inline-flex items-center justify-center', dsFocus)}
            style={{
              ...dsTransition, color: 'var(--ds-text-muted)',
              borderRadius: 'var(--ds-radius-md)', padding: pad(1),
            }}
          >
            <DsIcon icon={X} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: pad(4) }}>
          {children}
        </div>
        {footer ? (
          <footer
            className="flex flex-wrap items-center justify-start gap-2 border-t"
            style={{ borderColor: 'var(--ds-border)', paddingBlock: pad(3), paddingInline: pad(4) }}
          >
            {footer}
          </footer>
        ) : null}
      </div>
    </div>, document.body);
}
