/**
 * قرار الجهاز (المرحلة صفر): فئة الجهاز تحسم على الخادم في
 * middleware من Sec-CH-UA-Mobile ثم User-Agent، وتحفظ في كعكة
 * device_class ليقرأها العميل بلا أي قرار بعرض النافذة. تغيير حجم
 * النافذة لا يبدل الواجهة أبداً. اللوحي يوجه لشجرة اللابتوب حالياً
 * وله فئته المحجوزة في الكود. لا زر تبديل يدوي بقرار المالك.
 * علما ميزة مستقلان لكل شجرة للتراجع الفوري:
 * NEXT_PUBLIC_MOBILE_TREE وNEXT_PUBLIC_DESKTOP_TREE بقيمة legacy
 * يعيدان قرار عرض النافذة القديم لتلك الشجرة وحدها.
 */
export type DeviceClass = 'phone' | 'tablet' | 'desktop';
export const DEVICE_COOKIE = 'device_class';

export function classifyDevice(secChUaMobile: string | null, userAgent: string | null): DeviceClass {
  const ua = userAgent || '';
  const isTabletUa =
    /iPad/i.test(ua) ||
    (/Android/i.test(ua) && !/Mobile/i.test(ua)) ||
    /Tablet|PlayBook|Silk/i.test(ua);
  if (isTabletUa) return 'tablet';
  if (secChUaMobile === '?1') return 'phone';
  if (/iPhone|iPod|Android.*Mobile|Windows Phone|webOS|BlackBerry|Opera Mini/i.test(ua)) return 'phone';
  if (secChUaMobile === '?0') return 'desktop';
  return 'desktop';
}

/** شجرة العرض لفئة الجهاز: اللوحي إلى اللابتوب حالياً. */
export function treeForDevice(cls: DeviceClass): 'mobile' | 'desktop' {
  return cls === 'phone' ? 'mobile' : 'desktop';
}

/** قراءة فئة الجهاز في العميل من الكعكة التي وضعها الخادم. */
export function readDeviceClass(): DeviceClass | null {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(new RegExp(`(?:^|; )${DEVICE_COOKIE}=(phone|tablet|desktop)`));
  return (m?.[1] as DeviceClass) || null;
}

export function treeFlag(tree: 'mobile' | 'desktop'): 'separated' | 'legacy' {
  const v = tree === 'mobile' ? process.env.NEXT_PUBLIC_MOBILE_TREE : process.env.NEXT_PUBLIC_DESKTOP_TREE;
  return v === 'legacy' ? 'legacy' : 'separated';
}
