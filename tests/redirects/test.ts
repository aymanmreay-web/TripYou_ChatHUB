/**
 * حارس تحويلات المسارات القديمة — الهيكلية المرحلة 1.4.
 *
 * يثبّت خريطة التحويلات الدائمة 308 كاملة: كل قسم من مركز
 * الإعدادات القديم (?section=)، وكل وحدة إدارية قديمة
 * (/module/<key>)، و/admin_dashboard و/admin_appearance — إلى
 * بيوتها في الهيكلية، مع حفظ المعاملات (tab/inbox/itab وغيرها)،
 * وبلا حلقات، ومسارات مساحة الموظف لا تُحوَّل أبداً، و/settings
 * العاري يبقى بيت الموظف الشخصي (حسم الدور عند العميل).
 * التشغيل من جذر المستودع: node tests/redirects/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  LEGACY_MODULE_HOMES,
  LEGACY_PATH_HOMES,
  LEGACY_SECTION_HOMES,
  resolveLegacyRedirect,
} from '../../apps/hub-web/src/lib/navigation/legacyRedirects';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'apps/hub-web/src');
assert.ok(fs.existsSync(SRC), 'missing apps/hub-web/src (run from repo root)');

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e: any) {
    console.error(`✗ ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

const R = (url: string): string | null => {
  const u = new URL(url, 'http://hub.local');
  return resolveLegacyRedirect(u.pathname, u.searchParams);
};

// ── أقسام مركز الإعدادات القديم العشرة ──
check('every legacy /settings?section= lands in its new home', () => {
  const expected: Record<string, string> = {
    general: '/admin/system',
    appearance: '/settings/appearance',
    lines: '/admin/channels',
    inboxes: '/admin/inboxes',
    signatures: '/admin/signatures',
    gamification: '/settings/space',
    csat: '/admin/csat',
    'quiet-hours': '/admin/system?branch=quiet',
    trash: '/admin/system?branch=trash',
    audit: '/admin/audit',
  };
  assert.deepEqual(LEGACY_SECTION_HOMES, expected);
  for (const [section, home] of Object.entries(expected)) {
    assert.equal(R(`/settings?section=${section}`), home, `section=${section}`);
  }
});

// ── الوحدات الإدارية القديمة الخمس عشرة ──
check('every legacy /module/<admin key> lands in its new home', () => {
  const expected: Record<string, string> = {
    inboxes: '/admin/inboxes',
    labels: '/admin/tags',
    groups_admin: '/admin/groups',
    staff: '/admin/staff',
    roles: '/admin/roles',
    channels: '/admin/channels',
    reports: '/admin/reports',
    audit: '/admin/audit',
    health: '/admin/health',
    campaigns_admin: '/admin/campadmin',
    contacts_admin: '/module/contacts',
    lines: '/admin/channels',
    signature: '/admin/signatures',
    appearance: '/settings/appearance',
    settings: '/admin',
  };
  assert.deepEqual(LEGACY_MODULE_HOMES, expected);
  for (const [key, home] of Object.entries(expected)) {
    assert.equal(R(`/module/${key}`), home, `/module/${key}`);
  }
});

check('legacy top-level paths land in their new homes', () => {
  assert.deepEqual(LEGACY_PATH_HOMES, {
    '/admin_dashboard': '/admin/dash',
    '/admin_appearance': '/settings/appearance',
  });
  assert.equal(R('/admin_dashboard'), '/admin/dash');
  assert.equal(R('/admin_appearance'), '/settings/appearance');
});

// ── حفظ المعاملات ──
check('inboxes params (tab/inbox/itab) survive both legacy doors', () => {
  const q = 'tab=custom&inbox=abc-123&itab=members';
  assert.equal(R(`/settings?section=inboxes&${q}`), `/admin/inboxes?${q}`);
  assert.equal(R(`/module/inboxes?${q}`), `/admin/inboxes?${q}`);
});

check('meaningful params survive; consumed section and target branch win', () => {
  assert.equal(R('/admin_dashboard?approvals=1'), '/admin/dash?approvals=1');
  assert.equal(R('/module/staff?highlight=7'), '/admin/staff?highlight=7');
  // branch الهدف يغلب أي branch وارد، وبقية المعاملات محفوظة
  assert.equal(
    R('/settings?section=quiet-hours&branch=trash&x=1'),
    '/admin/system?branch=quiet&x=1',
  );
  assert.equal(R('/settings?section=trash'), '/admin/system?branch=trash');
});

// ── ما لا يُحوَّل أبداً ──
check('workspace routes, bare /settings and unknown sections never redirect', () => {
  for (const p of [
    '/module/contacts', '/module/tasks', '/module/campaigns',
    '/module/canned', '/module/meetings', '/module/my_reports',
    '/module/notifications', '/module/favorites',
    '/inbox', '/profile', '/login', '/',
    '/admin', '/admin/inboxes', '/admin/system?branch=quiet',
    '/settings', '/settings/appearance', '/settings/space',
    '/settings/quiet', '/settings/notifications',
    '/settings?section=unknown-thing',
    '/api/settings/company', '/api/inboxes',
    '/module/unknown_key', '/module/staff/extra',
  ]) {
    assert.equal(R(p), null, `${p} must not redirect`);
  }
});

check('no redirect loops: every target resolves to null', () => {
  const targets = [
    ...Object.values(LEGACY_SECTION_HOMES),
    ...Object.values(LEGACY_MODULE_HOMES),
    ...Object.values(LEGACY_PATH_HOMES),
  ];
  for (const t of targets) {
    assert.equal(R(t), null, `target ${t} must not redirect again`);
  }
});

check('trailing slash on a legacy path still redirects', () => {
  assert.equal(R('/module/staff/'), '/admin/staff');
  assert.equal(R('/admin_dashboard/'), '/admin/dash');
});

// ── التوصيل في middleware والحذف ──
check('middleware issues the 308 before the session check and matches legacy paths', () => {
  const mw = fs.readFileSync(path.join(SRC, 'middleware.ts'), 'utf8');
  assert.ok(mw.includes('resolveLegacyRedirect'), 'middleware يستخدم الحاسم النقي');
  assert.ok(mw.includes(', 308)'), 'التحويل دائم 308');
  assert.ok(
    mw.indexOf('resolveLegacyRedirect') < mw.indexOf('protectedPrefixes'),
    'التحويل قبل فحص الجلسة',
  );
  for (const m of ['/module/:path*', '/settings/:path*', '/admin_dashboard/:path*', '/admin_appearance/:path*']) {
    assert.ok(mw.includes(`'${m}'`), `matcher يغطي ${m}`);
  }
});

check('dead legacy stubs deleted; implementation pages kept as section sources', () => {
  for (const rel of [
    'app/module/inboxes/page.tsx',
    'app/module/lines/page.tsx',
    'app/module/signature/page.tsx',
    'app/module/settings/page.tsx',
    'app/admin_appearance/page.tsx',
    'components/mobile/MobileSettings.tsx',
  ]) {
    assert.ok(!fs.existsSync(path.join(SRC, rel)), `${rel} محذوف`);
  }
  // صفحات الوحدات التي هي تنفيذ الأقسام نفسه (تُعاد تصديرها من
  // /admin/*) تبقى مصدراً — التحويل يحجب عنوانها القديم فقط.
  for (const rel of [
    'app/module/labels/page.tsx',
    'app/module/groups_admin/page.tsx',
    'app/module/staff/page.tsx',
    'app/module/roles/page.tsx',
    'app/module/reports/page.tsx',
    'app/module/campaigns_admin/page.tsx',
    'app/admin_dashboard/page.tsx',
  ]) {
    assert.ok(fs.existsSync(path.join(SRC, rel)), `${rel} باقٍ كمصدر تنفيذ`);
  }
});

console.log(`tests/redirects: ${passed} passed`);
