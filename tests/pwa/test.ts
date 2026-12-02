/**
 * اختبارات PWA-1 — أساس التطبيق القابل للتثبيت + هيكل الجوال.
 *
 * (1) عقد البيان (manifest) بقيم PWA-SPEC حرفياً؛ (2) عقد عامل الخدمة
 * من مصدره: ‏/api شبكة فقط، غير-GET يتجاوز، لا تخزين للتنقلات، حذف
 * مقصور على بادئة tripyou-، ورسالة SKIP_WAITING؛ (3) منطق التثبيت
 * والتبويبات النقي؛ (4) عقود مصدرية على الهيكل (AppShell يركّب شريط
 * التبويبات ومدير PWA، InboxRoot يبدّل عند عرض الهاتف فقط، القائمة لا
 * تعرض عدد أعضاء ولا شارة خضراء).
 * التشغيل من جذر المستودع: node tests/pwa/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  detectInstallPlatform,
  isStandaloneDisplay,
  resolveInstallUiState,
} from '../../apps/hub-web/src/lib/pwa/install';
import {
  MOBILE_TABS,
  activeTabForPath,
  formatTabBadge,
  sheetHeightClass,
} from '../../apps/hub-web/src/lib/pwa/tabs';

const ROOT = process.cwd();
const read = (rel: string): string => {
  const p = path.join(ROOT, rel);
  assert.ok(fs.existsSync(p), `missing file: ${rel} (run from repo root)`);
  return fs.readFileSync(p, 'utf8');
};

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

/* ─── 1) عقد البيان ─── */
const manifest = JSON.parse(read('apps/hub-web/public/manifest.webmanifest'));

check('البيان: الاسم والاختصار واللغة والاتجاه من PWA-SPEC', () => {
  assert.equal(manifest.name, 'تريب يو — مركز المحادثات');
  assert.equal(manifest.short_name, 'تريب يو');
  assert.equal(manifest.lang, 'ar');
  assert.equal(manifest.dir, 'rtl');
});

check('البيان: البداية والنطاق والعرض والاتجاه', () => {
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/?source=pwa');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.orientation, 'portrait-primary');
});

check('البيان: الألوان من رمز الثيم الافتراضي الحقيقي #07040E', () => {
  assert.equal(manifest.background_color, '#07040E');
  assert.equal(manifest.theme_color, '#07040E');
});

check('البيان: الأيقونات 192/512 + قناع 512 داخل /icons/', () => {
  const byKey = new Map<string, any>();
  for (const icon of manifest.icons) byKey.set(`${icon.sizes}|${icon.purpose}`, icon);
  assert.ok(byKey.get('192x192|any'), 'icon-192 any');
  assert.ok(byKey.get('512x512|any'), 'icon-512 any');
  assert.ok(byKey.get('512x512|maskable'), 'icon maskable');
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('/icons/'), `icon src under /icons/: ${icon.src}`);
    if (icon.src.endsWith('.png')) assert.equal(icon.type, 'image/png');
  }
  const svg = manifest.icons.find((i: any) => i.src.endsWith('.svg'));
  assert.ok(svg, 'بديل متجهي SVG موجود');
  assert.equal(svg.type, 'image/svg+xml');
});

check('البيان: المسار القديم manifest.json لم يعد يحمل قيماً بالية', () => {
  const legacy = JSON.parse(read('apps/hub-web/public/manifest.json'));
  assert.equal(legacy.name, manifest.name);
  assert.equal(legacy.theme_color, '#07040E');
});

check('التخطيط: metadata تشير إلى البيان الجديد ولون الثيم الصحيح', () => {
  const layout = read('apps/hub-web/src/app/layout.tsx');
  assert.ok(layout.includes("manifest: '/manifest.webmanifest'"));
  assert.ok(layout.includes("themeColor: '#07040E'"));
  assert.ok(layout.includes('apple-touch-icon-180.png'));
  assert.ok(layout.includes('mobile-web-app-capable'));
  assert.ok(!layout.includes("'/icon-192.png'"), 'لا إشارة للأيقونة الوهمية القديمة في الجذر');
  assert.ok(layout.includes("'/icons/icon-192.png'"), 'الأيقونة الحقيقية تحت /icons/');
});

