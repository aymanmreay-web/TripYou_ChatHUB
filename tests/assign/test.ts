/**
 * اختبارات ASSIGN-FIX (2026-11-24) — طبقة إصلاح عيوب نظام الإسناد/الطلبات
 * (تدقيق الإسناد §9 + مصفوفة السيناريوهات §7، ما يخص المرحلة A):
 *
 *  1) محرك قرار واحد: الاعتماد عبر /api/permission-requests يُسند فعلاً،
 *     والقرار عبر مسار اللوحة القديم /api/line-grants يُسند بالطريقة نفسها
 *     ولا يكتب منح خط دائم.
 *  2) ذرّية: فشل كتابة الإسناد ⇒ 500 والطلب يبقى معلقاً ولا أثر جزئي.
 *  3) إعادة فتح المحلولة عند الإسناد + عدم مساس سجل طلبات الحل (CSAT).
 *  4) نموذج الرؤية على الخادم: سيناريو Denis الحرفي — مسند إليه معتمد
 *     يحسب FULL، ونوع assignment نفسه منح معترف به.
 *  5) توجيه المشرف: مشرف الصندوق المسجل أولاً، والبث احتياط فقط.
 *  6) تقاعد /api/access-requests: 410 ولا يكتب شيئاً.
 *  7) سجل التاريخ في hub.audit_log لكل انتقال إسناد.
 *  8) حارس المنح الأجوف: اعتماد بلا تصريح خط ⇒ 422 ويبقى الطلب معلقاً.
 *  9) ASSIGN-B: المشاركة + المنع الذاتي + انتهاء 24 ساعة قراءةً.
 * 10) ASSIGN-B-TRANSFER (Q-021 بعد تطبيق العمود حياً): دورة نقل الإسناد —
 *     تحقق الإنشاء (هدف نشط وعضو)، حارس الهدف الأجوف، أثر ذرّي + تدقيق
 *     conversation.transfer + إشعارات الأطراف الثلاثة، منع ذاتي للهدف
 *     والطالب، وانتهاء يشمل النقل.
 *
 * التشغيل من جذر المستودع: node tests/assign/run.mjs
 */
import { NextRequest } from 'next/server';
import * as permReq from '../../apps/hub-web/src/app/api/permission-requests/route';
import * as lineGrants from '../../apps/hub-web/src/app/api/line-grants/route';
import * as legacy from '../../apps/hub-web/src/app/api/access-requests/route';
import * as convRoute from '../../apps/hub-web/src/app/api/conversations/route';
import * as inboxRoute from '../../apps/hub-web/src/app/api/inboxes/route';
import * as policyRoute from '../../apps/hub-web/src/app/api/inboxes/[id]/policy/route';
import * as policyDefaultsRoute from '../../apps/hub-web/src/app/api/inboxes/policy-defaults/route';
import * as rulesRoute from '../../apps/hub-web/src/app/api/inboxes/[id]/auto-open-rules/route';
import * as ruleRoute from '../../apps/hub-web/src/app/api/inboxes/[id]/auto-open-rules/[ruleId]/route';
import * as previewRoute from '../../apps/hub-web/src/app/api/inboxes/[id]/auto-open-rules/preview/route';
import { evaluateConversation, tryFirstResponderClaim, releaseSilentClaims, closeExpiredGrants, scheduleActive, filtersMatch } from '../../apps/hub-web/src/lib/autoOpen';
import { tryAutoAssign, runAutoAssignSweep } from '../../apps/hub-web/src/lib/webhookHandlers/autoAssign';
import * as globalRoute from '../../apps/hub-web/src/app/api/inboxes/auto-assign-global/route';
import * as eventsRoute from '../../apps/hub-web/src/app/api/inboxes/[id]/policy-events/route';
import * as msgRoute from '../../apps/hub-web/src/app/api/evolution/instances/[name]/messages/route';
import { computeConversationAccess, computeAccessForJids, accessLevelFromFacts } from '../../apps/hub-web/src/lib/conversationAccess';
import { denyConversation } from '../../apps/hub-web/src/lib/access';
import { writeAssignmentHistory, assignmentHistoryAction, TYPE_LABEL, REQUEST_TTL_MS, isRequestExpired as engineExpired } from '../../apps/hub-web/src/lib/requests/engine';
import { pendingIdSet, countPendingRequests, isRequestExpired as clientExpired, REQUEST_TTL_MS as CLIENT_TTL_MS } from '../../apps/hub-web/src/lib/notifications/pendingRequests';

/* ───────────────────────── التجهيزات ───────────────────────── */
const OWNER = 'a0000000-0000-4000-8000-000000000001';
const DENIS = '50aac034-e65c-4314-a98f-baad152020fe'; // معرف Denis الحقيقي
const COLLEAGUE = 'c0000000-0000-4000-8000-000000000003';
const SUPERVISOR = 'd0000000-0000-4000-8000-000000000004';
const VIEWALL = 'e0000000-0000-4000-8000-000000000005';
const OUTSIDER = 'f0000000-0000-4000-8000-000000000006';
const VIEWER = 'b0000000-0000-4000-8000-000000000002';
const NOREAD = '70000000-0000-4000-8000-000000000007'; // عضو صندوق بلا تصريح قراءة على الخط (هدف أجوف للنقل)
const L1 = '11111111-1111-4111-8111-111111111111'; // Sells_2 «المبيعات 2»
const L2 = '22222222-2222-4222-8222-222222222222'; // Master
const IB1 = '91111111-1111-4111-8111-111111111111'; // له مشرف مسجل
const IB2 = '92222222-2222-4222-8222-222222222222'; // بلا مشرف
const DENIS_JID = '120363427871075445@g.us'; // مجموعة ResvBAR الحقيقية
const JID_A = '111111111111111111@g.us';
const JID_B = '222222222222222222@g.us';
const JID_R = '333333333333333333@g.us';
const JID_U = '444444444444444444@g.us';
const JID_T = '555555555555555555@g.us'; // محادثة النقل (محلولة، مسندة للزميل)
const JID_C1 = '666666666666666666@g.us'; // محادثة C1 النظيفة (مسندة للزميل، بلا منح)
const JID_FR = '777777777777777777@s.whatsapp.net'; // فردية غير مسندة (مستجيب أول)
const JID_FR2 = '888888888888888888@s.whatsapp.net'; // فردية غير مسندة ثانية

const POLICY_KEYS = ['inbox.policy_auto_assign', 'inbox.policy_auto_open', 'inbox.policy_visibility', 'inbox.manage_supervisors'];
const ALL_KEYS = ['inbox.view', 'inbox.reply', 'inbox.request_access', 'inbox.approve_access', 'inbox.assign', 'inbox.change_status', 'inbox.view_all', 'inboxes.manage', ...POLICY_KEYS];
const AGENT_PERMS = ['inbox.view', 'inbox.reply', 'inbox.request_access', 'inbox.assign', 'inbox.change_status'];
const SUP_NOKEY = '80000000-0000-4000-8000-000000000008'; // مشرف صندوق بلا مفاتيح سياسات
const TRAINEE = '81000000-0000-4000-8000-000000000009'; // متدرب (دور trainee)
const VIEWER2 = '82000000-0000-4000-8000-000000000010'; // قارئ ثانٍ بلا أي تاريخ منح — لاختبارات السياسات
const L3 = '33333333-3333-4333-8333-333333333333'; // خط صندوق المشرف بلا مفاتيح
const IB3 = '93333333-3333-4333-8333-333333333333'; // مشرفه SUP_NOKEY

(globalThis as any).__DB = {
  seq: 100,
  failOn: null as string | null,
  allKeys: ALL_KEYS,
  rolePerms: {
    super_admin: ALL_KEYS,
    support_agent: AGENT_PERMS,
    // مشرف بمفاتيح السياسات الثلاثة (بلا manage_supervisors — super_only)
    sales_lead: [...AGENT_PERMS, 'inbox.approve_access', 'inbox.policy_auto_assign', 'inbox.policy_auto_open', 'inbox.policy_visibility'],
    // مشرف بلا أي مفتاح سياسة — لاختبار بوابة المفتاح
    lead_nokey: [...AGENT_PERMS, 'inbox.approve_access'],
    trainee: ['inbox.view'],
    quality: ['inbox.view', 'inbox.view_all'],
  },
  staff: [
    { id: OWNER, full_name: 'المالك', role: 'super_admin', status: 'active', auth_user_id: 'au_owner' },
    { id: DENIS, full_name: 'Denis', role: 'support_agent', status: 'active', auth_user_id: 'au_denis' },
    { id: COLLEAGUE, full_name: 'زميل', role: 'support_agent', status: 'active', auth_user_id: 'au_col' },
    { id: SUPERVISOR, full_name: 'مشرف', role: 'sales_lead', status: 'active', auth_user_id: 'au_sup' },
    { id: VIEWALL, full_name: 'مراقب', role: 'quality', status: 'active', auth_user_id: 'au_vall' },
    { id: OUTSIDER, full_name: 'خارجي', role: 'support_agent', status: 'active', auth_user_id: 'au_out' },
    { id: VIEWER, full_name: 'قارئ', role: 'support_agent', status: 'active', auth_user_id: 'au_view' },
    { id: NOREAD, full_name: 'بلا قراءة', role: 'support_agent', status: 'active', auth_user_id: 'au_noread' },
    { id: SUP_NOKEY, full_name: 'مشرف بلا مفاتيح', role: 'lead_nokey', status: 'active', auth_user_id: 'au_sup2' },
    { id: TRAINEE, full_name: 'متدرب', role: 'trainee', status: 'active', auth_user_id: 'au_trainee' },
    { id: VIEWER2, full_name: 'قارئ 2', role: 'support_agent', status: 'active', auth_user_id: 'au_view2' },
  ],
  tokens: {
    t_owner: { id: 'au_owner' }, t_denis: { id: 'au_denis' }, t_col: { id: 'au_col' },
    t_sup: { id: 'au_sup' }, t_vall: { id: 'au_vall' }, t_out: { id: 'au_out' }, t_view: { id: 'au_view' },
    t_noread: { id: 'au_noread' }, t_sup2: { id: 'au_sup2' }, t_trainee: { id: 'au_trainee' }, t_view2: { id: 'au_view2' },
  },
  lines: [
    { id: L1, instance_name: 'Sells_2', title_ar: 'المبيعات 2' },
    { id: L2, instance_name: 'Master', title_ar: 'الرئيسي' },
    { id: L3, instance_name: 'Support_3', title_ar: 'الدعم 3' },
  ],
  inboxes: [
    { id: IB1, name_ar: 'صندوق العمليات', supervisor_id: SUPERVISOR },
    { id: IB2, name_ar: 'صندوق عام', supervisor_id: null },
    { id: IB3, name_ar: 'صندوق الدعم', supervisor_id: SUP_NOKEY },
  ],
  inbox_lines: [
    { inbox_id: IB1, line_id: L1 },
    { inbox_id: IB2, line_id: L2 },
    { inbox_id: IB3, line_id: L3 },
  ],
  inbox_access: [
    { staff_id: DENIS, inbox_id: IB1 },
    { staff_id: COLLEAGUE, inbox_id: IB1 },
    { staff_id: VIEWER, inbox_id: IB1 },
    { staff_id: NOREAD, inbox_id: IB1 },
    { staff_id: SUP_NOKEY, inbox_id: IB3 },
    { staff_id: TRAINEE, inbox_id: IB1 },
    { staff_id: VIEWER2, inbox_id: IB1 },
  ],
  line_access: [
    { staff_id: DENIS, line_id: L1, can_read: true, can_send: true },
    { staff_id: COLLEAGUE, line_id: L1, can_read: true, can_send: true },
    { staff_id: SUPERVISOR, line_id: L1, can_read: true, can_send: false },
    { staff_id: VIEWER, line_id: L1, can_read: true, can_send: false },
    { staff_id: TRAINEE, line_id: L1, can_read: true, can_send: true },
    { staff_id: VIEWER2, line_id: L1, can_read: true, can_send: false },
  ],
  conversations: [
    { id: 'conv-denis', chat_jid: DENIS_JID, line_id: L1, assigned_staff_id: DENIS, status: 'resolved', resolved_at: '2026-11-23T00:00:00Z', title: 'ResvBAR' },
    { id: 'conv-a', chat_jid: JID_A, line_id: L1, assigned_staff_id: null, status: 'open', resolved_at: null, title: 'A' },
    { id: 'conv-b', chat_jid: JID_B, line_id: L1, assigned_staff_id: COLLEAGUE, status: 'in_progress', resolved_at: null, title: 'B' },
    { id: 'conv-r', chat_jid: JID_R, line_id: L1, assigned_staff_id: COLLEAGUE, status: 'resolved', resolved_at: '2026-11-22T00:00:00Z', title: 'R' },
    { id: 'conv-u', chat_jid: JID_U, line_id: L1, assigned_staff_id: null, status: 'open', resolved_at: null, title: 'U' },
    { id: 'conv-t', chat_jid: JID_T, line_id: L1, assigned_staff_id: COLLEAGUE, status: 'resolved', resolved_at: '2026-11-22T00:00:00Z', title: 'T' },
    // ASSIGN-C1: محادثة نظيفة بلا أي منح/طلبات سابقة — لمصفوفة السياسات والتعلم
    { id: 'conv-c1', chat_jid: JID_C1, line_id: L1, assigned_staff_id: COLLEAGUE, status: 'in_progress', resolved_at: null, title: 'C1', is_group: true, contact_id: null },
    // ASSIGN-C2: محادثتان فرديتان غير مسندتين — لاختبارات المستجيب الأول
    { id: 'conv-fr', chat_jid: JID_FR, line_id: L1, assigned_staff_id: null, status: 'open', resolved_at: null, title: 'FR', is_group: false, contact_id: null },
    { id: 'conv-fr2', chat_jid: JID_FR2, line_id: L1, assigned_staff_id: null, status: 'open', resolved_at: null, title: 'FR2', is_group: false, contact_id: null },
  ],
  resolution_requests: [{ id: 'rr1', chat_jid: JID_R, status: 'approved' }],
  requests: [
    { id: 'req-denis-1', staff_id: DENIS, type: 'assignment', line_id: L1, chat_jid: JID_R, inbox_id: IB1, status: 'pending', escalated: false },
    { id: 'req-panel-1', staff_id: COLLEAGUE, type: 'assignment', line_id: L1, chat_jid: JID_A, inbox_id: IB1, status: 'pending', escalated: false },
    { id: 'req-atomic-1', staff_id: DENIS, type: 'assignment', line_id: L1, chat_jid: JID_B, inbox_id: IB1, status: 'pending', escalated: false },
    { id: 'req-hollow-1', staff_id: OUTSIDER, type: 'assignment', line_id: L1, chat_jid: JID_B, inbox_id: IB1, status: 'pending', escalated: false },
    { id: 'req-hollow-2', staff_id: OUTSIDER, type: 'read', line_id: L1, chat_jid: JID_B, inbox_id: IB1, status: 'pending', escalated: false },
    { id: 'req-reply-1', staff_id: OUTSIDER, type: 'line_reply', line_id: L1, chat_jid: JID_B, inbox_id: IB1, status: 'pending', escalated: false },
    { id: 'req-group-1', staff_id: DENIS, type: 'group_join', line_id: L1, chat_jid: JID_B, inbox_id: IB1, status: 'pending', escalated: false },
    { id: 'req-reject-1', staff_id: COLLEAGUE, type: 'read', line_id: L1, chat_jid: JID_R, inbox_id: IB1, status: 'pending', escalated: false },
    { id: 'req-grant-1', staff_id: COLLEAGUE, type: 'read', line_id: L1, chat_jid: DENIS_JID, inbox_id: IB1, status: 'approved', escalated: false },
    { id: 'req-grant-2', staff_id: DENIS, type: 'assignment', line_id: L1, chat_jid: JID_B, inbox_id: IB1, status: 'approved', escalated: false },
    // ASSIGN-B: طلب قديم صريح التاريخ (أكثر من 24 ساعة قبل أي تشغيل) لاختبار الانتهاء
    { id: 'req-old-1', staff_id: COLLEAGUE, type: 'read', line_id: L1, chat_jid: JID_A, inbox_id: IB1, status: 'pending', escalated: false, created_at: '2026-11-20T00:00:00Z' },
    // ASSIGN-B-TRANSFER (Q-021): طلب نقل قديم منتهٍ — هدفه مخزّن في العمود الجديد
    { id: 'req-transfer-old', staff_id: COLLEAGUE, type: 'transfer', line_id: L1, chat_jid: JID_A, inbox_id: IB1, status: 'pending', escalated: false, target_staff_id: DENIS, created_at: '2026-11-20T00:00:00Z' },
  ],
  line_send_grants: [] as any[],
  audit_log: [] as any[],
  notifications: [] as any[],
  // ASSIGN-C1: جداول السياسات — فارغة افتراضياً (غياب الصف = الكل مطفأ)
  participants: [] as any[],
  inbox_policies: [] as any[],
  policy_events: [] as any[],
  app_settings: [] as any[],
  // ASSIGN-C2: قواعد الفتح + تاريخ الإسناد الجديد + الرسائل + الوسوم
  auto_open_rules: [] as any[],
  assignment_history: [] as any[],
  messages: [] as any[],
  conversation_tags: [] as any[],
  contact_tags: [] as any[],
  // ASSIGN-C3: الإعدادات العامة + جداول ATT-1 (ورديات/حضور/نشاط)
  public_settings: [] as any[],
  shift_templates: [] as any[],
  staff_shift_assignments: [] as any[],
  staff_presence: [] as any[],
  staff_activity_log: [] as any[],
};
const DB = () => (globalThis as any).__DB;
process.env.LINE_ACCESS_MODE = 'enforce';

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

