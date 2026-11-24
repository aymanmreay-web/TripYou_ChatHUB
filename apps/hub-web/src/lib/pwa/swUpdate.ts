/**
 * تسجيل عامل الخدمة وتدفّق تحديثه (PWA-1 / PWA-SPEC).
 *
 *  - يُسجَّل /sw.js بعد إقلاع التطبيق دون حجب أول رسم (يستدعيه مدير PWA
 *    داخل useEffect)، HTTPS فقط (سياق آمن) — التسجيل في بيئات غير آمنة
 *    يُتخطّى بصمت.
 *  - العامل الجديد ينتظر دائماً: لا تفعيل قسري أثناء كتابة رسالة أو
 *    اتخاذ قرار. عند ظهور تحديث يُنادى onUpdateAvailable فيعرض التطبيق
 *    شريط «يتوفر تحديث» + زر «تحديث الآن».
 *  - «تحديث الآن»: SKIP_WAITING إلى العامل المنتظر، وعند تولّيه التحكم
 *    (controllerchange) إعادة تحميل واحدة.
 */

export interface SwUpdateHandle {
  applyUpdate: () => void;
}

export function registerServiceWorker(opts: {
  onUpdateAvailable: () => void;
}): SwUpdateHandle | null {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  if (!window.isSecureContext) return null;

  let waitingWorker: ServiceWorker | null = null;
  let reloading = false;

  const handle: SwUpdateHandle = {
    applyUpdate: () => {
      if (waitingWorker) {
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      }
    },
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker
    .register('/sw.js', { scope: '/' })
    .then((registration) => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        waitingWorker = registration.waiting;
        opts.onUpdateAvailable();
      }
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (
            installing.state === 'installed' &&
            navigator.serviceWorker.controller
          ) {
            waitingWorker = registration.waiting || installing;
            opts.onUpdateAvailable();
          }
        });
      });
    })
    .catch(() => {
      /* فشل التسجيل لا يكسر التطبيق أبداً — يبقى يعمل بلا عامل خدمة */
    });

  return handle;
}