/* ─── 2) عقد عامل الخدمة (من المصدر) ─── */
const sw = read('apps/hub-web/public/sw.js');

check('عامل الخدمة: /api شبكة فقط صراحةً قبل أي منطق تخزين', () => {
  const apiIdx = sw.indexOf("url.pathname.startsWith('/api/')");
  assert.ok(apiIdx > 0, 'فرع /api موجود');
  const staticIdx = sw.indexOf("url.pathname.startsWith('/_next/static/')");
  assert.ok(apiIdx < staticIdx, 'فرع /api يسبق تخزين الثوابت');
  assert.ok(sw.slice(apiIdx, apiIdx + 400).includes('event.respondWith(fetch(request))'));
});

check('عامل الخدمة: الطلبات غير GET تتجاوز التخزين كلياً', () => {
  assert.ok(sw.includes("request.method !== 'GET'"));
});

check('عامل الخدمة: التنقلات شبكة أولاً ولا تُخزَّن أبداً', () => {
  const navIdx = sw.indexOf("request.mode === 'navigate'");
  assert.ok(navIdx > 0);
  const navBlock = sw.slice(navIdx, navIdx + 560);
  assert.ok(navBlock.includes("fetch(request)"));
  assert.ok(!navBlock.includes('cache.put'), 'لا كتابة تخزين في فرع التنقل');
  assert.ok(navBlock.includes('OFFLINE_URL'), 'بديل عدم الاتصال العام');
});

