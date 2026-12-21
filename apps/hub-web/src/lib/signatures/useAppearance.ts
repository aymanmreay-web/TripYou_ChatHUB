'use client';

/**
 * مظهر التوقيع لعرض المنصة (خط/مربع) — يُجلب مرة واحدة من
 * GET /api/signatures (حقل appearance من سياسة المدير) ويُخزَّن في
 * ذاكرة الوحدة؛ كل الفقاعات تشترك في نفس الجلب. أي فشل = الافتراضات
 * (بلا مظهر) فلا يتغير أي عرض قائم.
 */
import { useEffect, useState } from 'react';
import { DEFAULT_APPEARANCE, SignatureAppearance } from './appearance';

let cache: SignatureAppearance | null = null;
let inflight = false;
const listeners = new Set<(a: SignatureAppearance) => void>();

function loadOnce() {
  if (cache || inflight || typeof fetch === 'undefined') return;
  inflight = true;
  fetch('/api/signatures')
    .then((r) => r.json())
    .then((j) => {
      if (j && j.appearance && typeof j.appearance === 'object') {
        cache = { ...DEFAULT_APPEARANCE, ...j.appearance };
        listeners.forEach((fn) => fn(cache as SignatureAppearance));
      }
    })
    .catch(() => {})
    .finally(() => {
      inflight = false;
    });
}

export function useSignatureAppearance(): SignatureAppearance {
  const [appearance, setAppearance] = useState<SignatureAppearance>(
    cache || DEFAULT_APPEARANCE
  );
  useEffect(() => {
    if (cache) {
      setAppearance(cache);
      return;
    }
    listeners.add(setAppearance);
    loadOnce();
    return () => {
      listeners.delete(setAppearance);
    };
  }, []);
  return appearance;
}

/** نمط خط عرض التوقيع داخل المنصة من المظهر (الخط الصريح يتقدّم على المونو) */
export function signatureFontStyle(a: SignatureAppearance): React.CSSProperties {
  const style: React.CSSProperties = {};
  if (a.style === 'mono') style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  if (a.font) style.fontFamily = `'${a.font}', sans-serif`;
  return style;
}

/** نمط مربع التوقيع في عرض المنصة (داخل فقاعة فاتحة/داكنة التواقيع) */
export function signatureBoxStyle(a: SignatureAppearance): React.CSSProperties {
  if (a.style === 'box') {
    return { border: '1px solid rgba(127,127,127,0.45)', background: 'rgba(127,127,127,0.10)' };
  }
  if (a.style === 'greenBox') {
    return { border: '1px solid #22c55e', background: 'rgba(34,197,94,0.14)' };
  }
  return {};
}
