/**
 * اختبارات تثبيت السلوك لقائمة المحادثات (المرحلة 6 — القسم 14 من الخطة).
 * تُثبّت السلوك الحالي كما كان داخل NativeChatInbox.tsx قبل الاستخراج:
 * النطاق، الدمج الشكلي للمجموعات فقط، الفرز، البحث، مسندات التبويبات.
 * العدّادات مثبّتة على دلالتها الجديدة المقررة في الخطة (من قائمة المصدر
 * المدمجة وبنفس مسندات التصفية) — الفروقات عن العدّادات القديمة موثقة
 * في coordination/HANDOFFS/2026-11-23-PHASE5-6.md.
 * التشغيل من جذر المستودع: node tests/inbox/run.mjs
 */
import {
  scopeConversations,
  buildSourceList,
  filterConversationList,
  matchesFilterTab,
  computeConversationCounts,
  countConversationsByLine,
  type ConversationFilterTab,
} from '../../apps/hub-web/src/lib/inbox/conversationList';
import type { ConversationItem } from '../../apps/hub-web/src/types';
import { FIXTURE_CONVERSATIONS } from '../../apps/hub-web/src/app/dev/preview/fixtures/conversations';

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

let seq = 0;
function conv(partial: Partial<ConversationItem>): ConversationItem {
  seq++;
  return {
    id: `c${seq}`,
    chat_jid: `jid${seq}@s.whatsapp.net`,
    title: `محادثة ${seq}`,
    phone_or_jid: `+9639000000${seq}`,
    avatar_letter: 'م',
    is_group: false,
    line_id: 'Master',
    line_title: 'Master',
    last_message_text: 'مرحبا',
    last_message_at: '10:00',
    unread_count: 0,
    status: 'open' as ConversationItem['status'],
    last_customer_message_timestamp: 1000,
    ...partial,
  };
}

const title = (name: string) => name;
const NOW = 1_000_000_000_000;
const staffUser = { id: 'staff-1', full_name: 'سارة', assigned_instances: null as string[] | null };

/* ── النطاق: موظف بلا صناديق ── */
{
  const list = [conv({}), conv({})];
  const out = scopeConversations(list, {
    currentInbox: undefined, inboxesList: [], selectedInboxId: 'all',
    user: staffUser, isManager: false, isStaffWithoutInboxes: true, tagFilter: '',
  });
  eq(out.length, 0, 'scope: staff without inboxes sees nothing');
}

/* ── النطاق: نوع الصندوق (فردي/مجموعات) وخطوطه ── */
{
  const dm = conv({ is_group: false, line_id: 'L1' });
  const grp = conv({ is_group: true, line_id: 'L1' });
  const otherLine = conv({ is_group: false, line_id: 'L2' });
  const inbox = { id: 'ib1', filter_type: 'dm', line_ids: ['L1'] };
  const out = scopeConversations([dm, grp, otherLine], {
    currentInbox: inbox, inboxesList: [inbox], selectedInboxId: 'ib1',
    user: staffUser, isManager: true, isStaffWithoutInboxes: false, tagFilter: '',
  });
  eq(out.map((c) => c.id), [dm.id], 'scope: dm inbox keeps only DMs on its lines');
}
{
  const grp = conv({ is_group: true, line_id: 'L2', available_lines: ['L2'] });
  const inbox = { id: 'ib1', filter_type: 'groups', line_ids: ['L1', 'L2'] };
  const out = scopeConversations([grp], {
    currentInbox: inbox, inboxesList: [inbox], selectedInboxId: 'ib1',
    user: staffUser, isManager: true, isStaffWithoutInboxes: false, tagFilter: '',
  });
  eq(out.length, 1, 'scope: groups inbox keeps group on allowed line');
}

