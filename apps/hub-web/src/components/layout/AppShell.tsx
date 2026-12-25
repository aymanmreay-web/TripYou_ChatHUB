'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useApp } from '../../context/AppContext';
import { Sidebar } from '../navigation/Sidebar';
import { SectionSidebar } from '../shell/SectionSidebar';
import { ShellProvider } from '../shell/ShellContext';
import { CommandPalette } from '../shell/CommandPalette';
import { sectionForPath } from '../../lib/navigation/shell';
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

  // الهيكلية 1.3 (الغوص): دخول أي قسم في المظلة (/admin/<قسم>) أو
  // الإعدادات الشخصية (/settings/<قسم>) يستبدل القائمة الرئيسية
  // نفسها بقائمة القسم (280px) على سطح المكتب — قائمة جانبية واحدة
  // دائماً، فيزول عيب fix6 (ثلاث قوائم متعايشة). على الجوال شاشة
  // القسم برأس عودة تحلّ محلّ الفهرس (MobileSectionHeader/المكونات
  // الجوالة المصممة)، وشريط التبويبات يبقى للتنقّل الرئيسي.
  const drillSection = sectionForPath(pathname);

  // مسار المحادثات يحمل حشوته بنفسه (12px سطح مكتب وملء الشاشة جوالاً
  // بقياسات المحاكاة)، فلا حشوة محتوى من الهيكل فوقه حتى لا تتضاعف.
  const isConversations = pathname === '/' || pathname === '/inbox'
    || Boolean(pathname?.startsWith('/inbox/'))
    || pathname === '/dev/preview/inbox';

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

  // معايرة مقياس الجوال على عرض تصميم المحاكاة (412px): بعض متصفحات
  // الجوال تفتح الصفحة بمنفذ عرض تخطيطي أوسع بكثير من الشاشة
  // (وضع سطح المكتب أو كثافة عرض منخفضة) فتظهر الواجهة بنصف حجمها.
  // عند لمس خشن وعرض بين 520 و1023 نعيد تحجيم الجذر حتى يصير عرض
  // التخطيط 412 كما إطار المحاكاة، فتطابق النسب لقطة التخيلية.
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const w = window.innerWidth;
      const coarse = window.matchMedia('(pointer: coarse)').matches;
      if (coarse && w >= 520 && w <= 1023) {
        root.style.setProperty('zoom', String(Math.min(2, w / 412)));
      } else {
        root.style.removeProperty('zoom');
      }
    };
    apply();
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    return () => {
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
      root.style.removeProperty('zoom');
    };
  }, []);

  if (authStatus !== 'active') {
    return <TripYouLoader />;
  }

  return (
    <OverlayProvider>
    <ShellProvider>
    <VoiceOfficeProvider>
    <MobileShellProvider>
    <div className="fixed inset-0 overflow-hidden bg-[var(--bg-main)] text-[var(--text-main)] flex flex-col font-sans transition-colors duration-200">
      <InboxAppearanceLoader />
      {drillSection ? (
        <SectionSidebar section={drillSection} />
      ) : (
        <Sidebar
          mobileOpen={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
        />
      )}

      <div className={`flex-1 min-h-0 flex flex-col transition-[margin] duration-300 ${drillSection ? 'lg:mr-[280px]' : railPinned ? 'lg:mr-rail-open' : 'lg:mr-rail'}`}>
        <main className={`flex-1 min-h-0 overflow-hidden flex flex-col ${isConversations ? 'p-0' : 'p-2 sm:p-3'}`}>{children}</main>
      </div>

      {/* PWA-1: شريط تبويبات الجوال (FOUNDATIONS) يحل محل MobileNav —
          يختفي داخل المحادثة وأثناء شريط الإجراءات الجماعي */}
      <MobileTabBar />
      {/* الهيكلية 1.3: لوحة الأوامر Ctrl+K/Cmd+K من أي مكان */}
      <CommandPalette />
      <PwaManager />
      <Toaster />
      <PresenceTracker />
      {/* VO-1: تراكب النداء الصوتي الوارد فوق أي شاشة */}
      <IncomingPageOverlay />
    </div>
    </MobileShellProvider>
    </VoiceOfficeProvider>
    </ShellProvider>
    </OverlayProvider>
  );
}