const caller = (staffId: string, perms: string[], isSuper = false) =>
  ({ staffId, fullName: 'x', roleKey: 'support_agent', isSuper, permissions: new Set(perms) }) as any;

async function call(mod: any, method: string, token: string | null, url: string, body?: any, params?: any) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const init: any = { method, headers };
  if (body !== undefined && method !== 'GET') init.body = JSON.stringify(body);
  const req = new NextRequest(url, init);
  const res = params ? await mod[method](req, { params }) : await mod[method](req);
  let json: any = null;
  try { json = await res.json(); } catch { /* بلا جسم */ }
  return { status: res.status, json };
}
const conv = (jid: string) => DB().conversations.find((c: any) => c.chat_jid === jid);
const reqRow = (id: string) => DB().requests.find((r: any) => r.id === id);

/* ═══════════ 1) مصفوفة الرؤية على الخادم (قبل أي قرار) ═══════════ */
{
  const denis = caller(DENIS, AGENT_PERMS);
  const col = caller(COLLEAGUE, AGENT_PERMS);
  eq((await computeConversationAccess(denis, DENIS_JID)).level, 'full', 'رؤية: المسند إليه (Denis) كامل');
  eq((await computeConversationAccess(denis, DENIS_JID)).via, 'assignee', 'رؤية: عبر الإسناد');
  eq((await computeConversationAccess(col, DENIS_JID)).level, 'full', 'رؤية: منح قراءة معتمد كامل');
  eq((await computeConversationAccess(col, DENIS_JID)).via, 'grant', 'رؤية: عبر المنح');
  eq((await computeConversationAccess(denis, JID_B)).level, 'full', 'رؤية: منح assignment معتمد كامل ولو لم يكن المسند إليه');
  eq((await computeConversationAccess(denis, JID_B)).via, 'grant', 'رؤية: نوع assignment منح معترف به');
  eq((await computeConversationAccess(caller(SUPERVISOR, AGENT_PERMS), JID_B)).via, 'supervisor', 'رؤية: مشرف الصندوق المسجل كامل');
  eq((await computeConversationAccess(caller(VIEWALL, ['inbox.view', 'inbox.view_all']), JID_B)).via, 'view_all', 'رؤية: view_all كامل');
  eq((await computeConversationAccess(caller(OWNER, [], true), JID_B)).via, 'super', 'رؤية: المدير الأعلى كامل');
  eq((await computeConversationAccess(caller(VIEWER, AGENT_PERMS), JID_B)).level, 'shell', 'رؤية: عضو الخط بلا منح = هيكل فقط');
  eq((await computeConversationAccess(caller(OUTSIDER, AGENT_PERMS), JID_B)).level, 'none', 'رؤية: لا علاقة = لا شيء');
  const batch = await computeAccessForJids(denis, [DENIS_JID, JID_B, JID_U], ['Sells_2']);
  eq(batch.get(DENIS_JID)?.level, 'full', 'رؤية دفعة: Denis على محادثته كامل');
  eq(batch.get(JID_B)?.level, 'full', 'رؤية دفعة: منح assignment كامل');
  eq(batch.get(JID_U)?.level, 'shell', 'رؤية دفعة: عضوية فقط = هيكل');
}

/* ═══════════ 2) بوابة المحتوى denyConversation ═══════════ */
{
  const denied = await denyConversation(caller(VIEWER, AGENT_PERMS), JID_B, 'Sells_2', 'read');
  eq(denied?.status, 403, 'بوابة: محادثة زميل بلا منح تُحجب 403');
  eq(await denyConversation(caller(VIEWER, AGENT_PERMS), JID_U, 'Sells_2', 'read'), null, 'بوابة: غير المسندة تمر للاقتناص');
  eq(await denyConversation(caller(COLLEAGUE, AGENT_PERMS), DENIS_JID, 'Sells_2', 'read'), null, 'بوابة: صاحب المنح يمر');
  const noLine = await denyConversation(caller(OUTSIDER, AGENT_PERMS), JID_U, 'Sells_2', 'read');
  eq(noLine?.status, 403, 'بوابة: بلا تصريح خط يُحجب عند بوابة الخط');
}

/* ═══════════ 3) سيناريو Denis: اعتماد الإسناد عبر المسار الموحد ═══════════ */
{
  const csatBefore = JSON.stringify(DB().resolution_requests);
  const r = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-denis-1', decision: 'approved' });
  eq(r.status, 200, 'Denis: قرار الاعتماد 200');
  eq(reqRow('req-denis-1').status, 'approved', 'Denis: الطلب اعتُمد');
  eq(conv(JID_R).assigned_staff_id, DENIS, 'Denis: الإسناد كُتب فعلاً');
  eq(conv(JID_R).status, 'in_progress', 'إعادة فتح: المحلولة صارت قيد التنفيذ');
  eq(conv(JID_R).resolved_at, null, 'إعادة فتح: resolved_at صُفّر');
  eq(JSON.stringify(DB().resolution_requests), csatBefore, 'CSAT: سجل طلبات الحل لم يُلمس');
  const hist = DB().audit_log.find((a: any) => a.target_id === JID_R);
  eq(hist?.action, 'conversation.transfer', 'تاريخ: انتقال إسناد سُجّل');
  eq(hist?.detail?.from_staff_id, COLLEAGUE, 'تاريخ: من الزميل');
  eq(hist?.detail?.to_staff_id, DENIS, 'تاريخ: إلى Denis');
  eq(hist?.detail?.via, 'permission_request', 'تاريخ: عبر طلب معتمد');
  eq(hist?.detail?.request_id, 'req-denis-1', 'تاريخ: برقم الطلب');
  ok(DB().notifications.some((n: any) => n.staff_id === DENIS && n.kind === 'permission_result'), 'Denis: إشعار نتيجة وصله');
  eq((await computeConversationAccess(caller(DENIS, AGENT_PERMS), JID_R)).level, 'full', 'Denis: وصوله للمحتوى كامل بعد الاعتماد');
  const g = await call(permReq, 'GET', 't_owner', `http://localhost/api/permission-requests?staff_id=${DENIS}`);
  ok((g.json.grants || []).some((x: any) => x.chat_jid === JID_R && x.type === 'assignment'), 'منح: قائمة المنح تشمل نوع assignment');
  const batch = await call(convRoute, 'GET', 't_denis',
    `http://localhost/api/conversations?jids=${encodeURIComponent(DENIS_JID + ',' + JID_B)}&instances=Sells_2`);
  const items = batch.json.items || [];
  eq(items.find((i: any) => i.chat_jid === DENIS_JID)?.access_level, 'full', 'قائمة: access_level للمسند إليه full');
  eq(items.find((i: any) => i.chat_jid === JID_B)?.access_level, 'full', 'قائمة: access_level لمنح assignment full');
}

/* ═══════════ 4) تكافؤ مسار اللوحة: line-grants وكيل للمحرك نفسه ═══════════ */
{
  const r = await call(lineGrants, 'POST', 't_owner', 'http://localhost/api/line-grants',
    { action: 'decide', request_id: 'req-panel-1', decision: 'approved' });
  eq(r.status, 200, 'لوحة: القرار عبر المسار القديم 200');
  eq(conv(JID_A).assigned_staff_id, COLLEAGUE, 'لوحة: الإسناد حدث كما في المسار الموحد');
  eq(conv(JID_A).status, 'in_progress', 'لوحة: الحالة تقدّمت');
  eq(DB().line_send_grants.length, 0, 'لوحة: لا منح خط دائم يُكتب من القرارات');
  ok(DB().audit_log.some((a: any) => a.target_id === JID_A && a.detail?.via === 'permission_request'), 'لوحة: سجل تاريخ كُتب');
}

