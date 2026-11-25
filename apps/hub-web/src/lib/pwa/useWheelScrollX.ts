'use client';

/**
 * تمرير أفقي بعجلة الفأرة لصفوف الرقائق (WP12 — بند السجل ب-8).
 *
 * الصفوف الأفقية (تبويبات المرشحات في القائمة، صفوف الجوال، شريط
 * الإجراءات الجماعية) قابلة للتمرير باللمس/اللوحة اللمسية، لكن عجلة
 * الفأرة العمودية لا تحرّكها ومؤشر التمرير مخفي (scrollbar-none)،
 * فبقيت التبويبات الأخيرة «مقطوعة» عملياً لمستخدم الفأرة على سطح
 * المكتب والتابلت. هذا الخطاف يترجم deltaY إلى تمرير أفقي باتجاه
 * القراءة (يراعي نموذجي scrollLeft في RTL بين المحركات)، ولا يمنع
 * سلوك الصفحة الافتراضي إلا حين يتحرك الصف فعلياً — عند بلوغ نهايته
 * تعود العجلة لتمرير الصفحة عمودياً كما هي.
 */
import { useEffect, useRef } from 'react';

export function useWheelScrollX<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (el.scrollWidth <= el.clientWidth + 1) return;
      const unit = e.deltaMode === 1 ? 16 : 1; // Firefox: deltaY بوحدة الأسطر
      const delta = e.deltaY * unit;
      const rtl = getComputedStyle(el).direction === 'rtl';
      const before = el.scrollLeft;
      el.scrollLeft = rtl ? before - delta : before + delta;
      if (el.scrollLeft === before) {
        // نموذج scrollLeft المعاكس (Firefox في RTL): الاتجاه الآخر
        el.scrollLeft = rtl ? before + delta : before - delta;
      }
      if (el.scrollLeft !== before) e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  return ref;
}
