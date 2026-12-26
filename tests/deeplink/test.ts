/**
 * اختبارات P16 — الرابط العميق ?chat=<jid> (إصلاح فتح المحادثة المسندة).
 *
 * الخلفية (تشخيص 2026-12-01): إشعار الإسناد يصل للموظف برابط
 * /inbox?chat=<jid>، لكن المستهلك الوحيد للباراميتر كان في طبقة سطح
 * المكتب — طبقة الجوال (useMobileInboxData) لم تقرأه أبداً فلا تفتح
 * المحادثة على الهاتف. وعلى سطح المكتب كانت مهلة 5 ثوانٍ في المراقب
 * تُسقط الهدف المعلّق إن تأخر تحميل القائمة عنها.
 *
 * تُثبّت هذه الاختبارات العقد الموحّد في lib/inbox/deepLink:
 * 1) ترتيب المطابقة: jid كامل → معرّف → لاحقة موحّدة → أرقام الهاتف.
 * 2) @lid يُفتح بالتطابق الدقيق قبل أي fallback رقمي.
 * 3) الحسم: انتظار أثناء التحميل/قبل اكتماله (لا إسقاط)، فتح عند
 *    الوجود بعد اكتمال التحميل، وخارج-النطاق عند الغياب بعده.
 * 4) قراءة الباراميتر وحذفه من الرابط بعد الاستهلاك.
 * 5) عقود مصدرية: المستهلك موصول في طبقة الجوال، ومهلة القتل أُزيلت
 *    من سطح المكتب، والمستهلك المكتبي يستخدم العقد نفسه.
 * التشغيل من جذر المستودع: node tests/deeplink/run.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  findDeepLinkTarget,
  resolveChatDeepLink,
  readChatDeepLinkParam,
  stripChatDeepLinkParam,
  DEEP_LINK_OUT_OF_SCOPE_MESSAGE,
} from '../../apps/hub-web/src/lib/inbox/deepLink';
import type { ConversationItem } from '../../apps/hub-web/src/types';

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed++;
  } else {
    failed++;
    console.error(`✗ ${label}\n  expected: ${e}\n  actual:   ${a}`);
  }
}
function ok(cond: boolean, label: string) {
  eq(cond, true, label);
}

const conv = (id: string, chat_jid: string): ConversationItem =>
  ({ id, chat_jid }) as ConversationItem;

/* ─── 1) ترتيب المطابقة ─── */
{
  const a = conv('Sells_2__111@s.whatsapp.net', '111@s.whatsapp.net');
  const b = conv('Master__222@s.whatsapp.net', '222@s.whatsapp.net');
  const list = [a, b];

  eq(findDeepLinkTarget(list, '111@s.whatsapp.net')?.id, a.id, 'مطابقة jid كامل');
  eq(findDeepLinkTarget(list, 'Master__222@s.whatsapp.net')?.id, b.id, 'مطابقة المعرّف نفسه');
  eq(findDeepLinkTarget(list, '  111@S.WHATSAPP.NET ')?.id, a.id, 'المطابقة لا حساسية لحالة الأحرف/المسافات');

  // لاحقة المعرّف الموحّد: صفّ بمعرّف unified__<jid> و jid مختلف
  const u = conv('unified__333@s.whatsapp.net', '999@lid');
  eq(findDeepLinkTarget([u], '333@s.whatsapp.net')?.id, u.id, 'مطابقة لاحقة unified__');

  // الأولوية: jid الكامل يسبق تطابق المعرّف لصفّ آخر
  const byId = conv('444@s.whatsapp.net', '555@s.whatsapp.net');
  const byJid = conv('Master__444@s.whatsapp.net', '444@s.whatsapp.net');
  eq(
    findDeepLinkTarget([byId, byJid], '444@s.whatsapp.net')?.chat_jid,
    '444@s.whatsapp.net',
    'الترتيب: jid الكامل قبل المعرّف'
  );

  // fallback الأرقام: هدف بأرقام مجردة يطابق jid الهاتف
  const phone = conv('Sells_2__966548540410@s.whatsapp.net', '966548540410@s.whatsapp.net');
  eq(findDeepLinkTarget([phone], '966548540410')?.id, phone.id, 'fallback أرقام الهاتف (هدف رقمي مجرد)');
  eq(findDeepLinkTarget([phone], '+966 548 540 410')?.id, phone.id, 'fallback الأرقام يتجاهل التنسيق');

  // أرقام قصيرة (< 7) لا تُفعّل الـ fallback
  const shorty = conv('x__99912345@s.whatsapp.net', '99912345@s.whatsapp.net');
  eq(findDeepLinkTarget([shorty], '12345'), undefined, 'أرقام أقصر من 7 لا تطابق بالـ fallback');

  eq(findDeepLinkTarget(list, '000@s.whatsapp.net'), undefined, 'غياب كامل → undefined');
  eq(findDeepLinkTarget(list, ''), undefined, 'هدف فارغ → undefined');
}

