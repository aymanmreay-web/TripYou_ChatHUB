/**
 * اختبارات تثبيت إصلاحَي المحادثة (2026-11-23):
 *
 * العيب 1 — لوحة المحادثة فارغة على الجوال والمؤلّف أعلى الشاشة:
 *   كان منطق تمرير المحادثة يستخدم scrollIntoView على مرساة نهاية القائمة،
 *   وتلك تمرّر كل الحاويات الأسلاف بما فيها المستند نفسه، فتسحب الصفحة
 *   كلها على الشاشات الضيقة (حيث مستند التطبيق أطول من منفذ العرض)
 *   وتزيح اللوحة عن مرآها رغم وجود الرسائل في DOM. الإصلاح: التمرير
 *   داخل حاوية الرسائل فقط (scrollTop/scrollTo على messagesContainerRef)،
 *   وتحصين سلسلة flex بـ min-h-0/min-w-0 حتى لا يعتمد صندوق اللوحة على
 *   المحتوى أو على حالة تمرير النافذة.
 *
 * العيب 2 — قائمة «خيارات المرسل» تحبس التفاعل:
 *   كانت قائمة يدوية (خلفية شفافة fixed بـ z-[180] وقائمة z-[190]) بلا أي
 *   معالج Escape وإغلاقها الوحيد نقرة على الخلفية الحاجبة. الإصلاح:
 *   ترحيلها إلى أساسيات قائمة التراكب الموحدة (Menu) — إغلاق بـEscape
 *   وبالنقر خارجها وسلّم طبقات --z-menu — مع بقاء الإجراءين كما هما.
 *
 * العقود على مستوى المصدر (نمط tests/responsive وtests/dialogs):
 * أي تراجع عن إصلاح يُفشل الاختبار المقابل بدل أن يمر بصمت.
 * التشغيل من جذر المستودع: node tests/fix-conversation/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel: string): string => {
  const p = path.join(ROOT, rel);
  assert.ok(fs.existsSync(p), `missing file: ${rel} (run from repo root)`);
  return fs.readFileSync(p, 'utf8');
};

const SRC = 'apps/hub-web/src';
const inbox = read(`${SRC}/components/desktop/inbox/NativeChatInbox.tsx`);
const messageList = read(`${SRC}/components/desktop/inbox/MessageList.tsx`);
const menuPrimitive = read(`${SRC}/components/overlay/Menu.tsx`);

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

// ── العيب 1: لا تمرير للمستند من داخل الصندوق ──
check('NativeChatInbox contains no scrollIntoView at all', () => {
  assert.ok(!inbox.includes('scrollIntoView'), 'scrollIntoView regressed into NativeChatInbox');
});

check('conversation scroll targets the messages container only (scrollTop/scrollTo)', () => {
  // WP10: منطق التمرير استُخرج إلى useMessagePolling.ts — أُعيد توجيه
  // الفحص إلى موطنه الجديد بنفس الصياغات والقصد.
  const polling = read(`${SRC}/components/desktop/inbox/useMessagePolling.ts`);
  assert.ok(polling.includes('scrollListToBottom'), 'container scroll helper missing');
  assert.ok(polling.includes('el.scrollTop = el.scrollHeight'), 'initial bottom scroll must set container scrollTop');
  assert.ok(
    polling.includes("el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })"),
    'follow-up bottom scroll must use container scrollTo'
  );
  assert.ok(polling.includes('messagesContainerRef'), 'scroll must go through messagesContainerRef');
});

check('pinned-message jump centers within the container, not the document', () => {
  // WP10: شريط الرسائل المثبتة استُخرج إلى PinnedMessagesBar.tsx —
  // أُعيد توجيه فحصَي القفز إلى موطنه الجديد بنفس الصياغة والقصد.
  const pinsBar = read(`${SRC}/components/desktop/inbox/PinnedMessagesBar.tsx`);
  assert.ok(pinsBar.includes('box.scrollTo('), 'pins jump must scroll the container');
  assert.ok(
    pinsBar.includes('el.getBoundingClientRect().top - box.getBoundingClientRect().top'),
    'pins jump must use container-relative delta math'
  );
});

// ── العيب 1: تحصين سلسلة flex ──
check('workspace flex child carries min-h-0', () => {
  assert.ok(
    inbox.includes('className="flex flex-1 min-h-0 overflow-hidden relative"'),
    'workspace must be flex flex-1 min-h-0 overflow-hidden relative'
  );
});

check('chat pane carries min-w-0 and min-h-0', () => {
  assert.ok(
    inbox.includes('flex-1 min-w-0 min-h-0 flex flex-col'),
    'chat pane must not be sized by its content min-content'
  );
});

check('message list scroll area carries min-h-0', () => {
  assert.ok(
    messageList.includes('flex-1 min-h-0 overflow-y-auto'),
    'MessageList root must be flex-1 min-h-0 overflow-y-auto'
  );
});

// ── العيب 2: قائمة المرسل على أساسيات التراكب الموحدة ──
check('sender menu renders through the overlay Menu primitive', () => {
  assert.ok(inbox.includes("import { Menu } from '../overlay/Menu';"), 'Menu import missing');
  assert.ok(inbox.includes('<Menu'), 'Menu element missing');
  assert.ok(inbox.includes('open={!!senderMenu}'), 'Menu open must be driven by senderMenu state');
  assert.ok(inbox.includes('onClose={() => setSenderMenu(null)}'), 'Menu onClose must clear senderMenu');
  assert.ok(inbox.includes('ariaLabel="خيارات المرسل"'), 'Menu aria label missing');
});

check('hand-rolled sender backdrop and off-scale z-indexes are gone', () => {
  assert.ok(!inbox.includes('z-[180]'), 'old backdrop z-[180] regressed');
  assert.ok(!inbox.includes('z-[190]'), 'old menu z-[190] regressed');
});

check('both sender actions survive verbatim (add contact + copy id)', () => {
  assert.ok(inbox.includes('إضافة كجهة اتصال'), 'add-contact action label missing');
  assert.ok(inbox.includes('نسخ معرف المرسل'), 'copy-id action label missing');
  assert.ok(inbox.includes("fetch('/api/contacts'"), 'add-contact must still POST /api/contacts');
  assert.ok(inbox.includes('تم نسخ المعرف'), 'copy confirmation toast missing');
  assert.ok(inbox.includes('navigator.clipboard.writeText(senderMenu.jid)'), 'copy must still write senderMenu.jid');
});

check('Menu primitive contract: Escape + outside pointerdown + --z-menu layer', () => {
  assert.ok(menuPrimitive.includes("e.key === 'Escape'"), 'Menu must close on Escape');
  assert.ok(menuPrimitive.includes("document.addEventListener('pointerdown'"), 'Menu must close on outside pointerdown');
  assert.ok(menuPrimitive.includes("document.addEventListener('keydown'"), 'Menu must listen for keydown');
  assert.ok(menuPrimitive.includes("zIndex: 'var(--z-menu)'"), 'Menu must sit on the --z-menu layer');
});

console.log(`fix-conversation: ${passed} checks passed`);
