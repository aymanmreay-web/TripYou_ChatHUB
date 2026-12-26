/**
 * اختبارات WP10 (تنظيف النوافذ/التراكبات + تفكيك NativeChatInbox +
 * معيار اتساق النوافذ) — فحوص مصدرية تثبّت:
 *  1) لا تراكبات يدوية الصنع في سطح الصندوق (لا fixed inset-0 خارج
 *     بدائيات التراكب، ولا استيراد لـ Modal القديم، والملف محذوف).
 *  2) مكوّنا المعيار الجديد (WindowHeader + Lightbox) موجودان ومصدَّران
 *     من components/overlay.
 *  3) NativeChatInbox ≤ 1500 سطر (كان 6168 قبل WP10).
 *  4) نوافذ الصندوق المستخرجة على Dialog/Panel/Menu الموحّدة، وPurgeConfirm
 *     على Dialog بترويسة WindowHeader (ج-12).
 *  5) الخطافات المستخرجة موجودة والملف الأب يستخدمها.
 * التشغيل من جذر المستودع: node tests/wp10/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'apps/hub-web/src');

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

function read(rel: string): string {
  return fs.readFileSync(path.join(SRC, rel), 'utf8');
}

function walkTsx(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkTsx(p));
    else if (ent.name.endsWith('.tsx') || ent.name.endsWith('.ts')) out.push(p);
  }
  return out;
}

// ── 1) لا تراكبات يدوية في سطح الصندوق ──
const inboxFiles = walkTsx(path.join(SRC, 'components/desktop/inbox'));
const groupFiles = walkTsx(path.join(SRC, 'components/groups'));

check('WP10: لا خلفيات يدوية (fixed inset-0) في components/desktop/inbox و components/groups', () => {
  for (const f of [...inboxFiles, ...groupFiles]) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!src.includes('fixed inset-0'), `${path.basename(f)} يحتوي fixed inset-0 يدوياً`);
  }
});

check('WP10: لا z-index رقمياً صريحاً (z-[...]) في سطح الصندوق', () => {
  for (const f of [...inboxFiles, ...groupFiles]) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/z-\[\d+\]/.test(src), `${path.basename(f)} يحتوي z-[...] يدوياً`);
  }
});

check('WP10: Modal القديم محذوف ولا أحد يستورده', () => {
  assert.ok(!fs.existsSync(path.join(SRC, 'components/desktop/inbox/Modal.tsx')), 'Modal.tsx ما زال موجوداً');
  for (const f of walkTsx(SRC)) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!src.includes("inbox/Modal'") && !src.includes("from './Modal'"), `${f} يستورد Modal القديم`);
  }
});

// ── 2) معيار اتساق النوافذ ──
check('WP10: WindowHeader موجود ومصدَّر من overlay/index', () => {
  const wh = read('components/overlay/WindowHeader.tsx');
  assert.ok(wh.includes('export function WindowHeader'), 'WindowHeader غير معرّف');
  assert.ok(wh.includes('WindowTone'), 'أنواع النغمات مفقودة');
  const idx = read('components/overlay/index.ts');
  assert.ok(idx.includes('WindowHeader'), 'WindowHeader غير مصدَّر من index');
});

check('WP10: Lightbox موجود ومصدَّر ويستخدم رمز --z-lightbox وحبس التركيز', () => {
  const lb = read('components/overlay/Lightbox.tsx');
  assert.ok(lb.includes('export function Lightbox'), 'Lightbox غير معرّف');
  assert.ok(lb.includes('--z-lightbox'), 'لا يستخدم رمز الطبقة الموحّد');
  assert.ok(lb.includes('useFocusTrap'), 'لا يستخدم حبس التركيز');
  const idx = read('components/overlay/index.ts');
  assert.ok(idx.includes('Lightbox'), 'Lightbox غير مصدَّر من index');
});

check('WP10: Menu يدعم وضع flush للمحتوى الغني (شبكة إيموجي/منتقي ردود)', () => {
  const menu = read('components/overlay/Menu.tsx');
  assert.ok(menu.includes('flush'), 'خاصية flush مفقودة من Menu');
});

// ── 3) حجم الملف الأب ──
check('WP10: NativeChatInbox.tsx لا يتجاوز 1500 سطر (كان 6168)', () => {
  const lines = read('components/desktop/inbox/NativeChatInbox.tsx').split('\n').length;
  assert.ok(lines <= 1500, `الملف ${lines} سطراً — فوق السقف`);
});

// ── 4) النوافذ المستخرجة على النظام الموحّد ──
const dialogWindows = [
  'QuietHoursConfirmDialog', 'LineBlockDialog', 'ForwardBulkDialog',
  'PinDurationDialog', 'AttachmentSendDialog', 'BatchSendDialog',
  'ForwardMessageDialog', 'LockPinDialog', 'RequestAccessDialog',
];
for (const w of dialogWindows) {
  check(`WP10: ${w} على Dialog الموحّد بترويسة WindowHeader`, () => {
    const src = read(`components/desktop/inbox/${w}.tsx`);
    assert.ok(src.includes("from '../overlay/Dialog'"), 'لا يستورد Dialog');
    assert.ok(src.includes('WindowHeader'), 'لا يستخدم WindowHeader');
    assert.ok(!src.includes('fixed inset-0'), 'يحتوي تراكباً يدوياً');
  });
}

check('WP10: FavoritesDrawer على Panel الموحّد بتبويباته', () => {
  const src = read('components/desktop/inbox/FavoritesDrawer.tsx');
  assert.ok(src.includes("from '../overlay/Panel'"), 'لا يستورد Panel');
  assert.ok(src.includes('WindowHeader'), 'لا يستخدم WindowHeader');
  assert.ok(src.includes('tabs='), 'التبويبات غير مربوطة بـ Panel');
});

check('WP10: MediaLightbox على Lightbox الموحّد', () => {
  const src = read('components/desktop/inbox/MediaLightbox.tsx');
  assert.ok(src.includes("from '../overlay/Lightbox'"), 'لا يستورد Lightbox');
});

check('WP10: محرر وسوم المحادثة (ConversationActions) على Menu الموحّد', () => {
  const src = read('components/desktop/inbox/ConversationActions.tsx');
  assert.ok(src.includes("from '../overlay/Menu'"), 'لا يستورد Menu');
  assert.ok(!src.includes('fixed inset-0'), 'ما زالت الخلفية اليدوية موجودة');
});

check('WP10: ترويسات BulkActionBar و NewChatDialog و CreateGroupModal على WindowHeader', () => {
  for (const rel of ['components/desktop/inbox/BulkActionBar.tsx', 'components/desktop/inbox/NewChatDialog.tsx', 'components/groups/CreateGroupModal.tsx']) {
    const src = read(rel);
    assert.ok(src.includes('WindowHeader'), `${rel} لا يستخدم WindowHeader`);
    assert.ok(!src.includes("inbox/Modal'") && !src.includes("from '../inbox/Modal'"), `${rel} ما زال على Modal القديم`);
  }
});

check('WP10: GroupDetailsDrawer على Dialog الموحّد (ج-6)', () => {
  const src = read('components/groups/GroupDetailsDrawer.tsx');
  assert.ok(src.includes("from '../overlay/Dialog'"), 'لا يستورد Dialog');
  assert.ok(!src.includes('Modal'), 'ما زالت بقايا Modal موجودة');
});

check('WP10 (ج-12): PurgeConfirm على Dialog بترويسة WindowHeader', () => {
  const src = read('components/trash/PurgeConfirm.tsx');
  assert.ok(src.includes("from '../overlay/Dialog'"), 'لا يستورد Dialog');
  assert.ok(src.includes('WindowHeader'), 'ترويسته ليست على المعيار');
  assert.ok(src.includes('حذف نهائي لا رجعة فيه'), 'عنوان الحذف النهائي مفقود');
});

// ── 5) الخطافات المستخرجة ──
const hooks = [
  'useInboxData', 'useFavorites', 'useConversationTags', 'useWp6Interactions',
  'useMessagePolling', 'useConversationOps', 'useSendPipeline',
  'useAttachments', 'useMessageActions',
];
for (const h of hooks) {
  check(`WP10: الخطاف ${h} موجود والأب يستخدمه`, () => {
    assert.ok(fs.existsSync(path.join(SRC, `components/desktop/inbox/${h}.ts`)), `${h}.ts مفقود`);
    const parent = read('components/desktop/inbox/NativeChatInbox.tsx');
    assert.ok(parent.includes(h), `الأب لا يستخدم ${h}`);
  });
}

console.log(`tests/wp10: ${passed} passed`);