/* ═══════════ 5) الذرّية: فشل كتابة الإسناد يبقي الطلب معلقاً ═══════════ */
{
  DB().failOn = 'update hub.conversations';
  const r = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-atomic-1', decision: 'approved' });
  DB().failOn = null;
  eq(r.status, 500, 'ذرّية: الفشل يظهر 500 لا صمت');
  ok(String(r.json?.error || '').includes('بقي الطلب معلقاً'), 'ذرّية: رسالة عربية واضحة');
  eq(reqRow('req-atomic-1').status, 'pending', 'ذرّية: الطلب بقي معلقاً');
  eq(conv(JID_B).assigned_staff_id, COLLEAGUE, 'ذرّية: المحادثة لم تتغير');
  ok(!DB().audit_log.some((a: any) => a.detail?.request_id === 'req-atomic-1'), 'ذرّية: لا سجل تاريخ شبحي');
}

/* ═══════════ 6) حارس المنح الأجوف + استثناء line_reply ═══════════ */
{
  const r1 = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-hollow-1', decision: 'approved' });
  eq(r1.status, 422, 'أجوف: إسناد لموظف بلا تصريح خط يُمنع 422');
  ok(String(r1.json?.error || '').includes('تصريح قراءة'), 'أجوف: السبب مذكور بوضوح');
  eq(reqRow('req-hollow-1').status, 'pending', 'أجوف: الطلب بقي معلقاً');
  const r2 = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-hollow-2', decision: 'approved' });
  eq(r2.status, 422, 'أجوف: منح قراءة بلا تصريح خط يُمنع أيضاً');
  const r3 = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-reply-1', decision: 'approved' });
  eq(r3.status, 200, 'أجوف: line_reply مستثنى (المنح نفسه إذن الرد)');
  eq(reqRow('req-reply-1').status, 'approved', 'أجوف: line_reply اعتُمد');
}

/* ═══════════ 7) group_join لا يُقرَّر من المحرك الموحد ═══════════ */
{
  const r = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-group-1', decision: 'approved' });
  eq(r.status, 400, 'مجموعات: القرار من هنا مرفوض توجيهياً');
  ok(String(r.json?.error || '').includes('إدارة المجموعات'), 'مجموعات: الرسالة توجّه للمسار التنفيذي');
  eq(reqRow('req-group-1').status, 'pending', 'مجموعات: الطلب بقي معلقاً لمساره');
}

/* ═══════════ 8) الرفض: قرار نظيف + إشعار ═══════════ */
{
  const r = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-reject-1', decision: 'rejected' });
  eq(r.status, 200, 'رفض: 200');
  eq(reqRow('req-reject-1').status, 'rejected', 'رفض: الحالة رُفضت');
  eq(conv(JID_R).assigned_staff_id, DENIS, 'رفض: لا أثر على الإسناد');
}

/* ═══════════ 9) المسار القديم متقاعد: 410 بلا أي كتابة ═══════════ */
{
  const nBefore = DB().notifications.length;
  const rBefore = DB().requests.length;
  const r = await call(legacy, 'POST', 't_denis', 'http://localhost/api/access-requests',
    { chat_jid: JID_B, request_type: 'read', reason: 'x' });
  eq(r.status, 410, 'قديم: 410 Gone');
  eq(DB().notifications.length, nBefore, 'قديم: لا إشعارات غير قابلة للقرار');
  eq(DB().requests.length, rBefore, 'قديم: لا صفوف جديدة');
}

/* ═══════════ 10) توجيه المشرف: المسجل أولاً، والبث احتياط ═══════════ */
{
  const before = DB().notifications.length;
  const r1 = await call(permReq, 'POST', 't_denis', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'read', line_id: L1, chat_jid: JID_U, inbox_id: IB1, reason: 'اختبار' });
  eq(r1.status, 200, 'توجيه: إنشاء الطلب 200');
  const fresh = DB().notifications.slice(before).filter((n: any) => n.kind === 'permission_request');
  eq(fresh.length, 1, 'توجيه: إشعار واحد فقط مع مشرف مسجل');
  eq(fresh[0]?.staff_id, SUPERVISOR, 'توجيه: ذهب للمشرف المسجل لا للمالك');

  const before2 = DB().notifications.length;
  await call(permReq, 'POST', 't_denis', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'read_write', line_id: L2, chat_jid: JID_U, inbox_id: IB2, reason: 'اختبار' });
  const fresh2 = DB().notifications.slice(before2).filter((n: any) => n.kind === 'permission_request');
  ok(fresh2.some((n: any) => n.staff_id === OWNER), 'توجيه: بلا مشرف يصل البث للمالك');
  ok(fresh2.some((n: any) => n.staff_id === SUPERVISOR), 'توجيه: البث يشمل المشرفين بالأدوار');
  ok(!fresh2.some((n: any) => n.staff_id === DENIS), 'توجيه: البث لا يشمل الموظفين العاديين');
}

/* ═══════════ 11) إسناد مباشر من الصندوق: إعادة فتح + تاريخ ═══════════ */
{
  const r = await call(convRoute, 'PATCH', 't_owner', 'http://localhost/api/conversations',
    { chat_jid: DENIS_JID, instance: 'Sells_2', staff_id: COLLEAGUE });
  eq(r.status, 200, 'صندوق: إسناد مباشر 200');
  eq(conv(DENIS_JID).status, 'in_progress', 'صندوق: المحلولة أُعيد فتحها');
  eq(conv(DENIS_JID).resolved_at, null, 'صندوق: resolved_at صُفّر');
  const hist = DB().audit_log.filter((a: any) => a.target_id === DENIS_JID).pop();
  eq(hist?.detail?.via, 'inbox_patch', 'صندوق: التاريخ عبر الإسناد المباشر');
  eq(hist?.action, 'conversation.transfer', 'صندوق: فعل انتقال صحيح');
  const r2 = await call(convRoute, 'PATCH', 't_owner', 'http://localhost/api/conversations',
    { chat_jid: DENIS_JID, instance: 'Sells_2', staff_id: null });
  eq(r2.status, 200, 'صندوق: إلغاء إسناد 200');
  const hist2 = DB().audit_log.filter((a: any) => a.target_id === DENIS_JID).pop();
  eq(hist2?.action, 'conversation.unassign', 'صندوق: فعل إلغاء الإسناد سُجّل');
}

/* ═══════════ 12) نقطة الرسائل تخضع للبوابة نفسها ═══════════ */
{
  (globalThis as any).fetch = async () => ({ ok: true, status: 200, json: async () => ({ messages: [] }), text: async () => '' });
  const denied = await call(msgRoute, 'GET', 't_view', `http://localhost/api/evolution/instances/Sells_2/messages?chatId=${encodeURIComponent(JID_B)}`, undefined, { name: 'Sells_2' });
  eq(denied.status, 403, 'رسائل: محادثة زميل بلا منح 403');
  const allowed = await call(msgRoute, 'GET', 't_view', `http://localhost/api/evolution/instances/Sells_2/messages?chatId=${encodeURIComponent(JID_U)}`, undefined, { name: 'Sells_2' });
  eq(allowed.status, 200, 'رسائل: غير المسندة تُقرأ عادياً');
}

/* ═══════════ 13) مشرف الصندوق قابل للتعيين عبر API الصناديق ═══════════ */
{
  const set = await call(inboxRoute, 'PATCH', 't_owner', 'http://localhost/api/inboxes', { id: IB2, supervisor_id: SUPERVISOR });
  eq(set.status, 200, 'مشرف: التعيين 200');
  eq(set.json?.inbox?.supervisor_id, SUPERVISOR, 'مشرف: القيمة حُفظت');
  const bad = await call(inboxRoute, 'PATCH', 't_owner', 'http://localhost/api/inboxes', { id: IB2, supervisor_id: '00000000-0000-4000-8000-000000000099' });
  eq(bad.status, 400, 'مشرف: موظف غير موجود يُرفض');
  const forbidden = await call(inboxRoute, 'PATCH', 't_denis', 'http://localhost/api/inboxes', { id: IB2, supervisor_id: null });
  eq(forbidden.status, 403, 'مشرف: بلا inboxes.manage يُمنع');
  const list = await call(inboxRoute, 'GET', 't_owner', 'http://localhost/api/inboxes');
  eq((list.json.inboxes || []).find((i: any) => i.id === IB2)?.supervisor_id, SUPERVISOR, 'مشرف: يظهر في قائمة الصناديق');
  const clear = await call(inboxRoute, 'PATCH', 't_owner', 'http://localhost/api/inboxes', { id: IB2, supervisor_id: null });
  eq(clear.json?.inbox?.supervisor_id, null, 'مشرف: الإلغاء بـ null يعمل');
}

/* ═══════════ 14) دوال التاريخ النقية ═══════════ */
{
  eq(assignmentHistoryAction(null, 'x'), 'conversation.assign', 'تاريخ: إسناد من فراغ');
  eq(assignmentHistoryAction('x', null), 'conversation.unassign', 'تاريخ: إلغاء إسناد');
  eq(assignmentHistoryAction('x', 'y'), 'conversation.transfer', 'تاريخ: انتقال');
  let calls = 0;
  const counting = async () => { calls++; return []; };
  await writeAssignmentHistory(counting as any, { actorId: 'a', chatJid: 'j', fromStaffId: 'x', toStaffId: 'x', via: 'test' });
  eq(calls, 0, 'تاريخ: لا كتابة عند عدم تغيّر المسند إليه');
  await writeAssignmentHistory(counting as any, { actorId: 'a', chat_jid: undefined as any, chatJid: 'j', fromStaffId: null, toStaffId: 'x', via: 'test' } as any);
  eq(calls, 1, 'تاريخ: كتابة عند الانتقال الفعلي');
}

/* ═══════════ 15) ASSIGN-B: دورة المشاركة الكاملة (participate) ═══════════ */
{
  eq(TYPE_LABEL.participate, 'طلب مشاركة بالمحادثة', 'مشاركة: تسمية عربية في المحرك');
  // Q-021 نُفّذ (عمود target_staff_id طُبّق حياً باعتماد المالك) — النقل مبني الآن، وتُثبته الحزمة 18
  eq(TYPE_LABEL.transfer, 'طلب نقل إسناد محادثة', 'نقل: تسمية عربية في المحرك بعد تنفيذ Q-021');

  // قبل الطلب: القارئ عضو خط فقط = هيكل
  eq((await computeConversationAccess(caller(VIEWER, AGENT_PERMS), JID_B)).level, 'shell', 'مشاركة: قبل الاعتماد هيكل فقط');

  const before = DB().notifications.length;
  const create = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'participate', line_id: L1, chat_jid: JID_B, inbox_id: IB1, reason: 'مساعدة الزميل' });
  eq(create.status, 200, 'مشاركة: إنشاء الطلب 200');
  const pReq = DB().requests.find((r: any) => r.type === 'participate' && r.staff_id === VIEWER);
  ok(!!pReq, 'مشاركة: صف طلب حقيقي في الجدول');
  const fresh = DB().notifications.slice(before).filter((n: any) => n.kind === 'permission_request');
  eq(fresh.length, 1, 'مشاركة: إشعار واحد للمعتمِد');
  eq(fresh[0]?.staff_id, SUPERVISOR, 'مشاركة: الإشعار للمشرف المسجل أولاً');
  ok(String(fresh[0]?.title || '').includes('طلب مشاركة بالمحادثة'), 'مشاركة: عنوان الإشعار يسمي النوع');

  // ما زال هيكلاً قبل الاعتماد
  eq((await computeConversationAccess(caller(VIEWER, AGENT_PERMS), JID_B)).level, 'shell', 'مشاركة: الطلب المعلق لا يمنح شيئاً');

  const decide = await call(permReq, 'POST', 't_sup', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: pReq.id, decision: 'approved' });
  eq(decide.status, 200, 'مشاركة: الاعتماد عبر المحرك الموحد 200');
  eq(reqRow(pReq.id).status, 'approved', 'مشاركة: الطلب اعتُمد');

  const acc = await computeConversationAccess(caller(VIEWER, AGENT_PERMS), JID_B);
  eq(acc.level, 'full', 'مشاركة: المشارك يرى المحتوى كاملاً');
  eq(acc.via, 'participant', 'مشاركة: الدرجة «مشارك نشط» في سلم الرؤية');
  eq(conv(JID_B).assigned_staff_id, COLLEAGUE, 'مشاركة: المسند إليه لم يتغير (ليست إسناداً)');
  ok(DB().notifications.some((n: any) => n.staff_id === VIEWER && n.kind === 'permission_result'), 'مشاركة: إشعار نتيجة للطالب');

  const g = await call(permReq, 'GET', 't_owner', `http://localhost/api/permission-requests?staff_id=${VIEWER}`);
  ok((g.json.grants || []).some((x: any) => x.chat_jid === JID_B && x.type === 'participate'), 'مشاركة: تظهر في قائمة المنح الفعالة');

  const batch = await computeAccessForJids(caller(VIEWER, AGENT_PERMS), [JID_B], ['Sells_2']);
  eq(batch.get(JID_B)?.via, 'participant', 'مشاركة: مسار الدفعة (قائمة المحادثات) يعرف الدرجة نفسها');

  // الثبات بعد إسناد يدوي لاحق (الافتراضي المعتمد 1): الإسناد لا يقتل المشاركة
  const patch = await call(convRoute, 'PATCH', 't_owner', 'http://localhost/api/conversations',
    { chat_jid: JID_B, instance: 'Sells_2', staff_id: DENIS });
  eq(patch.status, 200, 'مشاركة: إسناد يدوي لاحق نجح');
  eq(conv(JID_B).assigned_staff_id, DENIS, 'مشاركة: الإسناد انتقل فعلاً');
  const acc2 = await computeConversationAccess(caller(VIEWER, AGENT_PERMS), JID_B);
  eq(acc2.level, 'full', 'مشاركة: المشارك بقي كاملاً بعد الإسناد اليدوي');
  eq(acc2.via, 'participant', 'مشاركة: الدرجة بقيت «مشارك» بعد الإسناد');

  // سلّم الأسبقية نقياً: مشارك يعلو المنح العادي، والإسناد يعلو المشارك
  const facts = { exists: true, assignedStaffId: COLLEAGUE, isAssignee: false, hasGrant: true, isParticipant: true, isSupervisor: false, lineRead: true, inboxMember: true };
  eq(accessLevelFromFacts(caller(VIEWER, AGENT_PERMS), facts).via, 'participant', 'سلم: المشارك فوق المنح');
  eq(accessLevelFromFacts(caller(VIEWER, AGENT_PERMS), { ...facts, isAssignee: true }).via, 'assignee', 'سلم: المسند إليه فوق المشارك');

  // الحارس الأجوف يشمل المشاركة: خارجي بلا تصريح خط لا يُعتمد
  await call(permReq, 'POST', 't_out', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'participate', line_id: L1, chat_jid: JID_B, inbox_id: IB1, reason: 'x' });
  const hollow = DB().requests.find((r: any) => r.type === 'participate' && r.staff_id === OUTSIDER);
  const hd = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: hollow.id, decision: 'approved' });
  eq(hd.status, 422, 'مشاركة: الحارس الأجوف يمنع اعتمادها بلا تصريح خط');
  eq(reqRow(hollow.id).status, 'pending', 'مشاركة: طلب الأجوف بقي معلقاً');
}