/* ── النطاق: صندوق بلا خطوط — تبقى المسندة للموظف فقط ── */
{
  const mine = conv({ assigned_staff_id: 'staff-1' } as Partial<ConversationItem>);
  const theirs = conv({ assigned_staff_id: 'staff-2' } as Partial<ConversationItem>);
  const inbox = { id: 'ib1', filter_type: 'all', line_ids: [] as string[] };
  const out = scopeConversations([mine, theirs], {
    currentInbox: inbox, inboxesList: [inbox], selectedInboxId: 'ib1',
    user: staffUser, isManager: false, isStaffWithoutInboxes: false, tagFilter: '',
  });
  eq(out.map((c) => c.id), [mine.id], 'scope: inbox without lines falls back to assigned-to-me');
}

/* ── النطاق: «كل الصناديق» للموظف — خطوط صناديقه فقط + تقييد assigned_instances + الوسم ── */
{
  const onMyLine = conv({ line_id: 'L1' });
  const onOtherLine = conv({ line_id: 'L9' });
  const inboxes = [{ id: 'ib1', filter_type: 'all', line_ids: ['L1'] }];
  const out = scopeConversations([onMyLine, onOtherLine], {
    currentInbox: undefined, inboxesList: inboxes, selectedInboxId: 'all',
    user: staffUser, isManager: false, isStaffWithoutInboxes: false, tagFilter: '',
  });
  eq(out.map((c) => c.id), [onMyLine.id], 'scope: all-inboxes staff restricted to own inbox lines');
}
{
  const a = conv({ line_id: 'L1', tags: ['VIP'] });
  const b = conv({ line_id: 'L2', tags: [] });
  const user = { id: 's', full_name: 'x', assigned_instances: ['L1'] };
  const out = scopeConversations([a, b], {
    currentInbox: undefined, inboxesList: [], selectedInboxId: 'all',
    user, isManager: false, isStaffWithoutInboxes: false, tagFilter: 'VIP',
  });
  eq(out.map((c) => c.id), [a.id], 'scope: assigned_instances restriction + tag filter');
}

/* ── الدمج: منظور خط واحد — بلا دمج وبلا فرز (ترتيب المصدر كما هو) ── */
{
  const g1 = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L1', last_customer_message_timestamp: 100 });
  const g2 = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L2', last_customer_message_timestamp: 999 });
  const out = buildSourceList([g1, g2], 'L1', title);
  eq(out.length, 1, 'source single-line: only that line');
  eq(out[0].id, g1.id, 'source single-line: no unified id');
  const out2 = buildSourceList([g1], 'L2', title);
  eq(out2.length, 0, 'source single-line: other line empty');
}

/* ── الدمج: كل الخطوط — المجموعات تندمج، الفردية تبقى منفصلة، فرز بالأحدث ── */
{
  const gOld = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L1', unread_count: 2, last_customer_message_timestamp: 500, title: 'مجموعة قديمة' });
  const gNew = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L2', unread_count: 3, last_customer_message_timestamp: 900, title: 'مجموعة جديدة' });
  const dmSameJidA = conv({ is_group: false, chat_jid: 'd@s.whatsapp.net', line_id: 'L1', last_customer_message_timestamp: 700 });
  const dmSameJidB = conv({ is_group: false, chat_jid: 'd@s.whatsapp.net', line_id: 'L2', last_customer_message_timestamp: 800 });
  const out = buildSourceList([gOld, dmSameJidA, gNew, dmSameJidB], 'all', title);
  eq(out.length, 3, 'merge: group merged once, DMs stay per-line');
  const merged = out.find((c) => c.id === 'unified__g@g.us')!;
  ok(!!merged, 'merge: unified id');
  eq(merged.unread_count, 5, 'merge: unread summed');
  eq(merged.available_lines, ['L1', 'L2'], 'merge: available lines union');
  eq(merged.title, 'مجموعة جديدة', 'merge: most recent wins fields');
  eq(merged.line_id, 'L2', 'merge: most recent line wins');
  eq(merged.line_title, 'L1 • L2', 'merge: line title joined');
  eq(out[0].last_customer_message_timestamp, 900, 'sort: newest first');
  eq(out.map((c) => c.last_customer_message_timestamp), [900, 800, 700], 'sort: descending by customer ts');
}
{
  // تعادل الطابع الزمني: العنصر اللاحق يفوز (>=)
  const a = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L1', last_customer_message_timestamp: 500, title: 'أول' });
  const b = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L2', last_customer_message_timestamp: 500, title: 'ثانٍ' });
  const out = buildSourceList([a, b], 'all', title);
  eq(out[0].title, 'ثانٍ', 'merge tie: later item wins');
}

