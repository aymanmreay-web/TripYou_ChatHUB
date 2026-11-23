/**
 * منطق «مساحتي» النقي (المرحلة 10 + الخطة 9ب): أي بطاقات تحفيز تظهر
 * للموظف بحسب مفاتيح المدير الأعلى، وبوابات أقسام ملفي.
 * قاعدة صارمة: لا مصدر بيانات حقيقياً لنسبة الرضا/المتصدرين/الشارات
 * اليوم، فحالة كل بطاقة ظاهرة هي «لا بيانات بعد» — لا يُبنى أي رقم.
 */
import type { GamificationSettings } from '../settings/gamification';

export type MySpaceCardKey = 'satisfaction' | 'leaderboards' | 'badges';

export interface MySpaceCard {
  key: MySpaceCardKey;
  title: string;
  /** الحالة الوحيدة الممكنة اليوم: لا يوجد مصدر بيانات مربوط */
  state: 'no-data';
}

const CARD_DEFS: { key: MySpaceCardKey; title: string; flag: keyof GamificationSettings }[] = [
  { key: 'satisfaction', title: 'نسبة الرضا', flag: 'show_satisfaction' },
  { key: 'leaderboards', title: 'المتصدرون', flag: 'show_leaderboards' },
  { key: 'badges', title: 'الشارات', flag: 'show_badges' },
];

/** البطاقات الظاهرة: فقط ما فعّله المدير الأعلى، وكلها بحالة «لا بيانات بعد» */
export function buildMySpaceCards(settings: GamificationSettings): MySpaceCard[] {
  return CARD_DEFS.filter((d) => settings[d.flag] === true).map((d) => ({
    key: d.key,
    title: d.title,
    state: 'no-data' as const,
  }));
}

/** قسم «مهامي» في ملفي يظهر لمن يملك صلاحية عرض المهام */
export function canSeeMyTasks(permissions: readonly string[]): boolean {
  return permissions.includes('tasks.view');
}

/** إنشاء مهمة سريع داخل «مهامي» يتطلب صلاحية الإنشاء (والخادم يفرضها أصلاً) */
export function canCreateMyTask(permissions: readonly string[]): boolean {
  return permissions.includes('tasks.create');
}
