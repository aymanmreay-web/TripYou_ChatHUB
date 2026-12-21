'use client';
/** @task صفحة إعدادات المظهر: لوحة المظهر القائمة ومعاينة المكونات المرجعية بنظام التصميم. */
import React, { useEffect, useState } from 'react';
import { SectionPage } from '../../../components/admin/SectionPage';
import { AppearancePanel } from '../../../components/settings/AppearancePanel';
import { AppearancePreview, CompanyAppearance } from '../../../design-system/shared';
import {
  isSoundMuted,
  setSoundMuted,
  subscribeSoundMuted,
} from '../../../design-system/services/soundService';

export default function SettingsAppearancePage() {
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setMuted(isSoundMuted());
    return subscribeSoundMuted(setMuted);
  }, []);

  return (
    <SectionPage moduleKey="myappearance">
      <AppearancePanel />
      <CompanyAppearance />
      <AppearancePreview
        muted={muted}
        onMutedChange={(next) => {
          setSoundMuted(next);
          setMuted(next);
        }}
      />
    </SectionPage>
  );
}
