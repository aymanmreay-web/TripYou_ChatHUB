/**
 * اختبارات WP9 — G27 (تحديد جماعي + إجراءات جماعية) و G28 (استهلاك
 * التثبيت/الأرشفة) و G29 (محادثة جديدة خلف chat.start).
 *
 * قبول الخطة المغطّى هنا:
 *  - لا محادثة مختلقة: رقم غير مسجّل على واتساب (422) أو فحص متعذّر
 *    (502) أو صيغة فاسدة (400) لا ينشئ أي صف؛ وموظف بلا chat.start
 *    يُرفض خادمياً (403) قبل أي فحص.
 *  - التنفيذ الجماعي مُجزّأ ولا يبكم: تحديد بحجم حقيقي (926) يكتمل
 *    بنتائج لكل عنصر، والفشل الجزئي يُجمَع ولا يوقف البقية.
 *  - عدّادات صادقة: المهملة لا تدخل أي تبويب/عدّاد، المؤرشفة في
 *    تبويبها فقط، المكتومة خارج «غير مقروءة» وعدّادها لهذا الموظف —
 *    وبيانات بلا أعلام تنتج العدّادات نفسها كما قبل WP9.
 *  - القوائم الشخصية معزولة لكل موظف ومفتاحها من جلسته فقط.
 *  - السلة للمدير الأعلى فقط خادمياً، ونتيجتها لكل عنصر، وتكرارها آمن.
 *
 * التشغيل من جذر المستودع: node tests/wp9/run.mjs
 */