/* ─── 2) @lid: التطابق الدقيق قبل الـ fallback الرقمي ─── */
{
  const LID = '43980549013566@lid'; // محادثة Denis المسندة فعلياً
  const phoneFirst = conv('Sells_2__43980549013566@s.whatsapp.net', '43980549013566@s.whatsapp.net');
  const lidConv = conv('Sells_2__43980549013566@lid', LID);

  // مرشّح الـ fallback الرقمي يسبق صفّ الـ lid في القائمة — الدقيق ينتصر رغم ذلك
  eq(
    findDeepLinkTarget([phoneFirst, lidConv], LID)?.chat_jid,
    LID,
    '@lid: التطابق الدقيق ينتصر على مرشّح الأرقام السابق له في القائمة'
  );
  // بلا صفّ lid: الـ fallback الرقمي يعمل كما كان (سلوك موثّق لا كسر)
  eq(
    findDeepLinkTarget([phoneFirst], LID)?.chat_jid,
    '43980549013566@s.whatsapp.net',
    '@lid بلا صفّ دقيق → fallback الأرقام'
  );
  // والحسم الكامل يفتح صفّ الـ lid نفسه
  const res = resolveChatDeepLink({
    wanted: LID,
    loadingChats: false,
    listLoaded: true,
    conversations: [phoneFirst, lidConv],
  });
  eq(res.action, 'open', '@lid: الحسم = فتح');
  eq(res.action === 'open' ? res.target.chat_jid : null, LID, '@lid: الهدف المفتوح هو صفّ الـ lid');
}

/* ─── 3) الحسم: انتظار/فتح/خارج النطاق ─── */
{
  const target = conv('Sells_2__111@s.whatsapp.net', '111@s.whatsapp.net');
  const other = conv('Master__222@s.whatsapp.net', '222@s.whatsapp.net');
  const W = '111@s.whatsapp.net';

  eq(resolveChatDeepLink({ wanted: null, loadingChats: false, listLoaded: true, conversations: [target] }).action, 'idle', 'لا هدف → idle');

  // الباراميتر وصل قبل اكتمال التحميل: انتظار… ثم فتح بعد الاكتمال
  eq(resolveChatDeepLink({ wanted: W, loadingChats: true, listLoaded: false, conversations: [] }).action, 'wait', 'أثناء التحميل الأول → انتظار (لا إسقاط)');
  eq(resolveChatDeepLink({ wanted: W, loadingChats: false, listLoaded: false, conversations: [] }).action, 'wait', 'بعد التحميل وقبل علامة الاكتمال → انتظار');
  const after = resolveChatDeepLink({ wanted: W, loadingChats: false, listLoaded: true, conversations: [other, target] });
  eq(after.action, 'open', 'بعد اكتمال التحميل والهدف موجود → فتح');
  eq(after.action === 'open' ? after.target.id : null, target.id, 'الفتح يستهدف الصفّ الصحيح');

  // الهدف يظهر في قائمة الكاش أثناء تحديث جارٍ → فتح فوري (سلوك سطح المكتب المحفوظ)
  eq(resolveChatDeepLink({ wanted: W, loadingChats: true, listLoaded: false, conversations: [target] }).action, 'open', 'موجود في القائمة الحالية رغم تحميل جارٍ → فتح');

  // غياب بعد الاكتمال → خارج النطاق (رسالة لا صمت)؛ وقبله → انتظار لا حكم مبكر
  eq(resolveChatDeepLink({ wanted: W, loadingChats: false, listLoaded: true, conversations: [other] }).action, 'miss', 'غائب بعد اكتمال التحميل → خارج النطاق');
  eq(resolveChatDeepLink({ wanted: W, loadingChats: false, listLoaded: true, conversations: [] }).action, 'miss', 'قائمة محمّلة فارغة → خارج النطاق');
  eq(resolveChatDeepLink({ wanted: W, loadingChats: true, listLoaded: true, conversations: [other] }).action, 'wait', 'غائب لكن تحديث جارٍ → انتظار لا حكم مبكر');
  eq(resolveChatDeepLink({ wanted: W, loadingChats: false, listLoaded: false, conversations: [other] }).action, 'wait', 'غائب وقبل أي اكتمال → انتظار');

  eq(
    DEEP_LINK_OUT_OF_SCOPE_MESSAGE,
    'لم تُوجد المحادثة في نطاق صندوقك الحالي — افتح صندوقها أو خطها',
    'نص رسالة خارج النطاق مطابق لنص سطح المكتب حرفياً'
  );
}

