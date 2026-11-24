'use client';

/**
 * هيكل شاشة جوال قياسي (FOUNDATIONS): شريط تطبيق 52px (عنوان 17/700
 * + إجراءات + زر رجوع اختياري)، جسم قابل للتمرير مع حشوة سفلية
 * تحجز مكان شريط التبويبات (56px + منطقة الأمان)، واتجاه RTL.
 * كل نوافذ المراحل 2–3 تُبنى فوقه بدل تكرار الهيكل.
 */
import React from 'react';
import { ChevronRight } from 'lucide-react';

export function MobileScreen({
  title,
  subtitle,
  onBack,
  actions,
  children,
  hideTabBarSpace = false,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
  /** داخل محادثة/وضع يخفي شريط التبويبات أصلاً — لا حاجة لحجز مكانه */
  hideTabBarSpace?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-[var(--bg-main)] lg:hidden" dir="rtl">
      <header className="flex h-[52px] shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--card-bg)] px-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-main)] transition-colors hover:bg-[var(--card-elevated)]"
          >
            <ChevronRight className="h-[22px] w-[22px]" aria-hidden="true" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-bold leading-tight text-[var(--text-main)]">{title}</h1>
          {subtitle && <p className="truncate text-[11px] leading-tight text-[var(--text-muted)]">{subtitle}</p>}
        </div>
        {actions}
      </header>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={hideTabBarSpace ? undefined : { paddingBottom: 'calc(52px + env(safe-area-inset-bottom))' }}
      >
        {children}
      </div>
    </div>
  );
}

/** زر إجراء قياسي في شريط التطبيق (هدف لمس 44px) */
export function MobileBarButton({
  label,
  onClick,
  children,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-main)] transition-colors hover:bg-[var(--card-elevated)] disabled:opacity-40"
    >
      {children}
    </button>
  );
}
