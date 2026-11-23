import React from 'react';
import { Lock, Pin } from 'lucide-react';
import { AR } from '../../lib/i18n/ar';
import { Badge } from './Badge';

/**
 * شارة التثبيت/القفل الموحّدة (WP3 — G9): تعرض أيقونة الدبوس
 * للمحادثة المثبتة وأيقونة القفل للمقفلة بالرمز السري، مع التسمية
 * النصية اختيارياً (withLabel). لا تعرض شيئاً إن غابت الحالتان.
 */
export interface PinLockBadgeProps {
  pinned?: boolean;
  locked?: boolean;
  withLabel?: boolean;
  className?: string;
}

export function PinLockBadge({ pinned, locked, withLabel = false, className }: PinLockBadgeProps) {
  if (!pinned && !locked) return null;
  return (
    <span className={className} style={{ display: 'inline-flex', gap: 4 }}>
      {pinned && (
        <Badge tone="brand">
          <Pin size={11} aria-hidden="true" />
          {withLabel ? AR.ui.pinned : <span className="sr-only">{AR.ui.pinned}</span>}
        </Badge>
      )}
      {locked && (
        <Badge tone="warn">
          <Lock size={11} aria-hidden="true" />
          {withLabel ? AR.ui.locked : <span className="sr-only">{AR.ui.locked}</span>}
        </Badge>
      )}
    </span>
  );
}
