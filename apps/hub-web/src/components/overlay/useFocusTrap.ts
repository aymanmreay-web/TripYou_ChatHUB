'use client';

/**
 * حبس التركيز داخل تراكب مفتوح: تركيز ابتدائي، Tab/Shift+Tab دائري،
 * Escape للإغلاق، وإرجاع التركيز للعنصر الذي فتح التراكب عند الإغلاق.
 * المنطق الحسابي نقي في lib/overlay/focus ويُختبر وحدوياً.
 */
import { useEffect, useRef } from 'react';
import { FOCUSABLE_SELECTOR, wrapFocusIndex } from '../../lib/overlay/focus';
import type { AskCancelReason } from '../../lib/overlay/types';

export function useFocusTrap(
  active: boolean,
  onClose: (reason: AskCancelReason) => void,
) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const panel = panelRef.current;
    if (!panel) return;
    const opener = document.activeElement as HTMLElement | null;

    const focusables = () =>
      Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.offsetParent !== null || el === document.activeElement,
      );

    const initial = focusables();
    (initial.find((el) => el.hasAttribute('data-autofocus')) || initial[0] || panel).focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current('escape');
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const idx = items.indexOf(document.activeElement as HTMLElement);
      const next = wrapFocusIndex(idx, e.shiftKey ? -1 : 1, items.length);
      if (next >= 0) {
        e.preventDefault();
        items[next].focus();
      }
    };
    document.addEventListener('keydown', onKey, true);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      if (opener && typeof opener.focus === 'function') opener.focus();
    };
  }, [active]);

  return panelRef;
}
