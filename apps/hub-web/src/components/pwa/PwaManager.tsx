'use client';

/**
 * مدير PWA (PWA-1): يُركَّب مرة واحدة في هيكل التطبيق.
 *  - يلتقط حدث التثبيت ويسجّل عامل الخدمة بعد الإقلاع (لا يحجب الرسم).
 *  - عند توفر تحديث يعرض شريطاً سفلياً «يتوفر تحديث» + «تحديث الآن» —
 *    لا تفعيل قسري أبداً (قد يكون المستخدم يكتب رسالة أو يتخذ قراراً).
 */
import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AR } from '../../lib/i18n/ar';
import { initInstallCapture } from '../../lib/pwa/install';
import { registerServiceWorker, type SwUpdateHandle } from '../../lib/pwa/swUpdate';

export function PwaManager() {
  const [updateReady, setUpdateReady] = useState(false);
  const handleRef = useRef<SwUpdateHandle | null>(null);

  useEffect(() => {
    initInstallCapture();
    handleRef.current = registerServiceWorker({
      onUpdateAvailable: () => setUpdateReady(true),
    });
  }, []);

  if (!updateReady) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] lg:bottom-6 lg:inset-x-auto lg:left-6 z-[90] flex items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-elevated)] px-4 py-3 shadow-2xl"
      dir="rtl"
    >
      <RefreshCw className="h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
      <span className="flex-1 text-sm font-medium text-[var(--text-main)]">
        {AR.mobile.pwa.updateAvailable}
      </span>
      <button
        type="button"
        onClick={() => handleRef.current?.applyUpdate()}
        className="flex min-h-[44px] items-center rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white"
      >
        {AR.mobile.pwa.updateNow}
      </button>
    </div>
  );
}
