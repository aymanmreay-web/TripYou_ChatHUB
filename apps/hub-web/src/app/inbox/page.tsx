'use client';

import React from 'react';
import { AppShell } from '../../components/layout/AppShell';
import { InboxRoot } from '../../components/desktop/inbox/InboxRoot';

export default function InboxPage() {
  return (
    <AppShell>
      <InboxRoot />
    </AppShell>
  );
}
