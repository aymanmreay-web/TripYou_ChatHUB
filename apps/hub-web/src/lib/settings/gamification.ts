/**
 * إعدادات «مساحتي والتحفيز» (HUB-103، القسم 9ب من الخطة) — دوال نقية.
 * ثلاثة مفاتيح للمدير الأعلى فقط، وكلها معطّلة افتراضياً.
 * التخزين: hub.app_settings بالمفتاح 'gamification' (جدول موجود في 0008:
 * key/value jsonb) — لا عمود جديد ولا أرقام مختلقة: لا توجد نسبة رضا
 * تُعرض ما لم يوجد مصدر بيانات حقيقي (لا يوجد اليوم ⇒ «لا بيانات بعد»).
 */
export interface GamificationSettings {
  /** إظهار نسبة الرضا */
  show_satisfaction: boolean;
  /** إظهار لوحات الترتيب (المتصدرون) */
  show_leaderboards: boolean;
  /** إظهار الأوسمة (الشارات) */
  show_badges: boolean;
}

export const GAMIFICATION_KEY = 'gamification';

export const DEFAULT_GAMIFICATION: GamificationSettings = {
  show_satisfaction: false,
  show_leaderboards: false,
  show_badges: false,
};

/** تطبيع قيمة مخزّنة/قادمة: لا يُفعَّل أي مفتاح إلا بـ true صريحة */
export function normalizeGamification(raw: unknown): GamificationSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_GAMIFICATION };
  const r = raw as Record<string, unknown>;
  return {
    show_satisfaction: r.show_satisfaction === true,
    show_leaderboards: r.show_leaderboards === true,
    show_badges: r.show_badges === true,
  };
}

export type GamificationInputResult =
  | { ok: true; value: GamificationSettings }
  | { ok: false; error: string };

/** تحقق جسم حفظ الإعدادات: كائن يحمل المفاتيح الثلاثة كقيم منطقية فقط */
export function validateGamificationInput(body: unknown): GamificationInputResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const r = body as Record<string, unknown>;
  for (const key of ['show_satisfaction', 'show_leaderboards', 'show_badges'] as const) {
    if (key in r && typeof r[key] !== 'boolean') {
      return { ok: false, error: 'قيم مفاتيح التحفيز يجب أن تكون منطقية (تشغيل/إيقاف)' };
    }
  }
  return { ok: true, value: normalizeGamification(r) };
}
