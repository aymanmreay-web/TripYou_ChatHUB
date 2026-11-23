/**
 * اختبارات تثبيت سلوك المرحلة 2: مكدّس التراكبات، خدمة التأكيد ask()،
 * تطبيع notify()، حبس التركيز، وترحيل الثيمات ومطابقة فئات globals.css.
 * التشغيل من جذر المستودع: node tests/overlay/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openEntry, closeEntry, topEntry, primaryEntry, type OverlayEntry } from '../../apps/hub-web/src/lib/overlay/stack';
import { normalizeAskOptions, validateAskOptions, canConfirmAsk } from '../../apps/hub-web/src/lib/overlay/ask';
import {
  normalizeNotify,
  pushNotify,
  MAX_VISIBLE_NOTIFICATIONS,
  NOTIFY_DEFAULT_DURATIONS,
  STICKY_DURATION_MS,
} from '../../apps/hub-web/src/lib/overlay/notify';
import { wrapFocusIndex, initialFocusIndex, FOCUSABLE_SELECTOR } from '../../apps/hub-web/src/lib/overlay/focus';
import { OVERLAY_TEXTS } from '../../apps/hub-web/src/lib/overlay/texts';
import { THEME_KEYS, LEGACY_THEME_MAP, migrateThemeKey, DEFAULT_THEME } from '../../apps/hub-web/src/lib/themes';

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

/* ── المكدّس: مستوى أولي واحد ─────────────────────────────── */
const d1: OverlayEntry = { id: 'd1', kind: 'dialog' };
const p1: OverlayEntry = { id: 'p1', kind: 'panel' };
const m1: OverlayEntry = { id: 'm1', kind: 'menu' };

check('فتح Dialog أول يبقيه وحده أولياً', () => {
  const r = openEntry([], d1);
  assert.equal(r.replacedId, null);
  assert.equal(primaryEntry(r.list)?.id, 'd1');
});

check('فتح Panel فوق Dialog يستبدله ويبلّغ بمعرّفه', () => {
  const r = openEntry([d1], p1);
  assert.equal(r.replacedId, 'd1');
  assert.deepEqual(r.list.map((e) => e.id), ['p1']);
});

check('Menu يطفو فوق الأولي دون استبداله ويصير القمة', () => {
  const r = openEntry([p1], m1);
  assert.equal(r.replacedId, null);
  assert.equal(topEntry(r.list)?.id, 'm1');
  assert.equal(primaryEntry(r.list)?.id, 'p1');
});

check('فتح أولي جديد يبقي الـMenu الطافي ويسقط الأولي القديم فقط', () => {
  const r = openEntry([p1, m1], d1);
  assert.equal(r.replacedId, 'p1');
  assert.deepEqual(r.list.map((e) => e.id), ['m1', 'd1']);
  assert.equal(topEntry(r.list)?.id, 'd1');
});

check('الإغلاق بمعرّف يزيل ذلك العنصر فقط', () => {
  assert.deepEqual(closeEntry([p1, m1], 'm1').map((e) => e.id), ['p1']);
  assert.deepEqual(closeEntry([p1, m1], 'غير-موجود').length, 2);
});

check('قمة مكدّس فارغ هي null', () => {
  assert.equal(topEntry([]), null);
  assert.equal(primaryEntry([]), null);
});

/* ── ask(): التطبيع والتحقق والتأكيد المكتوب ─────────────── */
check('تطبيع ask يملأ التسميات الافتراضية من ملف النصوص', () => {
  const n = normalizeAskOptions({ title: 'حذف العنصر؟' });
  assert.equal(n.confirmLabel, OVERLAY_TEXTS.confirm);
  assert.equal(n.cancelLabel, OVERLAY_TEXTS.cancel);
  assert.equal(n.danger, false);
  assert.equal(n.requireType, undefined);
});

check('تطبيع ask يقصّ الفراغات ويحفظ requireType', () => {
  const n = normalizeAskOptions({ title: '  تطهير؟ ', requireType: ' حذف ', danger: true });
  assert.equal(n.title, 'تطهير؟');
  assert.equal(n.requireType, 'حذف');
  assert.equal(n.danger, true);
});

check('تحقق ask يرفض غياب العنوان', () => {
  assert.equal(validateAskOptions({ title: '  ' }).length, 1);
  assert.equal(validateAskOptions({ title: 'عنوان' }).length, 0);
});

check('canConfirmAsk بلا requireType مفعّل دائماً', () => {
  assert.equal(canConfirmAsk(normalizeAskOptions({ title: 'x' }), ''), true);
});

check('canConfirmAsk مع requireType يطلب التطابق الحرفي بعد القص', () => {
  const n = normalizeAskOptions({ title: 'x', requireType: 'حذف' });
  assert.equal(canConfirmAsk(n, 'حذف'), true);
  assert.equal(canConfirmAsk(n, ' حذف '), true);
  assert.equal(canConfirmAsk(n, 'حذ'), false);
  assert.equal(canConfirmAsk(n, ''), false);
});

/* ── notify(): التطبيع والمدد والقائمة ───────────────────── */
check('تطبيع notify الافتراضي: info بمدة افتراضية وغير لاصق', () => {
  const n = normalizeNotify({ title: 'تم' });
  assert.equal(n.kind, 'info');
  assert.equal(n.toastKind, 'info');
  assert.equal(n.durationMs, NOTIFY_DEFAULT_DURATIONS.info);
  assert.equal(n.sticky, false);
});

