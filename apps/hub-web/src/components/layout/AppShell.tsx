'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '../../context/AppContext';
import { Sidebar } from '../navigation/Sidebar';
import { MobileTabBar } from '../mobile/MobileTabBar';
import { MobileShellProvider } from '../mobile/MobileShellContext';
import { PwaManager } from '../pwa/PwaManager';
import { Toaster } from '../common/Toaster';
import { OverlayProvider } from '../overlay/OverlayProvider';

import { InboxAppearanceLoader } from '../settings/InboxAppearanceLoader';

import { PresenceTracker } from '../attendance/PresenceTracker';

import { VoiceOfficeProvider } from '../voice/VoiceOfficeContext';
import { IncomingPageOverlay } from '../voice/IncomingPageOverlay';


/**
 * هيكل التطبيق — WP2: أُزيلت الترويسة العريضة نهائياً؛ الإشعارات وحالة
 * النظام وحارس المخاطر والحساب انتقلت كلها إلى الشريط الجانبي.
 * المحتوى يأخذ العرض الكامل بهامش يساوي عرض الشريط المطوي فقط
 * (--rail-w)، والشريط الممتد يطفو فوق المحتوى دون تغيير تخطيطه.
 * ATT-1: متتبّع الحضور يُركَّب هنا عند تسجيل الدخول فقط (جلسة دوام +
 * نبضات نشاط) — طبقة قياس صامتة لا تؤثر في التجربة عند أي فشل.
 * NAV-FIX: عند تثبيت الشريط (railPinned) يحجز التخطيط عرض الشريط
 * المتمدد كاملاً (--rail-w-open) فلا يغطي الشريط المحتوى أبداً؛
 * وبلا تثبيت يبقى هامش WP2 كما هو حرفياً.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const router = useRouter();
  const { authStatus, railPinned } = useApp();

  useEffect(() => {
    if (authStatus === 'anonymous') {
      router.replace('/login');
    } else if (authStatus === 'pending') {
      router.replace('/pending-approval');
    }
  }, [authStatus, router]);

  // WP2 — إيقاف الحركات المحيطة عند إخفاء التبويب (سقف الحركة §5-WP2):
  // سمة على <html> توقف دوران الحلقات عبر CSS بينما التبويب مخفي.
  useEffect(() => {
    const sync = () => {
      document.documentElement.dataset.tabHidden = document.hidden ? '1' : '0';
    };
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => document.removeEventListener('visibilitychange', sync);
  }, []);

  if (authStatus !== 'active') {
    return <div className="min-h-screen bg-[var(--bg-main)]" />;
  }

  return (
    <OverlayProvider>
    <VoiceOfficeProvider>
    <MobileShellProvider>
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-main)] flex flex-col font-sans transition-colors duration-200">
      <InboxAppearanceLoader />
      <Sidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className={`flex-1 flex flex-col transition-[margin] duration-300 ${railPinned ? 'lg:mr-rail-open' : 'lg:mr-rail'}`}>
        <main className="flex-1 p-2 sm:p-5 pb-20 lg:pb-6 overflow-x-hidden">{children}</main>
      </div>

      {/* PWA-1: شريط تبويبات الجوال (FOUNDATIONS) يحل محل MobileNav —
          يختفي داخل المحادثة وأثناء شريط الإجراءات الجماعي */}
      <MobileTabBar />
      <PwaManager />
      <Toaster />
      <PresenceTracker />
      {/* VO-1: تراكب النداء الصوتي الوارد فوق أي شاشة */}
      <IncomingPageOverlay />
    </div>
    </MobileShellProvider>
    </VoiceOfficeProvider>
    </OverlayProvider>
  );
}
