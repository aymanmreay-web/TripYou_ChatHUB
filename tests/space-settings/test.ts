/**
 * اختبارات تثبيت سلوك المرحلتين 10+11: مسارات الوحدات (مركز الإعدادات
 * الموحّد)، أقسام المركز وحجبها، قاعدة التحكم في التحفيز، بطاقات
 * «مساحتي» (لا أرقام مختلقة)، بوابات «مهامي»، وحسابات قصّ الصورة.
 * CSAT-1: أضيف قسم «رضا العملاء» (csat) بعد التحفيز — ظاهر للجميع،
 * وتعديل قوالبه يُفرض في الخادم بصلاحية csat.manage_templates.
 * التشغيل من جذر المستودع: node tests/space-settings/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { moduleHref, isSettingsPath } from '../../apps/hub-web/src/lib/navigation/moduleHref';
import {
  SETTINGS_SECTIONS_META,
  visibleSettingsSections,
  canEditGamification,
} from '../../apps/hub-web/src/lib/settings/centre';
import { DEFAULT_GAMIFICATION } from '../../apps/hub-web/src/lib/settings/gamification';
import { buildMySpaceCards, canSeeMyTasks, canCreateMyTask } from '../../apps/hub-web/src/lib/profile/mySpace';
import { clampCropState, computeCropRect, DEFAULT_CROP } from '../../apps/hub-web/src/lib/profile/avatarCrop';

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

// ── مسارات الوحدات (الهيكلية 1.2: المظلة /admin/* وإعدادات الموظف /settings/*) ──
check('deleted settings key resolves to the umbrella home /admin', () => {
  assert.equal(moduleHref('settings'), '/admin');
});
check('workspace module hrefs unchanged; umbrella sections at board slugs', () => {
  assert.equal(moduleHref('inbox'), '/inbox');
  assert.equal(moduleHref('profile'), '/profile');
  assert.equal(moduleHref('favorites'), '/module/favorites');
  assert.equal(moduleHref('admin_dashboard'), '/admin/dash');
  assert.equal(moduleHref('contacts_admin'), '/module/contacts');
  assert.equal(moduleHref('tasks'), '/module/tasks');
});
check('legacy keys deep-link to their new homes (هيكلية 1.2)', () => {
  assert.equal(moduleHref('appearance'), '/settings/appearance');
  assert.equal(moduleHref('lines'), '/admin/channels');
  assert.equal(moduleHref('signature'), '/admin/signatures');
});
check('isSettingsPath covers employee personal settings only', () => {
  assert.equal(isSettingsPath('/settings'), true);
  assert.equal(isSettingsPath('/settings/appearance'), true);
  assert.equal(isSettingsPath('/module/settings'), false);
  assert.equal(isSettingsPath('/admin/system'), false);
  assert.equal(isSettingsPath('/inbox'), false);
});

// ── أقسام مركز الإعدادات ──
check('centre has exactly 10 sections in plan order (csat by CSAT-1, inboxes by ASSIGN-C3, quiet-hours by QUIET-HOURS)', () => {
  assert.deepEqual(
    SETTINGS_SECTIONS_META.map((s) => s.key),
    ['general', 'appearance', 'lines', 'inboxes', 'signatures', 'gamification', 'csat', 'quiet-hours', 'trash', 'audit']
  );
});
check('non-super does not see trash/audit/quiet-hours sections', () => {
  const keys = visibleSettingsSections(false).map((s) => s.key);
  assert.deepEqual(keys, ['general', 'appearance', 'lines', 'inboxes', 'signatures', 'gamification', 'csat']);
});
check('super sees all 10 sections', () => {
  assert.equal(visibleSettingsSections(true).length, 10);
});
check('gamification control is super-only (§9b)', () => {
  assert.equal(canEditGamification(true), true);
  assert.equal(canEditGamification(false), false);
});

// ── بطاقات مساحتي: لا بطاقة بلا مفتاح، ولا رقم أبداً ──
check('default gamification (all off) → no my-space cards', () => {
  assert.deepEqual(buildMySpaceCards({ ...DEFAULT_GAMIFICATION }), []);
});
check('each enabled toggle yields exactly its card, state no-data', () => {
  assert.deepEqual(buildMySpaceCards({ show_satisfaction: true, show_leaderboards: false, show_badges: false }), [
    { key: 'satisfaction', title: 'نسبة الرضا', state: 'no-data' },
  ]);
  assert.deepEqual(
    buildMySpaceCards({ show_satisfaction: false, show_leaderboards: true, show_badges: true }).map((c) => c.key),
    ['leaderboards', 'badges']
  );
});
check('all on → 3 cards in stable order, none carries a numeric value', () => {
  const cards = buildMySpaceCards({ show_satisfaction: true, show_leaderboards: true, show_badges: true });
  assert.deepEqual(cards.map((c) => c.key), ['satisfaction', 'leaderboards', 'badges']);
  for (const c of cards) assert.equal(c.state, 'no-data');
});

// ── بوابات مهامي ──
check('my tasks gated by tasks.view / tasks.create', () => {
  assert.equal(canSeeMyTasks(['tasks.view']), true);
  assert.equal(canSeeMyTasks(['tasks.create']), false);
  assert.equal(canSeeMyTasks([]), false);
  assert.equal(canCreateMyTask(['tasks.view', 'tasks.create']), true);
  assert.equal(canCreateMyTask(['tasks.view']), false);
});

// ── قصّ الصورة ──
check('square image, default crop → whole image', () => {
  assert.deepEqual(computeCropRect(400, 400, DEFAULT_CROP), { sx: 0, sy: 0, side: 400 });
});
check('wide image, default crop → centered square', () => {
  assert.deepEqual(computeCropRect(800, 400, DEFAULT_CROP), { sx: 200, sy: 0, side: 400 });
});
check('offsets move the rect but never out of bounds', () => {
  const r = computeCropRect(800, 400, { scale: 1, offsetX: 1, offsetY: 1 });
  assert.equal(r.sx + r.side, 800);
  assert.equal(r.sy, 0);
  const l = computeCropRect(800, 400, { scale: 1, offsetX: -1, offsetY: 0 });
  assert.equal(l.sx, 0);
});
check('zoom shrinks the side and stays inside', () => {
  const r = computeCropRect(800, 600, { scale: 2, offsetX: 1, offsetY: -1 });
  assert.equal(r.side, 300);
  assert.ok(r.sx >= 0 && r.sx + r.side <= 800);
  assert.ok(r.sy >= 0 && r.sy + r.side <= 600);
});
check('clampCropState normalizes out-of-range input', () => {
  assert.deepEqual(clampCropState({ scale: 99, offsetX: 5, offsetY: -5 }), { scale: 4, offsetX: 1, offsetY: -1 });
  assert.deepEqual(clampCropState({ scale: 0, offsetX: NaN, offsetY: 0.5 }), { scale: 1, offsetX: 0, offsetY: 0.5 });
});


// ── توحيد الهوية (بأمر المالك، 2026-11-24): مصدر واحد فقط ──
// هوية الشركة (الاسم/المنصة/الشعار) تُحرَّر فقط في قسم «عام» بمركز
// الإعدادات عبر hub.company_settings؛ تبويب «الهوية» في لوحة المظهر
// والمخزن المحلي الموازي أُزيلا نهائياً.
const SRC_ROOT = path.join(process.cwd(), 'apps/hub-web/src');
const readSrc = (rel: string) => fs.readFileSync(path.join(SRC_ROOT, rel), 'utf8');

check('appearance panel has no identity tab or local brand editor', () => {
  const panel = readSrc('components/settings/AppearancePanel.tsx');
  assert.ok(!panel.includes("'brand'"), 'brand tab key must be gone');
  assert.ok(!panel.includes('saveBrand'), 'local brand saver must be gone');
  assert.ok(!panel.includes('platform_title'), 'identity fields must not be edited in the panel');
  assert.ok(!panel.includes('hub_company_branding'), 'no local identity store in the panel');
});
check('no local identity store remains anywhere in src', () => {
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  const offenders = walk(SRC_ROOT).filter(
    (f) => /\.(ts|tsx)$/.test(f) && fs.readFileSync(f, 'utf8').includes('hub_company_branding'));
  assert.deepEqual(offenders, []);
});
// الهيكلية 1.3: مركز الإعدادات زال — محرر الهوية الوحيد صار فرع «عام»
// في قسم «النظام والهوية» (SystemSection)، و/settings بيت إعدادات
// الموظف الشخصية بلا محرر هوية وبلا SettingsNav.
check('identity editing lives only in the system section (DB-backed)', () => {
  const system = readSrc('components/shell/SystemSection.tsx');
  assert.ok(system.includes('fetchCompany'), 'system section loads identity from company_settings');
  assert.ok(system.includes('/api/settings/company'), 'system section saves identity via the server route');
  assert.ok(system.includes('uploadLogo'), 'system section uploads the logo via the DB-backed path');
  const settingsHome = readSrc('app/settings/page.tsx');
  assert.ok(!settingsHome.includes('fetchCompany'), 'employee settings home carries no identity editor');
  assert.ok(!settingsHome.includes('<SettingsNav') && !settingsHome.includes('settings/SettingsNav'), 'SettingsNav column is gone from the flow');
});
check('rail and login read identity from the DB source only', () => {
  const sidebar = readSrc('components/navigation/Sidebar.tsx');
  assert.ok(sidebar.includes('fetchCompany'), 'rail loads identity from company_settings');
  assert.ok(sidebar.includes('branding-updated'), 'rail refreshes on the centre save event');
  const login = readSrc('app/login/page.tsx');
  assert.ok(login.includes('fetchCompany'), 'login loads identity from company_settings');
});

console.log(`tests/space-settings: ${passed} passed`);
if (process.exitCode) console.error('tests/space-settings: FAILURES above');
