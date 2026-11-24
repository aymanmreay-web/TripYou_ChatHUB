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

const ALL_KEYS = ['inbox.view', 'inbox.reply', 'inbox.request_access', 'inbox.approve_access', 'inbox.assign', 'inbox.change_status', 'inbox.view_all', 'inboxes.manage'];
const AGENT_PERMS = ['inbox.view', 'inbox.reply', 'inbox.request_access', 'inbox.assign', 'inbox.change_status'];

(globalThis as any).__DB = {
  seq: 100,
  failOn: null as string | null,
  allKeys: ALL_KEYS,
  rolePerms: {
    super_admin: ALL_KEYS,
    support_agent: AGENT_PERMS,
    sales_lead: [...AGENT_PERMS, 'inbox.approve_access'],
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
  ],
  tokens: {
    t_owner: { id: 'au_owner' }, t_denis: { id: 'au_denis' }, t_col: { id: 'au_col' },
    t_sup: { id: 'au_sup' }, t_vall: { id: 'au_vall' }, t_out: { id: 'au_out' }, t_view: { id: 'au_view' },
    t_noread: { id: 'au_noread' },
  },
  lines: [
    { id: L1, instance_name: 'Sells_2', title_ar: 'المبيعات 2' },
    { id: L2, instance_name: 'Master', title_ar: 'الرئيسي' },
  ],
  inboxes: [
    { id: IB1, name_ar: 'صندوق العمليات', supervisor_id: SUPERVISOR },
    { id: IB2, name_ar: 'صندوق عام', supervisor_id: null },
  ],
  inbox_lines: [
    { inbox_id: IB1, line_id: L1 },
    { inbox_id: IB2, line_id: L2 },
  ],
  inbox_access: [
    { staff_id: DENIS, inbox_id: IB1 },
    { staff_id: COLLEAGUE, inbox_id: IB1 },
    { staff_id: VIEWER, inbox_id: IB1 },
    { staff_id: NOREAD, inbox_id: IB1 },
  ],
  line_access: [
    { staff_id: DENIS, line_id: L1, can_read: true, can_send: true },
    { staff_id: COLLEAGUE, line_id: L1, can_read: true, can_send: true },
    { staff_id: SUPERVISOR, line_id: L1, can_read: true, can_send: false },
    { staff_id: VIEWER, line_id: L1, can_read: true, can_send: false },
  ],
  conversations: [
    { id: 'conv-denis', chat_jid: DENIS_JID, line_id: L1, assigned_staff_id: DENIS, status: 'resolved', resolved_at: '2026-11-23T00:00:00Z', title: 'ResvBAR' },
    { id: 'conv-a', chat_jid: JID_A, line_id: L1, assigned_staff_id: null, status: 'open', resolved_at: null, title: 'A' },
    { id: 'conv-b', chat_jid: JID_B, line_id: L1, assigned_staff_id: COLLEAGUE, status: 'in_progress', resolved_at: null, title: 'B' },
    { id: 'conv-r', chat_jid: JID_R, line_id: L1, assigned_staff_id: COLLEAGUE, status: 'resolved', resolved_at: '2026-11-22T00:00:00Z', title: 'R' },
    { id: 'conv-u', chat_jid: JID_U, line_id: L1, assigned_staff_id: null, status: 'open', resolved_at: null, title: 'U' },
    { id: 'conv-t', chat_jid: JID_T, line_id: L1, assigned_staff_id: COLLEAGUE, status: 'resolved', resolved_at: '2026-11-22T00:00:00Z', title: 'T' },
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

console.log(`\nASSIGN (A+B+TRANSFER): ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
