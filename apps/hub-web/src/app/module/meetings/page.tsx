'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldX, Video } from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileMeetings } from '../../../components/mobile/MobileMeetings';
import { useApp } from '../../../context/AppContext';
import { VoiceOfficePanel } from '../../../components/voice/VoiceOfficePanel';
import { AR } from '../../../lib/i18n/ar';
import { Button } from '../../../components/ui/Button';

/**
 * قسم الاجتماعات — مسار مخصص بدل ComingSoonView.
 * VO-1 (هذه المرحلة): المكتب الصوتي «نداء اللاسلكي» فقط — بطاقة الصوت
 * أدناه كاملة الوظيفة. اجتماعات الفيديو (تقويم/لحظي/مجدول واجتماع
 * العميل من المحادثة) هي VO-2 وتظهر هنا كإعلان مرحلة لا كوظيفة وهمية.
 * البوابة: meetings.view (واجهة) + كل مسار صوت يفرضها خادمياً.
 */
function MeetingsPageContent() {
  const { user } = useApp();
  const hasPermission = !!user?.permissions?.includes('meetings.view');

  return (
    <AppShell>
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
            <p className="mt-1 text-sm text-n-400">
              في هذه المرحلة: نداء اللاسلكي الصوتي عند الطلب بين الفريق — واجتماعات الفيديو تأتي في المرحلة التالية.
            </p>
          </header>

          <VoiceOfficePanel />

          <section className="flex items-start gap-3 rounded-2xl border border-dashed border-n-700 bg-[var(--card-surface)] p-5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-n-800 text-n-400">
              <Video className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-main)]">اجتماعات الفيديو — قريباً (VO-2)</h2>
              <p className="mt-1 text-xs leading-relaxed text-n-400">{AR.voice.meetingsLater}</p>
            </div>
          </section>
        </div>
      )}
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
