/**
 * @task الحزمة الثانية — خدمة عميل تفضيلات المظهر (قاعدة البيانات مصدر الحقيقة).
 * المهمة: جلب افتراضي الشركة وتفضيل المستخدم والفعّال من
 * /api/settings/appearance عبر apiFetch، وحفظ تعديلات المستخدم
 * بتجميع مؤجل (debounce) حتى لا يتحول كل منزلق إلى طلب، وترحيل
 * مفاتيح localStorage القديمة مرة واحدة إن غاب تفضيل القاعدة ثم
 * حذفها. الذاكرة هنا نسخة عمل للعرض فقط — لا حفظ مظهر محلياً أبداً.
 */
import { apiFetch } from '../../lib/apiFetch';
import {
  DEFAULT_COMPANY_PREFERENCE,
  mergePreference,
  mergePreferencePatch,
  sanitizeConfigPatch,
  sanitizePreferencePatch,
  type AppearancePreference,
  type AppearancePreferencePatch,
  type AppearanceState,
} from '../types/appearancePreference';

const ENDPOINT = '/api/settings/appearance';
const SAVE_DELAY_MS = 600;
const RETRY_DELAY_MS = 5000;
const MAX_RETRIES = 3;
/** مفاتيح ما قبل قاعدة البيانات — تُقرأ للترحيل مرة واحدة ثم تُحذف. */
const LEGACY_KEYS = ['tripyou_theme', 'tripyou_mode', 'tripyou_appearance'] as const;

type Listener = (effective: AppearancePreference) => void;

let companyDefault: AppearancePreference = DEFAULT_COMPANY_PREFERENCE;
let userPatch: AppearancePreferencePatch | null = null;
let effective: AppearancePreference = DEFAULT_COMPANY_PREFERENCE;
let loaded = false;
let loadPromise: Promise<AppearancePreference | null> | null = null;
let pendingPatch: AppearancePreferencePatch | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let inFlight = false;
let retries = 0;
let migrationPending = false;
let generation = 0; // يبطل ردود جلسة سابقة بعد تصفير/خروج
const listeners = new Set<Listener>();

function notify(): void {
  listeners.forEach((fn) => fn(effective));
}

function recompute(): void {
  effective = mergePreference(companyDefault, mergePreferencePatch(userPatch, pendingPatch ?? {}));
}

export function getEffectivePreference(): AppearancePreference {
  return effective;
}

export function isAppearanceLoaded(): boolean {
  return loaded;
}

export function subscribeAppearance(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** قراءة المفاتيح القديمة كرقعة تفضيل (ترحيل فقط — لا مصدر حقيقة). */
function readLegacyPatch(): AppearancePreferencePatch | null {
  try {
    const raw: Record<string, unknown> = {};
    const theme = localStorage.getItem('tripyou_theme');
    if (theme) raw.preset = theme;
    const mode = localStorage.getItem('tripyou_mode');
    if (mode === 'light' || mode === 'dark') raw.mode = mode;
    const saved = localStorage.getItem('tripyou_appearance');
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') raw.config = sanitizeConfigPatch(parsed);
    }
    return sanitizePreferencePatch(raw);
  } catch {
    return null;
  }
}

function clearLegacyKeys(): void {
  try {
    LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem('tripyou_defaults_v');
  } catch {
    // تجاهل — الترحيل نفسه تم في القاعدة
  }
}

function adoptState(state: AppearanceState): void {
  companyDefault = state.companyDefault;
  userPatch = state.user;
  loaded = true;
  recompute();
  notify();
}

async function requestState(init?: RequestInit): Promise<AppearanceState> {
  const res = await apiFetch(ENDPOINT, init);
  if (!res.ok) throw new Error(`appearance ${res.status}`);
  const json = (await res.json()) as { data: AppearanceState };
  return json.data;
}

/**
 * الجلب الأول بعد تسجيل الدخول + ترحيل القديم مرة واحدة:
 * إن وُجد تفضيل قاعدة غلب وحُذفت المفاتيح، وإن غاب ووُجد قديم
 * رُفع إلى القاعدة وحُذفت المفاتيح بعد نجاح الرفع فقط.
 */
