/**
 * @task مفتاح تبديل موحد بدور switch يعمل بلوحة المفاتيح (مسافة/إدخال)،
 * ألوانه وانتقاله من متغيرات `--ds-*` فقط.
 */
'use client';

import { cx, dsFocus, dsTransition } from './ds';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  /** إخفاء النص المرئي مع بقاء تسمية الوصول. */
  hideLabel?: boolean;
}

export function Toggle({ checked, onChange, label, disabled, hideLabel }: ToggleProps) {
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative inline-flex h-6 w-11 shrink-0 items-center border',
          'disabled:opacity-50 disabled:pointer-events-none',
          dsFocus,
        )}
        style={{
          ...dsTransition,
          borderRadius: 'var(--ds-radius-lg)',
          background: checked ? 'var(--ds-accent)' : 'var(--ds-surface-muted)',
          borderColor: checked ? 'transparent' : 'var(--ds-border)',
        }}
      >
        <span
          aria-hidden="true"
          className="block h-5 w-5"
          style={{
            ...dsTransition,
            borderRadius: 'var(--ds-radius-lg)',
            background: checked ? 'var(--ds-on-accent)' : 'var(--ds-surface)',
            boxShadow: 'var(--ds-shadow-sm)',
            // في RTL يبدأ المقبض من اليمين؛ الإزاحة نحو اليسار عند التفعيل.
            transform: checked ? 'translateX(-1.25rem)' : 'translateX(-0.125rem)',
          }}
        />
      </button>
      {hideLabel ? null : (
        <span className="text-sm" style={{ color: 'var(--ds-text)' }}>{label}</span>
      )}
    </span>
  );
}