/* ─── 4) قراءة الباراميتر وحذفه من الرابط ─── */
{
  let replacedUrl = '';
  (globalThis as any).window = {
    location: {
      search: '?chat=43980549013566%40lid&from=notif',
      href: 'https://hub.example/inbox?chat=43980549013566%40lid&from=notif',
    },
    history: {
      replaceState: (_a: unknown, _b: unknown, url: string) => { replacedUrl = url; },
    },
  };
  eq(readChatDeepLinkParam(), '43980549013566@lid', 'قراءة باراميتر chat مفكوك الترميز');
  stripChatDeepLinkParam();
  ok(replacedUrl.length > 0, 'الحذف يستخدم history.replaceState (بلا إعادة تحميل)');
  ok(!new URL(replacedUrl).searchParams.has('chat'), 'الباراميتر حُذف من الرابط بعد الاستهلاك');
  eq(new URL(replacedUrl).searchParams.get('from'), 'notif', 'بقية الباراميترات محفوظة');

  (globalThis as any).window = {
    location: { search: '?from=notif', href: 'https://hub.example/inbox?from=notif' },
    history: { replaceState: () => {} },
  };
  eq(readChatDeepLinkParam(), null, 'لا باراميتر → null');
  delete (globalThis as any).window;
  eq(readChatDeepLinkParam(), null, 'بلا window (خادم) → null بلا انهيار');
}

/* ─── 5) عقود مصدرية: التوصيل في الطبقتين وإزالة مهلة القتل ─── */
{
  const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'hub-web', 'src');
  const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

  const mobile = read('components/mobile/useMobileInboxData.ts');
  ok(mobile.includes('readChatDeepLinkParam()'), 'الجوال: التقاط الباراميتر عند الإقلاع');
  ok(mobile.includes('resolveChatDeepLink'), 'الجوال: المستهلك يستخدم عقد الحسم الموحّد');
  ok(mobile.includes('selectConversation(res.target)'), 'الجوال: الفتح عبر selectConversation نفسها');
  ok(mobile.includes('DEEP_LINK_OUT_OF_SCOPE_MESSAGE'), 'الجوال: رسالة خارج النطاق عند الغياب');
  ok(mobile.includes('stripChatDeepLinkParam()'), 'الجوال: حذف الباراميتر بعد الاستهلاك');
  ok(mobile.includes('chatsLoadCompletedRef.current = true'), 'الجوال: علامة اكتمال التحميل تُضبط في fetchChats');

  const desktopHook = read('components/desktop/inbox/useInboxData.ts');
  ok(desktopHook.includes('resolveChatDeepLink'), 'سطح المكتب: المستهلك يستخدم عقد الحسم الموحّد');
  ok(desktopHook.includes('chatsLoadCompletedRef.current = true'), 'سطح المكتب: علامة اكتمال التحميل تُضبط في fetchChats');

  const desktopComp = read('components/desktop/inbox/NativeChatInbox.tsx');
  ok(!desktopComp.includes('مهلة فشل'), 'سطح المكتب: تعليق مهلة الفشل القديم أُزيل');
  ok(!desktopComp.includes('}, 5000);'), 'سطح المكتب: مؤقّت الخمس ثوانٍ القاتل أُزيل من المراقب');
  ok(desktopComp.includes('pendingChatDeepLink'), 'سطح المكتب: التقاط/مراقبة الرابط ما زالت قائمة');
}

console.log(`\nDEEPLINK (P16): ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
