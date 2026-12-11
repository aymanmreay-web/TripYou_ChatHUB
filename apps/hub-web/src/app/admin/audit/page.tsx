'use client';
/** الهيكلية 1.2: بيت القسم الجديد — يستضيف المكوّن الحالي كما هو حتى هيكل المظلة في 1.3. */
import React from 'react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileAuditModule } from '../../../components/mobile/MobileAuditModule';
import { SectionPage } from '../../../components/admin/SectionPage';
import { AuditTable } from '../../../components/settings/AuditTable';

export default function AdminAuditPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileAuditModule />
        </AppShell>
      }
      desktop={
        <SectionPage moduleKey="audit">
          <AuditTable />
        </SectionPage>
      }
    />
  );
}
