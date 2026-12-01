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
import fs from 'node:fs';
import {
  mergeDisplayGroups,
  mergeDisplayGroupCopies,
  mergeGroupMemberRows,
  planConversationDelete,
  ownLineDigitSet,
  isFallbackGroupTitle,
} from '../../apps/hub-web/src/lib/inbox/displayGroups';
import {
  buildSourceList,
  computeConversationCounts,
  scopeConversations,
} from '../../apps/hub-web/src/lib/inbox/conversationList';
import {
  mapEvolutionMessages,
  rawCrossLineDedupKey,
  rawMediaState,
  rawSenderIsOwnLine,
} from '../../apps/hub-web/src/lib/inbox/messageMapping';
import { resolveDisplayMessage } from '../../apps/hub-web/src/lib/inbox/messageDisplay';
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

/* ── 3c) توأم النص: توقيع ملصوق بنسخة واحدة + ‎@lid‎ (دليل المالك 19:06) ── */
{
  const SIG = 'أيمن مريعي · ● · واتساب المبيعات 2';
  // (a) نسخة الإرسال تحمل التوقيع ملصوقاً ونسخة الخط الآخر بلا توقيع → واحدة، والتوقيع يظهر
  const sentSigned = rawMsg({
    __id: 'KKK1', __fromMe: true,
    rest: { message: { conversation: `m\n\n${SIG}` }, _originInstance: 'Sells_2' },
  });
  const recvPlain = rawMsg({
    __id: 'KKK2', __participant: `${SELLS2}@s.whatsapp.net`,
    rest: { message: { conversation: 'm' }, _originInstance: 'Master' },
  });
  const mergedA = mapEvolutionMessages([recvPlain, sentSigned], TEST5, 'Master', OWN);
  eq(mergedA.length, 1, 'توأم النص بمعرّفين مختلفين وتوقيع بنسخة واحدة يظهر مرة واحدة');
  eq(mergedA[0].direction, 'out', 'توأم النص في جهة المُرسل');
  const dispA = resolveDisplayMessage(mergedA[0]);
  eq(dispA.body, 'm', 'نص العرض بعد فصل التوقيع هو النص الأصلي');
  eq(dispA.signature, SIG, 'التوقيع يظهر على الرسالة المدمجة');

  // (a2) الفائز بلا توقيع والمحذوفة تحمل التوقيع → الناجي يرث النص الكامل
  const sentPlain = rawMsg({
    __id: 'KKK3', __fromMe: true,
    rest: { message: { conversation: 's' }, _originInstance: 'Sells_2' },
  });
  const recvSigned = rawMsg({
    __id: 'KKK4', __participant: `${SELLS2}@s.whatsapp.net`,
    rest: { message: { conversation: `s\n\n${SIG}` }, _originInstance: 'Master' },
  });
  const mergedA2 = mapEvolutionMessages([sentPlain, recvSigned], TEST5, 'Master', OWN);
  eq(mergedA2.length, 1, 'توأم النص (ترتيب معكوس) يظهر مرة واحدة');
  eq(resolveDisplayMessage(mergedA2[0]).signature, SIG, 'الناجي بلا التوقيع يرث توقيع النسخة المحذوفة');

  // (b) نصّان مختلفان فعلاً في الثانية نفسها من المرسل نفسه → يبقيان
  const tS = rawMsg({ __id: 'LLL1', __fromMe: true, rest: { message: { conversation: 's' }, _originInstance: 'Sells_2' } });
  const tM = rawMsg({ __id: 'LLL2', __fromMe: true, rest: { message: { conversation: 'm' }, _originInstance: 'Sells_2' } });
  eq(mapEvolutionMessages([tS, tM], TEST5, 'Master', OWN).length, 2, 'نصّان مختلفان في الثانية نفسها يبقيان رسالتين');

  // (c) تكرار متعمّد: النص نفسه مرتين في الثانية نفسها — لا يمكن تمييزه عن التوأم فيُدمج (مقايضة مقبولة وموثّقة)
  const dup1 = rawMsg({ __id: 'MMM1', __fromMe: true, rest: { message: { conversation: 'ok' }, _originInstance: 'Sells_2' } });
  const dup2 = rawMsg({ __id: 'MMM2', __fromMe: true, rest: { message: { conversation: 'ok' }, _originInstance: 'Sells_2' } });
  eq(mapEvolutionMessages([dup1, dup2], TEST5, 'Master', OWN).length, 1, 'تكرار نفس النص بنفس الثانية يُدمج كالتوأم (مقايضة موثّقة)');

  // (d) توأم ‎@lid‎ بلا بديل هاتفي بجانب نسخة ‎'me'‎ → يُدمج فيها
  const lidTwin = rawMsg({
    __id: 'NNN1', __participant: '123456789012@lid',
    rest: { message: { conversation: 's' }, _originInstance: 'Master' },
  });
  const meCopy = rawMsg({
    __id: 'NNN2', __fromMe: true,
    rest: { message: { conversation: 's' }, _originInstance: 'Sells_2' },
  });
  const mergedD = mapEvolutionMessages([lidTwin, meCopy], TEST5, 'Master', OWN);
  eq(mergedD.length, 1, 'توأم ‎@lid‎ بلا بديل يُدمج مع نسخة خطّنا');
  eq(mergedD[0].direction, 'out', 'توأم ‎@lid‎ المدمج في جهة المُرسل');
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

/* ── 5) أعضاء مجموعة العرض: لا ازدواج بالخط (دليل المالك 19:11) ── */
{
  const copyA = [
    { participant_jid: '966548540410@s.whatsapp.net', phone_number: '966548540410', participant_name: 'Eng. Ayman Mreay II ResvBAR', is_admin: false, is_super_admin: false, is_our_line: true, our_line_title: 'المبيعات 2', instance_name: 'Sells_2', display_name: null, avatar_url: null },
    { participant_jid: '963962128616@s.whatsapp.net', phone_number: '963962128616', participant_name: 'Ayman Mreay', is_admin: true, is_super_admin: true, is_our_line: false, our_line_title: null, instance_name: 'Sells_2', display_name: null, avatar_url: null },
    { participant_jid: '966554125782@s.whatsapp.net', phone_number: '966554125782', participant_name: 'ResvBAR', is_admin: false, is_super_admin: false, is_our_line: true, our_line_title: 'المبيعات 2', instance_name: 'Sells_2', display_name: null, avatar_url: null },
  ];
  const copyB = [
    { participant_jid: '966548540410@s.whatsapp.net', phone_number: '966548540410', participant_name: 'Eng. Ayman Mreay II ResvBAR', is_admin: true, is_super_admin: false, is_our_line: true, our_line_title: 'الرئيسي', instance_name: 'Master', display_name: null, avatar_url: null },
    { participant_jid: '963962128616@s.whatsapp.net', phone_number: '963962128616', participant_name: 'Ayman Mreay', is_admin: false, is_super_admin: false, is_our_line: false, our_line_title: null, instance_name: 'Master', display_name: null, avatar_url: null },
    { participant_jid: '966554125782@s.whatsapp.net', phone_number: '966554125782', participant_name: 'ResvBAR', is_admin: false, is_super_admin: false, is_our_line: false, our_line_title: null, instance_name: 'Master', display_name: null, avatar_url: null },
  ];
  const mergedMembers = mergeGroupMemberRows([...copyA, ...copyB]);
  eq(mergedMembers.length, 3, 'أعضاء نسختَي الخطين (3+3) يظهرون 3 لا 6');
  const eng = mergedMembers.find((m) => m.phone_number === '966548540410');
  eq(eng?.is_admin, true, 'رتبة المشرف تُحفظ إن حملتها أي نسخة');
  const ayman = mergedMembers.find((m) => m.phone_number === '963962128616');
  eq(ayman?.is_super_admin, true, 'رتبة المشرف العام تُحفظ من نسختها');
  eq(mergedMembers.filter((m) => m.phone_number === '966554125782').length, 1, 'رقم خطّنا يظهر صفاً واحداً لا صفّين بشارتين');
}

/* ── 6) لا خطّ في أسطح القراءة (تصحيح المالك 19:12) — عقود مصدرية ── */
{
  const panel = fs.readFileSync('apps/hub-web/src/components/inbox/ConversationInfoPanel.tsx', 'utf8');
  ok(!panel.includes('label={T.line}'), 'لوحة التفاصيل بلا صفّ «الخط»');
  ok(!panel.includes('label={T.sharedLines}'), 'لوحة التفاصيل بلا صفّ «خطوط مشتركة»');
  const mobileChat = fs.readFileSync('apps/hub-web/src/components/mobile/MobileConversation.tsx', 'utf8');
  ok(!mobileChat.includes('getLineDisplayTitle(conv.line_id)\n                  : `${conv.phone_or_jid}'), 'ترويسة المجموعة في الجوال لا تسقط لاسم خط');
  ok(mobileChat.includes(": 'مجموعة'"), 'ترويسة المجموعة في الجوال تسقط إلى «مجموعة» فقط');
}

/* ── 7) أحكام المالك 19:15–19:16: توقيع المجموعات بزرّ، والحذف سلةً فقط بصلاحية دور، والتثبيت شخصي ── */
{
  // الحذف = سلة فقط: مسار /delete لا يحمل أي حذف فعلي من الجداول
  const delRoute = fs.readFileSync('apps/hub-web/src/app/api/conversations/delete/route.ts', 'utf8');
  ok(!/delete\s+from\s+hub\./i.test(delRoute), 'مسار الحذف لا يحذف أي صف فعلياً (سلة فقط)');
  ok(delRoute.includes('trash_registry'), 'مسار الحذف يكتب إدخالات السلة لكل النسخ');
  ok(delRoute.includes("requirePermission(req, 'inbox.delete')"), 'مسار الحذف محكوم بصلاحية inbox.delete');

  // مسار السلة الجماعي محكوم بنفس الصلاحية (قابلة للمنح من إعدادات الأدوار)
  const trashRoute = fs.readFileSync('apps/hub-web/src/app/api/conversations/trash/route.ts', 'utf8');
  ok(trashRoute.includes("requirePermission(req, 'inbox.delete')"), 'مسار السلة محكوم بصلاحية inbox.delete');
  ok(!/delete\s+from\s+hub\./i.test(trashRoute), 'مسار السلة لا يحذف أي صف فعلياً');

  // الكتالوج: الصلاحية موجودة وحسّاسة وافتراضياً للمدير الأعلى فقط
  const perms = JSON.parse(fs.readFileSync('packages/contracts/permissions.json', 'utf8'));
  const del = (perms.permissions as any[]).find((p) => p.key === 'inbox.delete');
  ok(!!del, 'كتالوج الصلاحيات يحمل inbox.delete');
  eq(del?.super_only, true, 'inbox.delete افتراضياً للمدير الأعلى فقط (super_only)');
  eq(del?.group, 'inbox', 'inbox.delete ضمن مجموعة المحادثات');
  const roles = JSON.parse(fs.readFileSync('packages/contracts/roles.json', 'utf8'));
  const grantedElsewhere = (roles.roles as any[]).some(
    (r) => r.key !== 'super_admin' && Array.isArray(r.perms) && r.perms.includes('inbox.delete')
  );
  eq(grantedElsewhere, false, 'لا دور غير المدير الأعلى يملك inbox.delete افتراضياً');
  const labels = fs.readFileSync('apps/hub-web/src/lib/permissionLabels.ts', 'utf8');
  ok(labels.includes("'inbox.delete'"), 'inbox.delete ضمن الصلاحيات الحسّاسة (تأكيد عند المنح)');

  // واجهات الحذف محكومة بالصلاحية لا بلقب ثابت
  const mobileList = fs.readFileSync('apps/hub-web/src/components/mobile/MobileConversationList.tsx', 'utf8');
  ok(mobileList.includes("canTrash={can('inbox.delete')}"), 'سحب الجوال: زر الحذف بصلاحية inbox.delete');
  ok(mobileList.includes("{can('inbox.delete') && ("), 'قائمة الجوال المطوّلة: الحذف بصلاحية inbox.delete');
  const desktop = fs.readFileSync('apps/hub-web/src/components/inbox/NativeChatInbox.tsx', 'utf8');
  ok(desktop.includes("{can('inbox.delete') && ("), 'قائمة سطح المكتب: الحذف بصلاحية inbox.delete');
  ok(!desktop.includes('حذف المحادثة نهائياً'), 'لا وعود بحذف نهائي في الواجهة');
  ok(desktop.includes('نقل المحادثة إلى سلة المحذوفات'), 'صياغة الواجهة: نقل إلى السلة');

  // التثبيت شخصي: قراءة وكتابة مفلترة بموظف الجلسة نفسه
  const pinsRoute = fs.readFileSync('apps/hub-web/src/app/api/conversations/pins/route.ts', 'utf8');
  ok(pinsRoute.includes('where p.staff_id = $1'), 'المثبتات تُقرأ لصاحب الجلسة فقط');
  ok(pinsRoute.includes('insert into hub.conversation_pins (staff_id, conversation_id)'), 'التثبيت يُكتب برقم الموظف نفسه');
  // إلغاء التثبيت يمسح كل نسخ المحادثة (هوية jid) — لا نسخة واحدة
  ok(pinsRoute.includes('select id from hub.conversations where chat_jid = $2'), 'إلغاء التثبيت يشمل كل نسخ الخطوط');

  // توقيع المجموعات: زرّ في اللوحة وبوابة تركيب محكومة بالسياسة
  const panel = fs.readFileSync('apps/hub-web/src/components/signatures/SignaturePolicyPanel.tsx', 'utf8');
  ok(panel.includes("'التوقيع في المجموعات'"), 'لوحة التواقيع تحمل زر «التوقيع في المجموعات»');
  const composeSig = fs.readFileSync('apps/hub-web/src/lib/signatures/composeSignature.ts', 'utf8');
  ok(composeSig.includes('!policy.inGroups'), 'بوابة تركيب التوقيع للمجموعات تقرأ سياسة inGroups');
  const sigTypes = fs.readFileSync('apps/hub-web/src/lib/signatures/types.ts', 'utf8');
  ok(sigTypes.includes('inGroups: true'), 'السياسة الافتراضية عند التسليم: التوقيع في المجموعات مُفعَّل');

  // حجم قائمة الجوال المعتمد (تصحيح المالك 19:24): صف 72px كما في الحيّ
  ok(mobileList.includes('h-[72px]'), 'صف قائمة الجوال بالحجم الحي 72px — لا تكبير');
  ok(!mobileList.includes('h-[96px]'), 'لا أثر لتكبير 96px الملغى');
  ok(mobileList.includes('const PAGE_SIZE = 10'), 'قائمة الجوال: 10 محادثات في العرض');
  ok(mobileList.includes('overflow-hidden'), 'صف الجوال يقصّ المعاينة داخل الصف');
}

/* ── 8) إلغاء التثبيت يصمد بعد التحديث + عدّاد «الكل» من القائمة المدمجة ── */
{
  // محاكاة مسار التثبيت: التثبيت مسجّل على نسخة الخط الثاني فقط،
  // والصف المدمج يظهر مثبّتاً (اتحاد النسخ) — ثم إلغاء التثبيت بهوية
  // الـjid يمسح كل النسخ فيبقى الصف غير مثبّت بعد «إعادة التحميل».
  const mkRow = (id: string, line: string, pinned: boolean): any => ({
    id, chat_jid: '120363040123456789@g.us', line_id: line, is_group: true,
    title: 'Abrj Almotamiza & ResvBAR', is_pinned: pinned,
    last_customer_message_timestamp: 100, unread_count: 0, tags: [],
  });
  const copies = [mkRow('c-main', 'line-main', false), mkRow('c-sales2', 'line-sales2', true)];
  const mergedPinned = mergeDisplayGroups(copies, (n: string) => n);
  eq(mergedPinned.length, 1, 'unpin: النسختان صفّ مدمج واحد');
  eq(mergedPinned[0].is_pinned, true, 'unpin: التثبيت على أي نسخة يُظهر الصف مثبّتاً');
  const afterUnpin = copies.map((c) => ({ ...c, is_pinned: false }));
  const mergedAfter = mergeDisplayGroups(afterUnpin, (n: string) => n);
  eq(mergedAfter[0].is_pinned, false, 'unpin: بعد مسح كل النسخ يبقى الصف غير مثبّت بعد إعادة التحميل');

  // عدّاد «الكل» من القائمة المدمجة: مُثبت أصلاً في القسم 2 أعلاه على
  // نفس بيانات الحجم الحقيقي (counts.all = 556 وcounts.groups = 400
  // عبر buildSourceList + computeConversationCounts — مسار الشريحة نفسه).
}

/* ── 9) فلتر الوسوم (طلب المالك 19:43): القائمة تُصفّى بوسم، والمجموعة المدمجة تطابق إن حمله أيٌّ من نسخها ── */
{
  const JID = '120363999888777@g.us';
  const rows: ConversationItem[] = [
    conv({ chat_jid: JID, is_group: true, line_id: 'Master', tags: [] }),
    conv({ chat_jid: JID, is_group: true, line_id: 'Sells_2', tags: ['VIP'] }),
    conv({ chat_jid: '963911111111@s.whatsapp.net', tags: ['VIP'] }),
    conv({ chat_jid: '963922222222@s.whatsapp.net', tags: [] }),
    conv({ chat_jid: '963933333333@s.whatsapp.net', tags: ['متابعة'] }),
  ];
  const scopeOpts = {
    currentInbox: null, inboxesList: [], selectedInboxId: 'all',
    user: { id: 'u1', full_name: 'أنا' }, isManager: true, isStaffWithoutInboxes: false,
  };
  const scoped = scopeConversations(rows, { ...scopeOpts, tagFilter: 'VIP' });
  eq(scoped.length, 2, 'وسوم: النطاق بوسم VIP يبقي حامليه فقط (نسخة المجموعة + الفردية)');
  const merged = buildSourceList(scoped, 'all', lineTitle);
  eq(merged.filter((c) => c.chat_jid === JID).length, 1, 'وسوم: المجموعة المدمجة تظهر مرة واحدة رغم أن نسخة واحدة تحمل الوسم');
  eq((merged.find((c) => c.chat_jid === JID)?.tags || []).includes('VIP'), true, 'وسوم: الصف المدمج يحمل الوسم');
  eq(merged.length, 2, 'وسوم: القائمة المصفاة = المجموعة + الفردية الحاملة فقط');
  const unscoped = scopeConversations(rows, { ...scopeOpts, tagFilter: '' });
  eq(unscoped.length, 5, 'وسوم: مسح الفلتر يعيد القائمة كاملة');

  // عقود الواجهة: الجوال يملك المحدّد الآن (كان tagFilter ثابتاً فارغاً)
  const mobileList = fs.readFileSync('apps/hub-web/src/components/mobile/MobileConversationList.tsx', 'utf8');
  const mobileHook = fs.readFileSync('apps/hub-web/src/components/mobile/useMobileInboxData.ts', 'utf8');
  ok(mobileHook.includes('const [tagFilter, setTagFilter] = useState'), 'وسوم الجوال: حالة فلتر قابلة للضبط');
  ok(mobileHook.includes('tagFilter, setTagFilter,'), 'وسوم الجوال: الفلتر ومضبّطه معروضان للقائمة');
  ok(mobileList.includes('>الوسوم</div>'), 'وسوم الجوال: قسم الوسوم داخل قائمة الفلاتر القائمة');
  ok(mobileList.includes('setTagFilter(t.name)'), 'وسوم الجوال: اختيار وسم يضبط الفلتر باسمه');
  ok(mobileList.includes("setTagFilter('')"), 'وسوم الجوال: «كل الوسوم» يمسح الفلتر');
}

console.log(`\ndisplaygrp: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