/* ═══════════ 16) ASSIGN-B: المنع الذاتي — لا قرار على طلب النفس (§10.3) ═══════════ */
{
  // المشرف (معتمِد) ينشئ طلباً ثم يحاول قراره بنفسه
  await call(permReq, 'POST', 't_sup', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'read', line_id: L1, chat_jid: JID_U, inbox_id: IB1, reason: 'طلب المشرف' });
  const own = DB().requests.find((r: any) => r.staff_id === SUPERVISOR && r.chat_jid === JID_U && r.status === 'pending');
  ok(!!own, 'منع ذاتي: طلب المشرف أُنشئ');
  const self = await call(permReq, 'POST', 't_sup', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: own.id, decision: 'approved' });
  eq(self.status, 403, 'منع ذاتي: قرار المعتمِد على طلبه 403');
  ok(String(self.json?.error || '').includes('بنفسك'), 'منع ذاتي: رسالة عربية واضحة');
  eq(reqRow(own.id).status, 'pending', 'منع ذاتي: الطلب بقي معلقاً');
  const byOther = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: own.id, decision: 'approved' });
  eq(byOther.status, 200, 'منع ذاتي: معتمِد آخر يستطيع القرار');

  // ويسري على الأنواع القديمة أيضاً: المالك لا يقرر طلبه
  await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'assignment', line_id: L1, chat_jid: JID_U, inbox_id: IB1, reason: 'طلب المالك' });
  const ownerReq = DB().requests.find((r: any) => r.staff_id === OWNER && r.type === 'assignment' && r.chat_jid === JID_U);
  const selfA = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: ownerReq.id, decision: 'approved' });
  eq(selfA.status, 403, 'منع ذاتي: يسري على نوع assignment القائم أيضاً');
  eq(reqRow(ownerReq.id).status, 'pending', 'منع ذاتي: طلب المالك بقي معلقاً لغيره');
}

/* ═══════════ 17) ASSIGN-B: انتهاء الطلبات بعد 24 ساعة (قراءةً) ═══════════ */
{
  eq(REQUEST_TTL_MS, 24 * 60 * 60 * 1000, 'انتهاء: مهلة المحرك 24 ساعة');
  eq(CLIENT_TTL_MS, REQUEST_TTL_MS, 'انتهاء: مرآة العميل تطابق المحرك');
  eq(engineExpired('2026-11-24T00:00:00Z', new Date('2026-11-25T00:00:00Z')), false, 'انتهاء: عند 24 ساعة تماماً لم ينتهِ بعد');
  eq(engineExpired('2026-11-24T00:00:00Z', new Date('2026-11-25T00:00:01Z')), true, 'انتهاء: بعد 24 ساعة منتهٍ');
  eq(engineExpired(null), false, 'انتهاء: بلا تاريخ لا انتهاء');

  const r = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-old-1', decision: 'approved' });
  eq(r.status, 410, 'انتهاء: قرار طلب منتهٍ يُرفض 410');
  ok(String(r.json?.error || '').includes('انتهت صلاحية'), 'انتهاء: رسالة عربية واضحة');
  eq(reqRow('req-old-1').status, 'pending', 'انتهاء: لا كتابة حالة مخترعة — يبقى pending في التخزين');

  const list = await call(permReq, 'GET', 't_owner', 'http://localhost/api/permission-requests?pending=1');
  const old = (list.json.requests || []).find((x: any) => x.id === 'req-old-1');
  eq(old?.expired, true, 'انتهاء: قائمة المعلقة تُعلّم القديم «منتهي»');
  const freshRow = (list.json.requests || []).find((x: any) => x.id === 'req-hollow-1');
  eq(freshRow?.expired, false, 'انتهاء: الطلب الطازج غير منتهٍ');

  // دوال العميل: المنتهي خارج مجموعة القابل للقرار وخارج العدّاد
  const rows = [
    { id: 'a', status: 'pending', created_at: '2026-11-20T00:00:00Z' },
    { id: 'b', status: 'pending', created_at: new Date().toISOString() },
    { id: 'c', status: 'approved', created_at: new Date().toISOString() },
  ] as any[];
  eq([...pendingIdSet(rows)], ['b'], 'انتهاء: مجموعة القابل للقرار تستبعد المنتهي');
  eq(countPendingRequests(rows), 1, 'انتهاء: العدّاد يستبعد المنتهي');
  eq(clientExpired(rows[0]), true, 'انتهاء: دالة العميل تعرف المنتهي من تاريخه');
  eq(clientExpired({ created_at: new Date().toISOString(), expired: true }), true, 'انتهاء: علم الخادم يُحترم');
}

/* ═══════════ 18) ASSIGN-B-TRANSFER (Q-021): دورة نقل الإسناد كاملة ═══════════ */
{
  // ── أ) تحقق الإنشاء: هدف إلزامي، موظف حقيقي نشط، وعضو خط/صندوق ──
  const noTarget = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_T, inbox_id: IB1, reason: 'x' });
  eq(noTarget.status, 400, 'نقل/إنشاء: بلا هدف يُرفض 400');
  const ghost = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_T, inbox_id: IB1, target_staff_id: '00000000-0000-4000-8000-000000000099', reason: 'x' });
  eq(ghost.status, 400, 'نقل/إنشاء: هدف غير موجود يُرفض 400');
  const reqCountBefore = DB().requests.length;
  const outsider = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_T, inbox_id: IB1, target_staff_id: OUTSIDER, reason: 'x' });
  eq(outsider.status, 400, 'نقل/إنشاء: هدف ليس عضواً في الخط/الصندوق يُرفض 400');
  ok(String(outsider.json?.error || '').includes('ليس عضواً'), 'نقل/إنشاء: رسالة العضوية واضحة');
  eq(DB().requests.length, reqCountBefore, 'نقل/إنشاء: الرفض لا يكتب أي صف');

  // عضو صندوق بلا تصريح قراءة على الخط: الإنشاء يمر (عضوية) والاعتماد يُحرس
  const hollowCreate = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_T, inbox_id: IB1, target_staff_id: NOREAD, reason: 'x' });
  eq(hollowCreate.status, 200, 'نقل/حارس: إنشاء نقل لعضو صندوق بلا قراءة خط يمر');
  const hollowReq = DB().requests.find((r: any) => r.type === 'transfer' && r.target_staff_id === NOREAD);
  eq(hollowReq?.target_staff_id, NOREAD, 'نقل/حارس: الهدف مخزّن في العمود الجديد');
  const hollowDecide = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: hollowReq.id, decision: 'approved' });
  eq(hollowDecide.status, 422, 'نقل/حارس: اعتماد نقل لهدف بلا تصريح قراءة يُمنع 422');
  ok(String(hollowDecide.json?.error || '').includes('الموظف المستهدف'), 'نقل/حارس: الرسالة تسمي الهدف لا الطالب');
  eq(reqRow(hollowReq.id).status, 'pending', 'نقل/حارس: الطلب بقي معلقاً');
  eq(conv(JID_T).assigned_staff_id, COLLEAGUE, 'نقل/حارس: الإسناد لم يتغير');

  // ── ب) دورة كاملة: الطالب هو المسند إليه الحالي (JID_T محلولة عند الزميل) ──
  const before = DB().notifications.length;
  const create = await call(permReq, 'POST', 't_col', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_T, inbox_id: IB1, target_staff_id: DENIS, reason: 'تسليم للزميل' });
  eq(create.status, 200, 'نقل: إنشاء الطلب 200');
  const tReq = DB().requests.find((r: any) => r.type === 'transfer' && r.staff_id === COLLEAGUE && r.chat_jid === JID_T);
  eq(tReq?.target_staff_id, DENIS, 'نقل: الهدف مخزّن في target_staff_id');
  const fresh = DB().notifications.slice(before).filter((n: any) => n.kind === 'permission_request');
  eq(fresh.length, 1, 'نقل: إشعار واحد للمعتمِد');
  eq(fresh[0]?.staff_id, SUPERVISOR, 'نقل: الإشعار للمشرف المسجل أولاً');
  ok(String(fresh[0]?.title || '').includes('طلب نقل إسناد محادثة'), 'نقل: عنوان الإشعار يسمي النوع');
  ok(String(fresh[0]?.body || '').includes('نقل الإسناد إلى Denis'), 'نقل: نص الإشعار يسمي الهدف');

  const list = await call(permReq, 'GET', 't_owner', 'http://localhost/api/permission-requests?pending=1');
  const listed = (list.json.requests || []).find((x: any) => x.id === tReq.id);
  eq(listed?.target_staff_id, DENIS, 'نقل: قائمة المعلقة تحمل معرف الهدف');
  eq(listed?.target_name, 'Denis', 'نقل: قائمة المعلقة تحمل اسم الهدف (من ← إلى)');
  eq(listed?.assignee_name, 'زميل', 'نقل: قائمة المعلقة تحمل اسم المسند إليه الحالي');

  const csatBefore = JSON.stringify(DB().resolution_requests);
  const decide = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: tReq.id, decision: 'approved' });
  eq(decide.status, 200, 'نقل: الاعتماد عبر المحرك الموحد 200');
  eq(reqRow(tReq.id).status, 'approved', 'نقل: الطلب اعتُمد');
  eq(conv(JID_T).assigned_staff_id, DENIS, 'نقل: الإسناد انتقل إلى الهدف فعلاً');
  eq(conv(JID_T).status, 'in_progress', 'نقل: المحلولة أُعيد فتحها عند النقل');
  eq(conv(JID_T).resolved_at, null, 'نقل: resolved_at صُفّر');
  eq(JSON.stringify(DB().resolution_requests), csatBefore, 'نقل: سجل CSAT لم يُلمس');
  const hist = DB().audit_log.find((a: any) => a.detail?.request_id === tReq.id);
  eq(hist?.action, 'conversation.transfer', 'نقل: صف تدقيق conversation.transfer');
  eq(hist?.detail?.from_staff_id, COLLEAGUE, 'نقل: التدقيق «من» المسند السابق');
  eq(hist?.detail?.to_staff_id, DENIS, 'نقل: التدقيق «إلى» الهدف');
  ok(DB().notifications.some((n: any) => n.staff_id === COLLEAGUE && n.kind === 'permission_result'), 'نقل: إشعار نتيجة للطالب');
  ok(DB().notifications.some((n: any) => n.staff_id === DENIS && String(n.title).includes('نُقلت إليك')), 'نقل: إشعار للمسند إليه الجديد');
  eq(DB().notifications.filter((n: any) => n.staff_id === COLLEAGUE && String(n.title).includes('نُقلت محادثة عنك')).length, 0, 'نقل: الطالب هو السابق نفسه — لا إشعار «عنك» مكرر');
  const accT = await computeConversationAccess(caller(DENIS, AGENT_PERMS), JID_T);
  eq(accT.level, 'full', 'نقل: الهدف يرى المحتوى كاملاً بعد النقل');
  eq(accT.via, 'assignee', 'نقل: وصول الهدف عبر الإسناد نفسه');
  const gD = await call(permReq, 'GET', 't_owner', `http://localhost/api/permission-requests?staff_id=${DENIS}`);
  ok(!(gD.json.grants || []).some((x: any) => x.type === 'transfer'), 'نقل: النقل أثر لا منح قائم (لا يظهر في المنح)');

  // ── ج) الأطراف الثلاثة متمايزون: طالب ثالث ينقل من مسند إلى هدف ──
  const create3 = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_B, inbox_id: IB1, target_staff_id: COLLEAGUE, reason: 'إعادة توزيع' });
  eq(create3.status, 200, 'نقل/ثلاثي: الإنشاء 200');
  const t3 = DB().requests.find((r: any) => r.type === 'transfer' && r.staff_id === VIEWER && r.chat_jid === JID_B);
  const decide3 = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: t3.id, decision: 'approved' });
  eq(decide3.status, 200, 'نقل/ثلاثي: الاعتماد 200');
  eq(conv(JID_B).assigned_staff_id, COLLEAGUE, 'نقل/ثلاثي: الإسناد انتقل من Denis إلى الزميل');
  ok(DB().notifications.some((n: any) => n.staff_id === VIEWER && n.kind === 'permission_result'), 'نقل/ثلاثي: إشعار نتيجة للطالب');
  ok(DB().notifications.some((n: any) => n.staff_id === COLLEAGUE && String(n.title).includes('نُقلت إليك')), 'نقل/ثلاثي: إشعار للهدف');
  ok(DB().notifications.some((n: any) => n.staff_id === DENIS && String(n.title).includes('نُقلت محادثة عنك')), 'نقل/ثلاثي: إشعار للمسند السابق الثالث');
  const hist3 = DB().audit_log.find((a: any) => a.detail?.request_id === t3.id);
  eq(hist3?.detail?.from_staff_id, DENIS, 'نقل/ثلاثي: التدقيق من المسند السابق');
  eq(hist3?.detail?.to_staff_id, COLLEAGUE, 'نقل/ثلاثي: التدقيق إلى الهدف');

  // ── د) الرفض: لا تغيير إطلاقاً ──
  const createR = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_A, inbox_id: IB1, target_staff_id: DENIS, reason: 'x' });
  eq(createR.status, 200, 'نقل/رفض: الإنشاء 200');
  const tR = DB().requests.find((r: any) => r.type === 'transfer' && r.staff_id === VIEWER && r.chat_jid === JID_A);
  const decideR = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: tR.id, decision: 'rejected' });
  eq(decideR.status, 200, 'نقل/رفض: القرار 200');
  eq(reqRow(tR.id).status, 'rejected', 'نقل/رفض: الحالة رُفضت');
  eq(conv(JID_A).assigned_staff_id, COLLEAGUE, 'نقل/رفض: الإسناد لم يتغير');
  ok(!DB().audit_log.some((a: any) => a.detail?.request_id === tR.id), 'نقل/رفض: لا صف تدقيق');

  // ── هـ) المنع الذاتي للهدف: المستهدف لا يعتمد نقله الوارد بنفسه ──
  const createS = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_U, inbox_id: IB1, target_staff_id: SUPERVISOR, reason: 'x' });
  eq(createS.status, 200, 'نقل/هدف-ذاتي: الإنشاء 200');
  const tS = DB().requests.find((r: any) => r.type === 'transfer' && r.target_staff_id === SUPERVISOR && r.chat_jid === JID_U);
  const selfT = await call(permReq, 'POST', 't_sup', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: tS.id, decision: 'approved' });
  eq(selfT.status, 403, 'نقل/هدف-ذاتي: قرار الهدف على نقله الوارد 403');
  ok(String(selfT.json?.error || '').includes('واردٍ إليك'), 'نقل/هدف-ذاتي: رسالة عربية واضحة');
  eq(reqRow(tS.id).status, 'pending', 'نقل/هدف-ذاتي: الطلب بقي معلقاً');
  const byOwner = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: tS.id, decision: 'approved' });
  eq(byOwner.status, 200, 'نقل/هدف-ذاتي: معتمِد آخر يستطيع القرار');
  eq(conv(JID_U).assigned_staff_id, SUPERVISOR, 'نقل/هدف-ذاتي: الإسناد كُتب بعد اعتماد الغير');

  // ── و) المنع الذاتي للطالب يسري على النقل أيضاً ──
  await call(permReq, 'POST', 't_sup', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'transfer', line_id: L1, chat_jid: JID_U, inbox_id: IB1, target_staff_id: DENIS, reason: 'تسليم' });
  const tOwn = DB().requests.find((r: any) => r.type === 'transfer' && r.staff_id === SUPERVISOR && r.status === 'pending');
  ok(!!tOwn, 'نقل/طالب-ذاتي: طلب المشرف أُنشئ');
  const selfR = await call(permReq, 'POST', 't_sup', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: tOwn.id, decision: 'approved' });
  eq(selfR.status, 403, 'نقل/طالب-ذاتي: قرار الطالب المعتمِد على طلبه 403');
  eq(reqRow(tOwn.id).status, 'pending', 'نقل/طالب-ذاتي: الطلب بقي معلقاً');

  // ── ز) الانتهاء يشمل النقل: طلب نقل قديم لا يُقرَّر ──
  const exp = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: 'req-transfer-old', decision: 'approved' });
  eq(exp.status, 410, 'نقل/انتهاء: قرار طلب نقل منتهٍ يُرفض 410');
  eq(reqRow('req-transfer-old').status, 'pending', 'نقل/انتهاء: يبقى pending في التخزين');
  eq(conv(JID_A).assigned_staff_id, COLLEAGUE, 'نقل/انتهاء: لا أثر على الإسناد');
}

