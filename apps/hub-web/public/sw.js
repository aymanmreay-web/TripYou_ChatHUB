/* eslint-disable */
/**
 * TripYou ChatHUB — Service Worker (PWA-1, PWA-SPEC).
 *
 * المهمة الوحيدة: ذاكرة هيكل التطبيق (app shell) المُصدَّرة بالإصدار.
 * قواعد ملزمة لا تُكسر:
 *  - أي طلب /api/* = شبكة فقط (Network Only) — لا يُخزَّن أبداً ولا
 *    يُستعان بذاكرة عند فشل الشبكة (بيانات المحادثات والعملاء لا تُخزَّن).
 *  - أي طلب غير GET يتجاوز العامل نهائياً.
 *  - صفحات HTML (التنقّلات) لا تُخزَّن أبداً — قد تحمل بيانات مستخدم؛
 *    عند انقطاع الشبكة يُعرض هيكل عدم اتصال عام بلا أي محتوى خاص.
 *  - التخزين: cache-first للأصول المُبصَّمة (JS/CSS تحت /_next/static)،
 *    وstale-while-revalidate للأصول العامة الثابتة (أيقونات/مانيفست)
 *    ضمن سقوف حجم/عدد واضحة.
 *  - التحديث لا يُفرض أبداً: العامل الجديد ينتظر، والتطبيق يعرض
 *    «يتوفر تحديث»؛ عند نقر «تحديث الآن» تصل رسالة SKIP_WAITING
 *    فيتفعّل، وتعيد الصفحة التحميل مرة واحدة عند تولّيه التحكم.
 *  - عند التفعيل تُحذف ذواكر الهيكل القديمة فقط.
 *
 * عند تغيير أصول الهيكل زِد SHELL_VERSION (اسم الذاكرة مُصدَّر به).
 */
const SHELL_VERSION = 'v1';
const SHELL_CACHE = `tripyou-shell-${SHELL_VERSION}`;
const STATIC_CACHE = `tripyou-static-${SHELL_VERSION}`;
const KNOWN_CACHES = [SHELL_CACHE, STATIC_CACHE];

/** سقوف الذاكرة التشغيلية للأصول المُبصَّمة */
const STATIC_MAX_ENTRIES = 140;

const OFFLINE_URL = '/offline.html';
const PRECACHE_URLS = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon-180.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // كل أصل على حدة: غياب أصل اختياري (أيقونة PNG تُولَّد وقت النشر)
      // لا يُفشل تثبيت العامل كله.
      await Promise.all(
        PRECACHE_URLS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res && res.ok) await cache.put(url, res);
          } catch (e) {
            /* أصل غير متاح في هذه البيئة — يُتخطّى بصمت */
          }
        })
      );
      // لا skipWaiting هنا: التحديث ينتظر قرار المستخدم (رسالة SKIP_WAITING).
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('tripyou-') && !KNOWN_CACHES.includes(key))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/** تقليم ذاكرة الأصول إلى السقف (الأقدم أولاً) */
async function trimStaticCache() {
  try {
    const cache = await caches.open(STATIC_CACHE);
    const keys = await cache.keys();
    if (keys.length > STATIC_MAX_ENTRIES) {
      for (const key of keys.slice(0, keys.length - STATIC_MAX_ENTRIES)) {
        await cache.delete(key);
      }
    }
  } catch (e) {
    /* التقليم تحسيني — فشله لا يكسر الطلب */
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // أي طلب غير GET: تجاوز كامل — لا اعتراض ولا تخزين.
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }

  // طلبات خارج النطاق: تجاوز.
  if (url.origin !== self.location.origin) return;

  // /api/*: شبكة فقط صراحةً — لا ذاكرة ولا بديل من الذاكرة أبداً.
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request));
    return;
  }

  // التنقّلات (صفحات HTML): شبكة أولاً، ولا تُخزَّن أبداً؛ عند الفشل
  // يُعرض هيكل عدم الاتصال العام.
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch (e) {
          const cache = await caches.open(SHELL_CACHE);
          const offline = await cache.match(OFFLINE_URL);
          if (offline) return offline;
          return new Response('غير متصل', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })()
    );
    return;
  }

  // الأصول المُبصَّمة (بصمة في المسار): cache-first + تخزين ضمن السقف.
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const hit = await cache.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res && res.ok) {
          await cache.put(request, res.clone());
          trimStaticCache();
        }
        return res;
      })()
    );
    return;
  }

  // أصول عامة ثابتة (أيقونات/مانيفست): stale-while-revalidate.
  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/manifest.json'
  ) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const hit = await cache.match(request);
        const network = fetch(request)
          .then(async (res) => {
            if (res && res.ok) await cache.put(request, res.clone());
            return res;
          })
          .catch(() => null);
        return hit || (await network) || fetch(request);
      })()
    );
    return;
  }

  // كل ما عدا ذلك: شبكة كما هي (لا تخزين).
});
