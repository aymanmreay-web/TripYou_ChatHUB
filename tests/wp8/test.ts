/**
 * اختبارات WP8 — G28/G29: تثبيت المحادثات (حدّ 10 بمشغّل قاعدة) وأرشفتها
 * لكل موظف + صلاحية chat.start.
 *
 * قبول الخطة: «موظف لا يرى تثبيت غيره، والحد 10 يُرفض من القاعدة» — هنا
 * يُنمذج المشغّل في القاعدة الوهمية بنفس ERRCODE (P0010) ويُتحقق أن
 * المسار يترجمه إلى رسالة عربية نظيفة (409) دون أي أثر خام، وأن العزل
 * بين الموظفين كامل في القراءة والكتابة، وأن رحلة الأرشفة تدور كاملة.
 * وعقود مصدرية على الهجرة 0015 ومرآة العقود وزر «جديدة».
 *
 * التشغيل من جذر المستودع: node tests/wp8/run.mjs
 */
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import * as pinsRoute from '../../apps/hub-web/src/app/api/conversations/pins/route';
import * as archivesRoute from '../../apps/hub-web/src/app/api/conversations/archives/route';
import {
  PIN_LIMIT,
  PIN_LIMIT_MESSAGE,
  isPinLimitError,
  validateChatInstanceInput,
} from '../../apps/hub-web/src/lib/inbox/pinsArchives';

/* ───────────────────────── أدوات ───────────────────────── */
let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed++;
  else { failed++; console.error(`✗ ${label}\n  expected: ${e}\n  actual:   ${a}`); }
}
function ok(cond: boolean, label: string) { eq(cond, true, label); }

