/**
 * منطق تثبيت PWA (PWA-1 / PWA-SPEC) — دوال نقية قابلة للاختبار + مخزن
 * خارجي صغير يشاركه مدير PWA وورقة «المزيد».
 *
 * قواعد المواصفة:
 *  - يُلتقط حدث beforeinstallprompt مرة واحدة ولا يظهر أي طلب تثبيت
 *    في أول زيارة — زر «تثبيت التطبيق» يعيش في ورقة «المزيد»/الإعدادات
 *    فقط عندما يكون الحدث متاحاً والتطبيق غير مثبّت.
 *  - حوار التثبيت يُطلَق مرة واحدة؛ عند appinstalled أو كشف التشغيل
 *    المستقل (standalone) يختفي العرض.
 *  - بلا حدث: تُعرض تعليمات كروم القصيرة. وعلى iOS لا يوجد تثبيت
 *    برمجي أصلاً — تُعرض التعليمات المصوّرة (مشاركة ← إضافة إلى
 *    الشاشة الرئيسية) بصراحة.
 */

export type InstallPlatform = 'android-chrome' | 'ios' | 'desktop' | 'other';

export function detectInstallPlatform(userAgent: string): InstallPlatform {
  const ua = userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return /Chrome\//i.test(ua) ? 'android-chrome' : 'other';
  if (/Windows|Macintosh|X11|Linux/i.test(ua)) return 'desktop';
  return 'other';
}

/** هل يعمل التطبيق الآن مثبّتاً (نافذة مستقلة)؟ */
export function isStandaloneDisplay(
  matchStandalone: boolean,
  navigatorStandalone: boolean | undefined
): boolean {
  return Boolean(matchStandalone || navigatorStandalone);
}

export type InstallUiState =
  | 'installed' // يعمل مثبّتاً أو ثُبّت للتو — لا عرض
  | 'prompt' // حدث التثبيت متاح: زر يطلق حوار التثبيت
  | 'ios-instructions' // iOS: تعليمات يدوية فقط
  | 'chrome-instructions' // لا حدث بعد: تعليمات قائمة المتصفح
  | 'hidden'; // سطح مكتب/أخرى: لا عرض في ورقة الجوال

export function resolveInstallUiState(input: {
  standalone: boolean;
  hasDeferredPrompt: boolean;
  platform: InstallPlatform;
}): InstallUiState {
  if (input.standalone) return 'installed';
  if (input.hasDeferredPrompt) return 'prompt';
  if (input.platform === 'ios') return 'ios-instructions';
  if (input.platform === 'android-chrome' || input.platform === 'other') {
    return 'chrome-instructions';
  }
  return 'hidden';
}

/* ─── المخزن الخارجي لحالة التثبيت ─── */

export interface InstallState {
  deferredPrompt: any | null;
  standalone: boolean;
  platform: InstallPlatform;
}

const DEFAULT_STATE: InstallState = {
  deferredPrompt: null,
  standalone: false,
  platform: 'other',
};

let state: InstallState = DEFAULT_STATE;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((fn) => fn());
}

export function subscribeInstall(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getInstallSnapshot(): InstallState {
  return state;
}

export function getInstallServerSnapshot(): InstallState {
  return DEFAULT_STATE;
}

let installListenersBound = false;

/** يُستدعى مرة واحدة من مدير PWA بعد إقلاع التطبيق */
export function initInstallCapture() {
  if (installListenersBound || typeof window === 'undefined') return;
  installListenersBound = true;
  const platform = detectInstallPlatform(window.navigator.userAgent || '');
  const standalone = isStandaloneDisplay(
    window.matchMedia?.('(display-mode: standalone)').matches ?? false,
    (window.navigator as any).standalone
  );
  state = { ...state, platform, standalone };
  emit();

  window.addEventListener('beforeinstallprompt', (e: any) => {
    // نلتقطه مرة واحدة ونمنع ظهوره التلقائي — العرض من ورقة «المزيد» فقط
    e.preventDefault();
    state = { ...state, deferredPrompt: e };
    emit();
  });
  window.addEventListener('appinstalled', () => {
    state = { ...state, deferredPrompt: null, standalone: true };
    emit();
  });
}

/** إطلاق حوار تثبيت المتصفح مرة واحدة من زر التثبيت */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const evt = state.deferredPrompt;
  if (!evt) return 'unavailable';
  state = { ...state, deferredPrompt: null };
  emit();
  try {
    // حدث BeforeInstallPromptEvent — واجهة تثبيت المتصفح الرسمية،
    // وليست من حوارات النافذة الأصلية. الربط يحفظ سياق this للحدث.
    const showInstallDialog: () => Promise<void> = evt.prompt.bind(evt);
    await showInstallDialog();
    const choice = await evt.userChoice;
    return choice?.outcome === 'accepted' ? 'accepted' : 'dismissed';
  } catch {
    return 'dismissed';
  }
}
