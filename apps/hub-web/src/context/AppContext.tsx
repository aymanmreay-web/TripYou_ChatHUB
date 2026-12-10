'use client';

import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { StaffMe, WhatsAppLine, ModuleContract } from '../types';
import { MOCK_LINES, RAW_MODULES, filterModulesForUser } from '../lib/mock-data';
import { loadAuthState, signOut, AuthStatus } from '../lib/authDb';
import { supabase } from '../lib/supabase';
import { loadAppearance, applyAppearance } from '../lib/appearance';

import {
  APPEARANCE_DEFAULTS_VERSION,
  APPEARANCE_OWNED_KEYS,
  APPEARANCE_VERSION_KEY,
  DEFAULT_THEME, migrateThemeKey, type AppTheme,
} from '../lib/themes';

export type { AppTheme };
export { DEFAULT_THEME };

/** الثيمات السبعة المعتمدة — مفاتيحها هي أسماء فئات globals.css الحقيقية (إصلاح المرحلة 2). */
export const THEMES: { key: AppTheme; label: string; colors: [string, string, string, string]; hint?: string }[] = [
  { key: 'theme-google', label: 'جوجل', colors: ['#4285F4', '#EA4335', '#FBBC04', '#34A853'] },
  { key: 'theme-purple', label: 'بنفسجي ملكي', colors: ['#7C3AED', '#A855F7', '#F59E0B', '#C084FC'] },
  { key: 'theme-blue', label: 'محيط', colors: ['#0EA5E9', '#06B6D4', '#6366F1', '#22D3EE'] },
  { key: 'theme-emerald', label: 'زمرد', colors: ['#10B981', '#34D399', '#FBBF24', '#059669'] },
  { key: 'theme-sunset', label: 'غروب', colors: ['#F97316', '#EF4444', '#FBBF24', '#EC4899'] },
  { key: 'theme-graphite', label: 'جرافيت', colors: ['#64748B', '#94A3B8', '#CBD5E1', '#475569'] },
  { key: 'theme-glow', label: 'متوهج', colors: ['#4361EE', '#E0AEFF', '#F72585', '#7DD3FC'], hint: 'بطاقات بحدود متدرجة وتوهج ملوّن' },
];

const ALL_THEME_KEYS: AppTheme[] = THEMES.map((t) => t.key);
/** فئات قديمة لم تعد تُصدَر، تُزال من الجذر عند التبديل حتى لا تتراكم. */
const LEGACY_THEME_CLASSES = ['theme-violet', 'theme-ocean'];

/** ترحيل القيم المخزّنة القديمة (violet/ocean) إلى أسماء globals.css الحقيقية. */
function migrateTheme(saved: string | null): AppTheme {
  return migrateThemeKey(saved);
}
export type AppMode = 'dark' | 'light';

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
  // Dynamic Multi-Theming Engine States
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  toggleMode: () => void;
  // تثبيت القائمة الجانبية (NAV-FIX): مثبّتة = تبقى متمددة ويحجز
  // التخطيط عرضها؛ غير مثبّتة = سلوك التحويم الطافي (WP2).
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
  const [theme, setThemeState] = useState<AppTheme>(DEFAULT_THEME);
  const [mode, setModeState] = useState<AppMode>('light');
  const [railPinned, setRailPinnedState] = useState<boolean>(false);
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

  // Load user and theme from localStorage if present
  useEffect(() => {
    try {
      // ChatHUB v2 (مهمة 7): نفس حارس إصدار الافتراضيات في سكربت الإقلاع —
      // حالة React يجب أن توافق ما رُسم قبل الترطيب.
      if (localStorage.getItem(APPEARANCE_VERSION_KEY) !== APPEARANCE_DEFAULTS_VERSION) {
        for (const k of APPEARANCE_OWNED_KEYS) localStorage.removeItem(k);
        localStorage.setItem(APPEARANCE_VERSION_KEY, APPEARANCE_DEFAULTS_VERSION);
      }
      const savedLine = localStorage.getItem('tripyou_hub_line_id');
      const savedTheme = migrateTheme(localStorage.getItem('tripyou_theme'));
      const savedMode = (localStorage.getItem('tripyou_mode') as AppMode) || 'light';

      if (savedLine) {
        setSelectedLineId(savedLine);
      }
      setThemeState(savedTheme);
      setModeState(savedMode);
      // ChatHUB v2 (مهمة 7): مفتاح «القائمة الجانبية» في استوديو المظهر
      // (nav: كاملة/أيقونات) مستهلَك هنا — التثبيت الصريح للمستخدم يتقدم،
      // وغيابه يقرأ إعداد الاستوديو، فلا مفتاح بلا أثر.
      const railStored = localStorage.getItem('tripyou_rail_pinned');
      setRailPinnedState(railStored !== null ? railStored === '1' : loadAppearance().nav === 'full');

      // Synchronize <html> classes immediately
      const root = document.documentElement;
      root.classList.remove(...ALL_THEME_KEYS, ...LEGACY_THEME_CLASSES, 'dark', 'light');
      root.classList.add(savedTheme, savedMode);
      // تطبيق إعدادات استوديو المظهر (حجم الخط، الاستدارة، الزجاج، الحركة، الخلفية...)
      applyAppearance(loadAppearance());
    } catch {
      // ignore
    }
  }, []);

  const setTheme = (newTheme: AppTheme) => {
    setThemeState(newTheme);
    try {
      localStorage.setItem('tripyou_theme', newTheme);
      const root = document.documentElement;
      root.classList.remove(...ALL_THEME_KEYS, ...LEGACY_THEME_CLASSES);
      root.classList.add(newTheme);
    } catch {
      // ignore
    }
  };

  const setMode = (newMode: AppMode) => {
    setModeState(newMode);
    try {
      localStorage.setItem('tripyou_mode', newMode);
      const root = document.documentElement;
      root.classList.remove('dark', 'light');
      root.classList.add(newMode);
    } catch {
      // ignore
    }
  };

  const toggleMode = () => {
    const nextMode = mode === 'dark' ? 'light' : 'dark';
    setMode(nextMode);
  };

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
