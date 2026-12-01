'use client';

import { TripYouLoader } from '../components/ui/TripYouLoader';

/**
 * Next.js App Router — Global Loading UI
 * يستخدم اللودر المعتمد لشعار TripYou المتحرك.
 */
export default function GlobalLoading() {
  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg-main)]/90 backdrop-blur-sm"
    >
      <TripYouLoader variant="full" />
    </div>
  );
}