/* ── البحث والتبويبات ── */
{
  const c1 = conv({ title: 'أحمد الشامي', phone_or_jid: '+963111', last_message_text: 'أهلاً' });
  const c2 = conv({ title: 'ليلى', phone_or_jid: '+963222', last_message_text: 'حجز فندق' });
  const src = [c1, c2];
  eq(filterConversationList(src, { searchQuery: 'أحمد', filterTab: 'all', user: staffUser, now: NOW }).length, 1, 'search: title');
  eq(filterConversationList(src, { searchQuery: '963222', filterTab: 'all', user: staffUser, now: NOW }).length, 1, 'search: phone');
  eq(filterConversationList(src, { searchQuery: 'فندق', filterTab: 'all', user: staffUser, now: NOW }).length, 1, 'search: last message');
  eq(filterConversationList(src, { searchQuery: '', filterTab: 'all', user: staffUser, now: NOW }).length, 2, 'search: empty matches all');
}
{
  const mine = conv({ assigned_staff_name: 'سارة' });
  const mineById = conv({ assigned_staff_id: 'staff-1', assigned_staff_name: 'شخص آخر' } as Partial<ConversationItem>);
  const unassigned = conv({});
  const unassignedNamed = conv({ assigned_staff_name: 'غير مسند' });
  const assignedNoName = conv({ assigned_staff_id: 'staff-9', assigned_staff_name: undefined } as Partial<ConversationItem>);
  ok(matchesFilterTab(mine, 'mine', staffUser, NOW), 'tab mine: by name');
  ok(matchesFilterTab(mineById, 'mine', staffUser, NOW), 'tab mine: by staff id');
  ok(matchesFilterTab(unassigned, 'unassigned', staffUser, NOW), 'tab unassigned: plain');
  ok(matchesFilterTab(unassignedNamed, 'unassigned', staffUser, NOW), 'tab unassigned: named غير مسند');
  // سلوك مثبّت: مسندة برقم موظف بلا اسم لا تظهر في «غير مسندة» (مسند التصفية)،
  // بينما عدّاد التبويب القديم كان يحسبها — العدّاد الجديد يطابق التصفية.
  eq(matchesFilterTab(assignedNoName, 'unassigned', staffUser, NOW), false, 'tab unassigned: id without name is NOT unassigned (pinned)');
  ok(matchesFilterTab(conv({ unread_count: 2 }), 'unread', staffUser, NOW), 'tab unread');
  eq(matchesFilterTab(conv({ unread_count: 0 }), 'unread', staffUser, NOW), false, 'tab unread: zero');
  eq(matchesFilterTab(conv({ last_customer_message_timestamp: NOW - 15 * 60 * 1000 }), 'rescue', staffUser, NOW), true, 'tab rescue: exactly 15min counts');
  eq(matchesFilterTab(conv({ last_customer_message_timestamp: NOW - 15 * 60 * 1000 + 1 }), 'rescue', staffUser, NOW), false, 'tab rescue: under 15min excluded');
  ok(matchesFilterTab(conv({ is_group: false }), 'direct', staffUser, NOW), 'tab direct');
  ok(matchesFilterTab(conv({ is_group: true }), 'groups', staffUser, NOW), 'tab groups');
  ok(matchesFilterTab(conv({ status: 'escalated' as ConversationItem['status'] }), 'escalated', staffUser, NOW), 'tab escalated');
}

