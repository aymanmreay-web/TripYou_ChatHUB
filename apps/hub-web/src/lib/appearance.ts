/**
 * @task الحزمة الثانية — محرك المظهر: قاعدة البيانات مصدر الحقيقة.
 * المهمة: إبقاء واجهات الاستوديو القائمة (AppearanceConfig و
 * loadAppearance/saveAppearance/applyAppearance) حتى لا ينكسر
 * AppearancePanel، مع نقل الحفظ من localStorage إلى تفضيل المستخدم
 * في قاعدة البيانات عبر خدمة المظهر (تجميع مؤجل). القراءة من نسخة
 * عمل الخدمة التي يجلبها خطاف useAppearance بعد تسجيل الدخول؛
 * قبل الجلب تُعاد قيم افتراضي الشركة. لا مظهر في localStorage بعد
 * اليوم (الصوت وحده استثناء محلي في خدمة الأصوات).
 */
import {
  getEffectivePreference,
  patchUserPreference,
} from '../design-system/services/appearanceService';
import {
  DEFAULT_COMPANY_PREFERENCE,
  sanitizeConfigPatch,
} from '../design-system/types/appearancePreference';

export interface AppearanceConfig {
  speed: 'normal' | 'slow';            // سرعة الحركات المحيطة (الشريط، الهالات)
  bg: 'aurora' | 'dots' | 'flat';      // خلفية المنصة
  contrast: boolean;                   // تباين أعلى للنص الثانوي
  fontUI: string;                      // خط النص (قيمة CSS كاملة)
  fontHead: string;                    // خط العناوين والأرقام
  size: number;                        // حجم الخط الأساسي 13-19 (يتدرج معه كل شيء rem)
  radius: number;                      // استدارة الزوايا 10-34
  glass: number;                       // شدة الزجاج 0-100
  density: 'comfortable' | 'compact';  // كثافة العرض
  motion: 'full' | 'subtle' | 'off';   // مستوى الحركة
  bubble: 'tail' | 'round' | 'soft';   // شكل فقاعات المحادثة
  avatar: 'ring' | 'solid' | 'name';   // صور المستخدمين
  nav: 'full' | 'rail';                // القائمة الجانبية
  primaryCustom: string | null;        // لون رئيسي مخصص (#rrggbb) أو null لاعتماد الثيم
  listAutoFit: boolean;                // ملاءمة تلقائية لعرض قائمة المحادثات (لابتوب)
  listManualWidth: number;             // عرض القائمة اليدوي 300-440 عند إطفاء الملاءمة
  infoAutoFit: boolean;                // ملاءمة تلقائية لعرض تفاصيل المحادثة (لابتوب)
  infoManualWidth: number;             // عرض التفاصيل اليدوي 260-400 عند إطفاء الملاءمة
  rowHeight: 'compact' | 'standard' | 'comfortable' | 'spacious'; // ارتفاع صف المحادثة
  staffCan: {                          // ما يستطيع الموظف تغييره من ملفه
    mode: boolean;
    preset: boolean;
    size: boolean;
    density: boolean;
    motion: boolean;
    bubble: boolean;
  };
}

