'use client';

/**
 * الهيكلية 1.3: /settings لم يعد مركز إعدادات المنصة — صار بيت
 * «الإعدادات» الشخصية للموظف (منظوره في المظلة)، وأقسام الإدارة
 * بيوتها /admin/*. الروابط العميقة القديمة /settings?section=X
 * تُنقل فوراً إلى بيت القسم الجديد حتى لا ينكسر أي رابط محفوظ.
 * التحويل الأساسي دائم 308 في middleware (المرحلة 1.4)؛ هذا
 * النقل العميل احتياط فقط إن وصل الرابط هنا بأي طريق، ومن نفس
 * خريطة legacyRedirects حتى لا تنحرف نسختان. لا SettingsNav بعد اليوم.
 */
import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../components/layout/AppShell';
import { UmbrellaHome } from '../../components/shell/UmbrellaHome';
import { resolveLegacyRedirect } from '../../lib/navigation/legacyRedirects';

export default function EmployeeSettingsHomePage() {
  const router = useRouter();

  useEffect(() => {
    try {
      const home = resolveLegacyRedirect(
        '/settings',
        new URLSearchParams(window.location.search),
      );
      if (home) router.replace(home);
    } catch { /* يبقى بيت الإعدادات الشخصية */ }
  }, [router]);

  return (
    <AppShell>
      <UmbrellaHome />
    </AppShell>
  );
}
