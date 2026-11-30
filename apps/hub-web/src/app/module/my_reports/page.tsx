'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldX } from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileMyReports } from '../../../components/mobile/MobileReports';
import { useApp } from '../../../context/AppContext';
import { ReportsExplorer } from '../../../components/reports/ReportsExplorer';
import { AR } from '../../../lib/i18n/ar';
import { Button } from '../../../components/ui/Button';

/**
 * «تقاريري» (R-1) — منظور الموظف لبياناته بنفس محرك التقارير وصيغه،
 * بنطاق ذات مفروض خادمياً (scope=own) لا بواجهة فقط.
 * البوابة: reports.view_own (أو أعلى).
 */
function MyReportsPageContent() {
  const { user } = useApp();
  const perms = user?.permissions ?? [];
  const hasPermission =
    perms.includes('reports.view_own') || perms.includes('reports.view_team') || perms.includes('reports.view_all');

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
              يتطلب قسم <strong className="text-[var(--text-main)]">تقاريري</strong> صلاحية reports.view_own.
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
        <div className="mx-auto flex max-w-7xl flex-col gap-5">
          <header>
            <h1 className="text-xl font-bold text-[var(--text-main)]">{AR.reports.myTitle}</h1>
            <p className="mt-1 text-sm text-n-400">{AR.reports.mySubtitle}</p>
          </header>
          <ReportsExplorer mode="mine" />
        </div>
      )}
      </div>
      </div>
    </AppShell>
  );
}

export default function MyReportsPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileMyReports />
        </AppShell>
      }
      desktop={<MyReportsPageContent />}
    />
  );
}
