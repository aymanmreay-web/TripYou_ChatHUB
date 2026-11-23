/**
 * اختبارات تثبيت سلوك المرحلتين 10+11: مسارات الوحدات (مركز الإعدادات
 * الموحّد)، أقسام المركز وحجبها، قاعدة التحكم في التحفيز، بطاقات
 * «مساحتي» (لا أرقام مختلقة)، بوابات «مهامي»، وحسابات قصّ الصورة.
 * CSAT-1: أضيف قسم «رضا العملاء» (csat) بعد التحفيز — ظاهر للجميع،
 * وتعديل قوالبه يُفرض في الخادم بصلاحية csat.manage_templates.
 * التشغيل من جذر المستودع: node tests/space-settings/run.mjs
 */
import assert from 'node:assert/strict';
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

// ── مسارات الوحدات ──
check('settings module → unified centre /settings (not the legacy page)', () => {
  assert.equal(moduleHref('settings'), '/settings');
});
check('legacy module hrefs unchanged', () => {
  assert.equal(moduleHref('inbox'), '/inbox');
  assert.equal(moduleHref('profile'), '/profile');
  assert.equal(moduleHref('favorites'), '/module/favorites');
  assert.equal(moduleHref('admin_dashboard'), '/admin_dashboard');
  assert.equal(moduleHref('appearance'), '/admin_appearance');
  assert.equal(moduleHref('contacts_admin'), '/module/contacts');
  assert.equal(moduleHref('tasks'), '/module/tasks');
  assert.equal(moduleHref('signature'), '/module/signature');
});
check('isSettingsPath covers centre + legacy path only', () => {
  assert.equal(isSettingsPath('/settings'), true);
  assert.equal(isSettingsPath('/module/settings'), true);
  assert.equal(isSettingsPath('/module/signature'), false);
  assert.equal(isSettingsPath('/inbox'), false);
});

// ── أقسام مركز الإعدادات ──
check('centre has exactly 8 sections in plan order (csat added by CSAT-1)', () => {
  assert.deepEqual(
    SETTINGS_SECTIONS_META.map((s) => s.key),
    ['general', 'appearance', 'lines', 'signatures', 'gamification', 'csat', 'trash', 'audit']
  );
});
check('non-super does not see trash/audit sections', () => {
  const keys = visibleSettingsSections(false).map((s) => s.key);
  assert.deepEqual(keys, ['general', 'appearance', 'lines', 'signatures', 'gamification', 'csat']);
});
check('super sees all 8 sections', () => {
  assert.equal(visibleSettingsSections(true).length, 8);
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

console.log(`tests/space-settings: ${passed} passed`);
if (process.exitCode) console.error('tests/space-settings: FAILURES above');