export function loadAppearanceFromDb(): Promise<AppearancePreference | null> {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const state = await requestState();
      const legacy = readLegacyPatch();
      adoptState(state);
      if (state.user) {
        clearLegacyKeys();
      } else if (legacy) {
        migrationPending = true;
        pendingPatch = mergePreferencePatch(legacy, pendingPatch ?? {});
        recompute();
        notify();
        scheduleSave(0);
      }
      if (pendingPatch && !migrationPending) scheduleSave(0);
      return effective;
    } catch {
      // بلا جلسة/شبكة: نبقى على الافتراضي والمفاتيح القديمة لترحيل لاحق.
      loadPromise = null;
      return null;
    }
  })();
  return loadPromise;
}

/** تعديل تفضيل المستخدم: يطبَّق محلياً فوراً ويُحفظ مجمّعاً مؤجلاً. */
export function patchUserPreference(patch: AppearancePreferencePatch): void {
  const clean = sanitizePreferencePatch(patch);
  if (!clean) return;
  pendingPatch = mergePreferencePatch(pendingPatch, clean);
  recompute();
  notify();
  if (loaded) scheduleSave(SAVE_DELAY_MS);
}

function scheduleSave(delay: number): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void flushAppearanceSave(), delay);
}

/** إرسال الرقعة المعلّقة الآن (عند تسجيل الخروج مثلاً). */
export async function flushAppearanceSave(): Promise<void> {
  if (!loaded) return;
  if (inFlight) { // انتظر الجاري ثم أرسل ما تراكم أثناءه (خروج آمن)
    while (inFlight) await new Promise((r) => setTimeout(r, 50));
  }
  if (!pendingPatch) return;
  const sent = pendingPatch;
  pendingPatch = null;
  inFlight = true;
  try {
    const gen = generation;
    const state = await requestState({
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'user', preference: sent }),
    });
    retries = 0;
    if (migrationPending) {
      migrationPending = false;
      clearLegacyKeys();
    }
    if (gen === generation) adoptState(state); // رد جلسة سابقة لا يتبنى
    if (pendingPatch) scheduleSave(SAVE_DELAY_MS);
  } catch {
    pendingPatch = mergePreferencePatch(sent, pendingPatch ?? {});
    recompute();
    if (retries < MAX_RETRIES) {
      retries += 1;
      scheduleSave(RETRY_DELAY_MS);
    } else if (typeof window !== 'undefined') {
      // فشل نهائي لا يمر صامتاً: تنبيه موحد للمستخدم.
      window.dispatchEvent(new CustomEvent('hub-toast', {
        detail: { title: 'تعذّر حفظ تفضيلات المظهر', kind: 'error' },
      }));
    }
  } finally {
    inFlight = false;
  }
}

/** حفظ افتراضي الشركة (الخادم يرفض غير المدير الأعلى بـ403). */
export async function saveCompanyDefault(
  preference: AppearancePreference,
): Promise<AppearancePreference> {
  const state = await requestState({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ scope: 'company', preference }),
  });
  adoptState(state);
  return effective;
}

/** تصفير نسخة العمل عند تسجيل الخروج حتى لا يرث مستخدم تالٍ مظهر سابقه. */
export function resetAppearanceCache(): void {
  generation += 1;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  companyDefault = DEFAULT_COMPANY_PREFERENCE;
  userPatch = null;
  pendingPatch = null;
  effective = DEFAULT_COMPANY_PREFERENCE;
  loaded = false;
  loadPromise = null;
  migrationPending = false;
  retries = 0;
  notify();
}

/** تصفير تفضيل المستخدم في القاعدة: يعود لافتراضي الشركة فوراً. */
export async function resetUserPreference(): Promise<AppearancePreference> {
  const state = await requestState({ method: 'DELETE' });
  pendingPatch = null;
  migrationPending = false;
  clearLegacyKeys();
  adoptState(state);
  return effective;
}
