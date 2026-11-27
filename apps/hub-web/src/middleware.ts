import { NextResponse, type NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // 1. حجب أدوات التطوير ومعاينة التصاميم في الإنتاج
  if (process.env.NODE_ENV === 'production') {
    if (pathname.startsWith('/dev') || pathname.startsWith('/design-kit')) {
      return new NextResponse('Not Found', { status: 404 });
    }
  }

  // 2. فحص الجلسة للمسارات المحمية
  const protectedPrefixes = [
    '/inbox',
    '/module',
    '/settings',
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
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/dev/:path*',
    '/design-kit/:path*',
    '/inbox/:path*',
    '/module/:path*',
    '/settings/:path*',
    '/admin_dashboard/:path*',
    '/admin_appearance/:path*',
    '/profile/:path*',
  ],
};
