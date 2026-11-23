import React from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { AR } from '../../lib/i18n/ar';

/**
 * رقاقة وسم موحّدة (WP3 — G9). لون الوسم (color) بيانات قادمة من
 * قاعدة البيانات (hex_color) — تُشتق منه الخلفية والحد بنسب ثابتة
 * عبر color-mix، فهو لون بيانات لا لون واجهة ثابت.
 */
export interface TagChipProps {
  name: string;
  /** لون الوسم من البيانات (hex) */
  color: string;
  onRemove?: () => void;
  className?: string;
}

export function TagChip({ name, color, onRemove, className }: TagChipProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border py-0.5 pe-2.5 ps-2 text-fs-meta font-medium leading-5',
        className,
      )}
      style={{
        background: `color-mix(in srgb, ${color} 13%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 35%, transparent)`,
        color,
      }}
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />
      {name}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${AR.ui.tagRemove}: ${name}`}
          className="-me-1 inline-flex h-5 w-5 items-center justify-center rounded-full transition-colors hover:bg-n-500/25 [@media(hover:none)]:h-6 [@media(hover:none)]:w-6"
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
