'use client';
/**
 * الهيكلية 1.3: قسم «الصناديق» داخل الغوص — سطح المكتب بتبويباته
 * الثلاثة المعتمدة (فروع القائمة الجانبية تحرك ?tab=)، والجوال
 * بسطحه المصمم MobileInboxesAdmin كما هو.
 */
import React from 'react';
import { useApp } from '../../../context/AppContext';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileInboxesAdmin } from '../../../components/mobile/MobileInboxesAdmin';
import { SectionPage } from '../../../components/admin/SectionPage';
import { InboxesAdmin } from '../../../components/settings/inboxes/InboxesAdmin';

export default function AdminInboxesPage() {
  const { user } = useApp();
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileInboxesAdmin />
        </AppShell>
      }
      desktop={
        <SectionPage moduleKey="inboxes">
          <InboxesAdmin isSuper={user?.role === 'super_admin'} />
        </SectionPage>
      }
    />
  );
}
