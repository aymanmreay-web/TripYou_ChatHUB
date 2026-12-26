/**
 * @task الحزمة الثانية — عقد تفضيل المظهر لكل مستخدم في قاعدة البيانات.
 * المهمة: نوع واحد يجمع الوضع (فاتح/داكن/نظام) وثيم preset وإعدادات
 * الاستوديو القائمة (AppearanceConfig: لون تمييز اختياري، كثافة، حركة،
 * حجم خط، استدارة، تباين...) مع تنقية نقية وافتراضي شركة ودمج
 * افتراضي+مستخدم. دوال نقية فقط — لا تخزين ولا شبكة هنا، فيستعملها
 * الخادم (مسار API) والعميل (الخدمة والخطاف) بالمصدر نفسه.
 */
import type { AppearanceConfig } from '../../lib/appearance';
import { DEFAULT_THEME, THEME_KEYS, migrateThemeKey, type AppTheme } from '../../lib/themes';

export type AppearanceMode = 'light' | 'dark' | 'system';
export type ResolvedMode = 'light' | 'dark';

/** تفضيل مظهر كامل: افتراضي الشركة والفعّال بعد الدمج بهذا الشكل. */
export interface AppearancePreference {
  mode: AppearanceMode;
  preset: AppTheme;
  config: AppearanceConfig;
}

/**
 * تفضيل مستخدم مخزَّن: جزئي عمداً — يحمل فقط ما غيّره المستخدم،
 * فتبقى بقية الحقول تابعة لافتراضي الشركة إن تغيّر لاحقاً.
 */
export interface AppearancePreferencePatch {
  mode?: AppearanceMode;
  preset?: AppTheme;
  config?: Partial<AppearanceConfig>;
}

/** رد مسار /api/settings/appearance (GET وPUT). */
export interface AppearanceState {
  companyDefault: AppearancePreference;
  user: AppearancePreferencePatch | null;
  effective: AppearancePreference;
}

/**
 * افتراضي الشركة عند غياب أي صف في القاعدة: الثيم الرئيسي المعتمد
 * والوضع الفاتح وإعدادات الاستوديو الافتراضية. lib/appearance يشتق
 * DEFAULT_APPEARANCE من هنا فلا تتفرق القيم بين مصدرين.
 */
