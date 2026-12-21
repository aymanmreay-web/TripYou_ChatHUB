'use client';

/**
 * Panel (Sheet) — تراكب المحتوى الغني بتبويبات أو خطوات (القسم 15)،
 * وهو مكان دمج النوافذ المترابطة. جانبي على الحاسوب وسفلي على الجوال،
 * وطبقته من --z-drawer. التأكيد داخله يكون شريطاً مضمّناً لا نافذة فوقه.
 */
import React from 'react';
import { X } from 'lucide-react';
import { useFocusTrap } from './useFocusTrap';
import { OVERLAY_TEXTS } from '../../lib/overlay/texts';
import type { AskCancelReason } from '../../lib/overlay/types';

export interface PanelTab {
  id: string;
  label: string;
}

export interface PanelProps {
  open: boolean;
  onClose: (reason?: AskCancelReason) => void;
  ariaLabel: string;
  title?: React.ReactNode;
  tabs?: PanelTab[];
  activeTab?: string;
  onTabChange?: (id: string) => void;
  children: React.ReactNode;
  panelClassName?: string;
  /** شريط تأكيد مضمّن أسفل اللوحة (بديل نافذة فوق نافذة). */
  confirmBar?: React.ReactNode;
}

export function Panel({
  open, onClose, ariaLabel, title, tabs, activeTab, onTabChange, children, panelClassName = '', confirmBar,
}: PanelProps) {
  const panelRef = useFocusTrap(open, (reason) => onClose(reason));
  if (!open) return null;
  return (
    <div
      className="overlay-backdrop fixed inset-0"
      style={{ zIndex: 'var(--z-drawer)' }}
      onClick={() => onClose('backdrop')}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`overlay-panel-in absolute flex flex-col bg-[var(--card-bg)] shadow-2xl outline-none max-sm:inset-x-0 max-sm:bottom-[var(--bottom-inset)] max-sm:top-auto max-sm:h-[min(86dvh,calc(100dvh-var(--bottom-inset)))] max-sm:rounded-t-[var(--r)] sm:inset-y-0 sm:start-0 sm:h-full sm:w-[min(440px,94vw)] ${panelClassName}`}
      >
        {title ? (
          <div className="flex items-start justify-between gap-3 p-4 pb-0">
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
        {tabs && tabs.length > 0 ? (
          <div role="tablist" aria-label={ariaLabel} className="flex gap-1 overflow-x-auto px-4 pt-3">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={activeTab === t.id}
                onClick={() => onTabChange?.(t.id)}
                className={`min-h-[44px] flex-none whitespace-nowrap rounded-full px-4 text-sm ${
                  activeTab === t.id
                    ? 'bg-[var(--accent-soft)] font-semibold text-[var(--text-main)]'
                    : 'font-medium text-[var(--text-muted)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {confirmBar ? (
          <div className="border-t border-[var(--border-subtle)] bg-[var(--card-surface)] p-3">{confirmBar}</div>
        ) : null}
      </div>
    </div>
  );
}
