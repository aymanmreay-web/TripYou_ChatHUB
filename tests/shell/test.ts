/**
 * حرّاس هيكل المظلة — الهيكلية المرحلة 1.3.
 * يثبّت: التبويبين دائماً («مساحة الموظف» + تبويب المظلة باسم الدور)،
 * الغوص (قائمة القسم تحلّ محلّ الرئيسية — قائمة واحدة، بلا
 * SettingsNav وبلا InboxMgmtSidebar)، تسمية المنظورات الثلاثة
 * ونطاق المشرف الجزئي، صفر أقسام إدارية للموظف، تقييد لوحة
 * الأوامر بالمنظور و«الأخيرة»، وحارس التغييرات بلقطته وقراره
 * الثلاثي، وفصل فروع «النظام والهوية».
 * التشغيل من جذر المستودع: node tests/shell/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SECTION_META,
  UMBRELLA_GROUPS,
  groupPaletteItems,
  isSnapshotDirty,
  pushRecent,
  resolveGuardedLeave,
  resolvePerspective,
  sectionForPath,
  snapshotOf,
  umbrellaHomeHref,
  umbrellaName,
  visibleSectionKeys,
  type PaletteItem,
} from '../../apps/hub-web/src/lib/navigation/shell';
import { RAW_MODULES } from '../../apps/hub-web/src/lib/mock-data';

const SRC = path.join(process.cwd(), 'apps/hub-web/src');
const readSrc = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => { passed++; })
    .catch((e: any) => {
      console.error(`✗ ${name}: ${e.message}`);
      process.exitCode = 1;
    });
}

const ALL_ADMIN_KEYS = RAW_MODULES.filter((m) => m.area === 'admin').map((m) => m.key);

await check('perspectives: role naming super/admin, supervisor, employee', () => {
  assert.equal(resolvePerspective({ role: 'super_admin' }), 'admin');
  assert.equal(resolvePerspective({ role: 'admin' }), 'admin');
  assert.equal(resolvePerspective({ role: 'sales_lead' }), 'supervisor');
  assert.equal(resolvePerspective({ role: 'agent', supervisesInbox: true }), 'supervisor');
  assert.equal(
    resolvePerspective({ role: 'agent', permissions: ['inbox.approve_access'] }),
    'supervisor',
  );
  assert.equal(resolvePerspective({ role: 'agent', permissions: ['inboxes.manage'] }), 'employee');
  assert.equal(umbrellaName('admin'), 'الإدارة والإشراف');
  assert.equal(umbrellaName('supervisor'), 'الإشراف');
  assert.equal(umbrellaName('employee'), 'الإعدادات');
  assert.equal(umbrellaHomeHref('admin'), '/admin');
  assert.equal(umbrellaHomeHref('supervisor'), '/admin');
  assert.equal(umbrellaHomeHref('employee'), '/settings');
});

await check('scoping: admin sees his 15, supervisor his partial scope, employee personal only', () => {
  const admin = visibleSectionKeys('admin', ALL_ADMIN_KEYS);
  assert.equal(admin.length, 15);
  assert.ok(!admin.includes('access'), 'access is a supervisor section, not a 16th admin section');
  const sup = visibleSectionKeys('supervisor', []);
  assert.deepEqual(
    [...sup].sort(),
    ['access', 'admin_dashboard', 'audit', 'csat', 'inboxes', 'reports', 'staff'],
  );
  const emp = visibleSectionKeys('employee', ALL_ADMIN_KEYS);
  assert.deepEqual(emp, ['myspace', 'myappearance', 'myquiet', 'mynotifs']);
  // صفر أقسام إدارية للموظف حتى لو مُنح كل الصلاحيات
  for (const k of emp) {
    assert.equal(SECTION_META.find((s) => s.key === k)?.area, 'personal');
  }
});

await check('umbrella groups match the board per perspective', () => {
  assert.deepEqual(UMBRELLA_GROUPS.admin.map((g) => g.name), ['التشغيل', 'التنظيم', 'الفريق', 'النظام']);
  assert.deepEqual(UMBRELLA_GROUPS.supervisor.map((g) => g.name), ['التشغيل', 'الفريق', 'التقارير والتدقيق']);
  assert.deepEqual(UMBRELLA_GROUPS.employee.map((g) => g.name), ['مساحتي', 'تنبيهاتي']);
  const groupedAdmin = UMBRELLA_GROUPS.admin.flatMap((g) => g.keys);
  assert.equal(groupedAdmin.length, 15);
});

await check('drill-down: section paths resolve, homes and workspace do not', () => {
  assert.equal(sectionForPath('/admin/inboxes')?.key, 'inboxes');
  assert.equal(sectionForPath('/admin/access')?.key, 'access');
  assert.equal(sectionForPath('/admin/system')?.key, 'system');
  assert.equal(sectionForPath('/settings/appearance')?.key, 'myappearance');
  assert.equal(sectionForPath('/admin'), null);
  assert.equal(sectionForPath('/settings'), null);
  assert.equal(sectionForPath('/inbox'), null);
  assert.equal(sectionForPath('/module/staff'), null);
});

await check('one sidebar: AppShell swaps main nav for section nav, retired columns gone', () => {
  const shell = readSrc('components/layout/AppShell.tsx');
  assert.ok(shell.includes('sectionForPath(pathname)'), 'drill section resolved from path');
  assert.ok(shell.includes('<SectionSidebar'), 'section sidebar rendered');
  assert.ok(!shell.includes('InboxMgmtSidebar'), 'fix6 takeover sidebar retired');
  assert.ok(!fs.existsSync(path.join(SRC, 'components/navigation/InboxMgmtSidebar.tsx')));
  assert.ok(!fs.existsSync(path.join(SRC, 'components/settings/SettingsNav.tsx')), 'SettingsNav deleted');
  const sidebar = readSrc('components/navigation/Sidebar.tsx');
  assert.ok(sidebar.includes('مساحة الموظف'), 'workspace tab present');
  assert.ok(sidebar.includes('{umbrella}'), 'umbrella tab is role-named');
  assert.ok(!sidebar.includes("['super_admin', 'sales_lead', 'admin']"), 'old admin gate replaced by perspective');
});

await check('palette: grouping, query filter, recents scoped to visible items', () => {
  const items: PaletteItem[] = [
    { id: 'section:inboxes', group: 'الأقسام', label: 'الصناديق', href: '/admin/inboxes' },
    { id: 'section:myspace', group: 'الأقسام', label: 'مساحتي والتحفيز', href: '/settings/space' },
    { id: 'inbox:1', group: 'الصناديق', label: 'العمليات والحجوزات', href: '/admin/inboxes?tab=custom&inbox=1' },
    { id: 'staff:1', group: 'الموظفون', label: 'Denis', href: '/admin/staff' },
    { id: 'line:1', group: 'الخطوط', label: 'المبيعات 2', href: '/admin/channels' },
  ];
  const all = groupPaletteItems(items, '', ['staff:1', 'section:roles']);
  assert.equal(all[0].name, 'الأخيرة');
  assert.deepEqual(all[0].items.map((i) => i.id), ['staff:1'], 'recent outside scope never leaks');
  assert.deepEqual(all.slice(1).map((g) => g.name), ['الأقسام', 'الصناديق', 'الموظفون', 'الخطوط']);
  const filtered = groupPaletteItems(items, 'الصناديق', ['staff:1']);
  assert.ok(!filtered.some((g) => g.name === 'الأخيرة'), 'no recents while searching');
  assert.deepEqual(pushRecent(['a', 'b'], 'b'), ['b', 'a']);
  assert.equal(pushRecent(['1', '2', '3', '4', '5', '6', '7', '8'], '9').length, 8);
});

await check('palette component: keyboard, jump, perspective data sources', () => {
  const palette = readSrc('components/shell/CommandPalette.tsx');
  for (const k of ['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'scrollIntoView']) {
    assert.ok(palette.includes(k), `palette handles ${k}`);
  }
  assert.ok(palette.includes("perspective === 'employee'"), 'employee gets no admin data');
  assert.ok(palette.includes('supervisor_id === user?.id'), 'supervisor inboxes scoped to his own');
  assert.ok(palette.includes('guardNavigate'), 'jump passes the dirty guard');
  const ctx = readSrc('components/shell/ShellContext.tsx');
  assert.ok(ctx.includes("e.key.toLowerCase() === 'k'"), 'Ctrl+K/Cmd+K bound');
});

await check('dirty guard: snapshot incl. selections, three-choice decision', async () => {
  const initial = { tags: ['a', 'b'], csat: 'quick3', nested: { x: 1 } };
  const current = snapshotOf(initial);
  assert.equal(isSnapshotDirty(initial, current), false);
  current.tags.push('c');
  assert.equal(isSnapshotDirty(initial, current), true);
  assert.deepEqual(snapshotOf(initial).tags, ['a', 'b'], 'snapshot is a deep copy');

  let discarded = false;
  assert.equal(
    await resolveGuardedLeave({
      dirty: false,
      askChoice: async () => { throw new Error('must not ask when clean'); },
      save: async () => true,
      discard: () => { discarded = true; },
    }),
    true,
  );
  assert.equal(
    await resolveGuardedLeave({
      dirty: true, askChoice: async () => 'stay',
      save: async () => true, discard: () => { discarded = true; },
    }),
    false,
  );
  assert.equal(
    await resolveGuardedLeave({
      dirty: true, askChoice: async () => 'discard',
      save: async () => true, discard: () => { discarded = true; },
    }),
    true,
  );
  assert.equal(discarded, true);
  assert.equal(
    await resolveGuardedLeave({
      dirty: true, askChoice: async () => 'save',
      save: async () => false, discard: () => {},
    }),
    false,
    'failed save keeps the user in place',
  );
  const ctx = readSrc('components/shell/ShellContext.tsx');
  assert.ok(ctx.includes("confirmLabel: 'حفظ'"), 'guard asks save');
  assert.ok(ctx.includes("extraLabel: 'تجاهل التغييرات'"), 'guard asks discard');
  assert.ok(ctx.includes("cancelLabel: 'البقاء'"), 'guard asks stay');
  assert.ok(ctx.includes('تغييرات غير محفوظة'), 'quiet dirty indicator exists');
});

await check('guarded forms registered: identity, work time, quiet, signatures, protection, csat', () => {
  const files: [string, string][] = [
    ['components/shell/SystemSection.tsx', 'system-company-identity'],
    ['components/settings/WorkTimeSettings.tsx', 'work-time'],
    ['components/settings/QuietHoursSettings.tsx', 'quiet-hours-general'],
    ['components/signatures/SignaturePolicyPanel.tsx', 'signature-policy'],
    ['components/settings/CampaignProtectionSettings.tsx', 'campaign-protection'],
    ['components/settings/CsatTemplates.tsx', 'csat-templates'],
  ];
  for (const [rel, id] of files) {
    const text = readSrc(rel);
    assert.ok(text.includes('useGuardedForm'), `${rel} registers with the guard`);
    assert.ok(text.includes(id), `${rel} guard id ${id}`);
    assert.ok(text.includes('DirtyIndicator'), `${rel} shows the quiet indicator`);
  }
});

await check('system branches split per board, channels branches, access surface', () => {
  const system = SECTION_META.find((s) => s.key === 'system')!;
  assert.deepEqual(
    system.branches.map((b) => b.label),
    ['عام', 'المظهر والثيمات', 'إعدادات التحفيز', 'ساعات الهدوء', 'التكاملات والربط', 'سلة المحذوفات'],
  );
  const systemPage = readSrc('app/admin/system/page.tsx');
  assert.ok(!systemPage.includes("settings/page"), 'system no longer hosts the old centre');
  const channels = readSrc('app/admin/channels/page.tsx');
  assert.ok(channels.includes('LinesPanel') && channels.includes('CampaignProtectionSettings'));
  assert.ok(fs.existsSync(path.join(SRC, 'app/admin/access/page.tsx')), '/admin/access exists');
  const settingsHome = readSrc('app/settings/page.tsx');
  // الهيكلية 1.4: التحويل الأساسي 308 في middleware؛ بيت الموظف
  // يحتفظ بنقل عميل احتياطي من نفس حاسم legacyRedirects.
  assert.ok(settingsHome.includes('resolveLegacyRedirect'), 'legacy deep links land in new homes');
});

await check('mobile: more sheet is workspace + umbrella entry, no duplicated grids', () => {
  const bar = readSrc('components/mobile/MobileTabBar.tsx');
  assert.ok(bar.includes('umbrellaHomeHref(perspective)'), 'umbrella entry by perspective');
  assert.ok(!bar.includes('adminModules'), 'no admin grid duplicated in the sheet');
  const header = readSrc('components/mobile/MobileSectionHeader.tsx');
  assert.ok(header.includes('overflow-x-auto'), 'branch chips scroll');
  assert.ok(header.includes('maskImage'), 'edge fade on branch bar');
  assert.ok(header.includes('عودة إلى'), 'mobile back to umbrella home');
});

console.log(`tests/shell: ${passed} passed`);
if (process.exitCode) console.error('tests/shell: FAILURES above');
