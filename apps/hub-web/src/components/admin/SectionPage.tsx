'use client';

/**
 * حاوية قسم المظلة (الهيكلية 1.3): على سطح المكتب قائمة القسم
 * الجانبية تحلّ محلّ القائمة الرئيسية (SectionSidebar في AppShell)
 * والمحتوى هنا بعنوان القسم؛ على الجوال شاشة قسم برأس عودة وشرائح
 * فروع (MobileSectionHeader)، ثم المحتوى المستضاف كما هو بلا
 * إعادة كتابة. العنوان من الكتالوج مع اسم منظور المشرف إن اختلف.
 */
import React from 'react';
import { AppShell } from '../layout/AppShell';
import { ComingSoonView } from '../common/ComingSoonView';
import { RAW_MODULES } from '../../lib/mock-data';
import { useShell } from '../shell/ShellContext';
import { MobileSectionHeader } from '../mobile/MobileSectionHeader';
import { SECTION_BY_KEY, sectionName } from '../../lib/navigation/shell';

export function SectionPage(props: { moduleKey: string; children: React.ReactNode }) {
  // ShellProvider داخل AppShell — جسم القسم مكوّن داخلي حتى يقرأ السياق.
  return (
    <AppShell>
      <SectionBody {...props} />
    </AppShell>
  );
}

function SectionBody({
  moduleKey,
  children,
}: {
  moduleKey: string;
  children: React.ReactNode;
}) {
  const { perspective } = useShell();
  const meta = SECTION_BY_KEY[moduleKey];
  const catalogTitle = RAW_MODULES.find((m) => m.key === moduleKey)?.title_ar;
  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" dir="rtl">
        <div className="mx-auto w-full max-w-7xl space-y-4 px-3 py-3 pb-24 sm:px-6 sm:py-6 lg:space-y-6 lg:pb-8">
          <MobileSectionHeader moduleKey={moduleKey} />
          <header className="hidden lg:block">
            <h1 className="text-xl font-bold sm:text-2xl">
              {meta ? sectionName(meta, perspective, catalogTitle) : catalogTitle}
            </h1>
          </header>
          {children}
        </div>
    </div>
  );
}

/** قسم بلا سطح حي بعد (coming_soon في الكتالوج): صفحة خارطة الطريق الحالية داخل هيكل القسم. */
export function SectionComingSoon({ moduleKey }: { moduleKey: string }) {
  const mod = RAW_MODULES.find((m) => m.key === moduleKey);
  if (!mod) return null;
  return (
    <SectionPage moduleKey={moduleKey}>
      <ComingSoonView module={mod} />
    </SectionPage>
  );
}