/* ═══════════ 11) ASSIGN-C1: سياسات الصناديق + وضع التعلم (Q-024، §12.4–12.6) ═══════════ */
{
  const db = DB();
  const viewer = caller(VIEWER, AGENT_PERMS);
  const viewer2 = caller(VIEWER2, AGENT_PERMS);
  const outsider = caller(OUTSIDER, AGENT_PERMS);
  const trainee = { ...caller(TRAINEE, []), roleKey: 'trainee' } as any;

  // ── أ) تكافؤ الإطفاء الافتراضي: لا صفوف سياسات/مشاركين ⇒ سلوك اليوم حرفياً ──
  // عزل الحالة: اعتماد ASSIGN-B للمشاركة كتب صف مشارك حقيقياً (سلوك C1
  // الجديد نفسه) — نبدأ هذا القسم من جداول فارغة كما في الإنتاج اليوم،
  // وعلى محادثة نظيفة (JID_C1) لا منح سابقة عليها من أي قسم.
  db.participants.length = 0;
  eq(db.inbox_policies.length, 0, 'C1/إطفاء: لا صفوف سياسات في التجهيزات');
  eq(db.participants.length, 0, 'C1/إطفاء: لا صفوف مشاركين بعد العزل');
  eq((await computeConversationAccess(viewer, JID_C1)).level, 'shell', 'C1/إطفاء: عضو بلا منح = قشرة كاليوم');
  eq((await computeConversationAccess(outsider, JID_C1)).level, 'none', 'C1/إطفاء: خارجي = لا وصول كاليوم');
  eq((await computeConversationAccess(trainee, JID_C1)).level, 'shell', 'C1/إطفاء: متدرب بلا وضع تعلم = قشرة (عضو صندوق)');

  // ── ب) اعتماد participate يكتب صف مشارك، والسلّم يقرؤه بمصدره ──
  const createP = await call(permReq, 'POST', 't_view', 'http://localhost/api/permission-requests',
    { action: 'request', type: 'participate', line_id: L1, chat_jid: JID_C1, inbox_id: IB1, reason: 'متابعة' });
  eq(createP.status, 200, 'C1/مشارك: إنشاء طلب المشاركة 200');
  const pReq = db.requests.find((r: any) => r.type === 'participate' && r.staff_id === VIEWER && r.chat_jid === JID_C1 && r.status === 'pending');
  ok(!!pReq, 'C1/مشارك: الطلب موجود معلقاً');
  const decideP = await call(permReq, 'POST', 't_owner', 'http://localhost/api/permission-requests',
    { action: 'decide', request_id: pReq.id, decision: 'approved' });
  eq(decideP.status, 200, 'C1/مشارك: الاعتماد 200');
  const prow = db.participants.find((x: any) => x.staff_id === VIEWER && x.conversation_id === 'conv-c1');
  ok(!!prow, 'C1/مشارك: صف المشارك كُتب في الجدول');
  eq(prow?.source, 'request', 'C1/مشارك: المصدر request');
  eq(prow?.can_send, true, 'C1/مشارك: can_send=true افتراضياً للمشاركة المعتمدة');
  eq(prow?.granted_via_request_id, pReq.id, 'C1/مشارك: مرتبط بطلب الاعتماد');
  let acc = await computeConversationAccess(viewer, JID_C1);
  eq(acc.level, 'full', 'C1/مشارك: وصول كامل عبر صف المشارك');
  eq(acc.via, 'participant', 'C1/مشارك: الدرجة participant');
  eq(acc.canSend, true, 'C1/مشارك: الإرسال متاح');
  prow.can_send = false;
  acc = await computeConversationAccess(viewer, JID_C1);
  eq(acc.level, 'readonly', 'C1/مشارك: صف بلا إرسال = قراءة فقط');
  eq(acc.canSend, false, 'C1/مشارك: الإرسال ممنوع بلا can_send');
  prow.removed_at = new Date().toISOString();
  // إزالة الصف لا تُلغي منح الطلب المعتمد نفسه — سلوك المرحلة B محفوظ حرفياً
  acc = await computeConversationAccess(viewer, JID_C1);
  eq(acc.level, 'full', 'C1/مشارك: بعد إزالة الصف يبقى منح الطلب المعتمد (B محفوظ)');
  eq(acc.via, 'participant', 'C1/مشارك: الدرجة من حقيقة الطلب بعد زوال الصف');
  db.participants.length = 0;

  // ── ج) سياسة الرؤية الظاهرة + مفتاح إبقاء خيارات الطلب المستقل ──
  db.inbox_policies.push({ inbox_id: IB1, auto_assign: null, auto_assign_state: null, first_responder: null, updated_by: OWNER, updated_at: new Date().toISOString(),
    visibility: { mode: 'visible_readonly', keep_request_options: true, learning: { staff_ids: [] } } });
  acc = await computeConversationAccess(viewer2, JID_C1);
  eq(acc.level, 'readonly', 'C1/رؤية: مسندة لزميل + سياسة ظاهرة = قراءة فقط');
  eq(acc.via, 'policy', 'C1/رؤية: الدرجة policy');
  eq(acc.keepRequestOptions, true, 'C1/رؤية: خيارات الطلب مُبقاة');
  eq(await denyConversation(viewer2, JID_C1, 'Sells_2', 'read'), null, 'C1/رؤية: القراءة مسموحة خادمياً');
  const denySend = await denyConversation(viewer2, JID_C1, 'Sells_2', 'send');
  eq(denySend?.status, 403, 'C1/رؤية: الإرسال مرفوض خادمياً 403');
  db.inbox_policies[0].visibility.keep_request_options = false;
  eq((await computeConversationAccess(viewer2, JID_C1)).keepRequestOptions, false, 'C1/رؤية: إطفاء إبقاء الطلبات يسري');
  db.inbox_policies[0].visibility.mode = 'hidden';
  eq((await computeConversationAccess(viewer2, JID_C1)).level, 'shell', 'C1/رؤية: الوضع المخفي يعيد القشرة');

  // ── د) وضع التعلم: متدرب/مُسمّى/صف تعلم — قراءة فقط والإرسال مرفوض خادمياً ──
  db.inbox_policies[0].visibility = { mode: 'hidden', keep_request_options: true, learning: { enabled: true, staff_ids: [] } };
  acc = await computeConversationAccess(trainee, JID_C1);
  eq(acc.level, 'learning', 'C1/تعلم: متدرب + وضع مفعّل = تعلم');
  eq(acc.via, 'learning', 'C1/تعلم: الدرجة learning');
  eq(acc.canSend, false, 'C1/تعلم: بلا إرسال');
  eq(await denyConversation(trainee, JID_C1, 'Sells_2', 'read'), null, 'C1/تعلم: القراءة مسموحة خادمياً');
  const denyLearn = await denyConversation(trainee, JID_C1, 'Sells_2', 'send');
  eq(denyLearn?.status, 403, 'C1/تعلم: الإرسال مرفوض خادمياً 403');
  const learnBody = denyLearn ? await denyLearn.json().catch(() => null) : null;
  ok(String(learnBody?.error || '').includes('وضع التعلم'), 'C1/تعلم: رسالة الرفض تسمّي وضع التعلم');
  eq((await computeConversationAccess(viewer2, JID_C1)).level, 'shell', 'C1/تعلم: موظف عادي غير مُسمّى لا يدخل التعلم');
  // التسمية الصريحة + افتراضي عام مفعّل (بلا enabled في الصندوق)
  db.app_settings.push({ key: 'inbox_policy_defaults', value: { learning_enabled: true } });
  db.inbox_policies[0].visibility = { mode: 'hidden', keep_request_options: true, learning: { staff_ids: [VIEWER2] } };
  eq((await computeConversationAccess(viewer2, JID_C1)).level, 'learning', 'C1/تعلم: مُسمّى صراحة + افتراضي عام = تعلم');
  eq((await computeConversationAccess(trainee, JID_C1)).level, 'learning', 'C1/تعلم: متدرب يرث الافتراضي العام');
  // تعطيل صريح في الصندوق يتغلب على الافتراضي العام (§12.10-3)
  db.inbox_policies[0].visibility.learning = { enabled: false, staff_ids: [] };
  eq((await computeConversationAccess(trainee, JID_C1)).level, 'shell', 'C1/تعلم: تعطيل الصندوق الصريح يتغلب على العام');
  // صف تعلم مباشر يسري بلا تفعيل سياسة
  db.participants.push({ id: 'part-learn', conversation_id: 'conv-c1', staff_id: VIEWER2, source: 'learning', rule_id: null, can_send: false, expires_at: null, removed_at: null, removed_by: null, granted_via_request_id: null, added_by: SUPERVISOR, created_at: new Date().toISOString() });
  eq((await computeConversationAccess(viewer2, JID_C1)).level, 'learning', 'C1/تعلم: صف source=learning يكفي وحده');
  db.participants.length = 0;
  db.inbox_policies.length = 0;
  db.app_settings.length = 0;
  eq((await computeConversationAccess(viewer2, JID_C1)).level, 'shell', 'C1/تنظيف: عودة كاملة لتكافؤ الإطفاء');

  // ── هـ) نطاق كتابة السياسات عبر المسار + بوابة تعيين المشرف + سجل الأحداث ──
  const putOk = await call(policyRoute, 'PUT', 't_sup', `http://localhost/api/inboxes/${IB1}/policy`,
    { section: 'visibility', value: { mode: 'visible_readonly', keep_request_options: true } }, { id: IB1 });
  eq(putOk.status, 200, 'C1/نطاق: مشرف الصندوق بمفتاحه يكتب سياسته');
  eq(db.inbox_policies.find((x: any) => x.inbox_id === IB1)?.visibility?.mode, 'visible_readonly', 'C1/نطاق: الكتابة وصلت الجدول');
  ok(db.policy_events.some((e: any) => e.action === 'policy_change' && e.inbox_id === IB1 && e.details?.section === 'visibility'), 'C1/نطاق: حدث policy_change سُجّل قبل/بعد');
  const putOther = await call(policyRoute, 'PUT', 't_sup', `http://localhost/api/inboxes/${IB2}/policy`,
    { section: 'visibility', value: { mode: 'visible_readonly' } }, { id: IB2 });
  eq(putOther.status, 403, 'C1/نطاق: مشرف صندوق آخر = 403 على صندوق غيره');
  const putAgent = await call(policyRoute, 'PUT', 't_denis', `http://localhost/api/inboxes/${IB1}/policy`,
    { section: 'visibility', value: { mode: 'hidden' } }, { id: IB1 });
  eq(putAgent.status, 403, 'C1/نطاق: موظف عادي = 403');
  const putNoKey = await call(policyRoute, 'PUT', 't_sup2', `http://localhost/api/inboxes/${IB3}/policy`,
    { section: 'visibility', value: { mode: 'visible_readonly' } }, { id: IB3 });
  eq(putNoKey.status, 403, 'C1/نطاق: مشرف بلا مفتاح العائلة = 403');
  ok(String(putNoKey.json?.error || '').includes('inbox.policy_visibility'), 'C1/نطاق: الرفض يسمّي المفتاح الناقص');
  const putOwner = await call(policyRoute, 'PUT', 't_owner', `http://localhost/api/inboxes/${IB2}/policy`,
    { section: 'auto_assign', value: { enabled: true, strategy: 'rotation' } }, { id: IB2 });
  eq(putOwner.status, 200, 'C1/نطاق: المدير الأعلى يكتب أي صندوق');
  const putAutoOpen = await call(policyRoute, 'PUT', 't_owner', `http://localhost/api/inboxes/${IB2}/policy`,
    { section: 'auto_open', value: { enabled: true } }, { id: IB2 });
  eq(putAutoOpen.status, 400, 'C1/نطاق: قسم القواعد لا يُكتب في صف السياسة (C2)');
  const getSup = await call(policyRoute, 'GET', 't_sup', `http://localhost/api/inboxes/${IB1}/policy`, undefined, { id: IB1 });
  eq(getSup.status, 200, 'C1/نطاق: المشرف يقرأ سياسة صندوقه');
  eq(getSup.json?.can_write?.visibility, true, 'C1/نطاق: can_write.visibility للمشرف = true');
  const getSupOther = await call(policyRoute, 'GET', 't_sup', `http://localhost/api/inboxes/${IB2}/policy`, undefined, { id: IB2 });
  eq(getSupOther.status, 403, 'C1/نطاق: المشرف لا يقرأ سياسة صندوق غيره');
  const getMember = await call(policyRoute, 'GET', 't_denis', `http://localhost/api/inboxes/${IB1}/policy`, undefined, { id: IB1 });
  eq(getMember.status, 200, 'C1/نطاق: العضو يقرأ سياسة صندوقه');
  eq(getMember.json?.can_write?.visibility, false, 'C1/نطاق: العضو بلا كتابة');

  // بوابة تعيين المشرف: inbox.manage_supervisors (super_only)
  const patchBySup = await call(inboxRoute, 'PATCH', 't_sup', 'http://localhost/api/inboxes', { id: IB2, supervisor_id: SUPERVISOR });
  eq(patchBySup.status, 403, 'C1/مشرف: مشرف بمفاتيح سياسات لا يعيّن مشرفين (super_only)');
  const patchByOwner = await call(inboxRoute, 'PATCH', 't_owner', 'http://localhost/api/inboxes', { id: IB2, supervisor_id: SUPERVISOR });
  eq(patchByOwner.status, 200, 'C1/مشرف: المدير الأعلى يعيّن');
  ok(db.policy_events.some((e: any) => e.action === 'supervisor_change' && e.inbox_id === IB2 && e.details?.after === SUPERVISOR), 'C1/مشرف: حدث supervisor_change سُجّل');
  await call(inboxRoute, 'PATCH', 't_owner', 'http://localhost/api/inboxes', { id: IB2, supervisor_id: null });

  // الافتراضيات العامة: كتابة مدير أعلى فقط
  const defPutAgent = await call(policyDefaultsRoute, 'PUT', 't_sup', 'http://localhost/api/inboxes/policy-defaults', { learning_enabled: true });
  eq(defPutAgent.status, 403, 'C1/افتراضيات: غير المدير الأعلى لا يكتب');
  const defPut = await call(policyDefaultsRoute, 'PUT', 't_owner', 'http://localhost/api/inboxes/policy-defaults', { learning_enabled: true });
  eq(defPut.status, 200, 'C1/افتراضيات: المدير الأعلى يكتب');
  eq(db.app_settings.find((x: any) => x.key === 'inbox_policy_defaults')?.value?.learning_enabled, true, 'C1/افتراضيات: القيمة في hub.app_settings');
}

