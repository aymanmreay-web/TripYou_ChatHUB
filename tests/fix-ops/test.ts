/**
 * اختبارات FIX-OPS (2026-11-23) — عطلان تشغيليان بأمر المالك:
 *
 * العطل 1: طلبات الإسناد/القراءة تصل المدير بلا أزرار موافقة/رفض، وعدّاد
 * تبويب «طلبات بانتظار قرارك» يخرج (0) والطلبات معلّقة. السبب الجذري:
 * قابلية القرار وعدّاد التبويب كانا مشروطين بـ read_at وبقائمة الإشعارات
 * المجلوبة (سقف 80) بدل سجل الطلبات hub.line_send_requests. هذه الاختبارات
 * تثبّت دلالة lib/notifications/pendingRequests: القرار من حالة الطلب
 * الفعلية فقط، والقراءة لا تُلغي القرار أبداً.
 *
 * العطل 2: محادثات قديمة نظّفها المالك من حالة «مفتوحة» (حُوّلت إلى
 * resolved في القاعدة) كانت تعود إلى عدّادات طوابير العمل. تثبّت هذه
 * الاختبارات أن matchesFilterTab/computeConversationCounts يستبعدان
 * resolved من (غير مسندة/غير مقروء/رادار الاقتناص) ويبقيانها في
 * عدّادات الجرد (الكل/العملاء/المجموعات).
 *
 * التشغيل من جذر المستودع: node tests/fix-ops/run.mjs
 */
import {
  extractRequestId,
  notificationRequestId,
  isDecidableKind,
  isNotificationActionable,
  pendingIdSet,
  countPendingRequests,
  type NotificationLike,
  type PendingRequest,
} from '../../apps/hub-web/src/lib/notifications/pendingRequests';
import {
  matchesFilterTab,
  filterConversationList,
  computeConversationCounts,
} from '../../apps/hub-web/src/lib/inbox/conversationList';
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

/* ═══════════════ العطل 1: استخراج معرّف الطلب ═══════════════ */
{
  eq(
    extractRequestId('/module/notifications?request_id=244a1c2f-6de9&chat=9639@s.whatsapp.net'),
    '244a1c2f-6de9',
    'extract: request_id أول باراميتر'
  );
  eq(
    extractRequestId('/module/notifications?chat=9639&request_id=abc-1'),
    'abc-1',
    'extract: request_id باراميتر ثانٍ'
  );
  eq(extractRequestId('/module/notifications'), null, 'extract: بلا request_id يعيد null');
  eq(extractRequestId(null), null, 'extract: رابط null يعيد null');
  eq(extractRequestId(undefined), null, 'extract: رابط undefined يعيد null');
  eq(
    extractRequestId('/module/notifications?request_id=a%20b'),
    'a b',
    'extract: فك ترميز URL'
  );
}

{
  const withMeta: NotificationLike = {
    kind: 'permission_request',
    link: '/module/notifications?request_id=from-link',
    meta: { request_id: 'from-meta' },
  };
  eq(notificationRequestId(withMeta), 'from-meta', 'requestId: meta يتقدّم على الرابط');
  const linkOnly: NotificationLike = {
    kind: 'permission_request',
    link: '/module/notifications?request_id=from-link',
  };
  eq(notificationRequestId(linkOnly), 'from-link', 'requestId: الرابط عند غياب meta');
  const none: NotificationLike = { kind: 'permission_request', link: '/inbox' };
  eq(notificationRequestId(none), null, 'requestId: غيابهما يعيد null');
}

/* ═══════════════ العطل 1: قابلية القرار — القراءة لا تُلغي القرار ═══════════════ */
{
  ok(isDecidableKind('permission_request'), 'kind: permission_request قابل للقرار');
  eq(isDecidableKind('access_request'), false, 'kind: access_request القديم غير قابل للقرار (لا سجل خلفه)');
  eq(isDecidableKind('new_message'), false, 'kind: new_message غير قابل للقرار');

  const pending: PendingRequest[] = [
    { id: 'req-1', type: 'assignment', status: 'pending', chat_jid: null, reason: null, created_at: '', escalated: false, staff_name: null, line_title: null, instance_name: null, inbox_name: null, chat_name: null },
    { id: 'req-2', type: 'read', status: 'approved', chat_jid: null, reason: null, created_at: '', escalated: false, staff_name: null, line_title: null, instance_name: null, inbox_name: null, chat_name: null },
  ];
  const ids = pendingIdSet(pending);
  ok(ids.has('req-1'), 'pendingIdSet: يشمل المعلّق');
  eq(ids.has('req-2'), false, 'pendingIdSet: يستبعد المحسوم');
  eq(countPendingRequests(pending), 1, 'count: عدّاد التبويب من الطلبات المعلّقة فقط');

  const readNotif: NotificationLike = {
    kind: 'permission_request',
    link: '/module/notifications?request_id=req-1',
    read_at: '2026-11-23T20:00:00Z', // مقروء — كان هذا يُخفي الأزرار نهائياً
  };
  ok(isNotificationActionable(readNotif, ids), 'actionable: إشعار مقروء وطلبُه معلّق ⇒ الأزرار تظهر (قلب الإصلاح)');

  const unreadNotif: NotificationLike = {
    kind: 'permission_request',
    link: '/module/notifications?request_id=req-1',
    read_at: null,
  };
  ok(isNotificationActionable(unreadNotif, ids), 'actionable: إشعار غير مقروء وطلبُه معلّق ⇒ الأزرار تظهر');

  const decidedNotif: NotificationLike = {
    kind: 'permission_request',
    link: '/module/notifications?request_id=req-2',
    read_at: null,
  };
  eq(isNotificationActionable(decidedNotif, ids), false, 'actionable: طلب محسوم ⇒ لا أزرار');

  const legacyNotif: NotificationLike = {
    kind: 'access_request',
    link: '/module/notifications?request_id=req-1',
    read_at: null,
  };
  eq(isNotificationActionable(legacyNotif, ids), false, 'actionable: نوع access_request القديم لا أزرار ميتة له أبداً');

  const noIdNotif: NotificationLike = { kind: 'permission_request', link: null, read_at: null };
  eq(isNotificationActionable(noIdNotif, ids), false, 'actionable: بلا معرّف طلب ⇒ لا أزرار');
}

