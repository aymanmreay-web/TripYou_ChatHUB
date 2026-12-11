'use client';
/** الهيكلية 1.3: بيت المظلة — مجموعات اللوحة وبطاقاتها وبحثها الفوري ولوحة الأوامر. */
import React from 'react';
import { AppShell } from '../../components/layout/AppShell';
import { UmbrellaHome } from '../../components/shell/UmbrellaHome';

export default function AdminUmbrellaPage() {
  return (
    <AppShell>
      <UmbrellaHome />
    </AppShell>
  );
}
