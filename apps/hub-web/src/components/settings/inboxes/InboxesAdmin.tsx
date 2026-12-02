'use client';

/**
 * مضيف «إدارة الصناديق» في مركز الإعدادات (إعادة هيكلة إدارة الصناديق،
 * المرحلة 2) — يحلّ محلّ تثبيت InboxPoliciesPanel في قسم inboxes بصفحة
 * الإعدادات (سطح المكتب). ثلاثة تبويبات يحرّكها ?tab= في العنوان
 * (الافتراضي «الصناديق») ويبدّلها الشريط الجانبي المتحول
 * (InboxMgmtSidebar) عبر lib/navigation/urlParams نفسه.
 * هذه المرحلة تنفّذ تبويب «الصناديق» كاملاً؛ تبويبا «إعدادات عامة»
 * و«إعدادات مخصصة للصناديق» يهبطان في المرحلة 3 من الحزمة نفسها قبل
 * أي نشر، ويعرضان حتى ذلك الحين لوحة عنوان مهنية نظيفة.
 */
import React from 'react';
import { useUrlParam } from '../../../lib/navigation/urlParams';
import { InboxIcon } from './InboxIcon';
import { InboxCardsTab } from './InboxCardsTab';

function PlaceholderPanel({ title, description }: { title: string; description: string }) {
  return (
    <div dir="rtl">
      <div className="border-b-2 border-[var(--border-subtle)] pb-2.5">
        <h2 className="flex items-center gap-[9px] text-[17px] font-extrabold text-[var(--text-main)]">
          <InboxIcon className="h-5 w-5 text-[var(--accent)]" />
          {title}
        </h2>
        <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">{description}</p>
      </div>
      <div className="mt-4 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--card-bg)] px-5 py-10 text-center shadow-sm">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-[11px] bg-[var(--card-surface)] text-[var(--text-muted)]" aria-hidden>
          <InboxIcon className="h-6 w-6" />
        </span>
        <p className="mt-3 text-sm font-bold text-[var(--text-main)]">{title}</p>
        <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-[var(--text-muted)]">{description}</p>
      </div>
    </div>
  );
}

export function InboxesAdmin(_props: { isSuper: boolean }) {
  const tab = useUrlParam('tab');

  if (tab === 'general') {
    return (
      <PlaceholderPanel
        title="إعدادات عامة"
        description="تُطبَّق على مستوى النظام، وترثها الصناديق التي لا تملك إعداداً مخصصاً."
      />
    );
  }
  if (tab === 'custom') {
    return (
      <PlaceholderPanel
        title="إعدادات مخصصة للصناديق"
        description="اختر صندوقاً من القائمة لعرض إعداداته وتعديلها."
      />
    );
  }
  return <InboxCardsTab />;
}