/* ═══════════════ العطل 2: المحلولة خارج طوابير العمل ═══════════════ */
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

const NOW = 1_000_000_000_000;
const staffUser = { id: 'staff-1', full_name: 'سارة', assigned_instances: null as string[] | null };

{
  // محادثة قديمة نظّفها المالك: محلولة، غير مسندة، فيها غير مقروء قديم، وآخر رسالة عميل قديمة
  const cleaned = conv({ status: 'resolved' as ConversationItem['status'], unread_count: 5 });
  eq(matchesFilterTab(cleaned, 'unassigned', staffUser, NOW), false, 'resolved: خارج «غير مسندة»');
  eq(matchesFilterTab(cleaned, 'unread', staffUser, NOW), false, 'resolved: خارج «غير مقروء» رغم unread_count');
  eq(matchesFilterTab(cleaned, 'rescue', staffUser, NOW), false, 'resolved: خارج «رادار الاقتناص» رغم قِدم آخر رسالة');
  eq(matchesFilterTab(cleaned, 'all', staffUser, NOW), true, 'resolved: تبقى في «الكل» (جرد)');
  eq(matchesFilterTab(cleaned, 'direct', staffUser, NOW), true, 'resolved: تبقى في «العملاء» (جرد)');

  const cleanedGroup = conv({ status: 'resolved' as ConversationItem['status'], is_group: true });
  eq(matchesFilterTab(cleanedGroup, 'groups', staffUser, NOW), true, 'resolved: تبقى في «المجموعات» (جرد)');
}

{
  // محادثة مفتوحة نشطة: تبقى في كل طوابير العمل كما قبل الإصلاح
  const openUnread = conv({ status: 'open' as ConversationItem['status'], unread_count: 3 });
  eq(matchesFilterTab(openUnread, 'unassigned', staffUser, NOW), true, 'open: داخل «غير مسندة»');
  eq(matchesFilterTab(openUnread, 'unread', staffUser, NOW), true, 'open: داخل «غير مقروء»');
  eq(matchesFilterTab(openUnread, 'rescue', staffUser, NOW), true, 'open: داخل «رادار الاقتناص» عند تأخر الرد');

  const inProgress = conv({ status: 'in_progress' as ConversationItem['status'], unread_count: 2 });
  eq(matchesFilterTab(inProgress, 'unread', staffUser, NOW), true, 'in_progress: داخل «غير مقروء» (الاستبعاد للمحلولة فقط)');

  const fresh = conv({ status: 'open' as ConversationItem['status'], last_customer_message_timestamp: NOW - 60_000 });
  eq(matchesFilterTab(fresh, 'rescue', staffUser, NOW), false, 'open حديثة: خارج الرادار (أقل من 15 دقيقة)');

  const esc = conv({ status: 'escalated' as ConversationItem['status'] });
  eq(matchesFilterTab(esc, 'escalated', staffUser, NOW), true, 'escalated: تبويب المصعّدة بلا تغيير');
}

{
  // العدّادات تطابق قوائم التبويبات حرفياً، والمحلولة لا ترفع عدّادات الطوابير
  const list = [
    conv({ status: 'open' as ConversationItem['status'], unread_count: 2 }),                    // طابور: غير مسندة+غير مقروء+رادار
    conv({ status: 'resolved' as ConversationItem['status'], unread_count: 7 }),                // جرد فقط
    conv({ status: 'resolved' as ConversationItem['status'], is_group: true, unread_count: 1 }),// جرد فقط (مجموعة)
    conv({ status: 'in_progress' as ConversationItem['status'], unread_count: 1, assigned_staff_name: 'سارة', assigned_staff_id: 'staff-1' } as Partial<ConversationItem>), // لي + غير مقروء + رادار
    conv({ status: 'escalated' as ConversationItem['status'] }),                                // مصعّدة + غير مسندة + رادار
  ];
  const counts = computeConversationCounts(list, staffUser, NOW);
  eq(counts.all, 5, 'counts: الكل يشمل المحلولة (جرد)');
  eq(counts.direct, 4, 'counts: العملاء يشمل المحلولة الفردية');
  eq(counts.groups, 1, 'counts: المجموعات تشمل المحلولة');
  eq(counts.unassigned, 2, 'counts: غير مسندة بلا المحلولة (open + escalated)');
  eq(counts.unread, 2, 'counts: غير مقروء بلا المحلولة (open + in_progress)');
  eq(counts.rescue, 3, 'counts: الرادار بلا المحلولة (open + in_progress + escalated)');
  eq(counts.mine, 1, 'counts: المسندة لي بلا تغيير');
  eq(counts.escalated, 1, 'counts: المصعّدة بلا تغيير');

  // العدّاد = طول قائمة التبويب فعلياً لكل تبويب
  for (const tab of ['all', 'mine', 'unassigned', 'unread', 'rescue', 'direct', 'groups', 'escalated'] as const) {
    const visible = filterConversationList(list, { searchQuery: '', filterTab: tab, user: staffUser, now: NOW });
    eq(counts[tab], visible.length, `counts: عدّاد «${tab}» يطابق قائمته`);
  }
}

console.log(`tests/fix-ops: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