export const DEFAULT_COMPANY_PREFERENCE: AppearancePreference = {
  mode: 'light',
  preset: DEFAULT_THEME,
  config: {
    speed: 'normal',
    bg: 'aurora',
    contrast: false,
    fontUI: "'IBM Plex Sans Arabic', 'Readex Pro Variable', system-ui, sans-serif",
    fontHead: "'Readex Pro Variable', 'IBM Plex Sans Arabic', system-ui, sans-serif",
    size: 14,
    radius: 22,
    glass: 60,
    density: 'comfortable',
    motion: 'full',
    bubble: 'tail',
    avatar: 'ring',
    nav: 'full',
    primaryCustom: null,
    listAutoFit: true,
    listManualWidth: 340,
    infoAutoFit: true,
    infoManualWidth: 320,
    rowHeight: 'standard',
    staffCan: { mode: true, preset: true, size: true, density: true, motion: true, bubble: false },
  },
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
const clampNum = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;
/** قيمة خط CSS: نص محدود الطول بلا فواصل إعلان أو أقواس دالة خطرة. */
const fontValue = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length > 0 && v.length <= 200 && !/[;{}<>]/.test(v) ? v : undefined;

/** تنقية جزئية لإعدادات الاستوديو: الحقول الصالحة فقط، والباقي يسقط. */
export function sanitizeConfigPatch(input: unknown): Partial<AppearanceConfig> {
  if (!isObj(input)) return {};
  const out: Partial<AppearanceConfig> = {};
  const speed = oneOf(input.speed, ['normal', 'slow'] as const);
  if (speed) out.speed = speed;
  const bg = oneOf(input.bg, ['aurora', 'dots', 'flat'] as const);
  if (bg) out.bg = bg;
  if (typeof input.contrast === 'boolean') out.contrast = input.contrast;
  const fontUI = fontValue(input.fontUI);
  if (fontUI) out.fontUI = fontUI;
  const fontHead = fontValue(input.fontHead);
  if (fontHead) out.fontHead = fontHead;
  const size = clampNum(input.size, 13, 19);
  if (size !== undefined) out.size = size;
  const radius = clampNum(input.radius, 10, 34);
  if (radius !== undefined) out.radius = radius;
  const glass = clampNum(input.glass, 0, 100);
  if (glass !== undefined) out.glass = glass;
  const density = oneOf(input.density, ['comfortable', 'compact'] as const);
  if (density) out.density = density;
  const motion = oneOf(input.motion, ['full', 'subtle', 'off'] as const);
  if (motion) out.motion = motion;
  const bubble = oneOf(input.bubble, ['tail', 'round', 'soft'] as const);
  if (bubble) out.bubble = bubble;
  const avatar = oneOf(input.avatar, ['ring', 'solid', 'name'] as const);
  if (avatar) out.avatar = avatar;
  const nav = oneOf(input.nav, ['full', 'rail'] as const);
  if (nav) out.nav = nav;
  if (input.primaryCustom === null) out.primaryCustom = null;
  else if (typeof input.primaryCustom === 'string' && HEX_RE.test(input.primaryCustom)) {
    out.primaryCustom = input.primaryCustom;
  }
  if (typeof input.listAutoFit === 'boolean') out.listAutoFit = input.listAutoFit;
  const listManualWidth = clampNum(input.listManualWidth, 300, 440);
  if (listManualWidth !== undefined) out.listManualWidth = Math.round(listManualWidth / 4) * 4;
  if (typeof input.infoAutoFit === 'boolean') out.infoAutoFit = input.infoAutoFit;
  const infoManualWidth = clampNum(input.infoManualWidth, 260, 400);
  if (infoManualWidth !== undefined) out.infoManualWidth = Math.round(infoManualWidth / 4) * 4;
  const rowHeight = oneOf(input.rowHeight, ['compact', 'standard', 'comfortable', 'spacious'] as const);
  if (rowHeight) out.rowHeight = rowHeight;
  if (isObj(input.staffCan)) {
    const staffCan = { ...DEFAULT_COMPANY_PREFERENCE.config.staffCan };
    (Object.keys(staffCan) as (keyof typeof staffCan)[]).forEach((k) => {
      if (typeof (input.staffCan as Record<string, unknown>)[k] === 'boolean') {
        staffCan[k] = (input.staffCan as Record<string, boolean>)[k];
      }
    });
    out.staffCan = staffCan;
  }
  return out;
}

/** تنقية تفضيل مستخدم جزئي؛ يعيد null إن لم يحمل أي حقل صالح. */
export function sanitizePreferencePatch(input: unknown): AppearancePreferencePatch | null {
  if (!isObj(input)) return null;
  const out: AppearancePreferencePatch = {};
  const mode = oneOf(input.mode, ['light', 'dark', 'system'] as const);
  if (mode) out.mode = mode;
  if (typeof input.preset === 'string') {
    // أسماء قديمة (violet/ocean) تُرحَّل، والمجهول يسقط لا يفرض افتراضياً.
    const migrated = migrateThemeKey(input.preset);
    if ((THEME_KEYS as readonly string[]).includes(input.preset) || migrated !== DEFAULT_THEME
      || input.preset === 'theme-violet') out.preset = migrated;
  }
  const config = sanitizeConfigPatch(input.config);
  if (Object.keys(config).length > 0) out.config = config;
  return Object.keys(out).length > 0 ? out : null;
}

/** تنقية تفضيل كامل فوق أساس (افتراضي الشركة ما لم يُعطَ غيره). */
export function sanitizePreference(
  input: unknown,
  base: AppearancePreference = DEFAULT_COMPANY_PREFERENCE,
): AppearancePreference {
  return mergePreference(base, sanitizePreferencePatch(input));
}

/** دمج افتراضي الشركة مع تفضيل المستخدم الجزئي → الفعّال. */
export function mergePreference(
  companyDefault: AppearancePreference,
  user: AppearancePreferencePatch | null | undefined,
): AppearancePreference {
  const config: AppearanceConfig = {
    ...companyDefault.config,
    ...(user?.config ?? {}),
    staffCan: { ...companyDefault.config.staffCan, ...(user?.config?.staffCan ?? {}) },
  };
  return {
    mode: user?.mode ?? companyDefault.mode,
    preset: user?.preset ?? companyDefault.preset,
    config,
  };
}

/** دمج رقعتين متتاليتين (حفظ مؤجل/خادم): الأحدث يغلب حقلاً بحقل. */
export function mergePreferencePatch(
  base: AppearancePreferencePatch | null | undefined,
  next: AppearancePreferencePatch,
): AppearancePreferencePatch {
  const config: Partial<AppearanceConfig> = { ...(base?.config ?? {}), ...(next.config ?? {}) };
  if (base?.config?.staffCan || next.config?.staffCan) {
    config.staffCan = {
      ...DEFAULT_COMPANY_PREFERENCE.config.staffCan,
      ...(base?.config?.staffCan ?? {}),
      ...(next.config?.staffCan ?? {}),
    };
  }
  const out: AppearancePreferencePatch = { ...(base ?? {}), ...next };
  if (Object.keys(config).length > 0) out.config = config;
  else delete out.config;
  return out;
}
