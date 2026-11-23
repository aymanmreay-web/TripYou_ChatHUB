/**
 * اختبارات وحدة HUB-101: دوال التواريخ (منطقة زمنية)، التصفية/التجميع، والصلاحيات.
 * التشغيل من جذر المستودع: node tests/tasks/run.mjs
 */
import assert from 'node:assert/strict';
import {
  startOfDayInTz,
  addLocalDays,
  localDayKey,
  parseSmartDue,
  stripDueWords,
  groupTasks,
  dueInfo,
  isOverdue,
} from '../../apps/hub-web/src/lib/tasks/dates';
import {
  canManageAll,
  canAssignToOthers,
  taskVisibleTo,
  resolveScope,
  canEditTask,
  canCancelTask,
} from '../../apps/hub-web/src/lib/tasks/permissions';
import { validateCreateTask, validatePatchTask, validateListQuery } from '../../apps/hub-web/src/lib/tasks/validation';
import type { Task } from '../../apps/hub-web/src/lib/tasks/types';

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

const DAMASCUS = 'Asia/Damascus'; // UTC+3 حالياً
const RIYADH = 'Asia/Riyadh'; // UTC+3
const NOW = new Date('2026-11-23T09:00:00Z'); // 12:00 في دمشق/الرياض

// ── التواريخ والمناطق الزمنية ─────────────────────────────
check('startOfDayInTz دمشق = 21:00Z أمس', () => {
  assert.equal(startOfDayInTz(NOW, DAMASCUS).toISOString(), '2026-11-22T21:00:00.000Z');
});
check('startOfDayInTz الرياض يساوي دمشق صيفاً/شتاءً هنا', () => {
  assert.equal(startOfDayInTz(NOW, RIYADH).toISOString(), '2026-11-22T21:00:00.000Z');
});
check('localDayKey', () => {
  assert.equal(localDayKey(NOW, DAMASCUS), '2026-11-23');
  assert.equal(localDayKey(new Date('2026-11-22T22:30:00Z'), DAMASCUS), '2026-11-23');
  assert.equal(localDayKey(new Date('2026-11-22T22:30:00Z'), 'UTC'), '2026-11-22');
});
check('addLocalDays يعبر حدود الشهر', () => {
  const d = addLocalDays(new Date('2026-11-30T10:00:00Z'), 1, DAMASCUS);
  assert.equal(localDayKey(d, DAMASCUS), '2026-12-01');
});
check('parseSmartDue: غداً مع وقت', () => {
  const iso = parseSmartDue('متابعة الحجز غداً 10:30', DAMASCUS, NOW);
  assert.equal(iso, '2026-11-24T07:30:00.000Z'); // 10:30 دمشق
});
check('parseSmartDue: اليوم بلا وقت = 18:00 محلي', () => {
  assert.equal(parseSmartDue('اتصال اليوم', DAMASCUS, NOW), '2026-11-23T15:00:00.000Z');
});
check('parseSmartDue: تاريخ صريح', () => {
  assert.equal(parseSmartDue('اجتماع 2026-12-01', RIYADH, NOW), '2026-12-01T15:00:00.000Z');
  assert.equal(parseSmartDue('اجتماع 01/12/2026', RIYADH, NOW), '2026-12-01T15:00:00.000Z');
});
check('parseSmartDue: نص بلا موعد = null (لا تخمين)', () => {
  assert.equal(parseSmartDue('مهمة عادية بلا موعد', DAMASCUS, NOW), null);
});
check('stripDueWords يزيل عبارات الموعد ويبقي العنوان', () => {
  assert.equal(stripDueWords('متابعة الحجز غداً 10:30'), 'متابعة الحجز');
});

// ── التجميع والتصفية ──────────────────────────────────────
const mkTask = (partial: Partial<Task>): Task => ({
  id: Math.random().toString(36).slice(2),
  title: 'مهمة',
  description: null,
  status: 'open',
  priority: 3,
  assignee_id: 'me',
  creator_id: 'me',
  due_at: null,
  conversation_id: null,
  contact_id: null,
  created_at: '2026-11-20T00:00:00Z',
  updated_at: '2026-11-20T00:00:00Z',
  ...partial,
});