/* ── عدّ الخطوط ── */
{
  const a = conv({ chat_jid: 'x@s.whatsapp.net', line_id: 'L1' });
  const b = conv({ chat_jid: 'x@s.whatsapp.net', line_id: 'L2' });
  const c = conv({ chat_jid: 'y@s.whatsapp.net', line_id: 'L2' });
  eq(countConversationsByLine([a, b, c]), { L1: 1, L2: 2 }, 'byLine counts');
}

/* ── WP4 (G12): تكافؤ العدّادات — كل عدّاد يساوي ما يظهر عند فتح تبويبه/خطّه ──
   (حُذف countUniqueChats: كان مسار عدّ ثانياً من إزالة تكرار chat_jid
   الخام يختلف عن عدّاد «الكل» في قائمة الخطوط — مصدر واحد الآن.) */
{
  const gOld = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L1', unread_count: 2, last_customer_message_timestamp: 500 });
  const gNew = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L2', unread_count: 0, last_customer_message_timestamp: 900 });
  const esc = conv({ status: 'escalated' as ConversationItem['status'], line_id: 'L2' });
  const plain = conv({ unread_count: 1, line_id: 'L1' });
  const scoped = [gOld, gNew, esc, plain];
  const source = buildSourceList(scoped, 'all', title);
  const counts = computeConversationCounts(source, staffUser, NOW);
  const tabs: ConversationFilterTab[] = ['all', 'mine', 'unassigned', 'unread', 'rescue', 'direct', 'groups', 'escalated'];
  for (const tab of tabs) {
    eq(
      counts[tab],
      filterConversationList(source, { searchQuery: '', filterTab: tab, user: staffUser, now: NOW }).length,
      `parity: counts.${tab} equals what its tab shows`
    );
  }
  eq(counts.all, source.length, 'parity: counts.all equals merged source length');
  const byLine = countConversationsByLine(scoped);
  for (const line of Object.keys(byLine)) {
    eq(byLine[line], buildSourceList(scoped, line, title).length, `parity: line ${line} count equals its source list`);
  }
  eq(buildSourceList(scoped, 'all', title).length, counts.all, 'parity: all-lines menu count equals counts.all (single source)');
}

/* ── WP4: التكافؤ نفسه على بيانات حزام المعاينة (الثوابت الفعلية) ── */
{
  const user = { id: 'preview-staff-1', full_name: 'م. أيمن مريعي' };
  const now = Date.now();
  const source = buildSourceList(FIXTURE_CONVERSATIONS, 'all', title);
  const counts = computeConversationCounts(source, user, now);
  eq(counts.all, 12, 'fixtures: counts.all is the 12 fixture conversations');
  const tabs: ConversationFilterTab[] = ['all', 'mine', 'unassigned', 'unread', 'rescue', 'direct', 'groups', 'escalated'];
  for (const tab of tabs) {
    eq(
      counts[tab],
      filterConversationList(source, { searchQuery: '', filterTab: tab, user, now }).length,
      `fixtures parity: counts.${tab} equals what its tab shows`
    );
  }
}

/* ── العدّادات الجديدة: من قائمة المصدر المدمجة وبمسندات التصفية ── */
{
  const gOld = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L1', unread_count: 2, last_customer_message_timestamp: 500 });
  const gNew = conv({ is_group: true, chat_jid: 'g@g.us', line_id: 'L2', unread_count: 0, last_customer_message_timestamp: 900 });
  const esc = conv({ status: 'escalated' as ConversationItem['status'] });
  const plain = conv({ unread_count: 1 });
  const scoped = [gOld, gNew, esc, plain];
  const source = buildSourceList(scoped, 'all', title);
  const counts = computeConversationCounts(source, staffUser, NOW);
  eq(counts.all, 3, 'counts: all = merged source length (not raw 4)');
  eq(counts.groups, 1, 'counts: merged group counted once');
  eq(counts.direct, 2, 'counts: direct');
  eq(counts.unread, 2, 'counts: unread counts merged group once + plain');
  eq(counts.escalated, 1, 'counts: escalated from scoped source');
  eq(counts.unassigned, 3, 'counts: unassigned via filter predicate');
}

console.log(`tests/inbox: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
