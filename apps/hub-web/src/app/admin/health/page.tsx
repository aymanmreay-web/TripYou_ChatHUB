'use client';
/** الهيكلية 1.2: بيت القسم الجديد — يستضيف المكوّن الحالي كما هو حتى هيكل المظلة في 1.3. */
import React from 'react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileSystemHealth } from '../../../components/mobile/MobileSystemHealth';
import { SectionComingSoon } from '../../../components/admin/SectionPage';

export default function AdminHealthPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileSystemHealth />
        </AppShell>
      }
      desktop={<SectionComingSoon moduleKey="health" />}
    />
  );
}
