'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldX } from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileMeetings } from '../../../components/mobile/MobileMeetings';
import { useApp } from '../../../context/AppContext';
import { VoiceOfficePanel } from '../../../components/voice/VoiceOfficePanel';
import { MeetingsSection } from '../../../components/meetings/MeetingsSection';
import { AR } from '../../../lib/i18n/ar';
import { Button } from '../../../components/ui/Button';

/**
 * قسم الاجتماعات — مسار مخصص بدل ComingSoonView.
 * VO-1: المكتب الصوتي «نداء اللاسلكي» (البطاقة أدناه كاملة الوظيفة).
 * VO-2: قسم الاجتماعات الكامل فوقه — تقويم/لحظي/جدولة/قوائم/غرفة
 * (MeetingsSection)، وحالته كلها من hub.meetings خادمياً.
 * البوابة: meetings.view (واجهة) + كل مسار يفرضها خادمياً.
 */
function MeetingsPageContent() {
  const { user } = useApp();
  const hasPermission = !!user?.permissions?.includes('meetings.view');
  const canCreate = !!user?.permissions?.includes('meetings.create');

  return (
    <AppShell>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" dir="rtl">
        <div className="mx-auto max-w-7xl w-full px-3 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
      {!hasPermission ? (
        <div className="mx-auto max-w-xl px-4 py-16 text-center">
          <div className="rounded-2xl border border-n-800 bg-[var(--card-bg)] p-8">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
              <ShieldX className="h-8 w-8" />
            </div>
            <h1 className="mb-2 text-xl font-bold text-[var(--text-main)]">صلاحية غير متوفرة لهذا الحساب</h1>
            <p className="mb-6 text-sm leading-relaxed text-n-300">
              يتطلب قسم <strong className="text-[var(--text-main)]">الاجتماعات</strong> الحصول على صلاحية:{' '}
              <code className="rounded border border-n-800 bg-n-900 px-2 py-0.5 font-mono text-xs text-amber-300">
                meetings.view
              </code>
            </p>
            <Link href="/inbox">
              <Button variant="primary" size="md">
                <ArrowRight className="h-4 w-4" />
                <span>العودة للمحادثات</span>
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex max-w-6xl flex-col gap-5">
          <header>
            <h1 className="text-xl font-bold text-[var(--text-main)]">الاجتماعات</h1>
            <p className="mt-1 text-sm text-n-400">{AR.meetings.sectionSubtitle}</p>
          </header>

          <MeetingsSection canCreate={canCreate} />

          <VoiceOfficePanel />
        </div>
      )}
      </div>
      </div>
    </AppShell>
  );
}

export default function MeetingsPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileMeetings />
        </AppShell>
      }
      desktop={<MeetingsPageContent />}
    />
  );
}
