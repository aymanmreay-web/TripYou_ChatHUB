'use client';

import React from 'react';
import { AppShell } from '../../components/layout/AppShell';
import { InboxV2Workspace } from '../../components/inbox-v2/InboxV2Workspace';

export default function InboxPage() {
  return (
    <AppShell>
      <InboxV2Workspace />
    </AppShell>
  );
}