check('banner لاصق: يُعرض info بمدة لاصقة', () => {
  const n = normalizeNotify({ title: 'النظام متوقف', kind: 'banner' });
  assert.equal(n.sticky, true);
  assert.equal(n.toastKind, 'info');
  assert.equal(n.durationMs, STICKY_DURATION_MS);
});

check('مدة notify الصريحة تُحترم وبحد أدنى 1000ms', () => {
  assert.equal(normalizeNotify({ title: 'x', durationMs: 9000 }).durationMs, 9000);
  assert.equal(normalizeNotify({ title: 'x', durationMs: 10 }).durationMs, 1000);
});

check('pushNotify يزيل التكرار ويحدّث الموضع', () => {
  const a = normalizeNotify({ title: 'أ' });
  const b = normalizeNotify({ title: 'ب' });
  const q = pushNotify(pushNotify([a], b), normalizeNotify({ title: 'أ' }));
  assert.equal(q.length, 2);
  assert.equal(q[q.length - 1].title, 'أ');
});

check('pushNotify لا يتجاوز الحد الأقصى ويسقط الأقدم', () => {
  let q: ReturnType<typeof normalizeNotify>[] = [];
  for (let i = 0; i < MAX_VISIBLE_NOTIFICATIONS + 3; i++) {
    q = pushNotify(q, normalizeNotify({ title: `ت${i}` }));
  }
  assert.equal(q.length, MAX_VISIBLE_NOTIFICATIONS);
  assert.equal(q[q.length - 1].title, `ت${MAX_VISIBLE_NOTIFICATIONS + 2}`);
});

/* ── التركيز: الالتفاف والابتداء ─────────────────────────── */
check('wrapFocusIndex يلتف عند الطرفين', () => {
  assert.equal(wrapFocusIndex(2, 1, 3), 0);
  assert.equal(wrapFocusIndex(0, -1, 3), 2);
  assert.equal(wrapFocusIndex(0, 1, 0), -1);
  assert.equal(wrapFocusIndex(-1, -1, 4), 3);
});

check('initialFocusIndex يفضّل autofocus ثم أول متاح', () => {
  assert.equal(initialFocusIndex([{ disabled: true }, { autoFocus: true }, {}]), 1);
  assert.equal(initialFocusIndex([{ disabled: true }, {}]), 1);
  assert.equal(initialFocusIndex([{ disabled: true }]), -1);
});

check('محدّد العناصر القابلة للتركيز يستثني المعطّلة', () => {
  assert.ok(FOCUSABLE_SELECTOR.includes('button:not([disabled])'));
  assert.ok(FOCUSABLE_SELECTOR.includes('[tabindex]:not([tabindex="-1"])'));
});

/* ── الثيمات: الترحيل ومطابقة globals.css ────────────────── */
check('ترحيل الثيمات القديمة إلى أسماء globals.css', () => {
  assert.equal(migrateThemeKey('theme-violet'), 'theme-purple');
  assert.equal(migrateThemeKey('theme-ocean'), 'theme-blue');
  assert.deepEqual(LEGACY_THEME_MAP, { 'theme-violet': 'theme-purple', 'theme-ocean': 'theme-blue' });
});

check('القيم الصالحة الحالية تبقى كما هي وغير المعروف يرجع للافتراضي', () => {
  for (const k of THEME_KEYS) assert.equal(migrateThemeKey(k), k);
  assert.equal(migrateThemeKey('theme-nope'), DEFAULT_THEME);
  assert.equal(migrateThemeKey(null), DEFAULT_THEME);
  assert.equal(migrateThemeKey(undefined), DEFAULT_THEME);
});

check('لكل مفتاح ثيم كتلة حقيقية في globals.css (× فاتح/داكن حيث يلزم)', () => {
  // يُشغَّل من جذر المستودع (node tests/overlay/run.mjs)؛ نبحث صعوداً احتياطاً.
  let root = process.cwd();
  while (!fs.existsSync(path.join(root, 'apps/hub-web/src/app/globals.css')) && path.dirname(root) !== root) {
    root = path.dirname(root);
  }
  const css = fs.readFileSync(path.join(root, 'apps/hub-web/src/app/globals.css'), 'utf8');
  assert.equal(THEME_KEYS.length, 7);
  for (const k of THEME_KEYS) {
    assert.ok(css.includes(`html.${k}`), `لا كتلة لـ ${k}`);
  }
  for (const k of ['theme-purple', 'theme-blue', 'theme-emerald', 'theme-sunset', 'theme-graphite', 'theme-glow']) {
    assert.ok(css.includes(`html.${k}.light`) || css.includes(`html.${k} .light`) || css.includes(`${k}.light`), `لا وضع فاتح لـ ${k}`);
    assert.ok(css.includes(`${k}.dark`), `لا وضع داكن لـ ${k}`);
  }
  // لا فئات وهمية بعد الإصلاح
  assert.ok(!css.includes('theme-violet'), 'globals.css يجب ألا يحتوي theme-violet');
  assert.ok(!css.includes('theme-ocean'), 'globals.css يجب ألا يحتوي theme-ocean');
  // رموز المرحلة 2 موجودة
  for (const tok of ['--d-fast', '--d-normal', '--d-slow', '--z-drawer', '--z-modal', '--z-menu', '--z-lightbox', '--z-toast']) {
    assert.ok(css.includes(tok), `الرمز ${tok} غائب من globals.css`);
  }
});

console.log(`tests/overlay: ${passed} passed`);
if (process.exitCode) console.error('tests/overlay: FAILURES above');
