/**
 * حارس انحراف الكتالوج — الهيكلية المرحلة 1.1/1.2.
 *
 * يثبّت أن packages/contracts/modules.json وRAW_MODULES في
 * lib/mock-data.ts متطابقان في كل حقل، وأن بنية الهيكلية المعتمدة
 * قائمة: لا وحدة «الإعدادات» ولا «إدارة جهات الاتصال»، المهام حية،
 * المجموعات حاضرة، أقسام المظلة الخمسة عشر بعناوين اللوحة وترتيبها،
 * إعدادات الموظف الشخصية في منطقتها، وقاعدة البيت الواحد (لا قسم
 * إداري في مساحة الموظف ولا العكس)، وكل مفتاح يشير إلى بيته الجديد.
 * التشغيل من جذر المستودع: node tests/catalog/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RAW_MODULES } from '../../apps/hub-web/src/lib/mock-data';
import { moduleHref } from '../../apps/hub-web/src/lib/navigation/moduleHref';

const ROOT = process.cwd();
const contractsPath = path.join(ROOT, 'packages/contracts/modules.json');
assert.ok(fs.existsSync(contractsPath), 'missing modules.json (run from repo root)');
const contracts = JSON.parse(fs.readFileSync(contractsPath, 'utf8'));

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

const FIELDS = ['key', 'area', 'title_ar', 'status', 'required_permission', 'sort'] as const;

// ── التطابق الحرفي بين المرآتين ──
check('modules.json and RAW_MODULES are identical in every field, in order', () => {
  assert.equal(contracts.modules.length, RAW_MODULES.length, 'module count diverges');
  contracts.modules.forEach((entry: any, i: number) => {
    for (const field of FIELDS) {
      assert.deepEqual(
        entry[field],
        (RAW_MODULES[i] as any)[field],
        `entry ${i} (${entry.key}) field ${field} diverges`,
      );
    }
    assert.deepEqual(
      Object.keys(entry).sort(),
      [...FIELDS].sort(),
      `entry ${entry.key} carries fields outside the contract`,
    );
  });
});

check('catalog keys are unique and sorts are unique per area', () => {
  const keys = RAW_MODULES.map((m) => m.key);
  assert.equal(new Set(keys).size, keys.length, 'duplicate catalog key');
  for (const area of ['user', 'admin', 'personal']) {
    const sorts = RAW_MODULES.filter((m) => m.area === area).map((m) => m.sort);
    assert.equal(new Set(sorts).size, sorts.length, `duplicate sort in area ${area}`);
  }
});

// ── الحذفان المعتمدان والمهام والمجموعات ──
check('no settings module and no contacts_admin module in either mirror', () => {
  for (const key of ['settings', 'contacts_admin']) {
    assert.ok(!RAW_MODULES.some((m) => m.key === key), `${key} still in RAW_MODULES`);
    assert.ok(!contracts.modules.some((m: any) => m.key === key), `${key} still in modules.json`);
  }
});

check('tasks is live and groups_admin is present in both mirrors', () => {
  const tasks = RAW_MODULES.find((m) => m.key === 'tasks');
  assert.equal(tasks?.status, 'live');
  assert.equal(tasks?.area, 'user');
  const groups = RAW_MODULES.find((m) => m.key === 'groups_admin');
  assert.ok(groups, 'groups_admin missing from RAW_MODULES');
  assert.equal(groups?.area, 'admin');
  assert.ok(contracts.modules.some((m: any) => m.key === 'groups_admin'), 'groups_admin missing from modules.json');
});

// ── أقسام المظلة الخمسة عشر بعناوين اللوحة وترتيب مجموعاتها ──
const UMBRELLA: Array<[string, string, string]> = [
  // [catalog key, board-exact title, board route slug]
  ['admin_dashboard', 'لوحة الإدارة', 'dash'],
  ['inboxes', 'الصناديق', 'inboxes'],
  ['channels', 'قنوات التواصل', 'channels'],
  ['campaigns_admin', 'إدارة الحملات', 'campadmin'],
  ['automations', 'الأتمتة وقواعد SLA', 'automations'],
  ['labels', 'الوسوم والحالات', 'tags'],
  ['groups_admin', 'المجموعات', 'groups'],
  ['signatures', 'سياسة التواقيع', 'signatures'],
  ['staff', 'الموظفون والورديات', 'staff'],
  ['roles', 'الأدوار والصلاحيات', 'roles'],
  ['csat', 'رضا العملاء', 'csat'],
  ['reports', 'تقارير الإدارة', 'reports'],
  ['audit', 'سجل التدقيق', 'audit'],
  ['health', 'صحة النظام', 'health'],
  ['system', 'النظام والهوية', 'system'],
];

check('the umbrella has exactly the 15 adopted sections, board titles, board order', () => {
  const admin = [...RAW_MODULES.filter((m) => m.area === 'admin')].sort((a, b) => a.sort - b.sort);
  assert.deepEqual(
    admin.map((m) => [m.key, m.title_ar]),
    UMBRELLA.map(([key, title]) => [key, title]),
  );
});

check('every umbrella section href is its board /admin/<slug> home', () => {
  for (const [key, , slug] of UMBRELLA) {
    assert.equal(moduleHref(key), `/admin/${slug}`, `${key} must live at /admin/${slug}`);
  }
});

check('honest statuses: audit live (real surface), automations/health coming_soon', () => {
  const byKey = new Map(RAW_MODULES.map((m) => [m.key, m]));
  assert.equal(byKey.get('audit')?.status, 'live');
  assert.equal(byKey.get('automations')?.status, 'coming_soon');
  assert.equal(byKey.get('health')?.status, 'coming_soon');
  assert.equal(byKey.get('signatures')?.status, 'live');
  assert.equal(byKey.get('csat')?.status, 'live');
  assert.equal(byKey.get('system')?.status, 'live');
});

// ── البيت الواحد ──
check('one-home: zero admin sections in مساحة الموظف and zero workspace modules in the umbrella', () => {
  const workspaceKeys = ['inbox', 'contacts', 'favorites', 'tasks', 'meetings', 'my_reports', 'campaigns', 'canned', 'notifications', 'profile'];
  const user = RAW_MODULES.filter((m) => m.area === 'user');
  assert.deepEqual(
    [...user].sort((a, b) => a.sort - b.sort).map((m) => m.key),
    workspaceKeys,
    'مساحة الموظف must hold exactly its 10 workspace modules (ملفي included, once)',
  );
  const adminKeys = new Set(RAW_MODULES.filter((m) => m.area === 'admin').map((m) => m.key));
  for (const key of workspaceKeys) {
    assert.ok(!adminKeys.has(key), `${key} duplicated into the umbrella`);
  }
});

// ── إعدادات الموظف الشخصية ──
check('employee personal settings live in the personal area with /settings homes', () => {
  const personal = [...RAW_MODULES.filter((m) => m.area === 'personal')].sort((a, b) => a.sort - b.sort);
  assert.deepEqual(
    personal.map((m) => [m.key, m.title_ar, moduleHref(m.key)]),
    [
      ['myspace', 'مساحتي والتحفيز', '/settings/space'],
      ['myappearance', 'المظهر الشخصي', '/settings/appearance'],
      ['myquiet', 'ساعات الهدوء الخاصة', '/settings/quiet'],
      ['mynotifs', 'تفضيلات الإشعارات', '/settings/notifications'],
    ],
  );
  assert.ok(personal.every((m) => m.required_permission === null), 'personal settings are for every employee');
});

// ── المفاتيح القديمة تصل إلى بيوتها الجديدة ──
check('legacy keys resolve to their new homes at the href layer', () => {
  assert.equal(moduleHref('lines'), '/admin/channels');
  assert.equal(moduleHref('signature'), '/admin/signatures');
  assert.equal(moduleHref('appearance'), '/settings/appearance');
  assert.equal(moduleHref('contacts_admin'), '/module/contacts');
  assert.equal(moduleHref('settings'), '/admin');
  assert.equal(moduleHref('inbox'), '/inbox');
  assert.equal(moduleHref('profile'), '/profile');
  assert.equal(moduleHref('contacts'), '/module/contacts');
});

// ── كل مسار مولّد له صفحة فعلية (لا روابط ميتة) ──
check('every catalog href has a real page file behind it', () => {
  const appDir = path.join(ROOT, 'apps/hub-web/src/app');
  for (const m of RAW_MODULES) {
    const href = moduleHref(m.key);
    const page = path.join(appDir, href.replace(/^\//, ''), 'page.tsx');
    assert.ok(fs.existsSync(page), `${m.key} -> ${href} has no page at ${path.relative(ROOT, page)}`);
  }
});

console.log(`tests/catalog: ${passed} passed`);
if (process.exitCode) console.error('tests/catalog: FAILURES above');
