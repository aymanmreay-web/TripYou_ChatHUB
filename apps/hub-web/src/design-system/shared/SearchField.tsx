/**
 * @task حقل بحث موحد بأيقونة وزر مسح، يعمل بلوحة المفاتيح (Esc يمسح)،
 * ألوانه وانتقاله من متغيرات `--ds-*` فقط.
 */
'use client';

import { Search, X } from 'lucide-react';
import { cx, dsFocus, dsTransition, pad } from './ds';
import { DsIcon } from './DsIcon';

export interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
}

export function SearchField({
  value, onChange, label, placeholder, autoFocus, disabled, className,
}: SearchFieldProps) {
  return (
    <div
      className={cx('flex items-center gap-2 border', className)}
      style={{
        ...dsTransition,
        background: 'var(--ds-surface-muted)',
        borderColor: 'var(--ds-border)',
        borderRadius: 'var(--ds-radius-md)',
        paddingBlock: pad(2),
        paddingInline: pad(3),
        color: 'var(--ds-text-muted)',
      }}
    >
      <DsIcon icon={Search} />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-label={label}
        placeholder={placeholder ?? label}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) { e.stopPropagation(); onChange(''); }
        }}
        className={cx('min-w-0 flex-1 bg-transparent text-base outline-none', dsFocus)}
        style={{ color: 'var(--ds-text)' }}
      />
      {value ? (
        <button
          type="button"
          aria-label="مسح البحث"
          onClick={() => onChange('')}
          className={cx('inline-flex shrink-0 items-center justify-center', dsFocus)}
          style={{ color: 'var(--ds-text-muted)', borderRadius: 'var(--ds-radius-sm)' }}
        >
          <DsIcon icon={X} />
        </button>
      ) : null}
    </div>
  );
}
