/**
 * قيمة سياق تطبيق ثابتة لحزام المعاينة WP0 (القسم 3-أ من خطة v2).
 *
 * تُمرَّر عبر AppContext الحقيقي نفسه (مُصدَّر من context/AppContext)
 * فتُرسم مكوّنات الإنتاج (AppShell/Sidebar/Header) كما هي، لكن بموظف
 * وخطوط ثابتة ودون أي اتصال بـ Supabase. الصلاحيات تُشتق من كتالوج
 * الوحدات الحقيقي (RAW_MODULES) فيرى موظف المعاينة (مدير أعلى) كل
 * الوحدات كما في الإنتاج.
 */
import { MOCK_LINES, RAW_MODULES, filterModulesForUser } from '../../../../lib/mock-data';
import type { StaffMe, WhatsAppLine } from '../../../../types';
import type { AppTheme, AppMode } from '../../../../context/AppContext';

export const FIXTURE_USER: StaffMe = {
  id: 'preview-staff-1',
  full_name: 'م. أيمن مريعي',
  role: 'super_admin',
  role_title_ar: 'مدير النظام الأعلى',
  email_masked: 'preview@tripyou.example',
  phone_masked: '+963 99 *** 0000',
  permissions: Array.from(
    new Set([
      ...RAW_MODULES.map((m) => m.required_permission).filter((p): p is string => !!p),
      // صلاحيات أفعال لا تظهر كمطلب وحدة — يحتاجها مسار إنشاء اجتماع VO-2 في المعاينة
      'meetings.create',
    ])
  ),
  default_line_id: 'line-01',
  assigned_line_ids: ['line-01', 'line-02', 'line-03', 'line-04'],
  assigned_instances: ['Master', 'Sales-1', 'Support-1', 'Promo-1'],
  assigned_inbox_ids: [],
};

/**
 * خطوط الحزام: MOCK_LINES كما هي، مع ضبط line-04 على offline حتى توجد
 * حالة «خط مقطوع» في المشاهد (في MOCK_LINES حالته warning).
 */
export const FIXTURE_LINES: WhatsAppLine[] = MOCK_LINES.map((l) =>
  l.id === 'line-04' ? { ...l, status: 'offline' } : l
);

export interface FixtureContextValue {
  user: StaffMe;
  authStatus: 'active';
  refreshAuth: () => Promise<void>;
  selectedLine: WhatsAppLine;
  selectedLineId: string;
  setSelectedLineId: (id: string) => void;
  lines: WhatsAppLine[];
  accessibleModules: ReturnType<typeof filterModulesForUser>;
  userModules: ReturnType<typeof filterModulesForUser>;
  adminModules: ReturnType<typeof filterModulesForUser>;
  isLoggedIn: boolean;
  logout: () => Promise<void>;
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  toggleMode: () => void;
  // NAV-FIX: المعاينة دائماً بلا تثبيت (سلوك WP2 المرجعي للقياسات)
  railPinned: boolean;
  setRailPinned: (pinned: boolean) => void;
}

export function buildFixtureContextValue(opts: {
  theme: AppTheme;
  mode: AppMode;
  setTheme: (t: AppTheme) => void;
  setMode: (m: AppMode) => void;
  selectedLineId: string;
  setSelectedLineId: (id: string) => void;
}): FixtureContextValue {
  const accessibleModules = filterModulesForUser(RAW_MODULES, FIXTURE_USER);
  const selectedLine =
    FIXTURE_LINES.find((l) => l.id === opts.selectedLineId) || FIXTURE_LINES[0];
  return {
    user: FIXTURE_USER,
    authStatus: 'active',
    refreshAuth: async () => {},
    selectedLine,
    selectedLineId: opts.selectedLineId,
    setSelectedLineId: opts.setSelectedLineId,
    lines: FIXTURE_LINES,
    accessibleModules,
    userModules: accessibleModules.filter((m) => m.area === 'user'),
    adminModules: accessibleModules.filter((m) => m.area === 'admin'),
    isLoggedIn: true,
    logout: async () => {},
    theme: opts.theme,
    setTheme: opts.setTheme,
    mode: opts.mode,
    setMode: opts.setMode,
    toggleMode: () => opts.setMode(opts.mode === 'dark' ? 'light' : 'dark'),
    railPinned: false,
    setRailPinned: () => {},
  };
}
