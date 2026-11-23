/**
 * اختبارات NAV-FIX — حسم مساحة الشريط وتثبيته وهندسته.
 *
 * نصفان: (1) اختبارات وحدة على المحلّل النقي resolveRailSpace بقوائم
 * الوحدات الحقيقية (RAW_MODULES) — تثبّت خريطة التصادم بين المساحتين
 * وسلوك اللزوجة؛ (2) عقود مصدرية على الملفات المُسلَّمة فعلياً (زر
 * التثبيت، هامش التخطيط، وحدانية رموز العرض، بقاء FIX-OPS).
 * التشغيل من جذر المستودع: node tests/nav/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RAW_MODULES } from '../../apps/hub-web/src/lib/mock-data';
import { moduleHref } from '../../apps/hub-web/src/lib/navigation/moduleHref';
import {
  railSpaceOwners,
  resolveRailSpace,
} from '../../apps/hub-web/src/lib/navigation/railSpace';

const ROOT = process.cwd();
const read = (rel: string): string => {
  const p = path.join(ROOT, rel);
  assert.ok(fs.existsSync(p), `missing file: ${rel} (run from repo root)`);
  return fs.readFileSync(p, 'utf8');
};

const SRC = 'apps/hub-web/src';
const sidebar = read(`${SRC}/components/navigation/Sidebar.tsx`);
const appShell = read(`${SRC}/components/layout/AppShell.tsx`);
const appContext = read(`${SRC}/context/AppContext.tsx`);
const globals = read(`${SRC}/app/globals.css`);
const tailwind = read('apps/hub-web/tailwind.config.ts');
const fixtures = read(`${SRC}/app/dev/preview/fixtures/context.ts`);

const userModules = RAW_MODULES.filter((m) => m.area === 'user');
const adminModules = RAW_MODULES.filter((m) => m.area === 'admin');
const R = (pathname: string, current: 'user' | 'admin', canAccessAdmin = true) =>
  resolveRailSpace(pathname, current, canAccessAdmin, userModules, adminModules);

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

// ── خريطة التصادم بين المساحتين (من الكتالوج الحقيقي) ──
check('collision map: /module/contacts is the ONLY href claimed by both spaces', () => {
  const byHref = new Map<string, Set<string>>();
  for (const m of RAW_MODULES) {
    const href = moduleHref(m.key);
    if (!byHref.has(href)) byHref.set(href, new Set());
    byHref.get(href)!.add(m.area);
  }
  const dual = [...byHref.entries()]
    .filter(([, areas]) => areas.size > 1)
    .map(([href]) => href);
  assert.deepEqual(dual, ['/module/contacts']);
  assert.deepEqual(railSpaceOwners('/module/contacts', userModules, adminModules), ['user', 'admin']);
});

// ── اللزوجة على المسار المشترك: لا قفز بين المساحات (عيب المالك) ──
check('shared route keeps the originating space (admin stays admin, user stays user)', () => {
  assert.equal(R('/module/contacts', 'admin'), 'admin');
  assert.equal(R('/module/contacts', 'user'), 'user');
  assert.equal(R('/module/contacts/anything', 'admin'), 'admin');
});

// ── مسارات الإدارة غير الغامضة في الكتالوج الحالي (بعد WP-IA-1) ──
check('every admin module route resolves to the admin space', () => {
  const adminPaths = [
    '/admin_dashboard', '/settings', '/module/settings',
    '/module/inboxes', '/module/labels', '/module/staff',
    '/module/groups_admin', '/module/roles',
    '/module/channels', '/module/reports', '/module/audit', '/module/health',
    '/module/campaigns_admin',
  ];
  for (const p of adminPaths) {
    assert.equal(R(p, 'user'), 'admin', `${p} must resolve to admin`);
  }
});

// ── المسارات القديمة المحذوفة وحداتها (WP-IA-1): لا مالك لها في
//    الكتالوج فتبقى لزجة أثناء قفزة إعادة التوجيه إلى مركز الإعدادات ──
check('legacy redirected paths (lines/signature/appearance) are sticky, never a silent flip', () => {
  for (const p of ['/module/lines', '/module/signature', '/admin_appearance']) {
    assert.deepEqual(railSpaceOwners(p, userModules, adminModules), [], `${p} must be unclaimed`);
    assert.equal(R(p, 'admin'), 'admin', `${p} must not flip an admin user out`);
    assert.equal(R(p, 'user'), 'user', `${p} must not flip a user in`);
  }
});

// ── مسارات الموظف غير الغامضة ──
check('every user module route resolves to the user space', () => {
  const userPaths = [
    '/inbox', '/', '/profile', '/module/tasks', '/module/meetings',
    '/module/my_reports', '/module/campaigns', '/module/canned',
    '/module/notifications', '/module/favorites',
  ];
  for (const p of userPaths) {
    assert.equal(R(p, 'admin'), 'user', `${p} must resolve to user`);
  }
});

// ── أمان حدود المقاطع + المسارات غير المعروفة + غياب صلاحية الإدارة ──
check('segment-boundary matching: /module/contacts_admin is claimed by nobody', () => {
  assert.deepEqual(railSpaceOwners('/module/contacts_admin', userModules, adminModules), []);
  assert.equal(R('/module/contacts_admin', 'admin'), 'admin', 'unclaimed route is sticky');
});

check('unknown routes are sticky; without admin access the space is always user', () => {
  assert.equal(R('/somewhere/else', 'admin'), 'admin');
  assert.equal(R('/somewhere/else', 'user'), 'user');
  assert.equal(R('/module/lines', 'user', false), 'user');
  assert.equal(R('/module/contacts', 'admin', false), 'user');
});

// ── عقود التثبيت (NAV-FIX البند 2) ──
check('pin: Sidebar renders a 44px pin toggle in the rail header with both Arabic labels', () => {
  assert.ok(sidebar.includes('data-rail-pin'), 'pin button carries the measurement hook');
  assert.ok(sidebar.includes('تثبيت القائمة') && sidebar.includes('إلغاء تثبيت القائمة'));
  assert.ok(sidebar.includes('aria-pressed={railPinned}'));
  assert.ok(sidebar.includes('PinOff'), 'unpin state has its own icon');
});

check('pin: state lives in AppContext, persisted per user and restored on load', () => {
  assert.ok(appContext.includes("localStorage.getItem('tripyou_rail_pinned')"), 'restored on load');
  assert.ok(appContext.includes("localStorage.setItem('tripyou_rail_pinned'"), 'persisted on toggle');
  assert.ok(appContext.includes('setRailPinned'));
});

check('pin: AppShell reserves the expanded width only when pinned; WP2 margin otherwise', () => {
  assert.ok(appShell.includes("railPinned ? 'lg:mr-rail-open' : 'lg:mr-rail'"));
  const n = (tailwind.match(/'rail-open': 'var\(--rail-w-open\)'/g) || []).length;
  assert.ok(n >= 2, `rail-open token must back both width and margin, got ${n}`);
});

check('pin: preview fixtures stay unpinned (WP2 reference geometry)', () => {
  assert.ok(fixtures.includes('railPinned: false'));
});

// ── عقود حسم المساحة في Sidebar ──
check('space: Sidebar uses the data-driven resolver; the hand-written prefix list is gone', () => {
  assert.ok(sidebar.includes("from '../../lib/navigation/railSpace'"));
  assert.ok(sidebar.includes('resolveRailSpace('));
  assert.ok(!sidebar.includes('isAdminPath'), 'no hand-maintained admin path list');
  assert.ok(!sidebar.includes("pathname.startsWith('/module/lines')"));
});

// ── عقود الهندسة: رموز العرض وحيدة المصدر ومستقلة عن الدور ──
check('geometry: rail width tokens are defined exactly once, for every role', () => {
  assert.equal((globals.match(/--rail-w: 72px/g) || []).length, 1);
  assert.equal((globals.match(/--rail-w-open: 264px/g) || []).length, 1);
  const asideStart = sidebar.indexOf('<aside');
  const asideTag = sidebar.slice(asideStart, sidebar.indexOf('>', asideStart));
  assert.ok(asideTag.includes('lg:w-rail'), 'aside width comes from the tokens');
  assert.ok(!asideTag.includes('role'), 'aside width never branches on the user role');
});

// ── عدم التراجع: FIX-OPS في الجرس + عقود WP2 ──
check('no regression: FIX-OPS bell pending-request surface is intact', () => {
  assert.ok(sidebar.includes('fetchPendingRequests'));
  assert.ok(sidebar.includes('handleBellDecide'));
  assert.ok(sidebar.includes('/module/notifications?tab=actionable'));
});

check('no regression: WP2 rail contracts still hold', () => {
  assert.ok(sidebar.includes('lg:w-rail') && sidebar.includes('lg:w-rail-open'));
  assert.ok(sidebar.includes('w-[min(264px,86vw)] max-w-[86vw]'), 'mobile drawer rule unchanged');
  assert.ok(!sidebar.includes('animate-pulse'), 'G4: no pulsing dots');
  assert.ok(appShell.includes('lg:mr-rail'));
});

console.log(`tests/nav: ${passed} passed`);
