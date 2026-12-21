'use client';

/**
 * @task الحزمة الثانية — خطاف تطبيق المظهر حياً من قاعدة البيانات.
 * المهمة: عند تفعيله (جلسة موظف نشطة) يجلب التفضيل الفعّال عبر
 * الخدمة ويطبقه على <html> (فئة الثيم + فئة الوضع المحسوم +
 * متغيرات applyAppearance)، ويتابع تغيّر وضع نظام التشغيل عند
 * اختيار system، ويعرض setTheme/setMode تحفظان في قاعدة البيانات
 * عبر الخدمة. قبل الجلب يبقى الافتراضي المعتمد (فاتح + بنفسجي)
 * كما رسمه layout — لا قراءة مظهر من localStorage إطلاقاً.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { applyAppearance } from '../../lib/appearance';
import { THEME_KEYS, type AppTheme } from '../../lib/themes';
import {
  getEffectivePreference,
  loadAppearanceFromDb,
  patchUserPreference,
  resetAppearanceCache,
  subscribeAppearance,
} from '../services/appearanceService';
import type {
  AppearanceMode,
  AppearancePreference,
  ResolvedMode,
} from '../types/appearancePreference';

const LEGACY_THEME_CLASSES = ['theme-violet', 'theme-ocean'];
const SYSTEM_QUERY = '(prefers-color-scheme: dark)';

function systemMode(): ResolvedMode {
  return typeof window !== 'undefined' && window.matchMedia(SYSTEM_QUERY).matches
    ? 'dark'
    : 'light';
}

export interface UseAppearance {
  preference: AppearancePreference;
  theme: AppTheme;
  /** الوضع المحسوم المعروض فعلاً (system تُحسم من نظام التشغيل). */
  mode: ResolvedMode;
  modePreference: AppearanceMode;
  ready: boolean;
  setTheme: (theme: AppTheme) => void;
  setMode: (mode: ResolvedMode) => void;
  setModePreference: (mode: AppearanceMode) => void;
  toggleMode: () => void;
}

export function useAppearance(enabled: boolean): UseAppearance {
  const [preference, setPreference] = useState<AppearancePreference>(getEffectivePreference);
  const [sysMode, setSysMode] = useState<ResolvedMode>('light');
  const [ready, setReady] = useState(false);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  const mode: ResolvedMode = preference.mode === 'system' ? sysMode : preference.mode;

  // مزامنة الحالة مع نسخة عمل الخدمة (جلب/حفظ/تعديل من اللوحة).
  useEffect(() => subscribeAppearance(setPreference), []);

  // الجلب والترحيل مرة عند توفر جلسة نشطة؛ والتصفير عند فقدانها.
  useEffect(() => {
    if (!enabled) {
      setReady(false);
      resetAppearanceCache();
      return;
    }
    let alive = true;
    void loadAppearanceFromDb().then((eff) => {
      if (alive && enabledRef.current && eff) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [enabled]);

  // اتباع نظام التشغيل: قيمة أولية + مستمع تغيّر دائم (رخيص،
  // ويُستعمل فقط حين يكون التفضيل system).
  useEffect(() => {
    const mq = window.matchMedia(SYSTEM_QUERY);
    setSysMode(mq.matches ? 'dark' : 'light');
    const onChange = (e: MediaQueryListEvent) => setSysMode(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // التطبيق الحي على الجذر كلما تغيّر الفعّال أو حُسم الوضع.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove(...THEME_KEYS, ...LEGACY_THEME_CLASSES, 'dark', 'light');
    root.classList.add(preference.preset, mode);
    root.dataset.modePreference = preference.mode;
    applyAppearance(preference.config);
  }, [preference, mode]);

  const setTheme = useCallback((theme: AppTheme) => {
    patchUserPreference({ preset: theme });
  }, []);
  const setModePreference = useCallback((next: AppearanceMode) => {
    patchUserPreference({ mode: next });
  }, []);
  const setMode = useCallback(
    (next: ResolvedMode) => setModePreference(next),
    [setModePreference],
  );
  const toggleMode = useCallback(() => {
    setModePreference(mode === 'dark' ? 'light' : 'dark');
  }, [mode, setModePreference]);

  return {
    preference,
    theme: preference.preset,
    mode,
    modePreference: preference.mode,
    ready,
    setTheme,
    setMode,
    setModePreference,
    toggleMode,
  };
}
