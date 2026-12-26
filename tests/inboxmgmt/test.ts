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

/* ── 5) المرحلة 2: توصيلات الواجهة (فحوص مصدرية على الملفات المسلّمة) ── */
import fs from 'node:fs';
import path from 'node:path';
import { moduleHref } from '../../apps/hub-web/src/lib/navigation/moduleHref';

const SRC_ROOT = path.join(process.cwd(), 'apps/hub-web/src');
const readSrc = (rel: string): string => fs.readFileSync(path.join(SRC_ROOT, rel), 'utf8');

// مسار الوحدة وصفحة التحويل
eq(moduleHref('inboxes'), '/admin/inboxes', 'هيكلية 1.2: moduleHref(inboxes) إلى قسم الصناديق في المظلة');
// الهيكلية 1.4: صفحة الوحدة القديمة حُذفت؛ التحويل الدائم 308 في
// middleware عبر legacyRedirects إلى قسم الصناديق في المظلة.
ok(!fs.existsSync(path.join(SRC_ROOT, 'app/module/inboxes/page.tsx')), 's14 redirects: صفحة /module/inboxes القديمة محذوفة');
const legacyRedirects = readSrc('lib/navigation/legacyRedirects.ts');
ok(legacyRedirects.includes("inboxes: '/admin/inboxes'"), 's14 redirects: /module/inboxes و?section=inboxes إلى /admin/inboxes');

// توصيل سجل الوسوم إلى نطاق المحادثات (خلل المرحلة 1 المتبقي)
const nativeInbox = readSrc('components/desktop/inbox/NativeChatInbox.tsx');
const listCallIdx = nativeInbox.indexOf('useConversationList({');
const tagFetchIdx = nativeInbox.indexOf('setTagNamesById');
ok(tagFetchIdx > -1 && listCallIdx > -1 && tagFetchIdx < listCallIdx, 's2 tags: سجل الوسوم يُبنى قبل useConversationList');
ok(nativeInbox.includes('tagNamesById,'), 's2 tags: tagNamesById يمرَّر إلى useConversationList');
const listHook = readSrc('components/desktop/inbox/useConversationList.ts');
ok(listHook.includes('tagNamesById'), 's2 tags: useConversationList يستقبل tagNamesById ويمرّره إلى scopeConversations');

// الهيكلية 1.3: شريط «إدارة الصناديق» المتحول عمّمته قائمة القسم
// (SectionSidebar) لكل أقسام المظلة — عودة باسم المظلة حسب الدور،
// فروع، قائمة صناديق سريعة بنقاط ألوانها، ملخص، وتذييل مستخدم؛
// وقائمة واحدة دائماً (عيب fix6: ثلاث قوائم متعايشة، زال).
const mgmtSidebar = readSrc('components/shell/SectionSidebar.tsx');
ok(mgmtSidebar.includes('عودة إلى {umbrella}'), 's13 shell: صف العودة إلى المظلة باسم الدور');
ok(mgmtSidebar.includes('ملخص {name}'), 's13 shell: بطاقة ملخص القسم');
ok(mgmtSidebar.includes('hidden') && mgmtSidebar.includes('lg:flex'), 's13 shell: قائمة القسم سطح مكتب فقط (مخفية دون lg)');
ok(mgmtSidebar.includes('color_hex'), 's13 shell: قائمة الصناديق السريعة بنقاط الألوان');
const appShell = readSrc('components/layout/AppShell.tsx');
ok(appShell.includes('SectionSidebar') && appShell.includes('sectionForPath(pathname)'), 's13 shell: AppShell يغوص بقائمة القسم من المسار');
ok(!appShell.includes('InboxMgmtSidebar'), 's13 shell: الشريط المتحول القديم زال');

// قسم الصناديق في بيته الجديد يستضيف InboxesAdmin (سطح مكتب) وسطحه الجوال
const inboxesPage = readSrc('app/admin/inboxes/page.tsx');
ok(inboxesPage.includes('<InboxesAdmin'), 's13 inboxes: InboxesAdmin مثبّت في /admin/inboxes');
ok(inboxesPage.includes('<MobileInboxesAdmin'), 's13 inboxes: سطح الجوال المصمم مثبّت');
const settingsPage = readSrc('app/settings/page.tsx');
ok(!settingsPage.includes('<InboxesAdmin'), 's13 settings: لا إدارة صناديق في إعدادات الموظف');
ok(!settingsPage.includes('<InboxPoliciesPanel'), 's2 settings: InboxPoliciesPanel لم يعد مثبّتاً');

