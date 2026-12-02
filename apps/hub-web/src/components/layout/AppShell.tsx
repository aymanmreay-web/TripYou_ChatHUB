'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useApp } from '../../context/AppContext';
import { Sidebar } from '../navigation/Sidebar';
import { InboxMgmtSidebar } from '../navigation/InboxMgmtSidebar';
import { useUrlParam } from '../../lib/navigation/urlParams';
import { MobileTabBar } from '../mobile/MobileTabBar';
import { MobileShellProvider } from '../mobile/MobileShellContext';
import { PwaManager } from '../pwa/PwaManager';
import { Toaster } from '../common/Toaster';
import { OverlayProvider } from '../overlay/OverlayProvider';
import { InboxAppearanceLoader } from '../settings/InboxAppearanceLoader';
import { PresenceTracker } from '../attendance/PresenceTracker';
import { VoiceOfficeProvider } from '../voice/VoiceOfficeContext';
import { IncomingPageOverlay } from '../voice/IncomingPageOverlay';

/** شاشة تحميل TripYou — تظهر أثناء التحقق من الجلسة قبل دخول التطبيق */
function TripYouLoader() {
  return (
    <div
      dir="rtl"
      className="min-h-screen bg-[var(--bg-main)] flex flex-col items-center justify-center gap-6 select-none"
    >
      {/* الشعار المتحرك — مضمون SVG في public/icons */}
      <picture>
        <source
          srcSet="/icons/tripyou_master_loader_dark.svg"
          media="(prefers-color-scheme: dark)"
        />
        <img
          src="/icons/tripyou_master_loader.svg"
          alt="TripYou ChatHUB"
          width={120}
          height={120}
          className="animate-pulse drop-shadow-lg"
        />
      </picture>
      <p className="text-[var(--text-muted)] text-sm font-medium tracking-widest animate-pulse">
        جاري التحميل…
      </p>
    </div>
  );
}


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
  const pathname = usePathname();
  const { authStatus, railPinned } = useApp();

  // INBOX-MGMT المرحلة 2: تحوّل الشريط الجانبي على سطح المكتب — على
  // /settings مع ?section=inboxes يحلّ شريط «إدارة الصناديق» (280px)
  // محلّ شريط الأيقونات ويحجز المحتوى عرضه. القسم يُقرأ من العنوان عبر
  // urlParams لأنه يُبدَّل بـ replaceState داخل صفحة الإعدادات نفسها.
  // الجوال لا يتحول أبداً: InboxMgmtSidebar مخفي دون lg وشريط الأيقونات
  // يبقى درجاً كما هو (سطح الجوال يُبنى في المرحلة 4 عبر MobileSettings).
  const settingsSection = useUrlParam('section');
  const inboxMgmtTakeover = pathname === '/settings' && settingsSection === 'inboxes';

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
    return <TripYouLoader />;
  }

  return (
    <OverlayProvider>
    <VoiceOfficeProvider>
    <MobileShellProvider>
    <div className="h-dvh max-h-dvh overflow-hidden bg-[var(--bg-main)] text-[var(--text-main)] flex flex-col font-sans transition-colors duration-200">
      <InboxAppearanceLoader />
      <Sidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        desktopHidden={inboxMgmtTakeover}
      />
      {inboxMgmtTakeover && <InboxMgmtSidebar />}

      <div className={`flex-1 min-h-0 flex flex-col transition-[margin] duration-300 ${inboxMgmtTakeover ? 'lg:mr-[280px]' : railPinned ? 'lg:mr-rail-open' : 'lg:mr-rail'}`}>
        <main className="flex-1 min-h-0 p-2 sm:p-3 overflow-hidden flex flex-col">{children}</main>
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
