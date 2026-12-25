import type { Metadata, Viewport } from 'next';
import './fonts';
import './globals.css';
// الحزمة الثانية: متغيرات التصميم الدلالية (--ds-*) فوق globals.css.
import '../design-system/themes/index.css';
import { AppProvider } from '../context/AppContext';
import { DEFAULT_THEME_COLOR } from '../design-system/themes/themePresets';

export const metadata: Metadata = {
  title: 'TripYou ChatHUB | مركز إدارة المحادثات',
  description: 'TripYou ChatHUB — منصة إدارة محادثات واتساب الموحدة لشركة سياحة وسفر | © م. أيمن مريعي',
  // PWA-1 (PWA-SPEC): المانيفست الموحّد — الأيقونات PNG تُولَّد من شعار
  // الشركة الحقيقي بسكربت scripts/generate-pwa-icons.mjs وقت بناء النشر،
  // وأيقونة SVG محفوظة في المستودع متاحة دائماً.
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/favicon.svg',
    apple: '/icons/apple-touch-icon-180.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'TripYou',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
};

export const viewport: Viewport = {
  // PWA-SPEC: لون الثيم من --bg-main للثيم البنفسجي الداكن الافتراضي
  themeColor: DEFAULT_THEME_COLOR,
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl" className="light theme-purple" suppressHydrationWarning>
      <head>
        {/* الحزمة الثانية: لا سكربت إقلاع يقرأ مظهراً من localStorage —
            قاعدة البيانات مصدر الحقيقة، والافتراضي المعتمد (فاتح +
            بنفسجي) يُرسم أولاً ثم يطبّق خطاف useAppearance تفضيل
            المستخدم فور جلبه بعد تسجيل الدخول. */}
      </head>
      <body className="bg-[var(--bg-main)] text-[var(--text-main)] min-h-screen antialiased selection:bg-[var(--ds-accent)] selection:text-[var(--ds-on-accent)] transition-colors duration-200">
        <div className="aurora" aria-hidden="true"><i /><i /><i /><i /></div>
        <AppProvider>
          {children}
        </AppProvider>
      </body>
    </html>
  );
}
