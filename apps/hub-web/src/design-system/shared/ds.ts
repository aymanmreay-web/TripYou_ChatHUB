/**
 * @task أساس نظام التصميم المشترك: أصناف تركيز مرئي وأنماط تقرأ متغيرات
 * `--ds-*` فقط (تُعرّف في themes)، دون أي قيمة لون صلبة.
 */
import type { CSSProperties } from 'react';

/** تركيز لوحة مفاتيح مرئي موحد لكل عنصر تفاعلي. */
export const dsFocus =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ds-bg)]';

/** انتقال موحد تحكمه حركة المظهر (200ms افتراضياً عند غياب المتغير). */
export const dsTransition: CSSProperties = {
  transitionProperty: 'background-color, border-color, color, opacity, transform, box-shadow',
  transitionDuration: 'var(--ds-motion-base, 200ms)',
  transitionTimingFunction: 'ease',
};

/** خط الواجهة من المظهر، يرثه الأبناء. */
export const dsFont: CSSProperties = { fontFamily: 'var(--ds-font-ui)' };

/** حشوة تتجاوب مع كثافة المظهر: pad(3) = space-3 × density. */
export const pad = (step: 1 | 2 | 3 | 4 | 5 | 6): string =>
  `calc(var(--ds-space-${step}) * var(--ds-density, 1))`;

/** دمج أصناف شرطية دون مكتبة خارجية. */
export const cx = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(' ');
