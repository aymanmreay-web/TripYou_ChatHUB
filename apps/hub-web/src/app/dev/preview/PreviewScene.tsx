'use client';

/**
 * @task موزع مشاهد حزام المعاينة الباقية (عمليات موبايل واجتماعات)
 * مشاهد المحادثات السابقة حُذفت مع واجهاتها؛ واجهة المحادثات الحية
 * وحدها في InboxV2Workspace وتُجرَّب على المسار الحقيقي لا ببيانات ثابتة.
 */
import React, { useState } from 'react';
import { AppContext, type AppTheme, type AppMode } from '../../../context/AppContext';
import type { PreviewSceneName } from './scenes';
import { MobileStage2Scene } from './MobileStage2Scene';
import { MobileStage3Scene } from './MobileStage3Scene';
import { MeetingsPreviewScene } from './MeetingsPreviewScene';
import { OverlayProvider } from '../../../components/overlay/OverlayProvider';
import { buildFixtureContextValue } from './fixtures/context';

export type { PreviewSceneName } from './scenes';

export function PreviewScene({ scene, theme: initialTheme, mode: initialMode }: {
  scene: PreviewSceneName;
  theme: AppTheme;
  mode: AppMode;
  density?: 'comfortable' | 'compact';
  width?: number;
  wp9Select?: boolean;
  wp9NewChat?: boolean;
}) {
  const [theme, setTheme] = useState<AppTheme>(initialTheme);
  const [mode, setMode] = useState<AppMode>(initialMode);
  const [selectedLineId, setSelectedLineId] = useState('line-01');
  const contextValue = buildFixtureContextValue({
    theme, mode, setTheme, setMode, selectedLineId, setSelectedLineId,
  });

  if (scene === 'meetings') {
    return (
      <OverlayProvider>
        <div data-preview-scene={scene} data-preview-ready="true">
          <MeetingsPreviewScene />
        </div>
      </OverlayProvider>
    );
  }
  return (
    <AppContext.Provider value={contextValue as never}>
      <div data-preview-scene={scene} data-preview-ready="true">
        {scene === 'mobile-stage3' ? <MobileStage3Scene /> : <MobileStage2Scene />}
      </div>
    </AppContext.Provider>
  );
}