check('عامل الخدمة: التحديث بانتظار إذن الواجهة (SKIP_WAITING) ولا تفعيل قسري', () => {
  assert.ok(sw.includes("event.data.type === 'SKIP_WAITING'"));
  assert.ok(sw.includes('self.skipWaiting()'));
  const installBlock = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('activate'"));
  assert.ok(!installBlock.includes('self.skipWaiting()'), 'التثبيت لا يفعّل قسراً');
});

check('عامل الخدمة: الحذف عند التفعيل مقصور على مخازن tripyou- القديمة', () => {
  assert.ok(sw.includes("key.startsWith('tripyou-')"));
  assert.ok(sw.includes('tripyou-shell-'));
});

check('قشرة عدم الاتصال: عامة بلا أي محتوى خاص', () => {
  const offline = read('apps/hub-web/public/offline.html');
  assert.ok(offline.includes('لا يوجد اتصال بالإنترنت'));
  assert.ok(offline.includes('/icons/icon-192.png'));
  assert.ok(!offline.includes('محادثات العملاء'));
});

/* ─── 3) منطق التثبيت والتبويبات ─── */
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID_CHROME_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

check('التثبيت: كشف المنصة من وكيل المستخدم', () => {
  assert.equal(detectInstallPlatform(IPHONE_UA), 'ios');
  assert.equal(detectInstallPlatform(ANDROID_CHROME_UA), 'android-chrome');
  assert.equal(detectInstallPlatform(DESKTOP_UA), 'desktop');
});

check('التثبيت: كشف وضع التثبيت المستقل', () => {
  assert.equal(isStandaloneDisplay(true, undefined), true);
  assert.equal(isStandaloneDisplay(false, true), true);
  assert.equal(isStandaloneDisplay(false, false), false);
  assert.equal(isStandaloneDisplay(undefined, undefined), false);
});

check('التثبيت: مصفوفة حالة واجهة التثبيت', () => {
  assert.equal(resolveInstallUiState({ standalone: true, hasDeferredPrompt: false, platform: 'android-chrome' }), 'installed');
  assert.equal(resolveInstallUiState({ standalone: false, hasDeferredPrompt: true, platform: 'android-chrome' }), 'prompt');
  assert.equal(resolveInstallUiState({ standalone: false, hasDeferredPrompt: false, platform: 'ios' }), 'ios-instructions');
  assert.equal(resolveInstallUiState({ standalone: false, hasDeferredPrompt: false, platform: 'android-chrome' }), 'chrome-instructions');
  assert.equal(resolveInstallUiState({ standalone: false, hasDeferredPrompt: false, platform: 'other' }), 'chrome-instructions');
  assert.equal(resolveInstallUiState({ standalone: false, hasDeferredPrompt: false, platform: 'desktop' }), 'hidden');
});

check('التبويبات: خمس وجهات بالترتيب التعاقدي و«المزيد» بلا مسار', () => {
  assert.deepEqual(MOBILE_TABS.map((t) => t.key), ['chats', 'tasks', 'contacts', 'notifications', 'more']);
  assert.equal(MOBILE_TABS[4].href, null);
  assert.equal(MOBILE_TABS[0].href, '/inbox');
});

check('التبويبات: التبويب النشط من المسار', () => {
  assert.equal(activeTabForPath('/'), 'chats');
  assert.equal(activeTabForPath('/inbox'), 'chats');
  assert.equal(activeTabForPath('/module/tasks'), 'tasks');
  assert.equal(activeTabForPath('/module/contacts'), 'contacts');
  assert.equal(activeTabForPath('/module/notifications'), 'notifications');
  assert.equal(activeTabForPath('/module/campaigns'), null);
  assert.equal(activeTabForPath('/settings'), null);
});

check('التبويبات: شارة العدد (لا شارة عند الصفر، سقف 99+)', () => {
  assert.equal(formatTabBadge(0), null);
  assert.equal(formatTabBadge(-3), null);
  assert.equal(formatTabBadge(7), '7');
  assert.equal(formatTabBadge(240), '99+');
});

check('الأوراق: ارتفاعا الورقة من FOUNDATIONS (55% / 92%)', () => {
  assert.equal(sheetHeightClass('short'), 'h-[55dvh]');
  assert.equal(sheetHeightClass('tall'), 'h-[92dvh]');
});

/* ─── 4) عقود الهيكل المصدرية ─── */
check('الهيكل: AppShell يركّب شريط التبويبات ومدير PWA ومزوّد هيكل الجوال', () => {
  const shell = read('apps/hub-web/src/components/layout/AppShell.tsx');
  assert.ok(shell.includes('<MobileTabBar />'));
  assert.ok(shell.includes('<PwaManager />'));
  assert.ok(shell.includes('<MobileShellProvider>'));
  assert.ok(!shell.includes('<MobileNav'), 'MobileNav القديم لم يعد مركّباً');
});

check('الهيكل: الشريط يختفي داخل المحادثة وأثناء الشريط الجماعي', () => {
  const bar = read('apps/hub-web/src/components/mobile/MobileTabBar.tsx');
  assert.ok(bar.includes('shell.inConversation'));
  assert.ok(bar.includes('shell.bulkBarActive'));
  assert.ok(bar.includes('formatTabBadge'));
});

check('الهيكل: InboxRoot يبدّل بالعرض فقط ويبقي سطح المكتب كما هو', () => {
  const root = read('apps/hub-web/src/components/inbox/InboxRoot.tsx');
  assert.ok(root.includes('matchMedia'));
  assert.ok(root.includes('<MobileInbox />'));
  assert.ok(root.includes('<NativeChatInbox />'));
  const inboxPage = read('apps/hub-web/src/app/inbox/page.tsx');
  const homePage = read('apps/hub-web/src/app/page.tsx');
  assert.ok(inboxPage.includes('<InboxRoot />'));
  assert.ok(homePage.includes('<InboxRoot />'));
});

check('القائمة: حلقة قوقل لغير المقروء 1:1 ولا عدد أعضاء في الصفوف', () => {
  const list = read('apps/hub-web/src/components/mobile/MobileConversationList.tsx');
  assert.ok(list.includes('avatar-ring'), 'حلقة قوقل الدوّارة موجودة');
  assert.ok(!list.includes('participant_count'), 'لا عدد أعضاء في صفوف القائمة');
  assert.ok(!list.includes('bg-emerald'), 'لا شارة خضراء');
});

check('المحادثة: منتقي الخط داخل المؤلّف فقط ولا شريط خطوط فوقها', () => {
  const conv = read('apps/hub-web/src/components/mobile/MobileConversation.tsx');
  assert.ok(conv.includes('effectiveSendInstance'));
  assert.ok(conv.includes('MobileConversationDetails'));
  assert.ok(conv.includes('ContactCard'));
});

check('البيانات: خط الجوال يستخدم نفس مسارات سطح المكتب', () => {
  const hook = read('apps/hub-web/src/components/mobile/useMobileInboxData.ts');
  for (const route of [
    '/api/evolution/instances',
    '/api/inbox/drafts',
    '/api/conversations/pins',
    '/api/permission-requests',
    'fetchConversationsBatch',
  ]) {
    assert.ok(hook.includes(route), `المسار موجود في خط البيانات: ${route}`);
  }
  const inbox = read('apps/hub-web/src/components/mobile/MobileInbox.tsx');
  assert.ok(inbox.includes('/api/conversations/start'));
  assert.ok(inbox.includes('<BulkActionBar'));
  assert.ok(inbox.includes('<NewChatDialog'));
});

check('الأيقونات: مولّد الأيقونات موثّق ويرسم من الشعار الحقيقي', () => {
  const gen = read('apps/hub-web/scripts/generate-pwa-icons.mjs');
  assert.ok(gen.includes('PWA_LOGO_URL'));
  assert.ok(gen.includes('icon-maskable-512.png'));
  assert.ok(gen.includes('apple-touch-icon-180.png'));
  const svg = read('apps/hub-web/public/icons/icon.svg');
  assert.ok(svg.includes('#4285F4') && svg.includes('#34A853'), 'حلقة قوقل في البديل المتجهي');
});

/* ─── PWA-2: نوافذ العمليات اليومية ─── */

check('المرحلة ٢: الصفحات تُبدّل عند عرض الهاتف فقط والمكتبي كما هو', () => {
  for (const [page, mobile] of [
    ['app/module/notifications/page.tsx', 'MobileNotifications'],
    ['app/module/tasks/page.tsx', 'MobileTasks'],
    ['app/module/contacts/page.tsx', 'MobileContacts'],
    ['app/module/favorites/page.tsx', 'MobileFavorites'],
    ['app/module/canned/page.tsx', 'MobileCanned'],
    ['app/profile/page.tsx', 'MobileProfile'],
  ] as const) {
    const src = read(`apps/hub-web/src/${page}`);
    assert.ok(src.includes('PhoneSwitch'), `${page}: PhoneSwitch`);
    assert.ok(src.includes(mobile), `${page}: ${mobile}`);
    assert.ok(src.includes('(max-width: 1023.5px)') === false, 'العتبة في usePhoneWidth فقط');
  }
  const hook = read('apps/hub-web/src/lib/pwa/usePhoneWidth.ts');
  assert.ok(hook.includes('(max-width: 1023.5px)'));
});

check('الإشعارات: عدّاد غير المقروء من حقل API وقرارات من الطلبات الحقيقية', () => {
  const src = read('apps/hub-web/src/components/mobile/MobileNotifications.tsx');
  assert.ok(src.includes('data.unread'), 'غير المقروء من استجابة الخادم لا من الصفوف');
  assert.ok(src.includes('fetchPendingRequests'));
  assert.ok(src.includes('decidePermissionRequest'));
  assert.ok(src.includes('isRequestExpired'), 'انتهاء ٢٤ ساعة معروض بلا أزرار');
  assert.ok(src.includes('/api/notifications?staff_id='));
  assert.ok(!src.includes('emerald') && !src.includes('rose'), 'ألوان القرار من متغيرات الثيم');
});

check('المهام والجهات والمفضلة والردود: نفس مسارات سطح المكتب', () => {
  const tasks = read('apps/hub-web/src/components/mobile/MobileTasks.tsx');
  assert.ok(tasks.includes('tasksApi') && tasks.includes('TaskList') && tasks.includes('EntityTagEditor'));
  const contacts = read('apps/hub-web/src/components/mobile/MobileContacts.tsx');
  for (const route of ['/api/contacts?${params.toString()}', '/api/contacts/stats', '/api/contacts/bulk-tag', 'ImportModal', 'MergePreviewModal']) {
    assert.ok(contacts.includes(route), `جهات: ${route}`);
  }
  const favorites = read('apps/hub-web/src/components/mobile/MobileFavorites.tsx');
  assert.ok(favorites.includes('/api/favorites'));
  assert.ok(!favorites.includes('localStorage'), 'المفضلة من الخادم فقط — لا مصدر موازٍ');
  const canned = read('apps/hub-web/src/components/mobile/MobileCanned.tsx');
  assert.ok(canned.includes('/api/canned-responses?all=1'));
});

check('عمق الوارد: بحث مُطبّع عربياً وقفل LOCK-DB الخادمي وطابور الحلّ', () => {
  const conv = read('apps/hub-web/src/components/mobile/MobileConversation.tsx');
  assert.ok(conv.includes('findMatchesInMessages'), 'بحث WP6 نفسه');
  assert.ok(conv.includes('highlightRanges'));
  assert.ok(conv.includes('isWithheldJid') || conv.includes('withheld'), 'بوابة الحجب قبل المحتوى');
  assert.ok(conv.includes('هذه المحادثة مقفلة بقفلك الشخصي'), 'نص البوابة كسطح المكتب');
  const hook = read('apps/hub-web/src/components/mobile/useMobileInboxData.ts');
  assert.ok(hook.includes("grab('/api/conversations/locks')"), 'الأقفال في دورة القوائم الشخصية');
  assert.ok(hook.includes("from '../../lib/profile/lockSecurityClient'"), 'عميل القفل المشترك lockApi');
  assert.ok(hook.includes('lockApi.unlockWithPin') && hook.includes('lockApi.unlockWithFingerprint'));
  assert.ok(!hook.includes('hub_locked_chats_pins'), 'لا خريطة localStorage بعد LOCK-DB');
  assert.ok(!hook.includes("'1234'"), 'لا رمز رئيسي خلفي');
  const list = read('apps/hub-web/src/components/mobile/MobileConversationList.tsx');
  assert.ok(list.includes('conv.is_locked'), 'شارة القفل في الصف');
  const inbox = read('apps/hub-web/src/components/mobile/MobileInbox.tsx');
  assert.ok(inbox.includes('<ResolutionQueue'), 'طابور اعتماد الحلّ W-04.11');
  assert.ok(inbox.includes('bulk.lockAction(fetch)'), 'قفل جماعي عبر المسار الخادمي');
  assert.ok(!inbox.includes('يُدار حالياً من واجهة سطح المكتب'), 'زال تنبيه التأجيل');
});

check('مشهد المرحلة ٢: مُعترض fetch لمسارات النوافذ الحقيقية فقط', () => {
  const scene = read('apps/hub-web/src/app/dev/preview/MobileStage2Scene.tsx');
  for (const route of ['/api/notifications', '/api/permission-requests', '/api/tasks', '/api/contacts', '/api/favorites', '/api/canned-responses']) {
    assert.ok(scene.includes(route), `المشهد يخدم: ${route}`);
  }
  const scenes = read('apps/hub-web/src/app/dev/preview/scenes.ts');
  assert.ok(scenes.includes('mobile-stage2'));
});

/* ---------- PWA-3: نوافذ الأعمال والإدارة ---------- */

check('المرحلة ٣: إعدادات الجوال — أقسام التصميم المعتمد على نفس مسارات الخادم (لا مصدر موازٍ)', () => {
  // حزمة أمانة التصميم: لم تعد الأقسام لوحات سطح مكتب ملفوفة — شاشات
  // جوال مبنية على التصميم حرفياً فوق نفس واجهات الخادم والعملاء.
  const s = read('apps/hub-web/src/components/mobile/MobileSettings.tsx');
  assert.ok(s.includes('/api/settings/company'), 'الهوية عبر نفس مسار الخادم');
  assert.ok(s.includes('saveAppearance'), 'المظهر عبر مسار حفظ سطح المكتب نفسه');
  assert.ok(s.includes('/api/lines/diagnostics'), 'الخطوط: تشخيص الخادم نفسه');
  assert.ok(s.includes('/api/roles-matrix'), 'التواقيع: مصفوفة الأدوار نفسها');
  assert.ok(s.includes('/api/signatures'), 'التواقيع: طبقة التحرير الفردي نفسها');
  assert.ok(s.includes('/api/inboxes'), 'الصناديق: سياسات الخادم نفسها');
  assert.ok(s.includes('attendanceApi'), 'الورديات عبر عميل الحضور نفسه');
  assert.ok(s.includes('trashApi'), 'سلة المحذوفات عبر نفس العميل');
  assert.ok(s.includes('auditApi'), 'التدقيق عبر عميل التدقيق نفسه');
  assert.ok(s.includes('CsatTemplates'), 'الرضا: القوالب نفسها');
});

check('المرحلة ٣: صفحات الإدارة تلفّ محتوى سطح المكتب نفسه — بلا مصدر موازٍ', () => {
  const wrapped = [
    'apps/hub-web/src/app/module/campaigns/page.tsx',
    'apps/hub-web/src/app/module/campaigns_admin/page.tsx',
    // app/module/inboxes/page.tsx خرجت من القائمة: صارت تحويلاً إلى مركز
    // الإعدادات (إعادة هيكلة إدارة الصناديق، المرحلة 2) فلا محتوى لها يُلفّ
    'apps/hub-web/src/app/module/labels/page.tsx',
    'apps/hub-web/src/app/module/groups_admin/page.tsx',
    'apps/hub-web/src/app/module/staff/page.tsx',
    'apps/hub-web/src/app/module/roles/page.tsx',
    'apps/hub-web/src/app/admin_dashboard/page.tsx',
    'apps/hub-web/src/app/settings/page.tsx',
    'apps/hub-web/src/app/module/meetings/page.tsx',
    'apps/hub-web/src/app/module/reports/page.tsx',
    'apps/hub-web/src/app/module/my_reports/page.tsx',
  ];
  for (const file of wrapped) {
    const s = read(file);
    assert.ok(s.includes('PhoneSwitch'), `${file}: لا PhoneSwitch`);
    assert.ok(s.includes('Mobile'), `${file}: لا مكوّن جوال`);
  }
  const meetings = read('apps/hub-web/src/components/mobile/MobileMeetings.tsx');
  assert.ok(meetings.includes('useVoiceOffice'), 'الاجتماعات: منطق المكتب الصوتي نفسه');
  assert.ok(meetings.includes('/api/meetings'), 'الاجتماعات: أسطح VO-2 نفسها بعد مصالحتها');
  const reports = read('apps/hub-web/src/components/mobile/MobileReports.tsx');
  assert.ok(reports.includes('/api/reports/catalog'), 'التقارير: كتالوج محرك التقارير نفسه');
  const scenes = read('apps/hub-web/src/app/dev/preview/scenes.ts');
  assert.ok(scenes.includes('mobile-stage3'));
});

/* ---------- PWA — أمر المالك: نصوص الجوال غير قابلة للتحديد ---------- */

check('نصوص الجوال غير قابلة للتحديد — قاعدة CSS على سطح الجوال فقط، والحقول مستثناة', () => {
  const css = read('apps/hub-web/src/app/globals.css');
  const idx = css.indexOf('user-select: none');
  assert.ok(idx > -1, 'لا قاعدة user-select: none');
  const block = css.slice(Math.max(0, idx - 400), idx + 600);
  assert.ok(block.includes('@media (max-width: 1023.5px)'), 'القاعدة ليست مقيدة بعرض الجوال (1023.5px)');
  assert.ok(block.includes('-webkit-touch-callout: none'), 'لا -webkit-touch-callout: none');
  assert.ok(block.includes('user-select: text'), 'الحقول بلا استثناء قابل للتحديد');
  assert.ok(block.includes('textarea'), 'المؤلّف (textarea) غير مستثنى');
  assert.ok(block.includes('input'), 'حقول الإدخال غير مستثناة');
});

check('نسخ الرسالة على الجوال عبر ورقة الضغط المطوّل فقط — لا تحديد خام', () => {
  const bubble = read('apps/hub-web/src/components/inbox/MessageBubble.tsx');
  assert.ok(bubble.includes('onLongPressMessage'), 'الفقاعة لا تقبل onLongPressMessage');
  assert.ok(bubble.includes('reactionPickerRequest'), 'لا إشارة خارجية لمنتقي التفاعل');
  const conv = read('apps/hub-web/src/components/mobile/MobileConversation.tsx');
  assert.ok(conv.includes('onLongPressMessage: (m) => setMsgSheetMsg(m)'), 'المحادثة لا تربط الضغط المطوّل بالورقة');
  assert.ok(conv.includes('إجراءات الرسالة'), 'لا ورقة إجراءات للرسالة');
  assert.ok(conv.includes("navigator.clipboard.writeText(msgSheetMsg.body"), 'النسخ ليس عبر الحافظة من الورقة');
  assert.ok(conv.includes('تم نسخ النص إلى الحافظة بنجاح'), 'تنبيه النسخ ليس نص التطبيق نفسه');
  assert.ok(conv.includes('setReactionRequest({ id: msgSheetMsg.id'), 'التفاعل لا يفتح المنتقي من الورقة');
});

/* ---------- حزمة أمانة التصميم (أمر المالك 2026-11-24) ---------- */

check('أمانة التصميم: شريط التبويب صلب معتم — لا زجاج ولا تمويه', () => {
  const bar = read('apps/hub-web/src/components/mobile/MobileTabBar.tsx');
  assert.ok(!bar.includes('backdrop-blur'), 'الشريط ما زال يستخدم backdrop-blur');
  assert.ok(bar.includes('bg-[var(--card-bg)]'), 'الشريط ليس بخلفية البطاقة الصلبة');
});

check('أمانة التصميم: معاينات القائمة بلا علامات تنسيق واتساب خام', () => {
  const list = read('apps/hub-web/src/components/mobile/MobileConversationList.tsx');
  assert.ok(list.includes('stripWhatsAppFormatting'), 'القائمة لا تجرّد تنسيق واتساب من المعاينة');
  const stripper = read('apps/hub-web/src/lib/inbox/whatsappPlainText.ts');
  assert.ok(stripper.includes('findClosing'), 'المجرّد لا يطابق منطق الموزّع المحافظ');
});

check('أمانة التصميم: مؤشر غير المقروءة بمعيار FOUNDATIONS — لا نقطة حضور', () => {
  const list = read('apps/hub-web/src/components/mobile/MobileConversationList.tsx');
  assert.ok(list.includes('avatar-ring'), 'حلقة Google لغرف 1:1 غير المقروءة مفقودة');
  assert.ok(!list.includes('presence'), 'نقطة حضور عادت إلى صفوف القائمة');
});

check('أمانة التصميم: فقاعات المحادثة بسقف التصميم 78% على الجوال', () => {
  const conv = read('apps/hub-web/src/components/mobile/MobileConversation.tsx');
  assert.ok(conv.includes('[--bubble-max:min(560px,78%)]'), 'سقف الفقاعة ليس 78% كما في التصميم');
});

check('مشغّل الصوت: مدة غير منتهية لا تسرّب Infinity:NaN أبداً', () => {
  const player = read('apps/hub-web/src/components/inbox/AudioMessagePlayer.tsx');
  assert.ok(player.includes('Number.isFinite'), 'حارس المدة المنتهية مفقود');
});

console.log(`\nPWA: ${passed} checks passed`);
