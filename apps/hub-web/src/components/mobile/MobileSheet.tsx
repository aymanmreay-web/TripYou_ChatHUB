'use client';

/**
 * الورقة السفلية الموحّدة للجوال (FOUNDATIONS §4): تنزلق من الأسفل،
 * زوايا علوية 20px، مقبض سحب 36×4، إغلاق بالسحب للأسفل أو نقر الخلفية،
 * خلفية rgba(0,0,0,.45)، ارتفاع ~55% للمحتوى القصير و~92% للطويل
 * (تفاصيل المحادثة/بطاقة جهة الاتصال). الورقة لا تدفع المحتوى خلفها.
 */
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { sheetHeightClass } from '../../lib/pwa/tabs';

export interface MobileSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  variant?: 'short' | 'tall';
  ariaLabel: string;
  children: React.ReactNode;
}

export function MobileSheet({
  open,
  onClose,
  title,
  variant = 'short',
  ariaLabel,
  children,
}: MobileSheetProps) {
  const [dragY, setDragY] = useState(0);
  const dragStart = useRef<number | null>(null);

  useEffect(() => {
    if (!open) setDragY(0);
  }, [open ]);

  if (!open) return null;

  const onPointerDown = (e: React.PointerEvent) => {
    dragStart.current = e.clientY;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (dragStart.current == null) return;
    const dy = e.clientY - dragStart.current;
    setDragY(dy > 0 ? dy : 0);
  };
  const onPointerUp = () => {
    if (dragStart.current != null && dragY > 90) onClose();
    dragStart.current = null;
    setDragY(0);
  };

  return (
    <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={ariaLabel}>
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-black/45"
      />
      <div
        className={`absolute inset-x-0 bottom-0 flex ${sheetHeightClass(variant)} flex-col rounded-t-[20px] border-t border-[var(--border-subtle)] bg-[var(--card-bg)] shadow-2xl`}
        style={{
          transform: dragY ? `translateY(${dragY}px)` : undefined,
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        <div
          className="shrink-0 cursor-grab touch-none px-4 pb-1 pt-2.5 active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="mx-auto h-1 w-9 rounded-full bg-[var(--text-muted)]/40" aria-hidden="true" />
          {title && (
            <div className="mt-2 flex items-center justify-between gap-3">
              <h2 className="text-[17px] font-bold text-[var(--text-main)]">{title}</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-muted)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  );
}
