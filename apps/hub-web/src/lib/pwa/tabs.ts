/**
 * تعريف تبويبات هيكل الجوال (FOUNDATIONS §3) ومنطق شاراتها — نقي وقابل
 * للاختبار. التبويبات الخمسة ثابتة؛ «المزيد» ورقة سفلية لا وجهة.
 */

export type MobileTabKey = 'chats' | 'tasks' | 'contacts' | 'notifications' | 'more';

export interface MobileTabDef {
  key: MobileTabKey;
  /** وجهة التبويب — «المزيد» بلا وجهة (ورقة) */
  href: string | null;
  /** مفتاح الوحدة في كتالوج الوحدات إن وُجدت بوابة صلاحية */
  moduleKey: string | null;
}

// أربعة بنود كما لقطة التخيلية حرفياً: محادثات، جهات اتصال، مهام،
// المزيد — والإشعارات داخل ورقة المزيد لا بنداً خامساً في الشريط.
export const MOBILE_TABS: MobileTabDef[] = [
  { key: 'chats', href: '/inbox', moduleKey: null },
  { key: 'contacts', href: '/module/contacts', moduleKey: 'contacts' },
  { key: 'tasks', href: '/module/tasks', moduleKey: 'tasks' },
  { key: 'more', href: null, moduleKey: null },
];

/** التبويب النشط من المسار الحالي — المحادثات تشمل الجذر وصندوق الوارد */
export function activeTabForPath(pathname: string): MobileTabKey | null {
  if (pathname === '/' || pathname === '/inbox' || pathname.startsWith('/inbox')) {
    return 'chats';
  }
  if (pathname.startsWith('/module/tasks')) return 'tasks';
  if (pathname.startsWith('/module/contacts')) return 'contacts';
  if (pathname.startsWith('/module/notifications')) return 'more';
  return null;
}

/**
 * نص شارة عدّاد التبويب: لا شارة عند الصفر، وسقف 99+.
 * (شارة المحادثات عدد صغير بلون التمييز — لا دائرة خضراء أبداً.)
 */
export function formatTabBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? '99+' : String(count);
}

/** ارتفاع الورقة السفلية: قصيرة ~55%، طويلة (تفاصيل/بطاقة) ~92% */
export function sheetHeightClass(variant: 'short' | 'tall'): string {
  // عقد الشريط السفلي: الورقة تُرسى فوق الشريط (bottom: var(--bottom-inset)
  // في MobileSheet) وارتفاعها محدود بما فوقه دائماً. القصيرة بحجم محتواها
  // (لا أطول من اللازم — كانت 55dvh ثابتة فتحجب الخيط)، والطويلة 92dvh
  // بسقف ما فوق الشريط.
  return variant === 'tall'
    ? 'h-[92dvh] max-h-[calc(100dvh-var(--bottom-inset)-8px)]'
    : 'max-h-[min(55dvh,calc(100dvh-var(--bottom-inset)-8px))]';
}