// قراءة الموظفين من .data — النمط الخاطئ ممنوع في الملفات الجديدة ومُصلَح في القديمة
for (const rel of [
  'components/settings/inboxes/inboxAdminShared.ts',
  'components/settings/inboxes/InboxFormDialog.tsx',
  'components/settings/inboxes/InboxCardsTab.tsx',
  'components/shell/SectionSidebar.tsx',
]) {
  const text = readSrc(rel);
  ok(!/\.staff\s*\|\|/.test(text) && !text.includes('st.staff ||'), `s2 staff: لا نمط st.staff الخاطئ في ${rel}`);
}
ok(readSrc('components/settings/inboxes/inboxAdminShared.ts').includes('j?.data'), 's2 staff: fetchStaffOptions يقرأ .data');
const legacyPanel = readSrc('components/settings/InboxPoliciesPanel.tsx');
ok(!legacyPanel.includes('st.staff || st'), 's2 staff: إصلاح InboxPoliciesPanel — النمط الخاطئ زال');
ok(legacyPanel.includes('st?.data'), 's2 staff: إصلاح InboxPoliciesPanel — القراءة من .data');

// نافذة الصندوق الموحّدة: الحفظ عبر واجهات المرحلة 1 + الحذف المؤجل مع تراجع
const dialog = readSrc('components/settings/inboxes/InboxFormDialog.tsx');
ok(dialog.includes("apiJson('/api/inboxes', 'POST'"), 's2 dialog: الإنشاء عبر POST /api/inboxes');
ok(dialog.includes("'PUT'"), 's2 dialog: التعديل عبر PUT /api/inboxes/[id]');
ok(dialog.includes('TagPicker'), 's2 dialog: منتقي الوسوم المصنّف لنوع «حسب الوسوم»');
ok(dialog.includes('ModernColorPicker'), 's2 dialog: منتقي اللون الحر بعد الألوان الجاهزة');
ok(dialog.indexOf('مشرف الصندوق') < dialog.indexOf('لون الصندوق'), 's2 dialog: المشرف قبل اللون في النموذج');
const cards = readSrc('components/settings/inboxes/InboxCardsTab.tsx');
ok(cards.includes('UNDO_WINDOW_MS = 6000') && cards.includes('تراجع'), 's2 cards: حذف مؤجل 6 ثوانٍ مع زر تراجع');
ok(cards.includes("title: 'حذف الصندوق'"), 's2 cards: تأكيد الحذف عبر ask() بعنوان «حذف الصندوق»');
ok(cards.includes('وارث للإعدادات العامة'), 's2 cards: حالة الوراثة نص صريح في البطاقة');
ok(!cards.includes('حسب الوسوم') || cards.includes('INBOX_FILTER_LABELS'), 's2 cards: تسميات الأنواع من الخريطة المشتركة');
ok(readSrc('components/settings/inboxes/inboxAdminShared.ts').includes("tags: 'حسب الوسوم'"), 's2 cards: خريطة التسميات تضيف «حسب الوسوم»');

/* ── المرحلة 3: تبويبا «إعدادات عامة» و«إعدادات مخصصة للصناديق» ── */
const adminHost = readSrc('components/settings/inboxes/InboxesAdmin.tsx');
ok(adminHost.includes('<GeneralSettingsTab') && adminHost.includes('<CustomSettingsTab'), 's3 host: InboxesAdmin يثبّت التبويبين الحقيقيين');
ok(!adminHost.includes('PlaceholderPanel'), 's3 host: لا لوحات عنوان مؤقتة بعد المرحلة 3');

