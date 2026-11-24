'use client';

/**
 * نافذتا التقارير للجوال (W-25 الإدارية + W-09 تقاريري) — نفس بوابات
 * سطح المكتب ونفس مستكشف التقارير ReportsExplorer (mode=admin/mine)
 * فوق محرك R-1 نفسه؛ النطاقات تُفرض خادمياً كما هي. جداول النتائج
 * تتمرر داخل حاوياتها (overflow داخلي في المستكشف نفسه).
 */
import React from 'react';
import Link from 'next/link';
import { ShieldX } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ReportsExplorer } from '../reports/ReportsExplorer';
import { AR } from '../../lib/i18n/ar';
import { MobileScreen } from './MobileScreen';

function Denied({ title, children, href, cta }: { title: string; children: React.ReactNode; href: string; cta: string }) {
  return (
    <MobileScreen title={title}>
      <div className="px-4 pt-10 text-center" dir="rtl">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-6">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--bad)]/30 bg-[var(--bad)]/10 text-[var(--bad)]">
            <ShieldX className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="mb-2 text-[17px] font-bold text-[var(--text-main)]">صلاحية غير متوفرة لهذا الحساب</h2>
          <p className="mb-6 text-sm leading-relaxed text-[var(--text-muted)]">{children}</p>
          <Link href={href} className="inline-flex min-h-[48px] items-center rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)]">
            {cta}
          </Link>
        </div>
      </div>
    </MobileScreen>
  );
}

export function MobileReports() {
  const { user } = useApp();
  const perms = user?.permissions ?? [];
  const hasPermission = perms.includes('reports.view_all') || perms.includes('reports.view_team');
  const ownOnly = !hasPermission && perms.includes('reports.view_own');

  if (!hasPermission) {
    return (
      <Denied title={AR.reports.title} href={ownOnly ? '/module/my_reports' : '/inbox'} cta={ownOnly ? 'الذهاب إلى تقاريري' : 'العودة للمحادثات'}>
        {ownOnly ? (
          <>حسابك يملك صلاحية تقاريره الشخصية فقط — قسمك هو «تقاريري».</>
        ) : (
          <>يتطلب قسم <strong className="text-[var(--text-main)]">التقارير</strong> صلاحية reports.view_team أو reports.view_all.</>
        )}
      </Denied>
    );
  }

  return (
    <MobileScreen title={AR.reports.title} subtitle={AR.reports.subtitle}>
      <div className="min-w-0 px-3 pt-3 [&>*]:min-w-0">
        <ReportsExplorer mode="admin" />
      </div>
    </MobileScreen>
  );
}

export function MobileMyReports() {
  const { user } = useApp();
  const perms = user?.permissions ?? [];
  const hasPermission =
    perms.includes('reports.view_own') || perms.includes('reports.view_team') || perms.includes('reports.view_all');

  if (!hasPermission) {
    return (
      <Denied title={AR.reports.myTitle} href="/inbox" cta="العودة للمحادثات">
        يتطلب قسم <strong className="text-[var(--text-main)]">تقاريري</strong> صلاحية reports.view_own.
      </Denied>
    );
  }

  return (
    <MobileScreen title={AR.reports.myTitle} subtitle={AR.reports.mySubtitle}>
      <div className="min-w-0 px-3 pt-3 [&>*]:min-w-0">
        <ReportsExplorer mode="mine" />
      </div>
    </MobileScreen>
  );
}
