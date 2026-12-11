'use client';
/** الهيكلية 1.2: بيت القسم الجديد — يستضيف المكوّن الحالي كما هو حتى هيكل المظلة في 1.3. */
import React from 'react';
import { SectionPage } from '../../../components/admin/SectionPage';
import { AppearancePanel } from '../../../components/settings/AppearancePanel';

export default function SettingsAppearancePage() {
  return (
    <SectionPage moduleKey="myappearance">
      <AppearancePanel />
    </SectionPage>
  );
}
