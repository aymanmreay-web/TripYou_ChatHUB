'use client';
/** الهيكلية 1.2: بيت القسم الجديد — يستضيف المكوّن الحالي كما هو حتى هيكل المظلة في 1.3. */
import React from 'react';
import { useApp } from '../../../context/AppContext';
import { SectionPage } from '../../../components/admin/SectionPage';
import { GamificationToggles } from '../../../components/settings/GamificationToggles';

export default function SettingsSpacePage() {
  const { user } = useApp();
  return (
    <SectionPage moduleKey="myspace">
      <GamificationToggles isSuper={user?.role === 'super_admin'} />
    </SectionPage>
  );
}
