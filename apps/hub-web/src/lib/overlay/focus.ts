/**
 * منطق حبس التركيز النقي لمكوّنات التراكب: محدّد العناصر القابلة
 * للتركيز، وحساب الفهرس التالي مع الالتفاف، ونقطة التركيز الابتدائية.
 */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** الفهرس التالي مع الالتفاف حول الطرفين؛ قائمة فارغة ترجع -1. */
export function wrapFocusIndex(current: number, delta: 1 | -1, count: number): number {
  if (count <= 0) return -1;
  if (current < 0) return delta === 1 ? 0 : count - 1;
  return (current + delta + count) % count;
}

export interface FocusCandidate {
  autoFocus?: boolean;
  disabled?: boolean;
}

/** أول عنصر autofocus غير معطّل، وإلا أول عنصر غير معطّل، وإلا -1. */
export function initialFocusIndex(candidates: FocusCandidate[]): number {
  const auto = candidates.findIndex((c) => c.autoFocus && !c.disabled);
  if (auto >= 0) return auto;
  return candidates.findIndex((c) => !c.disabled);
}