/* ═══════════ 12) ASSIGN-C2: قواعد الفتح التلقائي + المستجيب الأول (Q-024، §12.3–12.4) ═══════════ */
{
  const db = DB();
  const denis = caller(DENIS, AGENT_PERMS);
  const col = caller(COLLEAGUE, AGENT_PERMS);
  const sup = { ...caller(SUPERVISOR, []), roleKey: 'sales_lead' } as any;
  const owner = { ...caller(OWNER, [], true), roleKey: 'super_admin' } as any;

  // ── أ) دوال نقية: الجدولة والمرشحات ──
  const monday9 = new Date('2026-11-23T06:00:00Z'); // اثنين 09:00 دمشق (UTC+3 الدائم)
  eq(scheduleActive({}, monday9), true, 'C2/جدولة: فارغة = دائماً');
  eq(scheduleActive({ weekdays: [1] }, monday9), true, 'C2/جدولة: يوم الاثنين منطبق');
  eq(scheduleActive({ weekdays: [2] }, monday9), false, 'C2/جدولة: الثلاثاء غير منطبق');
  eq(scheduleActive({ daily_start: '08:00', daily_end: '17:00' }, monday9), true, 'C2/جدولة: داخل النطاق النهاري');
  eq(scheduleActive({ daily_start: '10:00', daily_end: '17:00' }, monday9), false, 'C2/جدولة: قبل بداية النطاق');
  eq(scheduleActive({ daily_start: '22:00', daily_end: '06:00' }, new Date('2026-11-23T21:30:00Z')), true, 'C2/جدولة: نطاق ليلي عابر لمنتصف الليل (23:30)');
  eq(scheduleActive({ date_from: '2026-12-01' }, monday9), false, 'C2/جدولة: قبل مدى التاريخ');
  const convC1 = { id: 'conv-c1', chat_jid: JID_C1, line_id: L1, is_group: true, assigned_staff_id: COLLEAGUE, status: 'in_progress', contact_id: null };
  eq(filtersMatch({}, convC1, new Set()), true, 'C2/مرشح: فارغ ينطبق');
  eq(filtersMatch({ is_group: false }, convC1, new Set()), false, 'C2/مرشح: نوع المحادثة');
  eq(filtersMatch({ assignment: 'unassigned' }, convC1, new Set()), false, 'C2/مرشح: حالة الإسناد');
  eq(filtersMatch({ tag_ids: ['t1', 't2'], tag_match: 'any' }, convC1, new Set(['t2'])), true, 'C2/مرشح: وسوم ANY');
  eq(filtersMatch({ tag_ids: ['t1', 't2'], tag_match: 'all' }, convC1, new Set(['t2'])), false, 'C2/مرشح: وسوم ALL ناقصة');

  // ── ب) CRUD القواعد بالنطاق نفسه + المعاينة الحية ──
  const create = await call(rulesRoute, 'POST', 't_sup', `http://localhost/api/inboxes/${IB1}/auto-open-rules`,
    { name: 'فتح قراءة للكل', enabled: true, mode: 'read', audience: { type: 'all' }, filters: {}, schedule: {} }, { id: IB1 });
  eq(create.status, 200, 'C2/قواعد: مشرف الصندوق ينشئ قاعدة');
  const ruleRead = create.json.rule;
  ok(!!ruleRead?.id, 'C2/قواعد: القاعدة لها معرف');
  const createOther = await call(rulesRoute, 'POST', 't_sup', `http://localhost/api/inboxes/${IB2}/auto-open-rules`,
    { name: 'x', enabled: true, mode: 'read' }, { id: IB2 });
  eq(createOther.status, 403, 'C2/قواعد: إنشاء في صندوق غيره = 403');
  const createAgent = await call(rulesRoute, 'POST', 't_denis', `http://localhost/api/inboxes/${IB1}/auto-open-rules`,
    { name: 'x', enabled: true, mode: 'read' }, { id: IB1 });
  eq(createAgent.status, 403, 'C2/قواعد: موظف عادي = 403');
  const createBad = await call(rulesRoute, 'POST', 't_sup', `http://localhost/api/inboxes/${IB1}/auto-open-rules`,
    { name: 'x', mode: 'bogus' }, { id: IB1 });
  eq(createBad.status, 400, 'C2/قواعد: أثر غير صالح = 400');
  const preview = await call(previewRoute, 'POST', 't_sup', `http://localhost/api/inboxes/${IB1}/auto-open-rules/preview`,
    { filters: { is_group: false, assignment: 'unassigned' } }, { id: IB1 });
  eq(preview.status, 200, 'C2/معاينة: 200');
  const expectedPreview = db.conversations.filter((c: any) => c.line_id === L1 && !c.is_group && !c.assigned_staff_id).length;
  eq(preview.json.count, expectedPreview, 'C2/معاينة: العدد يطابق حالة الجدول الحقيقية (فردية + غير مسندة)');
  ok(preview.json.count >= 2, 'C2/معاينة: يشمل FR وFR2 على الأقل');
  eq(preview.json.schedule_active_now, true, 'C2/معاينة: جدولة فارغة نشطة');

  // ── ج) التقييم يجسّد المنح صفوفاً، والأقوى يحدّث الصف ──
  const ev1 = await evaluateConversation('conv-c1');
  ok(ev1.granted >= 4, 'C2/تقييم: منح لأعضاء الصندوق أصحاب قراءة الخط');
  const v2row = db.participants.find((x: any) => x.conversation_id === 'conv-c1' && x.staff_id === VIEWER2 && x.source === 'auto_rule');
  ok(!!v2row, 'C2/تقييم: صف auto_rule للقارئ الثاني');
  eq(v2row?.can_send, false, 'C2/تقييم: أثر قراءة = بلا إرسال');
  eq(v2row?.rule_id, ruleRead.id, 'C2/تقييم: الصف يحمل معرّف القاعدة');
  ok(!db.participants.some((x: any) => x.conversation_id === 'conv-c1' && x.staff_id === NOREAD), 'C2/تقييم: الحارس الأجوف — بلا تصريح خط لا منح');
  eq((await computeConversationAccess(caller(VIEWER2, AGENT_PERMS), JID_C1)).level, 'readonly', 'C2/تقييم: المنح الآلي يظهر في السلّم قراءة فقط');
  ok(db.policy_events.some((e: any) => e.action === 'auto_open_grant' && e.rule_id === ruleRead.id), 'C2/تقييم: حدث auto_open_grant سُجّل');

  const createStrong = await call(rulesRoute, 'POST', 't_sup', `http://localhost/api/inboxes/${IB1}/auto-open-rules`,
    { name: 'مشاركة بالرد', enabled: true, mode: 'participate_reply', audience: { type: 'staff', staff_ids: [VIEWER2] }, filters: {}, priority: 5 }, { id: IB1 });
  eq(createStrong.status, 200, 'C2/قواعد: قاعدة أقوى أُنشئت');
  const ev2 = await evaluateConversation('conv-c1');
  eq(ev2.updated, 1, 'C2/تقييم: الأقوى حدّث الصف القائم');
  const v2row2 = db.participants.find((x: any) => x.conversation_id === 'conv-c1' && x.staff_id === VIEWER2 && x.source === 'auto_rule');
  eq(v2row2?.can_send, true, 'C2/تقييم: الصف صار بإرسال');
  eq(v2row2?.rule_id, createStrong.json.rule.id, 'C2/تقييم: الصف انتقل للقاعدة الأقوى');
  eq((await computeConversationAccess(caller(VIEWER2, AGENT_PERMS), JID_C1)).level, 'full', 'C2/تقييم: مشاركة بالرد = وصول كامل');

  // منح صريح يعلو القواعد ولا يُمسّ (صف آلي سابق من ev1 يبقى كما هو، ولا يُستبدل)
  const denisAutoBefore = db.participants.filter((x: any) => x.conversation_id === 'conv-c1' && x.staff_id === DENIS && x.source === 'auto_rule').length;
  db.participants.push({ id: 'part-manual-denis', conversation_id: 'conv-c1', staff_id: DENIS, source: 'manual', rule_id: null, can_send: false, expires_at: null, removed_at: null, removed_by: null, granted_via_request_id: null, added_by: SUPERVISOR, created_at: new Date().toISOString() });
  await evaluateConversation('conv-c1');
  eq(db.participants.filter((x: any) => x.conversation_id === 'conv-c1' && x.staff_id === DENIS && x.source === 'auto_rule').length, denisAutoBefore, 'C2/تقييم: وجود منح صريح يجمّد الصف الآلي (لا يُحدّث ولا يُستبدل)');
  eq(db.participants.find((x: any) => x.id === 'part-manual-denis')?.can_send, false, 'C2/تقييم: الصف الصريح لم يُمسّ');

  // مرشح الوسوم: لا منح قبل الوسم، ومنح بعده
  const createTag = await call(rulesRoute, 'POST', 't_owner', `http://localhost/api/inboxes/${IB1}/auto-open-rules`,
    { name: 'وسم B2B', enabled: true, mode: 'participate', audience: { type: 'staff', staff_ids: [COLLEAGUE] }, filters: { tag_ids: ['tag-b2b'], tag_match: 'any' } }, { id: IB1 });
  eq(createTag.status, 200, 'C2/قواعد: قاعدة وسوم أُنشئت');
  await evaluateConversation('conv-fr');
  ok(!db.participants.some((x: any) => x.conversation_id === 'conv-fr' && x.rule_id === createTag.json.rule.id), 'C2/وسوم: بلا وسم لا منح');
  db.conversation_tags.push({ conversation_id: 'conv-fr', tag_id: 'tag-b2b' });
  await evaluateConversation('conv-fr');
  ok(db.participants.some((x: any) => x.conversation_id === 'conv-fr' && x.rule_id === createTag.json.rule.id && x.staff_id === COLLEAGUE), 'C2/وسوم: بعد الوسم يُمنح');

  // ── د) المستجيب الأول: اقتناص ذرّي + رقابة لا تقتنص + سجل ──
  const createFR = await call(rulesRoute, 'POST', 't_sup', `http://localhost/api/inboxes/${IB1}/auto-open-rules`,
    { name: 'مستجيب أول', enabled: true, mode: 'participate_reply', audience: { type: 'all' }, filters: { is_group: false, assignment: 'unassigned' }, first_responder: true, first_responder_opts: { silence_hours: 24 } }, { id: IB1 });
  eq(createFR.status, 200, 'C2/مستجيب: قاعدة المستجيب أُنشئت');
  const claim1 = await tryFirstResponderClaim(denis, JID_FR, 'Sells_2');
  eq(claim1.outcome, 'claimed', 'C2/مستجيب: أول رد يقتنص');
  eq(conv(JID_FR).assigned_staff_id, DENIS, 'C2/مستجيب: الإسناد كُتب للمقتنِص');
  ok(db.assignment_history.some((h: any) => h.chat_jid === JID_FR && h.reason === 'first_responder' && h.to_staff_id === DENIS), 'C2/مستجيب: صف تاريخ بسبب first_responder');
  ok(db.policy_events.some((e: any) => e.action === 'first_responder_claim' && e.chat_jid === JID_FR), 'C2/مستجيب: حدث الاقتناص سُجّل');
  ok(db.notifications.some((n: any) => n.staff_id === SUPERVISOR && n.kind === 'first_responder_claim'), 'C2/مستجيب: المشرف أُشعر');
  const claim2 = await tryFirstResponderClaim(col, JID_FR, 'Sells_2');
  eq(claim2.outcome, 'not_unassigned', 'C2/مستجيب: ثاني رد لا يقتنص — صارت مسندة');
  const claimSup = await tryFirstResponderClaim(sup, JID_FR2, 'Sells_2');
  eq(claimSup.outcome, 'oversight', 'C2/مستجيب: رد المشرف رقابي لا يقتنص');
  eq(conv(JID_FR2).assigned_staff_id, null, 'C2/مستجيب: بقيت غير مسندة بعد رد المشرف');
  const claimOwner = await tryFirstResponderClaim(owner, JID_FR2, 'Sells_2');
  eq(claimOwner.outcome, 'oversight', 'C2/مستجيب: رد المدير الأعلى لا يقتنص');
  const claimGroup = await tryFirstResponderClaim(denis, JID_C1, 'Sells_2');
  eq(claimGroup.outcome, 'not_covered', 'C2/مستجيب: المجموعات خارج المستجيب الأول');

  // ── هـ) مهلة الصمت: صامت يُحرَّر، ومتفاعل يبقى ──
  const claimEvent = db.policy_events.find((e: any) => e.action === 'first_responder_claim' && e.chat_jid === JID_FR);
  claimEvent.created_at = new Date(Date.now() - 25 * 3600_000).toISOString();
  const released = await releaseSilentClaims(new Date());
  eq(released, 1, 'C2/صمت: مقتنِص صامت 25 ساعة حُرّر');
  eq(conv(JID_FR).assigned_staff_id, null, 'C2/صمت: المحادثة عادت للتجمع');
  ok(db.policy_events.some((e: any) => e.action === 'first_responder_release' && e.chat_jid === JID_FR), 'C2/صمت: حدث التحرير سُجّل');
  // اقتناص جديد ثم رسالة لاحقة من المقتنِص = لا تحرير
  const claim3 = await tryFirstResponderClaim(col, JID_FR, 'Sells_2');
  eq(claim3.outcome, 'claimed', 'C2/صمت: اقتناص ثانٍ بعد التحرير يعمل');
  const claimEvent2 = db.policy_events.filter((e: any) => e.action === 'first_responder_claim' && e.chat_jid === JID_FR).pop();
  claimEvent2.created_at = new Date(Date.now() - 30 * 3600_000).toISOString();
  db.messages.push({ chat_jid: JID_FR, sent_by: COLLEAGUE, created_at: new Date(Date.now() - 1 * 3600_000).toISOString() });
  const released2 = await releaseSilentClaims(new Date());
  eq(released2, 0, 'C2/صمت: مقتنِص أرسل لاحقاً لا يُحرَّر');
  eq(conv(JID_FR).assigned_staff_id, COLLEAGUE, 'C2/صمت: الإسناد بقي للمتفاعل');

  // ── و) إغلاق المنح المنتهية + إنهاء منح قاعدة عند تعطيلها بخيار الإنهاء ──
  db.participants.push({ id: 'part-expired', conversation_id: 'conv-c1', staff_id: VIEWER, source: 'auto_rule', rule_id: ruleRead.id, can_send: false, expires_at: new Date(Date.now() - 3600_000).toISOString(), removed_at: null, removed_by: null, granted_via_request_id: null, added_by: null, created_at: new Date().toISOString() });
  const closed = await closeExpiredGrants();
  ok(closed >= 1, 'C2/انتهاء: المنح المنتهي أُغلق');
  ok(!!db.participants.find((x: any) => x.id === 'part-expired')?.removed_at, 'C2/انتهاء: الصف خُتم removed_at');
  ok(db.policy_events.some((e: any) => e.action === 'grant_expire' && e.rule_id === ruleRead.id), 'C2/انتهاء: حدث grant_expire سُجّل');
  const upd = await call(ruleRoute, 'PUT', 't_sup', `http://localhost/api/inboxes/${IB1}/auto-open-rules/${ruleRead.id}`,
    { enabled: false, terminate_grants: true }, { id: IB1, ruleId: ruleRead.id });
  eq(upd.status, 200, 'C2/قواعد: تعطيل مع إنهاء المنح 200');
  ok((upd.json.terminated_grants || 0) >= 1, 'C2/قواعد: منح قائمة أُنهيت');
  ok(!db.participants.some((x: any) => x.rule_id === ruleRead.id && !x.removed_at), 'C2/قواعد: لا منح نشطاً للقاعدة المعطّلة');
  const del = await call(ruleRoute, 'DELETE', 't_sup', `http://localhost/api/inboxes/${IB1}/auto-open-rules/${ruleRead.id}`, undefined, { id: IB1, ruleId: ruleRead.id });
  eq(del.status, 409, 'C2/قواعد: حذف قاعدة ذات تاريخ منح = 409 (تعطيل بدلاً)');
}

