/**
 * اختبارات المرحلة 1 — إعادة هيكلة إدارة الصناديق (backend foundation):
 *  1) فرع 'tags' في scopeConversations: المحادثات تحمل أسماء الوسوم نصاً
 *     والصندوق يحمل المعرّفات — المطابقة عبر محلّل الأسماء (tagNamesById)
 *     أو بالمعرّف مباشرة؛ لا تطابق ⇒ تُستبعد؛ صندوق tags بلا وسوم ⇒ فارغ.
 *  2) parseInboxPayload: تحقق حمولة إنشاء/تعديل الصندوق وتطبيعها.
 *  3) policyEventAuditActor: فاعل أحداث السياسات للسجل العام — uuid يمرّ،
 *     وغيره (أحداث محرك نصية) يصبح null.
 *  4) tzDisplayName: الاسم العربي للمنطقة الزمنية وملاذاته.
 * التشغيل من جذر المستودع: node tests/inboxmgmt/run.mjs
 */
import { scopeConversations, type ScopeInbox } from '../../apps/hub-web/src/lib/inbox/conversationList';
import type { ConversationItem } from '../../apps/hub-web/src/types';
import { parseInboxPayload } from '../../apps/hub-web/src/lib/inboxAdmin';
import { policyEventAuditActor } from '../../apps/hub-web/src/lib/inboxPolicy';
import { tzDisplayName } from '../../apps/hub-web/src/lib/attendance/settings';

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

const TAG_A = '11111111-1111-4111-8111-111111111111';
const TAG_B = '22222222-2222-4222-8222-222222222222';
const names = new Map<string, string>([
  [TAG_A, 'حجز مؤكد'],
  [TAG_B, 'شكوى'],
]);

function scopeWith(inbox: ScopeInbox, convs: ConversationItem[], withNames = true): string[] {
  return scopeConversations(convs, {
    currentInbox: inbox,
    inboxesList: [inbox],
    selectedInboxId: inbox.id,
    user: { id: 'u1', full_name: 'موظف' },
    isManager: true,
    isStaffWithoutInboxes: false,
    tagFilter: '',
    ...(withNames ? { tagNamesById: names } : {}),
  }).map((c) => c.id);
}

/* ── 1) فرع tags ── */
const tagsInbox: ScopeInbox = { id: 'ib1', filter_type: 'tags', line_ids: ['Master'], tag_ids: [TAG_A] };
const cMatch = conv({ tags: ['حجز مؤكد'] });
const cOther = conv({ tags: ['شكوى'] });
const cNone = conv({ tags: [] });
const cUntagged = conv({});

eq(scopeWith(tagsInbox, [cMatch, cOther, cNone, cUntagged]), [cMatch.id], 'tags: تبقى المحادثة المشاركة وسمًا واحدًا على الأقل (بالاسم المحلَّل)');
eq(scopeWith(tagsInbox, [cOther]), [], 'tags: وسم مختلف لا يطابق');
eq(scopeWith({ ...tagsInbox, tag_ids: [] }, [cMatch]), [], 'tags: صندوق بلا وسوم ⇒ لا محادثات');
eq(scopeWith({ ...tagsInbox, tag_ids: undefined }, [cMatch]), [], 'tags: tag_ids غائبة ⇒ لا محادثات');
eq(scopeWith(tagsInbox, [cMatch], false), [], 'tags: بلا محلّل أسماء لا تطابق اسمي (المحادثات تحمل أسماء لا معرّفات)');
const cById = conv({ tags: [TAG_A] });
eq(scopeWith(tagsInbox, [cById], false), [cById.id], 'tags: تطابق مباشر بالمعرّف إن حملت المحادثة معرّفًا');
eq(
  scopeWith({ ...tagsInbox, tag_ids: [TAG_A, TAG_B] }, [cMatch, cOther, cNone]),
  [cMatch.id, cOther.id],
  'tags: أي وسم من وسوم الصندوق يكفي (OR)'
);
// أنواع التصفية الأخرى لا تتأثر بوجود tag_ids
const allInbox: ScopeInbox = { id: 'ib2', filter_type: 'all', line_ids: ['Master'], tag_ids: [TAG_A] };
eq(scopeWith(allInbox, [cMatch, cNone]), [cMatch.id, cNone.id], 'all: tag_ids لا تقيّد نوع «الكل»');

