'use client';

import React from 'react';

interface ModulePageShellProps {
  children: React.ReactNode;
  /** عنوان القسم (اختياري — إذا وُجد تُعرض الترويسة الموحّدة) */
  title?: string;
  /** وصف مختصر تحت العنوان */
  subtitle?: string;
  /** أيقونة الترويسة */
  icon?: React.ReactNode;
  /** أزرار أو عناصر إضافية في يسار الترويسة */
  actions?: React.ReactNode;
  /** فئات CSS إضافية للحاوية الداخلية */
  className?: string;
  /** فئات CSS إضافية لحاوية السكرول الخارجية */
  scrollClassName?: string;
}

/**
 * حاوية موحّدة لجميع أقسام المنصة (عدا صندوق الوارد):
 * - تفعّل السكرول الرأسي (flex-1 min-h-0 overflow-y-auto) داخل AppShell.
 * - توحّد العرض الأقصى (max-w-7xl)، الهوامش، والهامش السفلي لشريط الجوال.
 * - تلتزم باتجاه RTL وتعرض ترويسة قياسية عند تمرير title.
 */
export function ModulePageShell({
  children,
  title,
  subtitle,
  icon,
  actions,
  className = '',
  scrollClassName = '',
}: ModulePageShellProps) {
  return (
    <div
      dir="rtl"
      className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${scrollClassName}`}
    >
      <div
        className={`max-w-7xl mx-auto w-full px-3 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8 space-y-6 ${className}`}
      >
        {title && (
          <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-3 min-w-0">
              {icon && (
                <div className="w-10 h-10 rounded-xl bg-[var(--primary)]/10 text-[var(--primary)] flex items-center justify-center shrink-0">
                  {icon}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)] truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            {actions && (
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {actions}
              </div>
            )}
          </header>
        )}
        {children}
      </div>
    </div>
  );
}