check('groupTasks: متأخرة/اليوم/الأسبوع/لاحقاً/بلا موعد/مغلقة', () => {
  const tasks = [
    mkTask({ due_at: '2026-11-22T10:00:00Z' }), // أمس محلياً
    mkTask({ due_at: '2026-11-23T08:00:00Z' }), // اليوم
    mkTask({ due_at: '2026-11-26T08:00:00Z' }), // هذا الأسبوع
    mkTask({ due_at: '2026-12-20T08:00:00Z' }), // لاحقاً
    mkTask({}), // بلا موعد
    mkTask({ status: 'done', due_at: '2026-11-22T10:00:00Z' }), // مغلقة رغم موعدها الماضي
  ];
  const g = groupTasks(tasks, DAMASCUS, NOW);
  assert.equal(g.overdue.length, 1);
  assert.equal(g.today.length, 1);
  assert.equal(g.week.length, 1);
  assert.equal(g.later.length, 1);
  assert.equal(g.noDue.length, 1);
  assert.equal(g.closed.length, 1);
});
check('isOverdue لا ينطبق على المنجزة', () => {
  assert.equal(isOverdue(mkTask({ due_at: '2026-11-20T00:00:00Z' }), DAMASCUS, NOW), true);
  assert.equal(isOverdue(mkTask({ status: 'done', due_at: '2026-11-20T00:00:00Z' }), DAMASCUS, NOW), false);
});
check('dueInfo: نبرة متأخرة/اليوم', () => {
  assert.equal(dueInfo(mkTask({ due_at: '2026-11-20T00:00:00Z' }), DAMASCUS, NOW).tone, 'overdue');
  assert.equal(dueInfo(mkTask({ due_at: '2026-11-23T08:00:00Z' }), DAMASCUS, NOW).tone, 'today');
  assert.equal(dueInfo(mkTask({}), DAMASCUS, NOW).tone, 'none');
});

// ── الصلاحيات ─────────────────────────────────────────────
const agent = { staffId: 'agent', permissions: ['tasks.view', 'tasks.create'] };
const assigner = { staffId: 'lead', permissions: ['tasks.view', 'tasks.create', 'tasks.assign'] };
const manager = { staffId: 'boss', permissions: ['tasks.view', 'tasks.manage_all'] };
const mine = mkTask({ assignee_id: 'agent', creator_id: 'lead' });
const foreign = mkTask({ assignee_id: 'other', creator_id: 'other2' });

check('taskVisibleTo: لا تسريب بين الموظفين', () => {
  assert.equal(taskVisibleTo(mine, agent), true);
  assert.equal(taskVisibleTo(foreign, agent), false);
  assert.equal(taskVisibleTo(foreign, manager), true);
});
check('resolveScope: all لغير المدير مرفوض', () => {
  assert.equal(resolveScope('all', agent).ok, false);
  assert.equal(resolveScope('all', manager).ok, true);
  assert.equal(resolveScope('mine', agent).ok, true);
  assert.equal(resolveScope('bogus', agent).ok, false);
});
check('canEditTask: إسناد لثالث يتطلب tasks.assign', () => {
  const own = mkTask({ assignee_id: 'agent', creator_id: 'agent' });
  assert.equal(canEditTask(own, agent, { changingAssigneeTo: 'other' }), false);
  assert.equal(canEditTask(own, { staffId: 'agent', permissions: ['tasks.view', 'tasks.assign'] }, { changingAssigneeTo: 'other' }), true);
  assert.equal(canEditTask(own, agent, { changingAssigneeTo: 'agent' }), true);
  assert.equal(canEditTask(foreign, agent), false);
});
check('canCancelTask: المنشئ أو مدير الكل فقط', () => {
  assert.equal(canCancelTask(mine, agent), false); // مسند إليه فقط
  assert.equal(canCancelTask(mine, assigner), true); // المنشئ lead
  assert.equal(canCancelTask(foreign, manager), true);
});
check('canManageAll / canAssignToOthers', () => {
  assert.equal(canManageAll(manager), true);
  assert.equal(canManageAll(agent), false);
  assert.equal(canAssignToOthers(assigner), true);
  assert.equal(canAssignToOthers(agent), false);
});

// ── التحقق من المدخلات ────────────────────────────────────
check('validateCreateTask: عنوان مفقود/أولوية خاطئة/معرّف خاطئ', () => {
  assert.equal(validateCreateTask({}).ok, false);
  assert.equal(validateCreateTask({ title: 'x', priority: 9 }).ok, false);
  assert.equal(validateCreateTask({ title: 'x', assignee_id: 'not-a-uuid' }).ok, false);
  const ok = validateCreateTask({ title: '  مهمة  ', priority: 1 });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.value.title, 'مهمة');
});
check('validatePatchTask: حالة خاطئة مرفوضة، وحقول فارغة مرفوضة', () => {
  assert.equal(validatePatchTask({ status: 'weird' }).ok, false);
  assert.equal(validatePatchTask({}).ok, false);
  assert.equal(validatePatchTask({ status: 'done' }).ok, true);
});
check('validateListQuery: ترقيم محدود وفلتر حالة', () => {
  const q1 = validateListQuery(new URLSearchParams('page_size=500'));
  assert.equal(q1.ok, true);
  if (q1.ok) assert.equal(q1.value.page_size, 100);
  assert.equal(validateListQuery(new URLSearchParams('status=nope')).ok, false);
});

console.log(`tests/tasks: ${passed} passed${process.exitCode ? ' (with failures)' : ''}`);