/* ═══════════ ASSIGN-C3: الإسناد التلقائي + الشاشات ═══════════ */
{
  const db = DB();
  const J3 = (n: number) => `9900000000000000${n}@s.whatsapp.net`;
  const mkConv = (id: string, jid: string, isGroup = false) => {
    db.conversations.push({ id, chat_jid: jid, line_id: L1, assigned_staff_id: null, status: 'open', resolved_at: null, title: id, is_group: isGroup, contact_id: null });
    return db.conversations[db.conversations.length - 1];
  };
  const setPolicy = (obj: any) => {
    db.inbox_policies = obj ? [{ inbox_id: IB1, auto_assign: obj, auto_assign_state: null, visibility: null, first_responder: null, updated_by: null, updated_at: new Date().toISOString() }] : [];
  };
  const setGlobal = (obj: any) => {
    db.public_settings = db.public_settings.filter((x: any) => x.key === 'auto_assignment_state');
    if (obj) db.public_settings.push({ key: 'auto_assignment', value: obj });
  };
  const assign = (convId: string, jid: string, isGroup = false) =>
    tryAutoAssign({ conversationId: convId, lineId: L1, instanceName: 'Sells_2', chatJid: jid, contactName: 'عميل', isGroup });
  const nowIso = () => new Date().toISOString();
  const presenceFor = (ids: string[]) => {
    db.staff_presence = ids.map((id) => ({ staff_id: id, status: 'online', last_heartbeat_at: nowIso() }));
    db.staff_activity_log = ids.map((id) => ({ staff_id: id, type: 'heartbeat', detail: { last_activity_at: nowIso() }, created_at: nowIso() }));
  };

  // ── أ) افتراضياً مطفأ: لا عام ولا سياسة ⇒ سلوك اليوم ──
  setPolicy(null); setGlobal(null);
  const c1 = mkConv('conv-c3-1', J3(1));
  const r1 = await assign('conv-c3-1', J3(1));
  eq(r1.assigned, false, 'C3/افتراضي: بلا إعدادات لا إسناد');
  eq(r1.reason, 'disabled', 'C3/افتراضي: السبب disabled');
  eq(c1.assigned_staff_id, null, 'C3/افتراضي: المحادثة بقيت غير مسندة');

  // ── ب) الإرث العام: دوران عدّاد الخط كما كان ──
  setGlobal({ enabled: true, skip_groups: true, fallback: 'unassigned' });
  const r2 = await assign('conv-c3-1', J3(1));
  eq(r2.assigned, true, 'C3/إرث: التفعيل العام يُسند');
  eq(r2.staffId, DENIS, 'C3/إرث: أول التجمع بالدوران');
  eq(c1.status, 'in_progress', 'C3/إرث: الحالة صارت قيد المعالجة');
  ok(db.assignment_history.some((h: any) => h.conversation_id === 'conv-c3-1' && h.reason === 'auto' && h.to_staff_id === DENIS), 'C3/إرث: صف تاريخ auto');
  ok(db.policy_events.some((e: any) => e.action === 'auto_assign' && e.chat_jid === J3(1)), 'C3/إرث: حدث auto_assign');
  const cg = mkConv('conv-c3-g', '995555555555555555@g.us', true);
  const rg = await assign('conv-c3-g', '995555555555555555@g.us', true);
  eq(rg.assigned, false, 'C3/إرث: المجموعات متخطاة افتراضياً');
  eq(rg.reason, 'groups_off', 'C3/إرث: سبب التخطي groups_off');
  eq(cg.assigned_staff_id, null, 'C3/إرث: المجموعة بقيت غير مسندة');

  // ── ج) مفتاح الإيقاف العام يجمّد حتى الصندوق المفعّل ──
  setGlobal({ enabled: true, kill_switch: true });
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: false });
  const c3 = mkConv('conv-c3-3', J3(3));
  const r3 = await assign('conv-c3-3', J3(3));
  eq(r3.assigned, false, 'C3/إيقاف: kill_switch يجمّد الكل');
  eq(c3.assigned_staff_id, null, 'C3/إيقاف: لا إسناد رغم سياسة مفعّلة');

  // ── د) سياسة الصندوق: دوران بحالة محفوظة في صف السياسة ──
  setGlobal(null);
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: false, max_open_per_staff: 0 });
  const c4 = mkConv('conv-c3-4', J3(4));
  const r4 = await assign('conv-c3-4', J3(4));
  eq(r4.staffId, DENIS, 'C3/سياسة: الدوران يبدأ بأول التجمع');
  const c5 = mkConv('conv-c3-5', J3(5));
  const r5 = await assign('conv-c3-5', J3(5));
  eq(r5.staffId, COLLEAGUE, 'C3/سياسة: الدوران ينتقل للتالي');
  eq(db.inbox_policies[0].auto_assign_state?.last_staff_id, COLLEAGUE, 'C3/سياسة: حالة الدوران في auto_assign_state');

  // ── هـ) الحارس الأجوف: عضو بلا إرسال لا يدخل التجمع أبداً ──
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: false, include_staff_ids: [VIEWER] });
  const c6 = mkConv('conv-c3-6', J3(6));
  const before6 = db.notifications.length;
  const r6 = await assign('conv-c3-6', J3(6));
  eq(r6.assigned, false, 'C3/أجوف: VIEWER (قراءة فقط) خارج التجمع');
  eq(r6.reason, 'no_eligible', 'C3/أجوف: تجمع فارغ');
  ok(db.notifications.slice(before6).some((n: any) => n.staff_id === SUPERVISOR && n.kind === 'auto_assign_fallback'), 'C3/احتياط: المشرف أُشعر — لا صمت أبداً');
  eq(c6.assigned_staff_id, null, 'C3/أجوف: بقيت غير مسندة');

  // ── و) السقف الافتراضي 10: المشبعون يُستبعدون ──
  setPolicy({ enabled: true, strategy: 'least_loaded', bind_shifts: false });
  const fillers: any[] = [];
  for (let i = 0; i < 10; i++) {
    fillers.push({ id: `fill-d-${i}`, chat_jid: `9970000000000000${i}@s.whatsapp.net`, line_id: L1, assigned_staff_id: DENIS, status: 'in_progress', resolved_at: null, title: 'f', is_group: false, contact_id: null });
    fillers.push({ id: `fill-c-${i}`, chat_jid: `9980000000000000${i}@s.whatsapp.net`, line_id: L1, assigned_staff_id: COLLEAGUE, status: 'in_progress', resolved_at: null, title: 'f', is_group: false, contact_id: null });
  }
  db.conversations.push(...fillers);
  const c7 = mkConv('conv-c3-7', J3(7));
  const r7 = await assign('conv-c3-7', J3(7));
  eq(r7.staffId, TRAINEE, 'C3/سقف: DENIS وCOLLEAGUE عند 10 ⇒ المتدرب وحده تحت السقف');
  for (const f of fillers) f.status = 'resolved';

  // ── ز) التوجيه بالوسوم يضيّق التجمع قبل الأهلية ──
  setPolicy({ enabled: true, strategy: 'tag_routed', bind_shifts: false, max_open_per_staff: 0, tag_routes: [{ tag_id: 'tag-vip', staff_ids: [TRAINEE] }] });
  const c8 = mkConv('conv-c3-8', J3(8));
  db.conversation_tags.push({ conversation_id: 'conv-c3-8', tag_id: 'tag-vip' });
  const r8 = await assign('conv-c3-8', J3(8));
  eq(r8.staffId, TRAINEE, 'C3/وسوم: وسم VIP يوجّه للمتدرب');
  eq(c8.assigned_staff_id, TRAINEE, 'C3/وسوم: الإسناد تم فعلاً');

  // ── ح) نافذة نشاط مغلقة اليوم ⇒ لا إسناد ──
  const wdShort = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Damascus', weekday: 'short' }).format(new Date());
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(wdShort);
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: false, max_open_per_staff: 0, windows: { weekdays: [(wd + 2) % 7] } });
  const c9 = mkConv('conv-c3-9', J3(9));
  const r9 = await assign('conv-c3-9', J3(9));
  eq(r9.assigned, false, 'C3/نافذة: يوم آخر في الجدول ⇒ مغلقة');
  eq(r9.reason, 'outside_window', 'C3/نافذة: السبب outside_window');

  // ── ط) ربط الوردية: الحاضر في ورديته وحده مؤهل ──
  db.shift_templates = [{ id: 'tpl-day', name: 'نهارية', mode: 'fixed', start_time: '00:00', end_time: '23:59', target_net_minutes: 480, window_start: null, window_end: null, peak_start: null, peak_end: null, breaks: [], late_grace_minutes: 10, is_system: false }];
  presenceFor([DENIS, COLLEAGUE, TRAINEE]);
  db.staff_shift_assignments = [{ id: 'asg-t', staff_id: TRAINEE, template_id: 'tpl-day', days: [0, 1, 2, 3, 4, 5, 6], override: null, active_from: '2020-01-01', active_to: null }];
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: true, max_open_per_staff: 0 });
  const c10 = mkConv('conv-c3-10', J3(10));
  const r10 = await assign('conv-c3-10', J3(10));
  eq(r10.staffId, TRAINEE, 'C3/وردية: الوحيد في وردية جارية هو المؤهل');

  // ── ي) احتياط التوسيع خارج الوردية — مع تسجيل التجاهل ──
  db.staff_shift_assignments = [];
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: true, max_open_per_staff: 0, fallback: { widen_off_shift: true } });
  const c11 = mkConv('conv-c3-11', J3(11));
  const r11 = await assign('conv-c3-11', J3(11));
  eq(r11.assigned, true, 'C3/توسيع: لا أحد في وردية ⇒ الاحتياط يُسند');
  ok(db.policy_events.some((e: any) => e.action === 'auto_assign' && e.chat_jid === J3(11) && e.details?.ignore_shift === true), 'C3/توسيع: تجاهل الوردية مسجّل في الحدث');

  // ── ك) تجاهل صريح للوردية في السياسة ──
  presenceFor([]);
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: true, ignore_shift: true, max_open_per_staff: 0 });
  const c12 = mkConv('conv-c3-12', J3(12));
  const r12 = await assign('conv-c3-12', J3(12));
  eq(r12.assigned, true, 'C3/تجاهل: ignore_shift يُسند بلا حضور');
  ok(db.policy_events.some((e: any) => e.action === 'auto_assign' && e.chat_jid === J3(12) && e.details?.ignore_shift === true), 'C3/تجاهل: الحدث يحمل ignore_shift');

  // ── ل) احتياط الإسناد للمشرف ──
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: true, max_open_per_staff: 0, fallback: { assign_supervisor: true } });
  const c13 = mkConv('conv-c3-13', J3(13));
  const r13 = await assign('conv-c3-13', J3(13));
  eq(r13.staffId, SUPERVISOR, 'C3/احتياط: assign_supervisor يُسند للمشرف المسجل');

  // ── م) إعادة الإسناد: آلي خامل خرج من الحضور ⇒ يُحرَّر ويُعاد ──
  presenceFor([COLLEAGUE]);
  db.staff_shift_assignments = [{ id: 'asg-c', staff_id: COLLEAGUE, template_id: 'tpl-day', days: [0, 1, 2, 3, 4, 5, 6], override: null, active_from: '2020-01-01', active_to: null }];
  const c14 = mkConv('conv-c3-14', J3(14));
  c14.assigned_staff_id = DENIS; c14.status = 'in_progress';
  db.assignment_history.push({ id: 'hist-stale', conversation_id: 'conv-c3-14', chat_jid: J3(14), from_staff_id: null, to_staff_id: DENIS, actor_id: null, reason: 'auto', request_id: null, created_at: new Date(Date.now() - 30 * 60_000).toISOString() });
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: true, max_open_per_staff: 0, reassign: { enabled: true, minutes: 15 } });
  await runAutoAssignSweep();
  eq(c14.assigned_staff_id, COLLEAGUE, 'C3/إعادة: الخامل حُرّر وأُعيد للمتاح في ورديته');
  ok(db.assignment_history.some((h: any) => h.conversation_id === 'conv-c3-14' && h.reason === 'auto_reassign' && h.to_staff_id === COLLEAGUE), 'C3/إعادة: صف auto_reassign للجديد');
  ok(db.assignment_history.some((h: any) => h.conversation_id === 'conv-c3-14' && h.reason === 'auto_reassign' && h.to_staff_id === null), 'C3/إعادة: صف تحرير auto_reassign');

  // ── ن) الرصيد: scope backlog يُسند القديم، وnew لا يلمسه ──
  const c15 = mkConv('conv-c3-15', J3(15));
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: false, max_open_per_staff: 0, scope: 'backlog' });
  await runAutoAssignSweep();
  ok(c15.assigned_staff_id !== null, 'C3/رصيد: scope=backlog أسند غير المسندة');
  const c16 = mkConv('conv-c3-16', J3(16));
  setPolicy({ enabled: true, strategy: 'rotation', bind_shifts: false, max_open_per_staff: 0, scope: 'new' });
  await runAutoAssignSweep();
  eq(c16.assigned_staff_id, null, 'C3/رصيد: scope=new لا يلمس الرصيد');

  // ── س) مسار الافتراضي العام: المدير الأعلى وحده يكتب ──
  const put403 = await call(globalRoute, 'PUT', 't_col', 'http://localhost/api/inboxes/auto-assign-global', { kill_switch: true });
  eq(put403.status, 403, 'C3/عام: غير المدير الأعلى لا يكتب الافتراضي العام');
  const put200 = await call(globalRoute, 'PUT', 't_owner', 'http://localhost/api/inboxes/auto-assign-global', { kill_switch: true });
  eq(put200.status, 200, 'C3/عام: المدير الأعلى يكتب');
  eq(db.public_settings.find((x: any) => x.key === 'auto_assignment')?.value?.kill_switch, true, 'C3/عام: kill_switch في public.app_settings');
  const getG = await call(globalRoute, 'GET', 't_col', 'http://localhost/api/inboxes/auto-assign-global');
  eq(getG.status, 200, 'C3/عام: القراءة لأي موظف');
  eq(getG.json.can_write, false, 'C3/عام: can_write=false لغير الأعلى');
  await call(globalRoute, 'PUT', 't_owner', 'http://localhost/api/inboxes/auto-assign-global', { kill_switch: false });

  // ── ع) سجل الأحداث: بنطاق قراءة السياسة ──
  const evOk = await call(eventsRoute, 'GET', 't_sup', `http://localhost/api/inboxes/${IB1}/policy-events`, undefined, { id: IB1 });
  eq(evOk.status, 200, 'C3/أحداث: مشرف الصندوق يقرأ السجل');
  ok((evOk.json.events || []).length > 0, 'C3/أحداث: السجل يحمل أحداثاً حقيقية من الاختبارات');
  const evNo = await call(eventsRoute, 'GET', 't_out', `http://localhost/api/inboxes/${IB1}/policy-events`, undefined, { id: IB1 });
  eq(evNo.status, 403, 'C3/أحداث: خارج الصندوق ممنوع');
}

console.log(`\nASSIGN (A+B+TRANSFER+C1+C2+C3): ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
