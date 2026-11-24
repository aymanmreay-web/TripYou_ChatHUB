'use client';

/**
 * WindowHeader — ترويسة النافذة الموحّدة (معيار WP10 لاتساق النوافذ).
 *
 * المعيار الواحد لكل نافذة/لوحة في المنتج (قرار المالك: «اليوم كل نافذة
 * بشكل مختلف»): صفّ ترويسة واحد بترتيب ثابت —
 *   [بلاطة أيقونة 40px بنغمة لونية من متغيرات الثيم] [العنوان 16px عريض
 *   + سطر فرعي اختياري 11px خافت] … [زر الإغلاق القياسي يقدّمه الغلاف].
 * زر الإغلاق نفسه لا يعيش هنا: يقدّمه غلاف التراكب (Dialog/Panel) دائماً
 * في الموضع نفسه (نهاية الصف، 44px، أيقونة X) — فلا ترسم أي نافذة زر
 * إغلاقها الخاص داخل محتواها. النوافذ تُمرَّر هذه الترويسة في خانة
 * `title` للغلاف، والمحتوى يبدأ بعدها مباشرة.
 *
 * النغمات مشتقة بـcolor-mix من متغيرات الثيم فقط (لا ألوان ثابتة)،
 * والأيقونة عنصر SVG (lucide) بحجم 20px يمرّره المستدعي.
 */
import React from 'react';

export type WindowTone = 'accent' | 'warn' | 'danger' | 'success' | 'neutral';

const TONE_STYLE: Record<WindowTone, React.CSSProperties> = {
  accent: {
    background: 'color-mix(in srgb, var(--accent) 15%, transparent)',
    color: 'var(--accent)',
  },
  warn: {
    background: 'color-mix(in srgb, var(--warn) 15%, transparent)',
    color: 'var(--warn)',
  },
  danger: {
    background: 'color-mix(in srgb, var(--bad) 15%, transparent)',
    color: 'var(--bad)',
  },
  success: {
    background: 'color-mix(in srgb, var(--ok) 15%, transparent)',
    color: 'var(--ok)',
  },
  neutral: {
    background: 'var(--card-elevated)',
    color: 'var(--text-muted)',
  },
};

export interface WindowHeaderProps {
  /** أيقونة SVG (lucide) بحجم ~20px — تُرسم داخل بلاطة النغمة. */
  icon?: React.ReactNode;
  /** نغمة بلاطة الأيقونة (من متغيرات الثيم). الافتراضي: accent. */
  tone?: WindowTone;
  /** عنوان النافذة — سطر واحد عريض 16px بلون النص الرئيسي. */
  title: React.ReactNode;
  /** سطر فرعي اختياري تحت العنوان (11px خافت). */
  subtitle?: React.ReactNode;
  /** فاصل سفلي تحت الترويسة (للنوافذ التي كان رأسها مفصولاً بخط). */
  bordered?: boolean;
  /** عناصر إضافية في نهاية صف الترويسة (قبل زر إغلاق الغلاف). */
  actions?: React.ReactNode;
}

export function WindowHeader({
  icon,
  tone = 'accent',
  title,
  subtitle,
  bordered = false,
  actions,
}: WindowHeaderProps) {
  return (
    <div
      className={`flex items-center gap-3 ${bordered ? 'border-b border-[var(--border-subtle)] pb-3' : ''}`}
    >
      {icon ? (
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={TONE_STYLE[tone]}
          aria-hidden
        >
          {icon}
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <h3 className="text-base font-bold leading-snug text-[var(--text-main)]">{title}</h3>
        {subtitle ? (
          <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--text-muted)]">{subtitle}</p>
        ) : null}
      </div>
      {actions}
    </div>
  );
}
