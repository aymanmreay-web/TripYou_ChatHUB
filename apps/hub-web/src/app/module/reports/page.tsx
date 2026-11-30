'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, ShieldX } from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileReports } from '../../../components/mobile/MobileReports';
import { useApp } from '../../../context/AppContext';
import { ReportsExplorer } from '../../../components/reports/ReportsExplorer';
import { AR } from '../../../lib/i18n/ar';
import { Button } from '../../../components/ui/Button';

/**
 * قسم التقارير (R-1) — مسار مخصص بدل ComingSoonView.
 * البوابة: reports.view_all أو reports.view_team (واجهة)، وكل مسار
 * تقارير يفرض نطاق الرؤية خادمياً. حامل view_own وحده يُوجَّه إلى
 * «تقاريري».
 */
function ReportsPageContent() {
  const { user } = useApp();
  const perms = user?.permissions ?? [];
  const hasPermission = perms.includes('reports.view_all') || perms.includes('reports.view_team');
  const ownOnly = !hasPermission && perms.includes('reports.view_own');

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
              {ownOnly ? (
                <>حسابك يملك صلاحية تقاريره الشخصية فقط — قسمك هو «تقاريري».</>
              ) : (
                <>يتطلب قسم <strong className="text-[var(--text-main)]">التقارير</strong> صلاحية reports.view_team أو reports.view_all.</>
              )}
            </p>
            <Link href={ownOnly ? '/module/my_reports' : '/inbox'}>
              <Button variant="primary" size="md">
                <ArrowRight className="h-4 w-4" />
                <span>{ownOnly ? 'الذهاب إلى تقاريري' : 'العودة للمحادثات'}</span>
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex max-w-7xl flex-col gap-5">
          <header>
            <h1 className="text-xl font-bold text-[var(--text-main)]">{AR.reports.title}</h1>
            <p className="mt-1 text-sm text-n-400">{AR.reports.subtitle}</p>
          </header>
          <ReportsExplorer mode="admin" />
        </div>
      )}
      </div>
      </div>
    </AppShell>
  );
}

export default function ReportsPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileReports />
        </AppShell>
      }
      desktop={<ReportsPageContent />}
    />
  );
}
