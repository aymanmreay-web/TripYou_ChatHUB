/**
 * @task نافذة المحادثات الجديدة المفعّلة بالبيانات الحية (سطح المكتب + الموبايل المخصّص)
 * تعمل مباشرةً فوق العقود الخادمية المصححة وقواعد الإرسال والتوقيع والحذف.
 */
'use client';

import React from 'react';
import { AppShell } from '../../components/layout/AppShell';
import { InboxRoot } from '../../components/desktop/inbox/InboxRoot';

export default function InboxV2Page() {
  return (
    <AppShell>
      <InboxRoot />
    </AppShell>
  );
}