import { NextRequest } from 'next/server';
import {
  normalizePhoneDigits,
  phoneToJid,
  validateStartInput,
  mapWhatsAppCheck,
} from '../../apps/hub-web/src/lib/inbox/newChat';
import {
  MUTE_ALWAYS,
  muteUntilFor,
  isMuteActive,
  normalizeMuteMap,
  applyMuteEntries,
  applyUnreadEntries,
  validateEntriesInput,
  mutesKeyFor,
  unreadKeyFor,
} from '../../apps/hub-web/src/lib/inbox/personalLists';
import * as bulk from '../../apps/hub-web/src/lib/inbox/bulkActions';
import {
  matchesFilterTab,
  computeConversationCounts,
  scopeConversations,
} from '../../apps/hub-web/src/lib/inbox/conversationList';
import * as startRoute from '../../apps/hub-web/src/app/api/conversations/start/route';
import * as checkRoute from '../../apps/hub-web/src/app/api/evolution/instances/[name]/check-number/route';
import * as trashRoute from '../../apps/hub-web/src/app/api/conversations/trash/route';
import * as mutesRoute from '../../apps/hub-web/src/app/api/inbox/mutes/route';
import * as unreadRoute from '../../apps/hub-web/src/app/api/inbox/unread-flags/route';
import { EvolutionError } from '../../apps/hub-web/src/lib/evolution';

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
  (globalThis as any).__DB = {
    lines: ['Master', 'Sells_2'],
    conversations: [],
    settings: new Map(),
    trash: [],
  };
  (globalThis as any).__AUDITS = [];
  (globalThis as any).__DENY_LINES = new Set();
  (globalThis as any).__EVO = null;
  (globalThis as any).__AUTH = null;
}
function asStaff(staffId: string, permissions: string[] = [], isSuper = false) {
  (globalThis as any).__AUTH = { staffId, permissions, isSuper };
}
function req(body?: any) {
  return new NextRequest('http://localhost/api/x', {
    method: 'POST',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function callPost(route: any, body?: any, params?: any) {
  const res: any = params ? await route.POST(req(body), params) : await route.POST(req(body));
  return { status: res.status, data: res.data ?? (await res.json()) };
}
async function callGet(route: any) {
  const res: any = await route.GET(req());
  return { status: res.status, data: res.data ?? (await res.json()) };
}
async function callPut(route: any, body?: any) {
  const res: any = await route.PUT(req(body));
  return { status: res.status, data: res.data ?? (await res.json()) };
}
const J = (n: number) => `9639000000${n}@s.whatsapp.net`;
const NOW = Date.parse('2026-11-24T12:00:00.000Z');

/* ─────────────────── newChat: تطبيع الرقم وصيغته ─────────────────── */
{
  eq(normalizePhoneDigits('+963 900 000 001'), '963900000001', 'تطبيع: يزيل + والمسافات');
  eq(normalizePhoneDigits('00963900000001'), '963900000001', 'تطبيع: يزيل بادئة 00');
  const good = phoneToJid('+963 900 000 001');
  ok(good.ok && good.jid === '963900000001@s.whatsapp.net', 'phoneToJid: رقم صالح → jid فردي');
  ok(!phoneToJid('').ok, 'phoneToJid: فراغ مرفوض');
  ok(!phoneToJid('123').ok, 'phoneToJid: قصير جداً مرفوض');
  ok(!phoneToJid('1'.repeat(20)).ok, 'phoneToJid: طويل جداً مرفوض');
  ok(!phoneToJid('120363427871075445@g.us').ok, 'phoneToJid: معرّف مجموعة مرفوض');
  const v = validateStartInput({ phone: '963900000001', instance: ' Master ', contact_name: '  عميل  ' });
  ok(v.ok && v.value.instance === 'Master' && v.value.contactName === 'عميل', 'validateStartInput: تقليم الخط والاسم');
  ok(!validateStartInput({ phone: '963900000001' }).ok, 'validateStartInput: بلا خط مرفوض');
  ok(!validateStartInput({ instance: 'Master', phone: 'abc' }).ok, 'validateStartInput: رقم فاسد مرفوض');
}

/* ─────────────────── newChat: رسم فحص واتساب ─────────────────── */
{
  eq(mapWhatsAppCheck([{ exists: true, jid: J(1), number: '963900000001' }], '963900000001').state, 'exists', 'فحص: مصفوفة مباشرة — موجود');
  eq(mapWhatsAppCheck([{ exists: false, number: '963900000001' }], '963900000001').state, 'missing', 'فحص: exists=false → غير مسجّل');
  eq(mapWhatsAppCheck({ response: [{ exists: true, number: '963900000001' }] }, '963900000001').state, 'exists', 'فحص: شكل response المغلّف');
  eq(mapWhatsAppCheck({ data: [{ exists: true, number: '963900000001' }] }, '963900000001').state, 'exists', 'فحص: شكل data المغلّف');
  eq(mapWhatsAppCheck([], '963900000001').state, 'unknown', 'فحص: مصفوفة فارغة = متعذّر لا «غير موجود»');
  eq(mapWhatsAppCheck({ weird: 1 }, '963900000001').state, 'unknown', 'فحص: شكل غريب = متعذّر');
  eq(mapWhatsAppCheck([{ number: '963900000001' }], '963900000001').state, 'unknown', 'فحص: بلا exists = متعذّر');
}

/* ─────────────────── personalLists: الكتم والأعلام ─────────────────── */
{
  eq(muteUntilFor('always', NOW), MUTE_ALWAYS, 'كتم دائم = always');
  eq(muteUntilFor('8h', NOW), new Date(NOW + 8 * 3600 * 1000).toISOString(), 'كتم 8 ساعات');
  eq(muteUntilFor('week', NOW), new Date(NOW + 7 * 24 * 3600 * 1000).toISOString(), 'كتم أسبوع');
  ok(isMuteActive(MUTE_ALWAYS, NOW), 'الدائم سارٍ دائماً');
  ok(!isMuteActive(new Date(NOW - 1000).toISOString(), NOW), 'المنتهي ليس كتماً');
  ok(!isMuteActive(undefined, NOW), 'غياب القيمة ليس كتماً');
  const cleaned = normalizeMuteMap(
    { [J(1)]: MUTE_ALWAYS, [J(2)]: new Date(NOW - 5000).toISOString(), bad: MUTE_ALWAYS, [J(3)]: 5 },
    NOW
  );
  eq(Object.keys(cleaned), [J(1)], 'normalizeMuteMap: يُسقط المنتهي والفاسد');
  const applied = applyMuteEntries({ [J(1)]: MUTE_ALWAYS }, { [J(2)]: muteUntilFor('8h', NOW), [J(1)]: null }, NOW);
  eq(Object.keys(applied), [J(2)], 'applyMuteEntries: إلغاء بـnull وإضافة');
  const flags = applyUnreadEntries({ [J(1)]: 'x' }, { [J(2)]: 'y', [J(1)]: null });
  eq(Object.keys(flags), [J(2)], 'applyUnreadEntries: مسح بـnull وإضافة');
  ok(validateEntriesInput({ entries: { [J(1)]: MUTE_ALWAYS } }, 'mute').ok, 'validateEntries: كتم دائم صالح');
  ok(!validateEntriesInput({ entries: { [J(1)]: 'not-a-date' } }, 'mute').ok, 'validateEntries: قيمة كتم فاسدة');
  ok(!validateEntriesInput({ entries: { 'no-at-sign': MUTE_ALWAYS } }, 'mute').ok, 'validateEntries: jid بلا @ مرفوض');
  ok(!validateEntriesInput({ entries: {} }, 'mute').ok, 'validateEntries: دفعة فارغة مرفوضة');
  ok(!validateEntriesInput({}, 'unread').ok, 'validateEntries: بلا entries مرفوض');
  eq(mutesKeyFor('s1'), 'inbox_mutes:s1', 'مفتاح الكتم لكل موظف');
  eq(unreadKeyFor('s1'), 'inbox_unread:s1', 'مفتاح الأعلام لكل موظف');
}

/* ─────────────────── bulkActions: تنفيذ مجزّأ صادق ─────────────────── */
{
  const targets: bulk.BulkTarget[] = Array.from({ length: 926 }, (_, i) => ({
    id: `Master__${J(i)}`,
    chat_jid: J(i),
    instance: 'Master',
    title: `عميل ${i}`,
    is_group: false,
  }));
  let calls = 0;
  const outcome = await bulk.runBulk(targets, async () => { calls++; });
  eq(calls, 926, 'runBulk: 926 هدفاً بحجم حقيقي — كلها تُنفَّذ');
  eq(outcome.okCount, 926, 'runBulk: okCount كامل عند نجاح الكل');
  eq(outcome.results.length, 926, 'runBulk: نتيجة لكل عنصر');

  let n = 0;
  const partial = await bulk.runBulk(targets.slice(0, 20), async (t) => {
    n++;
    if (t.chat_jid === J(3) || t.chat_jid === J(7)) throw new Error('سبب تجريبي');
  });
  eq(n, 20, 'runBulk: الفشل لا يوقف البقية');
  eq([partial.okCount, partial.failCount], [18, 2], 'runBulk: فشل جزئي يُجمَع بدقة');
  eq(partial.results.find((r) => !r.ok)?.error, 'سبب تجريبي', 'runBulk: سبب الفشل محفوظ');

  const sel = bulk.toggleSelected(new Set(['a']), 'b');
  eq(Array.from(sel).sort(), ['a', 'b'], 'toggleSelected: إضافة');
  eq(Array.from(bulk.toggleSelected(sel, 'a')), ['b'], 'toggleSelected: إزالة');
  const picked = bulk.targetsOf(targets, new Set([targets[5].id, targets[900].id]));
  eq(picked.map((t) => t.chat_jid), [J(5), J(900)], 'targetsOf: بترتيب القائمة');

  // trashConversations: رسم نتائج الخادم لكل عنصر بمفتاح jid|instance
  const fakeFetch = async () => ({
    ok: true,
    json: async () => ({
      results: [
        { chat_jid: J(1), instance: 'Master', ok: true },
        { chat_jid: J(2), instance: 'Master', ok: false, error: 'لا صف قاعدة' },
      ],
    }),
  });
  const trashOutcome = await bulk.trashConversations(fakeFetch as any, targets.slice(0, 3));
  eq(trashOutcome.okCount, 1, 'trashConversations: ناجح واحد من ثلاثة');
  eq(trashOutcome.results[2].ok, false, 'trashConversations: غياب نتيجة الخادم = فشل لا نجاح مدّعى');
}

/* ─────────────── conversationList: تبويبات وعدّادات WP9 ─────────────── */
{
  const mk = (patch: any) => ({
    id: 'x', chat_jid: J(1), title: 'عميل', is_group: false, status: 'open',
    unread_count: 0, line_id: 'Master', tags: [], last_customer_message_timestamp: NOW,
    ...patch,
  });
  const user = { id: 'u1', full_name: 'موظف' };
  ok(matchesFilterTab(mk({}), 'all', user, NOW), 'تبويب: عادية في «الكل»');
  ok(!matchesFilterTab(mk({ is_trashed: true }), 'all', user, NOW), 'تبويب: مهملة خارج «الكل»');
  ok(!matchesFilterTab(mk({ is_trashed: true }), 'archived', user, NOW), 'تبويب: مهملة خارج «المؤرشفة» أيضاً');
  ok(!matchesFilterTab(mk({ is_trashed: true }), 'unread', user, NOW), 'تبويب: مهملة خارج «غير مقروءة»');
  ok(matchesFilterTab(mk({ is_archived: true }), 'archived', user, NOW), 'تبويب: مؤرشفة في تبويبها');
  ok(!matchesFilterTab(mk({ is_archived: true }), 'all', user, NOW), 'تبويب: مؤرشفة خارج «الكل»');
  ok(!matchesFilterTab(mk({ is_archived: true, unread_count: 3 }), 'unread', user, NOW), 'تبويب: مؤرشفة خارج «غير مقروءة»');
  ok(matchesFilterTab(mk({ unread_count: 2 }), 'unread', user, NOW), 'تبويب: غير مقروءة عادية تدخل');
  ok(!matchesFilterTab(mk({ unread_count: 2, is_muted: true }), 'unread', user, NOW), 'تبويب: مكتومة خارج «غير مقروءة»');
  ok(matchesFilterTab(mk({ unread_count: 2, is_muted: true }), 'all', user, NOW), 'تبويب: مكتومة تبقى في «الكل»');

  const fixture = [
    mk({ id: 'a', unread_count: 1 }),
    mk({ id: 'b', unread_count: 2, is_muted: true }),
    mk({ id: 'c', is_archived: true }),
    mk({ id: 'd', is_trashed: true, unread_count: 5 }),
    mk({ id: 'e', is_group: true, chat_jid: '120@g.us' }),
  ];
  const counts = computeConversationCounts(fixture as any, user, NOW);
  eq(
    [counts.all, counts.unread, counts.archived, counts.direct, counts.groups],
    [3, 1, 1, 2, 1],
    'عدّادات: الكل بلا مهملة/مؤرشفة، غير مقروءة بلا مكتومة، المؤرشفة بعدّادها'
  );
  const plain = computeConversationCounts([mk({ id: 'a' }), mk({ id: 'b', unread_count: 1 })] as any, user, NOW);
  eq([plain.all, plain.unread, plain.archived], [2, 1, 0], 'عدّادات: بيانات بلا أعلام = سلوك ما قبل WP9');

  const scoped = scopeConversations(fixture as any, {
    currentInbox: null, inboxesList: [], selectedInboxId: 'all',
    user, isManager: true, isStaffWithoutInboxes: false, tagFilter: '',
  });
  eq(scoped.map((c: any) => c.id), ['a', 'b', 'c', 'e'], 'النطاق: المهملة تُستبعد من الجذر');
}

/* ─────────────── مسارات القوائم الشخصية: عزل لكل موظف ─────────────── */
{
  reset();
  eq((await callGet(mutesRoute)).status, 401, 'كتم: بلا جلسة 401');
  asStaff('staff-A');
  const put1 = await callPut(mutesRoute, { entries: { [J(1)]: MUTE_ALWAYS } });
  eq(put1.status, 200, 'كتم: PUT ناجح');
  eq(Object.keys((await callGet(mutesRoute)).data.data), [J(1)], 'كتم: GET يعيد كتم الموظف');
  asStaff('staff-B');
  eq(Object.keys((await callGet(mutesRoute)).data.data), [], 'كتم: موظف آخر لا يرى شيئاً');
  const bad = await callPut(mutesRoute, { entries: { 'bad-jid': MUTE_ALWAYS } });
  eq(bad.status, 400, 'كتم: jid فاسد 400');
  asStaff('staff-A');
  await callPut(mutesRoute, { entries: { [J(1)]: null } });
  eq(Object.keys((await callGet(mutesRoute)).data.data), [], 'كتم: إلغاء بـnull يمسح');

  const f1 = await callPut(unreadRoute, { entries: { [J(9)]: new Date(NOW).toISOString() } });
  eq(f1.status, 200, 'أعلام: PUT ناجح');
  eq(Object.keys((await callGet(unreadRoute)).data.data), [J(9)], 'أعلام: GET يعيد العلم');
  asStaff('staff-B');
  eq(Object.keys((await callGet(unreadRoute)).data.data), [], 'أعلام: عزل لكل موظف');
}

/* ─────────────── مسار البدء: لا محادثة مختلقة أبداً ─────────────── */
{
  reset();
  asStaff('staff-A', [], false);
  let r = await callPost(startRoute, { phone: '963900000001', instance: 'Master' });
  eq(r.status, 403, 'بدء: بلا chat.start → 403 قبل أي فحص');
  eq((globalThis as any).__DB.conversations.length, 0, 'بدء: الرفض لا ينشئ صفاً');

  asStaff('staff-A', ['chat.start'], false);
  r = await callPost(startRoute, { phone: 'abc', instance: 'Master' });
  eq(r.status, 400, 'بدء: صيغة فاسدة → 400');

  (globalThis as any).__DENY_LINES = new Set(['Master']);
  r = await callPost(startRoute, { phone: '963900000001', instance: 'Master' });
  eq(r.status, 403, 'بدء: خط بلا تصريح إرسال → رفض denyLine');
  (globalThis as any).__DENY_LINES = new Set();

  (globalThis as any).__EVO = async () => [{ exists: false, number: '963900000001' }];
  r = await callPost(startRoute, { phone: '963900000001', instance: 'Master' });
  eq(r.status, 422, 'بدء: رقم غير مسجّل على واتساب → 422');
  eq((globalThis as any).__DB.conversations.length, 0, 'بدء: غير المسجّل لا ينشئ صفاً');

  (globalThis as any).__EVO = async () => { throw new EvolutionError('down'); };
  r = await callPost(startRoute, { phone: '963900000001', instance: 'Master' });
  eq(r.status, 502, 'بدء: تعذّر الفحص → 502');
  eq((globalThis as any).__DB.conversations.length, 0, 'بدء: تعذّر الفحص لا ينشئ صفاً');

  (globalThis as any).__EVO = async () => [{ exists: true, jid: J(1), number: '963900000001' }];
  r = await callPost(startRoute, { phone: '963900000001', instance: 'Master', contact_name: 'عميل جديد' });
  eq(r.status, 200, 'بدء: رقم مسجّل → 200');
  eq(r.data.existed, false, 'بدء: جديد يُعلَّم existed=false');
  eq((globalThis as any).__DB.conversations.length, 1, 'بدء: صف واحد يُنشأ');
  eq((globalThis as any).__AUDITS.length, 1, 'بدء: التدقيق يُكتب مرة');
  eq((globalThis as any).__AUDITS[0].action, 'conversation.start', 'بدء: فعل التدقيق conversation.start');

  r = await callPost(startRoute, { phone: '963900000001', instance: 'Master' });
  eq(r.data.existed, true, 'بدء: تكرار البدء يعيد القائمة existed=true');
  eq((globalThis as any).__DB.conversations.length, 1, 'بدء: لا صف مكرر');
  eq((globalThis as any).__AUDITS.length, 1, 'بدء: لا تدقيق مكرر للقائمة');

  r = await callPost(startRoute, { phone: '963900000002', instance: 'NoSuchLine' });
  eq(r.status, 404, 'بدء: خط غير موجود في القاعدة → 404 لا إنشاء');
  eq((globalThis as any).__DB.conversations.length, 1, 'بدء: ما زال صف واحد فقط');
}

/* ─────────────── مسار فحص الرقم (خطوة النافذة) ─────────────── */
{
  reset();
  asStaff('staff-A', ['inbox.view'], false);
  (globalThis as any).__EVO = async () => [{ exists: true, jid: J(5), number: '963900000005' }];
  let r = await callPost(checkRoute, { number: '+963 900 000 005' }, { params: { name: 'Master' } });
  eq([r.status, r.data.exists], [200, true], 'فحص: موجود → exists=true');
  (globalThis as any).__EVO = async () => [{ exists: false, number: '963900000005' }];
  r = await callPost(checkRoute, { number: '963900000005' }, { params: { name: 'Master' } });
  eq(r.data.exists, false, 'فحص: غير مسجّل → exists=false');
  (globalThis as any).__EVO = async () => { throw new EvolutionError('down'); };
  r = await callPost(checkRoute, { number: '963900000005' }, { params: { name: 'Master' } });
  eq(r.status, 502, 'فحص: تعذّر → 502 لا حكم مختلق');
  r = await callPost(checkRoute, { number: '12' }, { params: { name: 'Master' } });
  eq(r.status, 400, 'فحص: صيغة فاسدة → 400');
}

/* ─────────────── مسار السلة: مدير أعلى فقط + نتائج فردية ─────────────── */
{
  reset();
  (globalThis as any).__DB.conversations.push(
    { id: 'conv-1', chat_jid: J(1), instance: 'Master', title: 'أ' },
    { id: 'conv-2', chat_jid: J(2), instance: 'Master', title: 'ب' }
  );
  asStaff('staff-A', [], false);
  let r = await callPost(trashRoute, { items: [{ chat_jid: J(1), instance: 'Master' }] });
  eq(r.status, 403, 'سلة: موظف عادي → 403 خادمياً');
  eq((globalThis as any).__DB.trash.length, 0, 'سلة: الرفض لا يكتب شيئاً');

  asStaff('boss', [], true);
  r = await callPost(trashRoute, {
    items: [
      { chat_jid: J(1), instance: 'Master', title: 'أ' },
      { chat_jid: J(2), instance: 'Master', title: 'ب' },
      { chat_jid: J(3), instance: 'Master', title: 'بلا صف' },
      { chat_jid: '', instance: 'Master' },
    ],
  });
  eq(r.status, 200, 'سلة: مدير أعلى → 200');
  eq(r.data.results.map((x: any) => x.ok), [true, true, false, false], 'سلة: نتيجة لكل عنصر (بلا صف/فاسد = فشل)');
  eq((globalThis as any).__DB.trash.length, 2, 'سلة: صفّا سجل فقط للناجحين');
  eq((globalThis as any).__AUDITS.filter((a: any) => a.action === 'conversation.bulk_trash').length, 1, 'سلة: تدقيق جماعي واحد');

  r = await callPost(trashRoute, { items: [{ chat_jid: J(1), instance: 'Master' }] });
  eq(r.data.results[0].ok, true, 'سلة: إعادة النقل آمنة (idempotent)');
  eq((globalThis as any).__DB.trash.length, 2, 'سلة: لا صف سجل مكرر');
  eq((globalThis as any).__DB.conversations.length, 2, 'سلة: صفوف المحادثات لا تُمسّ إطلاقاً');
}

console.log(`\nWP9: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
