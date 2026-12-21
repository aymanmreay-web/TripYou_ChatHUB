/**
 * @task غلاف أيقونة موحد: lucide-react وحدها، سماكة 1.75، حجم 20
 * (22 لشريط المحادثة)، وقلب اتجاهي في RTL لأيقونات الإرسال والرجوع.
 */
import type { LucideIcon } from 'lucide-react';

export interface DsIconProps {
  icon: LucideIcon;
  /** 20 افتراضياً، 22 لشريط المحادثة فقط. */
  size?: 20 | 22;
  /** قلب أفقي في RTL (إرسال/رجوع/تقدم). */
  flipRtl?: boolean;
  className?: string;
}

export function DsIcon({ icon: Icon, size = 20, flipRtl = false, className }: DsIconProps) {
  return (
    <Icon
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      focusable="false"
      className={className}
      style={flipRtl ? { transform: 'scaleX(-1)' } : undefined}
    />
  );
}
