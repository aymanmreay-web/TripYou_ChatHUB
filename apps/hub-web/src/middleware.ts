import { NextResponse, type NextRequest } from 'next/server';
import { resolveLegacyRedirect } from './lib/navigation/legacyRedirects';
import { classifyDevice, DEVICE_COOKIE } from './lib/device/deviceClass';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // 0. تحويلات الهيكلية الدائمة 308 (المرحلة 1.4): كل مسار قديم
  //    (/settings?section=… و/module/<وحدة إدارية> و/admin_dashboard
  //    و/admin_appearance) إلى بيته الجديد مع حفظ معاملاته، قبل فحص
  //    الجلسة حتى يصل الرابط المحفوظ إلى بيته ثم تحرسه بوابته.
  //    في middleware لا next.config لأن الوجهة معتمدة على قيمة
  //    ?section= وعلى دمج المعاملات (انظر legacyRedirects.ts).
  //    /settings العاري لا يُحوَّل: بيت الموظف الشخصي، وبيت المظلة
  //    حسب الدور يحسمه العميل (الدور غير معروف هنا).
  const legacyTarget = resolveLegacyRedirect(pathname, req.nextUrl.searchParams);
  if (legacyTarget) {
    return stampDevice(req, NextResponse.redirect(new URL(legacyTarget, req.url), 308));
  }

  // 1. حجب أدوات التطوير ومعاينة التصاميم في الإنتاج
  if (process.env.NODE_ENV === 'production') {
    if (pathname.startsWith('/dev') || pathname.startsWith('/design-kit')) {
      return new NextResponse('Not Found', { status: 404 });
    }
  }

  // 2. فحص الجلسة للمسارات المحمية (/admin أُضيف في 1.4: بيوت
  //    التحويلات الجديدة تُحرس خادمياً كما كانت مصادرها القديمة،
  //    لا ببوابة العميل وحدها)
  const protectedPrefixes = [
    '/inbox',
    '/module',
    '/settings',
    '/admin',
    '/admin_dashboard',
    '/admin_appearance',
    '/profile',
  ];
  const isProtected = protectedPrefixes.some((prefix) => pathname.startsWith(prefix));

  if (isProtected) {
    const hasAuthCookie =
      req.cookies.has('sb-access-token') ||
      Array.from(req.cookies.getAll()).some((c) => c.name.startsWith('sb-') && c.name.endsWith('-auth-token'));
    const hasAuthHeader = Boolean(req.headers.get('authorization'));

    if (!hasAuthCookie && !hasAuthHeader) {
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('redirect', pathname);
      return stampDevice(req, NextResponse.redirect(loginUrl));
    }
  }

  const res = NextResponse.next();
  return stampDevice(req, res);
}

/**
 * ختم فئة الجهاز على كل رد: كعكة يقرأها العميل وترويسة للخادم،
 * وVary حتى لا يقدم رد جوال مخزن للابتوب أو العكس. الرابط الظاهر
 * واحد ولا إعادة توجيه بحسب الجهاز.
 */
function stampDevice(req: NextRequest, res: NextResponse): NextResponse {
  const cls = classifyDevice(req.headers.get('sec-ch-ua-mobile'), req.headers.get('user-agent'));
  res.cookies.set(DEVICE_COOKIE, cls, { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 30 });
  res.headers.set('x-device-class', cls);
  res.headers.append('Vary', 'Sec-CH-UA-Mobile, User-Agent');
  return res;
}

export const config = {
  matcher: [
    '/',
    '/login/:path*',
    '/dev/:path*',
    '/design-kit/:path*',
    '/inbox/:path*',
    '/inbox-v2/:path*',
    '/module/:path*',
    '/settings/:path*',
    '/admin/:path*',
    '/admin_dashboard/:path*',
    '/admin_appearance/:path*',
    '/profile/:path*',
  ],
};
