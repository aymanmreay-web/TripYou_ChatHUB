/**
 * اختبارات حزمة مجموعة العرض + الجوال (أمر المالك 2026-12-01):
 * 1) دمج مجموعة العرض بمفتاح chat_jid وحده — مرة واحدة في أي نطاق،
 *    الإسناد لا يختفي من أي نسخة، الصورة/الاسم الحقيقيان يغلبان،
 *    غير المقروء يُجمع، والعدّادات لا تضاعف المجموعة.
 * 2) بوابة الحجم الحقيقي: 956 عنصراً خاماً بشكل البيانات الحية
 *    (مجموعات على خطين + فرديات) — الدمج والعدّ عند هذا الحجم.
 * 3) خيط مدمج: إزالة تكرار نفس الرسالة عبر الخطين (معرّفات مختلفة،
 *    بصمة محتوى قوية)، وعدم دمج رسالتين مختلفتين في الثانية نفسها،
 *    وجهة المُرسل لأي خط من خطوطنا (ومنها عبر participantAlt/@lid).
 * 4) خطة حذف المحادثة: المجموعة تُحذف نسخها كلها، والفردية صف خطها فقط.
 * التشغيل من جذر المستودع: node tests/displaygrp/run.mjs
 */
import {
  mergeDisplayGroups,
  mergeDisplayGroupCopies,
  planConversationDelete,
  ownLineDigitSet,
  isFallbackGroupTitle,
} from '../../apps/hub-web/src/lib/inbox/displayGroups';
import {
  buildSourceList,
  computeConversationCounts,
} from '../../apps/hub-web/src/lib/inbox/conversationList';
import {
  mapEvolutionMessages,
  rawCrossLineDedupKey,
  rawMediaState,
  rawSenderIsOwnLine,
} from '../../apps/hub-web/src/lib/inbox/messageMapping';
import type { ConversationItem } from '../../apps/hub-web/src/types';

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed++;
  else {
    failed++;
    console.error(`✗ ${label}\n  expected: ${e}\n  actual:   ${a}`);
  }
}
function ok(cond: boolean, label: string) {
  eq(cond, true, label);
}

const lineTitle = (n: string) =>
  n === 'Master' ? 'الخط الرئيسي' : n === 'Sells_2' ? 'المبيعات 2' : n;

let seq = 0;
function conv(partial: Partial<ConversationItem>): ConversationItem {
  seq++;
  return {
    id: `c${seq}`,
    chat_jid: `jid${seq}@s.whatsapp.net`,
    title: `محادثة ${seq}`,
    phone_or_jid: `+9639000000${seq}`,
    avatar_letter: 'م',
    unread_count: 0,
    is_group: false,
    line_id: 'Master',
    line_title: 'Master',
    last_message_text: 'مرحبا',
    last_message_at: '10:00',
    status: 'open',
    last_customer_message_timestamp: seq * 1000,
    ...partial,
  } as ConversationItem;
}

const TEST5 = '120363428819372052@g.us';

/* ── 1) دمج test5: نسختان على خطين، الإسناد على النسخة الأقدم ── */
{
  const older = conv({
    id: 'Sells_2__' + TEST5,
    chat_jid: TEST5,
    title: 'test5',
    is_group: true,
    line_id: 'Sells_2',
    unread_count: 2,
    last_customer_message_timestamp: 1000,
    assigned_staff_id: 'denis-id',
    assigned_staff_name: 'Denis',
  } as any);
  const newer = conv({
    id: 'Master__' + TEST5,
    chat_jid: TEST5,
    title: 'مجموعة (372052)',
    is_group: true,
    line_id: 'Master',
    unread_count: 3,
    last_customer_message_timestamp: 2000,
    avatar_url: 'https://example.com/test5.jpg',
  });
  const merged = mergeDisplayGroups([older, newer], lineTitle);
  eq(merged.length, 1, 'test5 تظهر مرة واحدة فقط');
  const m = merged[0];
  eq(m.id, `unified__${TEST5}`, 'معرّف العرض الموحّد بمفتاح المجموعة');
  eq((m as any).assigned_staff_id, 'denis-id', 'إسناد Denis من النسخة الأقدم لا يختفي');
  eq(m.assigned_staff_name, 'Denis', 'اسم المسند إليه محمول من النسخة الأخرى');
  eq(m.unread_count, 5, 'غير المقروء يُجمع من النسختين (لا يُضاعف العدد كمحادثتين)');
  eq(m.avatar_url, 'https://example.com/test5.jpg', 'الصورة الحقيقية تغلب');
  eq(m.title, 'test5', 'الاسم الحقيقي يغلب الاسم الاحتياطي المولّد');
  eq(m.available_lines, ['Sells_2', 'Master'], 'الخطوط العضوة كلها على عنصر العرض (ترتيب أول ظهور)');
  eq(m.line_id, 'Master', 'خط الأساس هو الأحدث نشاطاً');
}

