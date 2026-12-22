/**
 * @task صفحة نافذة المحادثات الجديدة الكاملة (/inbox-v2) بالبيانات الحية وسطوح سطح المكتب والموبايل المخصّصة
 */
'use client';

import React from 'react';
import { AppShell } from '../../components/layout/AppShell';
import { InboxV2Workspace } from '../../components/inbox-v2/InboxV2Workspace';

export default function InboxV2Page() {
  return (
    <AppShell>
      <InboxV2Workspace />
    </AppShell>
  );
}
