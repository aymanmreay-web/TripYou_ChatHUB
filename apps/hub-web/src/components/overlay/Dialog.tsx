'use client';

/**
 * Dialog — تراكب القرار القصير أو النموذج الصغير (القسم 15).
 * بلا تبويبات داخله. ألوانه من متغيرات الثيم فقط، وحركته من رموز
 * --d-* و--ease في globals.css، وطبقته من --z-modal.
 */
import React from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from './useFocusTrap';
import { OVERLAY_TEXTS } from '../../lib/overlay/texts';
import type { AskCancelReason } from '../../lib/overlay/types';

export interface DialogProps {
  open: boolean;
  onClose: (reason?: AskCancelReason) => void;
  ariaLabel: string;
  title?: React.ReactNode;
  children: React.ReactNode;
  panelClassName?: string;
  /** داخل حاوية نسبية بدل الشاشة (لنقله لاحقاً داخل صندوق المحادثات). */
  contained?: boolean;
  /** موضع اللوحة: وسط الشاشة (الافتراضي) أو ورقة من الأسفل (جوال). */
  placement?: 'center' | 'bottom';
}

export function Dialog({ open, onClose, ariaLabel, title, children, panelClassName = '', contained = false, placement = 'center' }: DialogProps) {
  const panelRef = useFocusTrap(open, (reason) => onClose(reason));
  if (!open) return null;
  return (
    <div
      className={`${contained ? 'absolute' : 'fixed'} inset-0 flex ${placement === 'bottom' ? 'items-end justify-center' : 'items-center justify-center p-4'} overlay-backdrop`}
      style={{ zIndex: 'var(--z-modal)', paddingBottom: contained ? undefined : 'var(--bottom-inset)' }}
      onClick={() => onClose('backdrop')}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`overlay-dialog-in flex max-h-[min(88dvh,calc(100dvh-var(--bottom-inset)-16px))] w-full flex-col overflow-y-auto bg-[var(--card-bg)] shadow-2xl outline-none ${panelClassName}`}
      >
        {title ? (
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">{title}</div>
            <button
              type="button"
              onClick={() => onClose('cancel')}
              aria-label={OVERLAY_TEXTS.close}
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-[var(--text-muted)]"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