function reset() {
  (globalThis as any).__DB = { conversations: [], pins: [], archives: [] };
}
function asStaff(staffId: string | null) {
  (globalThis as any).__AUTH = staffId ? { staffId } : null;
}
function req(method: string, body?: any) {
  return new NextRequest('http://localhost/api/conversations/x', {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function call(route: any, method: string, body?: any) {
  const res: any = await route[method](req(method, body));
  return { status: res.status, data: res.data ?? (await res.json()) };
}
const J = (n: number) => `9639000000${n}@s.whatsapp.net`;
const pin = (n: number) => call(pinsRoute, 'POST', { chat_jid: J(n), instance: 'Master' });
const unpin = (n: number) => call(pinsRoute, 'DELETE', { chat_jid: J(n), instance: 'Master' });
const listPins = async () => (await call(pinsRoute, 'GET')).data;
const archive = (n: number) => call(archivesRoute, 'POST', { chat_jid: J(n), instance: 'Master' });
const unarchive = (n: number) => call(archivesRoute, 'DELETE', { chat_jid: J(n), instance: 'Master' });
const listArchives = async () => (await call(archivesRoute, 'GET')).data;

/* ───────────────────────── المكتبة ───────────────────────── */
eq(PIN_LIMIT, 10, 'حد التثبيت 10 كما في الخطة');
ok(isPinLimitError(Object.assign(new Error('x'), { code: 'P0010' })), 'يُكتشف رفض المشغّل من ERRCODE');
ok(isPinLimitError(new Error('PIN_LIMIT_EXCEEDED')), 'يُكتشف رفض المشغّل من الرسالة');
eq(isPinLimitError(new Error('duplicate key')), false, 'أخطاء أخرى ليست رفض حدّ');
eq(validateChatInstanceInput({ chat_jid: 'a@x', instance: 'Master' }).ok, true, 'إدخال صالح يمر');
eq(validateChatInstanceInput({ chat_jid: 'a@x' }).ok, false, 'غياب instance يُرفض');
eq(validateChatInstanceInput({}).ok, false, 'جسم فارغ يُرفض');

/* ───────────────────────── التثبيت ───────────────────────── */
reset();
asStaff('staff-a');
eq((await pin(1)).status, 200, 'تثبيت أول محادثة ينجح');
let mine = await listPins();
eq(mine.data.length, 1, 'قائمتي فيها محادثة واحدة');
eq(mine.data[0].chat_jid, J(1), 'المثبّتة هي المحادثة المقصودة');
eq(mine.limit, 10, 'الرد يحمل الحد الأقصى');

asStaff('staff-b');
eq((await listPins()).data.length, 0, 'موظف آخر لا يرى تثبيت غيره (قبول الخطة)');

asStaff('staff-a');
eq((await pin(1)).status, 200, 'إعادة التثبيت نجاح صامت');
eq((await listPins()).data.length, 1, 'لا تكرار بعد إعادة التثبيت');

for (let n = 2; n <= 10; n++) eq((await pin(n)).status, 200, `تثبيت المحادثة ${n} ينجح`);
eq((await listPins()).data.length, 10, 'عشر مثبّتات — الحدّ ممتلئ بالضبط');

const over = await pin(11);
eq(over.status, 409, 'المحادثة 11 تُرفض');
eq(over.data.error, PIN_LIMIT_MESSAGE, 'الرفض بالرسالة العربية النظيفة');
ok(!String(over.data.error).includes('PIN_LIMIT_EXCEEDED') && !String(over.data.error).includes('P0010'),
  'لا أثر خاماً من Postgres في الرسالة');

eq((await pin(1)).status, 200, 'إعادة تثبيت القائمة عند الحدّ لا تُرفض');

asStaff('staff-b');
eq((await pin(1)).status, 200, 'موظف آخر يثبّت المحادثة نفسها ضمن حصّته');
eq((await listPins()).data.length, 1, 'حصّة الموظف الآخر مستقلة');

asStaff('staff-a');
eq((await unpin(1)).status, 200, 'إزالة التثبيت تنجح');
eq((await listPins()).data.length, 9, 'تسع بعد الإزالة');
eq((await pin(11)).status, 200, 'المحادثة 11 تُثبَّت بعد تحرير موضع');

eq((await call(pinsRoute, 'POST', { chat_jid: J(3) })).status, 400, 'طلب بلا instance يُرفض 400');
asStaff(null);
eq((await call(pinsRoute, 'GET')).status, 401, 'غير المسجّل يُرفض 401');

/* ───────────────────────── الأرشفة ───────────────────────── */
reset();
asStaff('staff-a');
eq((await archive(1)).status, 200, 'أرشفة محادثة تنجح');
let arch = await listArchives();
eq(arch.data.length, 1, 'أرشيفي فيه محادثة واحدة');
eq(arch.data[0].chat_jid, J(1), 'المؤرشفة هي المقصودة');
eq((await archive(1)).status, 200, 'إعادة الأرشفة نجاح صامت');
eq((await listArchives()).data.length, 1, 'لا تكرار في الأرشيف');
asStaff('staff-b');
eq((await listArchives()).data.length, 0, 'موظف آخر لا يرى أرشيف غيره');
asStaff('staff-a');
eq((await unarchive(1)).status, 200, 'إخراج من الأرشيف ينجح');
eq((await listArchives()).data.length, 0, 'الأرشيف فارغ — اكتملت الرحلة');
eq((await call(archivesRoute, 'POST', { instance: 'Master' })).status, 400, 'طلب بلا chat_jid يُرفض 400');

/* ───────────────────────── عقود مصدرية ───────────────────────── */
const root = process.cwd();
const migration = fs.readFileSync(
  path.join(root, 'db/migrations/0015_wp8_pins_archives_chat_start.sql'), 'utf8');
ok(migration.includes('create table if not exists hub.conversation_pins'), 'الهجرة تنشئ جدول التثبيت');
ok(migration.includes('create table if not exists hub.conversation_archives'), 'الهجرة تنشئ جدول الأرشفة');
ok(migration.includes('trg_conversation_pin_limit') && migration.includes("errcode = 'P0010'") && migration.includes('>= 10'),
  'مشغّل الحدّ 10 بـERRCODE موثّق في الهجرة');
ok(migration.includes('trg_unarchive_on_customer_message') && migration.includes('after update of last_customer_message_at'),
  'مشغّل الخروج من الأرشيف على عمود رسائل العملاء');
ok(migration.includes("'chat.start'") && migration.includes('security_invoker = true'),
  'الهجرة تحمل chat.start وقلب security_invoker');

const contracts = JSON.parse(fs.readFileSync(
  path.join(root, 'packages/contracts/permissions.json'), 'utf8'));
const chatStart = contracts.permissions.find((p: any) => p.key === 'chat.start');
ok(!!chatStart, 'مرآة العقود تحمل chat.start');
eq(chatStart?.group, 'inbox', 'chat.start في مجموعة inbox');
eq(chatStart?.super_only, false, 'chat.start قابلة للمنح من المصفوفة');

const inboxSrc = fs.readFileSync(
  path.join(root, 'apps/hub-web/src/components/desktop/inbox/NativeChatInbox.tsx'), 'utf8');
// WP10: زر «جديدة» انتقل مع الصف العلوي إلى InboxTopRow.tsx — أُعيد
// توجيه الفحصين إلى موطنه الجديد بنفس الصياغة والقصد.
const topRowSrc = fs.readFileSync(
  path.join(root, 'apps/hub-web/src/components/desktop/inbox/InboxTopRow.tsx'), 'utf8');
ok(topRowSrc.includes("can('chat.start')"), 'زر «جديدة» مربوط بإذن chat.start');
// WP9 reconciliation: نص سبب التعطيل انتقل إلى سجل AR (موطنه منذ WP3)
// وزر «جديدة» يعرضه عبر AR.newChat.noPermission لمن لا يملك الصلاحية —
// العقد بقي بمعناه: السبب موجود بنصّه ومربوط بالزر.
const arSrc = fs.readFileSync(
  path.join(root, 'apps/hub-web/src/lib/i18n/ar.ts'), 'utf8');
ok(arSrc.includes('لا تملك صلاحية بدء محادثة جديدة (chat.start)') &&
  topRowSrc.includes('AR.newChat.noPermission'),
  'سبب التعطيل بالصلاحية ظاهر لمن لا يملكها');

const questions = fs.readFileSync(path.join(root, 'coordination/QUESTIONS.md'), 'utf8');
ok(questions.includes('Q-027'), 'سطر Q-027 مسجّل في QUESTIONS');

console.log(`\nWP8 tests: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
