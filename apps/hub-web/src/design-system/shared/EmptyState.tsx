/**
 * @task حالة فارغة موحدة: أيقونة وعنوان ووصف اختياري وإجراء اختياري،
 * دون أي ملاحظة شرحية، وألوانها من متغيرات `--ds-*` فقط.
 */
import type { ReactNode } from 'react';
import { Inbox, type LucideIcon } from 'lucide-react';
import { dsFont, pad } from './ds';
import { DsIcon } from './DsIcon';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}

export function EmptyState({ title, description, icon = Inbox, action }: EmptyStateProps) {
  return (
    <div
      dir="rtl"
      className="flex flex-col items-center justify-center text-center"
      style={{ ...dsFont, padding: pad(6), gap: pad(3), color: 'var(--ds-text-muted)' }}
    >
      <span
        className="inline-flex items-center justify-center"
        style={{
          background: 'var(--ds-surface-muted)',
          color: 'var(--ds-text-muted)',
          borderRadius: 'var(--ds-radius-lg)',
          padding: pad(4),
        }}
      >
        <DsIcon icon={icon} />
      </span>
      <p className="text-base font-medium" style={{ color: 'var(--ds-text)' }}>{title}</p>
      {description ? <p className="max-w-xs text-sm">{description}</p> : null}
      {action}
    </div>
  );
}