/* ── أعلام القوائم باتحاد + التثبيت من أي نسخة ── */
{
  const a = conv({ chat_jid: TEST5, is_group: true, line_id: 'Master', is_pinned: false });
  const b = conv({ chat_jid: TEST5, is_group: true, line_id: 'Sells_2', is_pinned: true, is_trashed: true });
  const m = mergeDisplayGroupCopies([a, b], lineTitle);
  eq(m.is_pinned, true, 'التثبيت من أي نسخة يجعل العرض مثبّتاً');
  eq(m.is_trashed, true, 'سلة أي نسخة تُخفي العرض كله');
}

/* ── الفردية لا تُدمج أبداً (نفس العميل على خطين = عنصران) ── */
{
  const dmJid = '963999888777@s.whatsapp.net';
  const a = conv({ chat_jid: dmJid, line_id: 'Master' });
  const b = conv({ chat_jid: dmJid, line_id: 'Sells_2' });
  eq(mergeDisplayGroups([a, b], lineTitle).length, 2, 'الفردية تبقى منفصلة لكل خط');
}

/* ── 2) بوابة الحجم الحقيقي: 956 خاماً → مجموعات مرة واحدة ── */
{
  const raw: ConversationItem[] = [];
  // 400 مجموعة × خطان = 800 + 156 فردية = 956 (حجم القائمة الحية)
  for (let i = 0; i < 400; i++) {
    const jid = `12036300000${i}@g.us`;
    raw.push(conv({ chat_jid: jid, title: `مجموعة ${i}`, is_group: true, line_id: 'Master', unread_count: 1, last_customer_message_timestamp: 10000 + i * 2 }));
    raw.push(conv({ chat_jid: jid, title: `مجموعة ${i}`, is_group: true, line_id: 'Sells_2', unread_count: 2, last_customer_message_timestamp: 10000 + i * 2 + 1 }));
  }
  for (let i = 0; i < 156; i++) {
    raw.push(conv({ chat_jid: `96391111${i}@s.whatsapp.net`, line_id: i % 2 ? 'Master' : 'Sells_2' }));
  }
  eq(raw.length, 956, 'المدخل الخام 956 عنصراً');
  const source = buildSourceList(raw, 'all', lineTitle);
  eq(source.length, 556, 'بعد الدمج: 400 مجموعة + 156 فردية = 556');
  const counts = computeConversationCounts(source, { id: 'u1', full_name: 'أنا' }, Date.now());
  eq(counts.groups, 400, 'عدّاد المجموعات 400 لا 800');
  eq(counts.all, 556, 'عدّاد «الكل» من القائمة المدمجة نفسها');
  const g0 = source.find((c) => c.chat_jid === '120363000000@g.us');
  eq(g0?.unread_count, 3, 'غير مقروء المجموعة الأولى مجموع من نسختيها');
  // منظور خط واحد: المجموعة مرة واحدة أيضاً وخيطها يعرف خطيها
  const oneLine = buildSourceList(raw, 'Master', lineTitle);
  eq(oneLine.filter((c) => c.chat_jid === '120363000000@g.us').length, 1, 'منظور الخط الواحد: المجموعة مرة واحدة');
}

/* ── 3) الخيط المدمج: dedup + جهة المُرسل ── */
const OWN = ownLineDigitSet(['+963111111111', '963222222222']);
const MASTER = '963111111111';
const SELLS2 = '963222222222';
const PEER = '963333333333';

function rawMsg(partial: any): any {
  return {
    key: { id: partial.__id || 'K1', remoteJid: TEST5, fromMe: !!partial.__fromMe, participant: partial.__participant },
    messageTimestamp: 1764583200,
    pushName: 'مشارك',
    status: 'READ',
    message: { conversation: 'نص' },
    ...partial.rest,
    ...(partial.__participantAlt ? { key: { id: partial.__id || 'K1', remoteJid: TEST5, fromMe: !!partial.__fromMe, participant: partial.__participant, participantAlt: partial.__participantAlt } } : {}),
  };
}