/** الافتراضي مشتق من افتراضي الشركة في عقد التفضيل — مصدر واحد. */
export const DEFAULT_APPEARANCE: AppearanceConfig = {
  ...DEFAULT_COMPANY_PREFERENCE.config,
  staffCan: { ...DEFAULT_COMPANY_PREFERENCE.config.staffCan },
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * إعدادات المظهر الفعّالة الحالية (افتراضي شركة مدموجاً بتفضيل
 * المستخدم من قاعدة البيانات). متزامنة كما كانت حتى لا ينكسر
 * مستهلكوها؛ الجلب نفسه يقوم به خطاف useAppearance.
 */
export function loadAppearance(): AppearanceConfig {
  const cfg = getEffectivePreference().config;
  return { ...cfg, staffCan: { ...cfg.staffCan } };
}

/**
 * حفظ إعدادات الاستوديو في تفضيل المستخدم بقاعدة البيانات
 * (مجمّعاً مؤجلاً عبر الخدمة، ومنقّى قبل الحفظ). التطبيق الحي
 * يبقى مسؤولية applyAppearance كما كان.
 */
export function saveAppearance(cfg: AppearanceConfig): void {
  // الحقول المتغيرة فقط: لوحة المظهر ترسل الإعداد الكامل، وحفظه كله
  // في تفضيل المستخدم يجمّد افتراضي الشركة عنده فلا يصله أي تغيير
  // لاحق فيه. الفرق وحده هو ما اختاره المستخدم فعلاً.
  const current = getEffectivePreference().config;
  const diff: Partial<AppearanceConfig> = {};
  (Object.keys(cfg) as (keyof AppearanceConfig)[]).forEach((k) => {
    if (k === 'staffCan') {
      if (JSON.stringify(cfg.staffCan) !== JSON.stringify(current.staffCan)) {
        diff.staffCan = { ...cfg.staffCan };
      }
    } else if (cfg[k] !== current[k]) {
      (diff as Record<string, unknown>)[k] = cfg[k];
    }
  });
  if (Object.keys(diff).length > 0) {
    patchUserPreference({ config: sanitizeConfigPatch(diff) });
  }
}

/**
 * تطبيق الإعدادات حياً على <html>: حجم الخط (rem يتدرج معه كل شيء)، الاستدارة، الزجاج،
 * الخطوط، اللون المخصص، ومفاتيح الحركة والخلفية والفقاعات والكثافة والتباين.
 * متغيرات --ds-* الدلالية تتبع هذه القيم عبر ربطها في design-system/themes.
 */
export function applyAppearance(cfg: AppearanceConfig): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const s = root.style;

  s.setProperty('font-size', `${cfg.size}px`);
  s.setProperty('--radius-ui', `${cfg.radius}px`);
  s.setProperty('--glass-blur', `${Math.round(cfg.glass * 0.55)}px`);
  s.setProperty('--font-ui', cfg.fontUI);
  s.setProperty('--font-head', cfg.fontHead);
  s.setProperty('--r', `${cfg.radius}px`);
  s.setProperty('--blur', `${Math.round(cfg.glass * 0.55)}px`);
  s.setProperty('--spd', cfg.speed === 'slow' ? '16s' : '9s');
  s.setProperty('--d', cfg.density === 'compact' ? '0.82' : '1');

  if (cfg.motion === 'full') {
    s.setProperty('--amb', 'running');
  } else {
    s.setProperty('--amb', 'paused');
  }

  if (cfg.primaryCustom && HEX_RE.test(cfg.primaryCustom)) {
    s.setProperty('--primary', cfg.primaryCustom);
    s.setProperty('--accent', cfg.primaryCustom);
    s.setProperty('--primary-glow', `color-mix(in srgb, ${cfg.primaryCustom} 20%, transparent)`);
    s.setProperty('--accent-soft', `color-mix(in srgb, ${cfg.primaryCustom} 12%, transparent)`);
  } else {
    s.removeProperty('--primary');
    s.removeProperty('--accent');
    s.removeProperty('--primary-glow');
    s.removeProperty('--accent-soft');
  }

  root.dataset.motion = cfg.motion;
  root.dataset.bg = cfg.bg;
  root.dataset.bubble = cfg.bubble;
  root.dataset.avatar = cfg.avatar;
  root.dataset.nav = cfg.nav;
  root.dataset.density = cfg.density;
  root.dataset.contrast = cfg.contrast ? '1' : '0';
  // تخطيط اللابتوب الشخصي: اليدوي ينشر متغيره، والتلقائي يحذفه فتعود
  // معايرة عرض النافذة في شجرة اللابتوب. أسماء خاصة باللابتوب فلا
  // تتأثر واجهات الجوال ولا تتصارع مع تخصيصات شاشة الشركة.
  if (cfg.listAutoFit) s.removeProperty('--desktop-list-manual');
  else s.setProperty('--desktop-list-manual', `${cfg.listManualWidth}px`);
  if (cfg.infoAutoFit) s.removeProperty('--desktop-info-manual');
  else s.setProperty('--desktop-info-manual', `${cfg.infoManualWidth}px`);
  s.setProperty('--desktop-row-h', `${ROW_HEIGHT_PX[cfg.rowHeight] ?? 64}px`);
  root.dataset.listAutoFit = cfg.listAutoFit ? '1' : '0';
  root.dataset.infoAutoFit = cfg.infoAutoFit ? '1' : '0';
  root.dataset.rowHeight = cfg.rowHeight;
}

/** درجات ارتفاع صف المحادثة النظامية (قياسية 64 قياس التخيلية). */
export const ROW_HEIGHT_PX: Record<AppearanceConfig['rowHeight'], number> = {
  compact: 56,
  standard: 64,
  comfortable: 72,
  spacious: 80,
};
