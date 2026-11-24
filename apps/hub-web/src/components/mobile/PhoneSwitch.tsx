'use client';

/**
 * مبدّل الهاتف العام (PWA): يعرض مكوّن الجوال عند عروض الهاتف
 * (< lg) ومكوّن سطح المكتب كما هو عند العروض الأكبر. قبل الحسم
 * (null) يعرض خلفية الثيم — نفس معالجة AppShell أثناء المصادقة.
 */
import React from 'react';
import { usePhoneWidth } from '../../lib/pwa/usePhoneWidth';

export function PhoneSwitch({ mobile, desktop }: { mobile: React.ReactNode; desktop: React.ReactNode }) {
  const isPhone = usePhoneWidth();
  if (isPhone === null) {
    return <div className="min-h-[50dvh] bg-[var(--bg-main)]" aria-hidden="true" />;
  }
  return <>{isPhone ? mobile : desktop}</>;
}
