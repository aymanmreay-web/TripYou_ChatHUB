'use client';

/**
 * نافذة الاجتماعات للجوال (W-08) — نفس بوابة ومحتوى سطح المكتب:
 * صلاحية meetings.view، ولوحة المكتب الصوتي نفسها VoiceOfficePanel
 * (نداء اللاسلكي بالوضعين)، وإعلان مرحلة اجتماعات الفيديو VO-2.
 * ملاحظة PWA-SPEC الصادقة: النداء يعمل والجوال في المقدّمة فقط.
 */
import React from 'react';
import Link from 'next/link';
import { ShieldX, Video } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { VoiceOfficePanel } from '../voice/VoiceOfficePanel';
import { AR } from '../../lib/i18n/ar';
import { MobileScreen } from './MobileScreen';

export function MobileMeetings() {
  const { user } = useApp();
  const hasPermission = !!user?.permissions?.includes('meetings.view');

  if (!hasPermission) {
    return (
      <MobileScreen title="الاجتماعات">
        <div className="px-4 pt-10 text-center" dir="rtl">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-6">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--bad)]/30 bg-[var(--bad)]/10 text-[var(--bad)]">
              <ShieldX className="h-8 w-8" aria-hidden="true" />
            </div>
            <h2 className="mb-2 text-[17px] font-bold text-[var(--text-main)]">صلاحية غير متوفرة لهذا الحساب</h2>
            <p className="mb-6 text-sm leading-relaxed text-[var(--text-muted)]">
              يتطلب قسم <strong className="text-[var(--text-main)]">الاجتماعات</strong> الحصول على صلاحية:{' '}
              <code className="rounded border border-[var(--border-subtle)] bg-[var(--card-surface)] px-2 py-0.5 font-mono text-xs">meetings.view</code>
            </p>
            <Link href="/inbox" className="inline-flex min-h-[48px] items-center rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)]">
              العودة للمحادثات
            </Link>
          </div>
        </div>
      </MobileScreen>
    );
  }

  return (
    <MobileScreen title="الاجتماعات" subtitle="نداء اللاسلكي الصوتي عند الطلب بين الفريق">
      <div className="min-w-0 space-y-4 px-3 pt-3 [&>*]:min-w-0">
        <VoiceOfficePanel />
        <section className="flex items-start gap-3 rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--card-surface)] p-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--card-elevated)] text-[var(--text-muted)]">
            <Video className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--text-main)]">اجتماعات الفيديو — قريباً (VO-2)</h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">{AR.voice.meetingsLater}</p>
          </div>
        </section>
      </div>
    </MobileScreen>
  );
}