/* ── 2) parseInboxPayload ── */
const good = parseInboxPayload({
  name_ar: '  صندوق المبيعات ',
  description: 'وصف',
  color_hex: '#123456',
  filter_type: 'tags',
  supervisor_id: null,
  line_ids: [TAG_A, TAG_A],
  tag_ids: [TAG_B],
  members: [{ staff_id: TAG_A, can_assign: true }],
});
ok(good.ok, 'payload: حمولة سليمة تُقبل');
if (good.ok) {
  eq(good.value.name_ar, 'صندوق المبيعات', 'payload: الاسم يُقصّ');
  eq(good.value.color, '#123456', 'payload: color_hex يُخزَّن في color');
  eq(good.value.filter_type, 'tags', 'payload: filter_type=tags مقبول');
  eq(good.value.supervisor_id, null, 'payload: supervisor null = إلغاء تعيين');
  eq(good.value.supervisorProvided, true, 'payload: supervisorProvided عند إرسال الحقل');
  eq(good.value.line_ids, [TAG_A], 'payload: تكرار الخطوط يُزال');
  eq(good.value.members, [{ staff_id: TAG_A, can_reply: true, can_assign: true }], 'payload: can_reply افتراضي true');
}
const noSup = parseInboxPayload({ name_ar: 'x' });
ok(noSup.ok && noSup.value.supervisorProvided === false && noSup.value.supervisor_id === undefined, 'payload: غياب المشرف = لا تلمسه');
eq(parseInboxPayload({ filter_type: 'bogus' }).ok, false, 'payload: filter_type غير صالح يُرفض');
eq(parseInboxPayload({ tag_ids: ['not-a-uuid'] }).ok, false, 'payload: tag_id غير uuid يُرفض');
eq(parseInboxPayload({ line_ids: 'x' }).ok, false, 'payload: line_ids غير مصفوفة تُرفض');
eq(parseInboxPayload({ supervisor_id: 'abc' }).ok, false, 'payload: supervisor غير uuid يُرفض');
eq(parseInboxPayload({ name_ar: '   ' }).ok, false, 'payload: اسم فارغ يُرفض');
eq(parseInboxPayload({ members: [{ staff_id: 'zzz' }] }).ok, false, 'payload: عضو بمعرّف غير صالح يُرفض');
eq(parseInboxPayload(null).ok, false, 'payload: جسم null يُرفض');

/* ── 3) policyEventAuditActor ── */
const STAFF_UUID = '33333333-3333-4333-8333-333333333333';
eq(policyEventAuditActor(STAFF_UUID), STAFF_UUID, 'audit actor: uuid يمرّ كما هو');
eq(policyEventAuditActor('system'), null, 'audit actor: فاعل محرك نصي ⇒ null');
eq(policyEventAuditActor(''), null, 'audit actor: فارغ ⇒ null');

/* ── 4) tzDisplayName ── */
eq(tzDisplayName('Asia/Damascus'), 'دمشق (سوريا)', 'tz: دمشق باسمها العربي');
eq(tzDisplayName('Asia/Riyadh'), 'الرياض (السعودية)', 'tz: الرياض باسمها العربي');
eq(tzDisplayName('Europe/Paris'), 'Europe/Paris', 'tz: منطقة غير مدرجة تُعاد كما هي');
eq(tzDisplayName(null), 'دمشق (سوريا)', 'tz: null ⇒ الملاذ الأخير دمشق');
eq(tzDisplayName(undefined), 'دمشق (سوريا)', 'tz: undefined ⇒ الملاذ الأخير دمشق');

console.log(`tests/inboxmgmt: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