const generalTab = readSrc('components/settings/inboxes/GeneralSettingsTab.tsx');
ok(generalTab.includes('الإسناد التلقائي — الافتراضي العام'), 's3 general: بطاقة الإسناد التلقائي — الافتراضي العام');
ok(generalTab.includes('مفتاح الإيقاف العام'), 's3 general: مفتاح الإيقاف العام حاضر');
ok(generalTab.includes('وضع التعلم — الافتراضي العام'), 's3 general: بطاقة وضع التعلم — الافتراضي العام منفصلة');
ok(generalTab.includes("apiJson('/api/inboxes/auto-assign-global'") && generalTab.includes("apiJson('/api/inboxes/policy-defaults'"), 's3 general: الحفظ عبر auto-assign-global وpolicy-defaults');
ok(generalTab.includes("confirmLabel: 'حفظ وتطبيق'"), 's3 general: تأكيد الحفظ بزر «حفظ وتطبيق»');
ok(
  generalTab.indexOf('computeInheritingInboxes') > -1 &&
    generalTab.indexOf('await computeInheritingInboxes()') < generalTab.indexOf("apiJson('/api/inboxes/auto-assign-global', 'PUT'"),
  's3 general: حساب الصناديق الوارثة يسبق أي PUT عند الحفظ'
);
ok(generalTab.includes('sectionIsEmpty(pol?.policy?.auto_assign)'), 's3 general: الوراثة = قسم auto_assign مخزّن فارغ/غائب');

const customTab = readSrc('components/settings/inboxes/CustomSettingsTab.tsx');
const settingsUi = readSrc('components/settings/inboxes/inboxSettingsUi.tsx');
ok(customTab.includes("useUrlParam('inbox')") && customTab.includes("useUrlParam('itab')"), 's3 custom: الاختيار في ?inbox= والتبويب الداخلي في ?itab=');
ok(customTab.includes('لا توجد صناديق مطابقة للبحث'), 's3 custom: نص فراغ بحث منتقي الصناديق');
for (const t of ['نظرة عامة', 'الموظفون والوصول', 'الإسناد التلقائي', 'قواعد الاستجابة', 'الرؤية والتعلم', 'سجل الأحداث']) {
  ok(customTab.includes(`label: '${t}'`), `s3 custom: تبويب داخلي «${t}»`);
}
ok(customTab.includes('الإعداد مكتمل') && customTab.includes('اكتمال الإعداد'), 's3 custom: بطاقة اكتمال الإعداد وحالتها الكاملة');
ok(customTab.includes("apiJson(`/api/inboxes/${inbox.id}/members`, 'PUT'") && customTab.includes("'DELETE'"), 's3 custom: الأعضاء عبر members PUT/DELETE');
ok(customTab.includes('استخدام الإعدادات العامة'), 's3 custom: المفتاح الأول «استخدام الإعدادات العامة»');
ok(customTab.includes("value: null"), 's3 custom: إعادة الوراثة عبر PUT بقيمة null');
ok(customTab.includes('المصدر الحالي:'), 's3 custom: شريط المصدر الحالي');
ok(customTab.includes('إذا لم يتوفر موظف بالوردية: الإسناد لموظف خارج ورديته'), 's3 custom: تسمية الاحتياط الأول حرفياً');
ok(customTab.includes('احتياط: الإسناد إلى المشرف') && customTab.includes('احتياط: التصعيد إلى مدير النظام'), 's3 custom: تسميتا الاحتياط الباقيتان حرفياً');
ok(customTab.includes('يُسجَّل في سجل الأحداث عند تفعيله'), 's3 custom: ملاحظة تسجيل تجاهل الوردية');
ok(customTab.includes('قواعد الاستجابة') && customTab.includes('قاعدة استجابة جديدة'), 's3 rules: التسمية المعتمدة «قواعد الاستجابة»');
ok(!customTab.includes('قواعد الفتح') && !customTab.includes('فتح تلقائي') && !settingsUi.includes('قواعد الفتح'), 's3 rules: كلمة «الفتح» غائبة من تسميات ميزة القواعد');
ok(customTab.includes('auto-open-rules/preview') && customTab.includes('المعاينة المباشرة:'), 's3 rules: المعاينة المباشرة من مسار preview');
ok(customTab.includes('terminate_grants'), 's3 rules: تعطيل القاعدة يدعم إنهاء المنح');
ok(customTab.includes('e?.status === 409') && customTab.includes('لا يمكن حذف هذه القاعدة'), 's3 rules: رفض الحذف 409 يظهر إشعاراً مهنياً لا نصاً خاماً');
ok(customTab.includes('TagPicker'), 's3 rules: مرشح الوسوم عبر TagPicker');
ok(customTab.split("title: 'حُفظت القاعدة'").length - 1 === 1, 's3 rules: إشعار نجاح القاعدة في موضع واحد (بعد الحفظ فقط)');
ok(
  customTab.indexOf('auto-open-rules`, \'POST\'') > -1 &&
    customTab.indexOf('auto-open-rules`, \'POST\'') < customTab.indexOf("title: 'حُفظت القاعدة'"),
  's3 rules: استدعاء الحفظ يسبق إشعار النجاح'
);
ok(customTab.includes('ظاهر — قراءة فقط') && customTab.includes('ردود الرقابة لا تقتنص المحادثة'), 's3 visibility: وضع الرؤية والمستجيب الأول على مستوى الصندوق');
ok(customTab.includes('المتعلمون'), 's3 visibility: قائمة المتعلمين من أعضاء الصندوق');
ok(customTab.includes('لا توجد أحداث بعد لهذا الصندوق'), 's3 events: نص فراغ سجل الأحداث');
ok(customTab.includes('policy-events?limit=50'), 's3 events: آخر 50 حدثاً من policy-events');
ok(settingsUi.includes('tzDisplayName') && settingsUi.includes('/api/attendance/settings'), 's3 tz: تسمية المنطقة الزمنية ديناميكية من إعداد النظام');
for (const [rel, text] of [
  ['GeneralSettingsTab', generalTab],
  ['CustomSettingsTab', customTab],
  ['inboxSettingsUi', settingsUi],
] as const) {
  ok(!/[٠-٩]/.test(text), `s3 digits: لا أرقام عربية مشرقية في ${rel}`);
  ok(!/\.staff\s*\|\|/.test(text), `s3 staff: لا نمط st.staff الخاطئ في ${rel}`);
}

