'use client';

/**
 * نقطة قرار الشجرة الوحيدة للأقسام (المرحلة صفر): فئة الجهاز التي
 * حسمها الخادم في كعكة device_class، لا عرض النافذة. اللوحي إلى
 * شجرة اللابتوب حالياً. علما الشجرتين المستقلان يعيدان قرار العرض
 * القديم تراجعاً فورياً عند الحاجة فقط.
 */
import React, { useEffect, useState } from 'react';
import { readDeviceClass, treeFlag, treeForDevice } from '../../lib/device/deviceClass';

export function useDeviceTree(): 'mobile' | 'desktop' | null {
  const [tree, setTree] = useState<'mobile' | 'desktop' | null>(null);
  useEffect(() => {
    const cls = readDeviceClass();
    if (cls) {
      const t = treeForDevice(cls);
      if (treeFlag(t) === 'legacy') {
        setTree(window.matchMedia('(max-width: 1023.5px)').matches ? 'mobile' : 'desktop');
      } else {
        setTree(t);
      }
    } else {
      // لا كعكة بعد (أول تحميل قبل middleware أو مسار خارج المطابق):
      // حسم احتياطي من وكيل المستخدم نفسه لا من عرض النافذة.
      const ua = navigator.userAgent || '';
      const phone = /iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua) && !/iPad/i.test(ua);
      setTree(phone ? 'mobile' : 'desktop');
    }
  }, []);
  return tree;
}

export function PhoneSwitch({ mobile, desktop }: { mobile: React.ReactNode; desktop: React.ReactNode }) {
  const tree = useDeviceTree();
  if (tree === null) {
    return <div className="min-h-[50dvh] bg-[var(--bg-main)]" aria-hidden="true" />;
  }
  return <>{tree === 'mobile' ? mobile : desktop}</>;
}
