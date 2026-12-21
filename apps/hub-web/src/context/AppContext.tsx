'use client';

import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { StaffMe, WhatsAppLine, ModuleContract } from '../types';
import { MOCK_LINES, RAW_MODULES, filterModulesForUser } from '../lib/mock-data';
import { loadAuthState, signOut, AuthStatus } from '../lib/authDb';
import { supabase } from '../lib/supabase';
import { DEFAULT_THEME, type AppTheme } from '../lib/themes';
import { useAppearance } from '../design-system/hooks/useAppearance';
import { flushAppearanceSave } from '../design-system/services/appearanceService';
import type { AppearanceMode } from '../design-system/types/appearancePreference';
import { THEME_PRESETS } from '../design-system/themes/themePresets';

export type { AppTheme };
export { DEFAULT_THEME };

/** الثيمات السبعة المعتمدة — مصدرها الوحيد ملف عينات الثيمات. */
export const THEMES = THEME_PRESETS;

export type AppMode = 'dark' | 'light';
export type { AppearanceMode };

interface AppContextType {
  user: StaffMe;
  authStatus: AuthStatus;
  refreshAuth: () => Promise<void>;
  selectedLine: WhatsAppLine;
  selectedLineId: string;
  setSelectedLineId: (id: string) => void;
  lines: WhatsAppLine[];
  accessibleModules: ModuleContract[];
  userModules: ModuleContract[];
  adminModules: ModuleContract[];
  isLoggedIn: boolean;
  logout: () => Promise<void>;
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  toggleMode: () => void;
  // تفضيل الوضع في قاعدة البيانات (يشمل اتباع النظام)؛ اختياري للمعاينة.
  modePreference?: AppearanceMode;
  setModePreference?: (mode: AppearanceMode) => void;
  // تثبيت القائمة الجانبية: مثبّتة تحجز عرضها، وإلا تحويم طافٍ.
  railPinned: boolean;
  setRailPinned: (pinned: boolean) => void;
}

/**
 * مُصدَّر كما هو (بلا أي تغيير سلوكي) لتمكين حزام المعاينة WP0
 * (app/dev/preview) من توفير سياق بقيم ثابتة (fixtures) حول مكوّنات
 * الإنتاج الحقيقية (AppShell/Sidebar/Header) دون Supabase.
 */
export const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<StaffMe | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('loading');
  const [selectedLineId, setSelectedLineId] = useState<string>('line-01');
  const [railPinned, setRailPinnedState] = useState<boolean>(false);
  // الحزمة الثانية: المظهر من قاعدة البيانات لكل مستخدم عبر الخطاف.
  const appearance = useAppearance(authStatus === 'active');
  const { theme, mode, modePreference, setTheme, setMode, setModePreference, toggleMode } = appearance;
  const [dbLines, setDbLines] = useState<WhatsAppLine[]>([]);

  // تحميل الخطوط الفعلية المعتمدة من سوبابيز
  useEffect(() => {
    async function loadLines() {
      try {
        const { data, error } = await supabase.from('lines').select('*').order('created_at');
        if (!error && data && data.length > 0) {
          const mapped: WhatsAppLine[] = data.map((r: any) => ({
            id: r.id,
            title_ar: r.title_ar || r.instance_name || 'خط واتساب',
            phone_masked: r.phone_e164 || 'غير متصل',
            kind: r.kind === 'main' ? 'primary' : (r.kind || 'sales'),
            status: r.status === 'connected' ? 'online' : (r.status === 'pending' ? 'warning' : 'offline'),
            unread_count: 0,
          }));
          setDbLines(mapped);

          const savedLine = localStorage.getItem('tripyou_hub_line_id');
          if (savedLine && mapped.some((l) => l.id === savedLine)) {
            setSelectedLineId(savedLine);
          } else if (mapped.length > 0) {
            setSelectedLineId(mapped[0].id);
          }
        }
      } catch (err) {
        console.error('Failed to load lines from Supabase:', err);
      }
    }
    loadLines();
  }, []);

  // الخط المختار وتثبيت القائمة تفضيلا جهاز قائمان (ليسا مظهراً)؛
  // المظهر نفسه يأتي من قاعدة البيانات عبر خطاف useAppearance أعلاه.
  useEffect(() => {
    try {
      const savedLine = localStorage.getItem('tripyou_hub_line_id');
      if (savedLine) setSelectedLineId(savedLine);
      const railStored = localStorage.getItem('tripyou_rail_pinned');
      if (railStored !== null) setRailPinnedState(railStored === '1');
    } catch {
      // ignore
    }
  }, []);

  // غياب تثبيت صريح: إعداد «القائمة الجانبية» في تفضيل المظهر بقاعدة
  // البيانات يقرر (nav: كاملة/أيقونات) فور وصوله.
  useEffect(() => {
    if (!appearance.ready) return;
    try {
      if (localStorage.getItem('tripyou_rail_pinned') === null) {
        setRailPinnedState(appearance.preference.config.nav === 'full');
      }
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appearance.ready]);

  const setRailPinned = (pinned: boolean) => {
    setRailPinnedState(pinned);
    try {
      localStorage.setItem('tripyou_rail_pinned', pinned ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleSetLineId = (id: string) => {
    setSelectedLineId(id);
    try {
      localStorage.setItem('tripyou_hub_line_id', id);
    } catch {
      // ignore
    }
  };

  const refreshAuth = async () => {
    try {
      const st = await loadAuthState();
      setMe(st.me);
      setAuthStatus(st.status);
    } catch {
      setMe(null);
      setAuthStatus('anonymous');
    }
  };

  useEffect(() => {
    refreshAuth();
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED') refreshAuth();
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const logout = async () => {
    // إرسال أي حفظ مظهر معلّق قبل فقدان الجلسة، ثم تصفير نسخة العمل
    // يتم في الخطاف عند تحول الحالة إلى anonymous.
    await flushAppearanceSave();
    await signOut();
    setMe(null);
    setAuthStatus('anonymous');
  };

  const isLoggedIn = authStatus !== 'anonymous';

  const user = useMemo<StaffMe>(
    () =>
      me || {
        id: '',
        full_name: '',
        role: '',
        role_title_ar: '',
        email_masked: '',
        phone_masked: '',
        permissions: [],
        default_line_id: null,
      },
    [me]
  );

  const linesList = dbLines;

  const selectedLine = useMemo(() => {
    return linesList.find((l) => l.id === selectedLineId) || linesList[0] || {
      id: '',
      title_ar: 'الخط الرئيسي',
      phone_masked: '',
      kind: 'primary',
      status: 'online',
      unread_count: 0,
    };
  }, [selectedLineId, linesList]);

  const accessibleModules = useMemo(() => {
    return filterModulesForUser(RAW_MODULES, user);
  }, [user]);

  const userModules = useMemo(() => {
    return accessibleModules.filter((m) => m.area === 'user');
  }, [accessibleModules]);

  const adminModules = useMemo(() => {
    return accessibleModules.filter((m) => m.area === 'admin');
  }, [accessibleModules]);

  return (
    <AppContext.Provider
      value={{
        user,
        authStatus,
        refreshAuth,
        selectedLine,
        selectedLineId,
        setSelectedLineId: handleSetLineId,
        lines: linesList,
        accessibleModules,
        userModules,
        adminModules,
        isLoggedIn,
        logout,
        theme,
        setTheme,
        mode,
        setMode,
        toggleMode,
        modePreference,
        setModePreference,
        railPinned,
        setRailPinned,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