/* ── المرحلة 4: إدارة الصناديق للجوال (استبدال كامل لـ MobileInboxesAdmin) ── */
const mobileAdmin = readSrc('components/mobile/MobileInboxesAdmin.tsx');
ok(mobileAdmin.includes('export function MobileInboxesAdmin'), 's4 mobile: MobileInboxesAdmin مُصدَّر بنفس الاسم');
ok(mobileAdmin.includes('title="إدارة الصناديق"'), 's4 mobile: شاشة «إدارة الصناديق» عبر MobileScreen');
for (const t of ['الصناديق', 'إعدادات عامة', 'إعدادات مخصصة']) {
  ok(mobileAdmin.includes(`label: '${t}'`), `s4 mobile: تبويب علوي «${t}»`);
}
ok(mobileAdmin.includes("from '../settings/inboxes/GeneralSettingsTab'") && mobileAdmin.includes('<GeneralSettingsTab />'), 's4 mobile: تبويب «إعدادات عامة» يعيد استعمال مكوّن سطح المكتب');
ok(!mobileAdmin.includes('stJson.staff') && !/\.staff\s*\|\|/.test(mobileAdmin), 's4 mobile: النمط الخاطئ stJson.staff زال نهائياً');
ok(mobileAdmin.includes('fetchStaffOptions'), 's4 mobile: الموظفون عبر fetchStaffOptions المشتركة (قراءة .data)');
ok(mobileAdmin.includes('UNDO_WINDOW_MS = 6000') && mobileAdmin.includes('تراجع'), 's4 mobile: حذف مؤجل 6 ثوانٍ مع تراجع');
ok(mobileAdmin.includes("title: 'حذف الصندوق'") && mobileAdmin.includes('تبقى في الأرشيف ويُلغى ربط الخطوط فقط'), 's4 mobile: تأكيد الحذف عبر ask() بنص الأرشيف/فك الربط');
ok(mobileAdmin.includes('غير مرتبط بأي صندوق حالياً') && mobileAdmin.includes('إنشاء صندوق بهذا الخط'), 's4 mobile: شريط الخطوط غير المرتبطة مع إنشاء صندوق بالخط');
ok(mobileAdmin.includes('وارث للإعدادات العامة'), 's4 mobile: حالة الوراثة نص صريح في البطاقة');
ok(mobileAdmin.includes("apiJson('/api/inboxes', 'POST'") && mobileAdmin.includes("'PUT'"), 's4 mobile: إنشاء/تعديل الصندوق عبر واجهات المرحلة 1');
ok(mobileAdmin.indexOf('مشرف الصندوق') > -1 && mobileAdmin.indexOf('مشرف الصندوق') < mobileAdmin.indexOf('لون الصندوق'), 's4 mobile: المشرف قبل اللون في النموذج');
ok(mobileAdmin.includes('TagPicker') && mobileAdmin.includes('ModernColorPicker'), 's4 mobile: منتقي الوسوم ومنتقي اللون الحر في النموذج');
ok(mobileAdmin.includes('StickySaveBar') && mobileAdmin.includes('var(--bottom-inset)'), 's4 mobile: شريط حفظ ثابت يحترم --bottom-inset');
ok(mobileAdmin.includes('حفظ الصندوق') && mobileAdmin.includes('حفظ القاعدة'), 's4 mobile: أزرار الحفظ في الأشرطة الثابتة (النموذج + محرر القواعد)');
ok(mobileAdmin.includes('overflow-x-auto') && mobileAdmin.includes('whitespace-nowrap') && mobileAdmin.includes('flex-none whitespace-nowrap'), 's4 mobile: شريط تبويبات داخلية ممرّر بلا انكماش ولا قصّ كلمات');
ok(mobileAdmin.includes('scrollIntoView') && mobileAdmin.includes('maskImage'), 's4 mobile: تمرير تلقائي للتبويب المحدد + تلاشي حافة التمرير');
for (const t of ['نظرة عامة', 'الموظفون', 'الإسناد', 'قواعد الاستجابة', 'الرؤية', 'السجل']) {
  ok(mobileAdmin.includes(`label: '${t}'`), `s4 mobile: تبويب داخلي مختصر «${t}»`);
}
ok(mobileAdmin.includes('استخدام الإعدادات العامة') && mobileAdmin.includes('إذا لم يتوفر موظف بالوردية: الإسناد لموظف خارج ورديته'), 's4 mobile: دلالات الوراثة وتسمية الاحتياط حرفياً');
ok(mobileAdmin.includes('auto-open-rules/preview') && mobileAdmin.includes('المعاينة المباشرة:'), 's4 mobile: معاينة القواعد المباشرة');
ok(mobileAdmin.includes('terminate_grants') && mobileAdmin.includes('e?.status === 409'), 's4 mobile: إنهاء المنح عند التعطيل + معالجة 409 عند الحذف');
ok(mobileAdmin.includes('policy-events?limit=50'), 's4 mobile: سجل الأحداث آخر 50');
ok(mobileAdmin.includes('useSystemTimezoneLabel'), 's4 mobile: تسمية المنطقة الزمنية ديناميكية في جدول القواعد');
ok(!mobileAdmin.includes('قواعد الفتح'), 's4 mobile: كلمة «الفتح» غائبة من تسميات ميزة القواعد');
ok(!mobileAdmin.includes('bg-white') && !mobileAdmin.includes('text-black'), 's4 mobile: لا أسطح بيضاء/نصوص سوداء مثبّتة (سلامة الوضع الداكن)');
ok(!/[٠-٩]/.test(mobileAdmin), 's4 mobile: لا أرقام عربية مشرقية');
// الهيكلية 1.4: MobileSettings خرج من التدفق في 1.3 (أسطح جوال
// مخصصة لكل قسم) وحُذف نهائياً؛ إدارة الصناديق على الجوال بيتها
// /admin/inboxes بسطح MobileInboxesAdmin.
ok(!fs.existsSync(path.join(SRC_ROOT, 'components/mobile/MobileSettings.tsx')), 's14 mobile: MobileSettings محذوف بعد خروجه من التدفق');

console.log(`tests/inboxmgmt: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
