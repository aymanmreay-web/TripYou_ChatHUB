import type { Metadata, Viewport } from 'next';
import './fonts';
import './globals.css';
import { AppProvider } from '../context/AppContext';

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
  themeColor: '#07040E',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl" className="light theme-purple" suppressHydrationWarning>
      <head>
        {/* منع الوميض FOUC Prevention Script في قمة الـ Head — مع ترحيل مفاتيح الثيمات القديمة (violet/ocean) إلى أسماء globals.css الحقيقية (purple/blue) */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  // ChatHUB v2 (مهمة 7): ترحيل الافتراضيات بإصدار — مرة
                  // واحدة تُصفَّر مفاتيح المظهر القديمة فيسري الافتراضي
                  // المعتمد (فاتح + Purple) على الأجهزة العائدة أيضاً.
                  if (localStorage.getItem('tripyou_defaults_v') !== '2') {
                    localStorage.removeItem('tripyou_theme');
                    localStorage.removeItem('tripyou_mode');
                    localStorage.removeItem('tripyou_appearance');
                    localStorage.setItem('tripyou_defaults_v', '2');
                  }
                  var map = { 'theme-violet': 'theme-purple', 'theme-ocean': 'theme-blue' };
                  var keys = ['theme-google','theme-purple','theme-blue','theme-emerald','theme-sunset','theme-graphite','theme-glow'];
                  var saved = localStorage.getItem('tripyou_theme');
                  saved = saved ? (map[saved] || saved) : 'theme-purple';
                  if (keys.indexOf(saved) === -1) saved = 'theme-purple';
                  var savedMode = localStorage.getItem('tripyou_mode') || 'light';
                  var root = document.documentElement;
                  root.classList.remove.apply(root.classList, keys.concat(['theme-violet','theme-ocean','dark','light']));
                  root.classList.add(saved, savedMode);
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="bg-[var(--bg-main)] text-[var(--text-main)] min-h-screen antialiased selection:bg-purple-600 selection:text-white transition-colors duration-200">
        <div className="aurora" aria-hidden="true"><i /><i /><i /><i /></div>
        <AppProvider>
          {children}
        </AppProvider>
      </body>
    </html>
  );
}