{
  // نفس الصورة عبر الخطين بمعرّفين مختلفين وبنفس mediaKey — دليل المالك 02:18
  const img = { imageMessage: { caption: '', mediaKey: 'MEDIAKEY-ABC', mimetype: 'image/jpeg' } };
  const viaSells = rawMsg({ __id: 'AAA', __participant: `${SELLS2}@s.whatsapp.net`, rest: { message: img, _originInstance: 'Sells_2' } });
  const viaMasterSent = rawMsg({ __id: 'BBB', __fromMe: true, rest: { message: img, _originInstance: 'Sells_2' } });
  viaMasterSent.key.fromMe = true;
  const mapped = mapEvolutionMessages([viaSells, viaMasterSent], TEST5, 'Master', OWN);
  eq(mapped.length, 1, 'نفس الرسالة عبر الخطين تظهر مرة واحدة');
  eq(mapped[0].direction, 'out', 'رسالة خطّنا في جهة المُرسل');
  eq(mapped[0].line_id, 'Sells_2', 'الخط المالك الفعلي هو خط الإرسال');

  // رسالتان مختلفتان في الثانية نفسها (mediaKey مختلف) — لا دمج خاطئ
  const img2 = { imageMessage: { caption: '', mediaKey: 'MEDIAKEY-XYZ', mimetype: 'image/jpeg' } };
  const other = rawMsg({ __id: 'CCC', __participant: `${PEER}@s.whatsapp.net`, rest: { message: img2, _originInstance: 'Master' } });
  const mapped2 = mapEvolutionMessages([viaSells, other], TEST5, 'Master', OWN);
  eq(mapped2.length, 2, 'صورتان مختلفتان في الثانية نفسها تبقيان رسالتين');

  // رسالة نصية من المبيعات 2 تصل عبر الرئيسي كمشارك — صادرة رغم fromMe=false
  const txt = rawMsg({ __id: 'DDD', __participant: `${SELLS2}@s.whatsapp.net`, rest: { _originInstance: 'Master' } });
  const mapped3 = mapEvolutionMessages([txt], TEST5, 'Master', OWN);
  eq(mapped3[0].direction, 'out', 'نص المبيعات 2 عبر الرئيسي يظهر صادراً');

  // هوية @lid مع بديل هاتفي لخطّنا — صادرة عبر البديل
  const lid = rawMsg({ __id: 'EEE', __participant: '123456789@lid', __participantAlt: `${SELLS2}@s.whatsapp.net`, rest: { _originInstance: 'Master' } });
  ok(rawSenderIsOwnLine(lid, OWN), 'المشارك @lid يُعرَف خطّنا من بديله الهاتفي');
  eq(mapEvolutionMessages([lid], TEST5, 'Master', OWN)[0].direction, 'out', 'رسالة @lid لخطّنا صادرة');

  // رسالة عميل حقيقي تبقى واردة
  const peer = rawMsg({ __id: 'FFF', __participant: `${PEER}@s.whatsapp.net`, rest: { _originInstance: 'Master' } });
  eq(mapEvolutionMessages([peer], TEST5, 'Master', OWN)[0].direction, 'in', 'رسالة العميل واردة');

  // بلا بصمة قوية (صورة بلا mediaKey ولا تعليق) لا مفتاح احتياطي — لا دمج محفوف
  const noKey = rawMsg({ __id: 'GGG', __participant: `${PEER}@s.whatsapp.net`, rest: { message: { imageMessage: { mimetype: 'image/jpeg' } } } });
  eq(rawCrossLineDedupKey(noKey, OWN), null, 'بلا مميِّز قوي لا بصمة احتياطية');
}

/* ── 3b) التوأم القشري: قشرة فارغة بجانب نسخة المحتوى (شبح 02:18 — 19:03) ── */
{
  // (a) صورة كاملة من خطّنا + قشرة فارغة عبر الخط الثاني (نفس المرسل/الثانية/النوع) → واحدة
  const full = rawMsg({
    __id: 'HHH1', __fromMe: true,
    rest: { message: { imageMessage: { url: 'https://mmg.whatsapp.net/full.jpg', mimetype: 'image/jpeg' } }, _originInstance: 'Sells_2' },
  });
  const shell = rawMsg({
    __id: 'HHH2', __participant: `${SELLS2}@s.whatsapp.net`,
    rest: { message: { imageMessage: { mimetype: 'image/jpeg' } }, _originInstance: 'Master' },
  });
  eq(rawMediaState(full), 'content', 'النسخة الكاملة محتوى');
  eq(rawMediaState(shell), 'shell', 'نسخة الخط الثاني قشرة فارغة');
  eq(rawCrossLineDedupKey(shell, OWN), null, 'القشرة بلا بصمة قوية — البصمة وحدها لا تلتقطها');
  const merged = mapEvolutionMessages([shell, full], TEST5, 'Master', OWN);
  eq(merged.length, 1, 'الصورة وتوأمها القشري تظهران مرة واحدة');
  eq(merged[0].direction, 'out', 'المحفوظة هي نسخة المحتوى في جهة المُرسل');
  eq(merged[0].line_id, 'Sells_2', 'الخط المالك من نسخة المحتوى');

  // (a2) القشرة بهوية ‎@lid‎ بلا بديل هاتفي — تبقى توأماً لنسخة المحتوى الصادرة
  const shellLid = rawMsg({
    __id: 'HHH3', __participant: '9988776655@lid',
    rest: { message: { imageMessage: { mimetype: 'image/jpeg' } }, _originInstance: 'Master' },
  });
  eq(mapEvolutionMessages([shellLid, full], TEST5, 'Master', OWN).length, 1, 'قشرة ‎@lid‎ تُدمج مع نسخة المحتوى');

  // (b) صورتان حقيقيتان مختلفتان في الثانية نفسها ومن المرسل نفسه → لا دمج
  const imgA = rawMsg({
    __id: 'III1', __participant: `${PEER}@s.whatsapp.net`,
    rest: { message: { imageMessage: { url: 'https://mmg.whatsapp.net/a.jpg', mimetype: 'image/jpeg' } }, _originInstance: 'Master' },
  });
  const imgB = rawMsg({
    __id: 'III2', __participant: `${PEER}@s.whatsapp.net`,
    rest: { message: { imageMessage: { url: 'https://mmg.whatsapp.net/b.jpg', mimetype: 'image/jpeg' } }, _originInstance: 'Sells_2' },
  });
  eq(mapEvolutionMessages([imgA, imgB], TEST5, 'Master', OWN).length, 2, 'صورتان بمحتوى مختلف لا تُدمجان');

  // (c) قشرة وحيدة بلا توأم محتوى → تبقى ظاهرة ولا تُخفى
  const loneShell = rawMsg({
    __id: 'JJJ1', __participant: `${PEER}@s.whatsapp.net`,
    rest: { message: { imageMessage: { mimetype: 'image/jpeg' } }, _originInstance: 'Master' },
  });
  const loneMapped = mapEvolutionMessages([loneShell], TEST5, 'Master', OWN);
  eq(loneMapped.length, 1, 'قشرة بلا توأم محتوى تبقى');
  eq(loneMapped[0].direction, 'in', 'القشرة الوحيدة تحتفظ بجهتها');

  // (c2) قشرة من مشارك آخر في ثانية صورة حقيقية — مُرسل غير متوافق فلا حذف
  const peerShell = rawMsg({
    __id: 'JJJ2', __participant: `${PEER}@s.whatsapp.net`,
    rest: { message: { imageMessage: { mimetype: 'image/jpeg' } }, _originInstance: 'Master' },
  });
  eq(mapEvolutionMessages([peerShell, full], TEST5, 'Master', OWN).length, 2, 'قشرة مشارك آخر لا تُحذف بجانب صورتنا');
}

/* ── 4) خطة الحذف ── */
{
  const rows = [
    { id: 'r1', chat_jid: TEST5, instance: 'Master' },
    { id: 'r2', chat_jid: TEST5, instance: 'Sells_2' },
    { id: 'r3', chat_jid: '963999888777@s.whatsapp.net', instance: 'Master' },
    { id: 'r4', chat_jid: '963999888777@s.whatsapp.net', instance: 'Sells_2' },
  ];
  eq(planConversationDelete(rows, TEST5, 'Master').map((r) => r.id), ['r1', 'r2'], 'حذف المجموعة يشمل نسختي الخطين');
  eq(planConversationDelete(rows, '963999888777@s.whatsapp.net', 'Master').map((r) => r.id), ['r3'], 'حذف الفردية صف خطها فقط');
  ok(isFallbackGroupTitle('مجموعة (372052)'), 'العنوان المولّد احتياطي');
  ok(!isFallbackGroupTitle('test5'), 'الاسم الحقيقي ليس احتياطياً');
}

console.log(`\ndisplaygrp: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
