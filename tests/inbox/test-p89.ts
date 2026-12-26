/**
 * اختبارات المرحلتين 8 و9 (القسم 14 من الخطة): تثبيت سلوك تحويل الرسائل
 * الخام كما كان داخل fetchMessagesForChat، ودالة التجميع (القسم 8)، وفصل
 * التوقيع للعرض (17-د)، وحسم نص الإرسال مع مفتاح SIGNATURE_AUTO_COMPOSE
 * (تطابق تام مع السلوك القديم عند إطفائه — شرط الإطلاق).
 * التشغيل من جذر المستودع: node tests/inbox/run.mjs
 */
import {
  mapEvolutionMessages,
  mapEvolutionOutgoingStatus,
  monotonicMessageStatus,
} from '../../apps/hub-web/src/lib/inbox/messageMapping';
import {
  groupMessages,
  isStandaloneMessage,
  MESSAGE_GROUPING_ENABLED,
  MESSAGE_GROUP_MAX_GAP_MS,
} from '../../apps/hub-web/src/lib/inbox/messageGroups';
import { resolveDisplayMessage, parseSignatureLine } from '../../apps/hub-web/src/lib/inbox/messageDisplay';
import { resolveSendText } from '../../apps/hub-web/src/lib/inbox/signatureSend';
import { senderAvatarSrc } from '../../apps/hub-web/src/lib/inbox/senderAvatar';
import { extractMentionedStaff } from '../../apps/hub-web/src/lib/inbox/mentions';
import { isSlaBreached } from '../../apps/hub-web/src/lib/inbox/slaBreach';
import {
  LOCK_ADMIN_OVERRIDE_ACTION,
  adminOverrideAuditDetail,
  forceUnlockGate,
} from '../../apps/hub-web/src/lib/inbox/lockOverride';
import { lineHealthMeta } from '../../apps/hub-web/src/lib/inbox/lineHealth';
import { attemptTextSend, MemorySendQueue } from '../../apps/hub-web/src/lib/inbox/sendQueue';
import { renderWhatsAppText } from '../../apps/hub-web/src/lib/inbox/whatsappText';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ChatMessage } from '../../apps/hub-web/src/types';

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

/* ═══════════════ 1) تحويل رسائل Evolution الخام (نقل حرفي مثبّت) ═══════════════ */

const JID = '963900000000@s.whatsapp.net';
function raw(partial: any): any {
  return { messageTimestamp: 1700000000, ...partial };
}

{
  // إفرادية عبر الخطوط: نفس مفتاح واتساب من خطين → رسالة واحدة من أول خط
  const out = mapEvolutionMessages(
    [
      { ...raw({ key: { id: 'W1', fromMe: false }, message: { conversation: 'مرحبا' }, pushName: 'عميل' }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'W1', fromMe: false }, message: { conversation: 'مرحبا' }, pushName: 'عميل' }), _originInstance: 'Sells_2' },
    ],
    JID,
    'Master'
  );
  eq(out.length, 1, 'mapping: dedupe across lines');
  eq(out[0].line_id, 'Master', 'mapping: first origin line wins');
  eq(out[0].body, 'مرحبا', 'mapping: conversation text');
  eq(out[0].sender_name, 'عميل', 'mapping: pushName sender');
  eq(out[0].ts, 1700000000000, 'mapping: ts = messageTimestamp*1000');
}

{
  // الترتيب الزمني التصاعدي + حالات القراءة
  const out = mapEvolutionMessages(
    [
      { ...raw({ messageTimestamp: 1700000300, key: { id: 'B', fromMe: true }, message: { conversation: 'ثانية' }, status: 'READ' }), _originInstance: 'Master' },
      { ...raw({ messageTimestamp: 1700000100, key: { id: 'A', fromMe: true }, message: { conversation: 'أولى' }, status: 'DELIVERY_ACK' }), _originInstance: 'Master' },
    ],
    JID,
    'Master'
  );
  eq(out.map((m) => m.id), ['A', 'B'], 'mapping: sorted ascending');
  eq(out[0].status, 'delivered', 'mapping: fromMe non-READ = delivered');
  eq(out[1].status, 'read', 'mapping: fromMe READ = read');
  eq(out[0].sender_name, 'أنا', 'mapping: fromMe sender = أنا');
  eq(out[0].direction, 'out', 'mapping: fromMe direction out');
}

{
  // أنواع الوسائط والأغلفة
  const out = mapEvolutionMessages(
    [
      { ...raw({ key: { id: 'I', fromMe: false }, message: { imageMessage: { caption: 'صورة العرض' } } }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'D', fromMe: false }, message: { documentMessage: { fileName: 'عقد.pdf', caption: 'تعليق' } } }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'U', fromMe: false }, message: { audioMessage: {} } }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'E', fromMe: false }, message: { ephemeralMessage: { message: { conversation: 'مؤقتة' } } } }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'P', fromMe: false }, message: { pollCreationMessageV3: { name: 'سؤال؟' } } }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'X', fromMe: false }, message: {} }), _originInstance: 'Master' },
    ],
    JID,
    'Master'
  );
  const byId = Object.fromEntries(out.map((m) => [m.id, m]));
  eq(byId.I.media_type, 'image', 'mapping: image type');
  eq(byId.I.body, 'صورة العرض', 'mapping: image caption is body');
  eq(byId.D.media_type, 'document', 'mapping: document type');
  eq(byId.D.body, 'عقد.pdf', 'mapping: document body prefers fileName');
  eq(byId.D.file_name, 'عقد.pdf', 'mapping: document file_name');
  eq(byId.U.media_type, 'audio', 'mapping: audio type');
  eq(byId.U.body, '', 'mapping: audio body empty');
  eq(byId.E.body, 'مؤقتة', 'mapping: ephemeral wrapper unwrapped');
  eq(byId.P.media_type, 'poll', 'mapping: poll type');
  eq(byId.P.body, 'سؤال؟', 'mapping: poll name is body');
  eq(byId.X.body, '(رسالة)', 'mapping: empty text falls back to (رسالة)');
  eq(byId.X.sender_name, 'العميل', 'mapping: missing pushName falls back to العميل');
}

{
  // معرّف احتياطي ثابت عند غياب كل المعرّفات
  const out = mapEvolutionMessages(
    [{ ...raw({ messageTimestamp: 42, message: { conversation: 'بلا معرف' } }), _originInstance: 'Master' }],
    JID,
    'Master'
  );
  eq(out[0].id, `msg-${JID}-42-0`, 'mapping: fallback id shape');
  eq(out[0].msg_key_id, undefined, 'mapping: no key id');
}

/* ═══════════════ 2) تجميع الرسائل المتتالية (القسم 8) ═══════════════ */

let seq = 0;
function msg(partial: Partial<ChatMessage>): ChatMessage {
  seq++;
  return {
    id: `w-${seq}`,
    conversation_id: JID,
    chat_jid: JID,
    direction: 'in',
    body: 'نص',
    media_type: 'text',
    sender_name: 'العميل',
    status: 'delivered',
    line_id: 'Master',
    created_at: '10:00',
    ts: 1700000000000,
    ...partial,
  };
}
const MIN = 60 * 1000;
const T0 = new Date('2026-11-23T10:00:00').getTime();

eq(MESSAGE_GROUPING_ENABLED, true, 'groups: kill switch ON — WP5 real-data parity passed (20 conv / 1805 msgs / 0 violations)');
eq(MESSAGE_GROUP_MAX_GAP_MS, 5 * MIN, 'groups: max gap is 5 minutes');

{
  const a = msg({ ts: T0 });
  const b = msg({ ts: T0 + 2 * MIN });
  const g = groupMessages([a, b]);
  eq(g.length, 1, 'groups: two incoming 2min apart join');
  eq(g[0].messages.length, 2, 'groups: joined group holds both');
}
{
  const g = groupMessages([msg({ ts: T0 }), msg({ ts: T0 + 5 * MIN })]);
  eq(g.length, 2, 'groups: exactly 5min gap does NOT join (strictly less)');
}
{
  const g = groupMessages([msg({ ts: T0 }), msg({ ts: T0 + 5 * MIN - 1000 })]);
  eq(g.length, 1, 'groups: 4:59 gap joins');
}
{
  const g = groupMessages([
    msg({ ts: T0, key_participant: 'p1' }),
    msg({ ts: T0 + MIN, key_participant: 'p2' }),
  ]);
  eq(g.length, 2, 'groups: different group participants do not join');
}
{
  const g = groupMessages([msg({ ts: T0 }), msg({ ts: T0 + MIN, direction: 'out', sender_name: 'أنا' })]);
  eq(g.length, 2, 'groups: direction change breaks');
}
{
  const g = groupMessages([
    msg({ ts: T0 }),
    msg({ ts: T0 + MIN, reply_to: { id: 'x', sender_name: 'العميل', body: 'سابق' } }),
    msg({ ts: T0 + 2 * MIN }),
  ]);
  eq(g.length, 3, 'groups: quoted reply is standalone and breaks the chain');
}
{
  const g = groupMessages([
    msg({ ts: T0 }),
    msg({ ts: T0 + MIN, status: 'failed', direction: 'out', sender_name: 'أنا' }),
    msg({ ts: T0 + 2 * MIN }),
  ]);
  eq(g.length, 3, 'groups: failed message standalone and breaks the chain');
}
{
  const optimistic = msg({ id: 'msg-123', ts: T0 + MIN, direction: 'out', sender_name: 'أنا', status: 'sent' });
  ok(isStandaloneMessage(optimistic), 'groups: optimistic local id is standalone');
  const g = groupMessages([msg({ ts: T0, direction: 'out', sender_name: 'أنا' }), optimistic]);
  eq(g.length, 2, 'groups: optimistic message does not join');
}
{
  const lateNight = new Date('2026-11-23T23:59:00').getTime();
  const g = groupMessages([msg({ ts: lateNight }), msg({ ts: lateNight + 2 * MIN })]);
  eq(g.length, 2, 'groups: same gap across midnight does not join (different day)');
}
{
  const noTs = msg({ ts: undefined });
  const g = groupMessages([msg({ ts: T0 }), noTs]);
  eq(g.length, 2, 'groups: missing ts does not join');
}
{
  const list = [msg({ ts: T0 }), msg({ ts: T0 + MIN }), msg({ ts: T0 + 2 * MIN })];
  const snapshot = JSON.stringify(list);
  const g = groupMessages(list, new Set([list[1].id]));
  eq(g.length, 3, 'groups: standaloneIds forces a break (selection/search)');
  eq(JSON.stringify(list), snapshot, 'groups: input not mutated');
  eq(g.flatMap((x) => x.messages).length, 3, 'groups: no message is swallowed');
}

/* ═══════════════ 3) فصل التوقيع للعرض (17-د) ═══════════════ */

{
  const d = resolveDisplayMessage({ body: 'أهلاً بك', signature: 'أحمد · ● · واتساب Sales-1' });
  eq(d, { body: 'أهلاً بك', signature: 'أحمد · ● · واتساب Sales-1' }, 'display: stored signature field wins, body untouched');
}
{
  const d = resolveDisplayMessage({ body: 'تم الحجز\n\n*أحمد* — واتساب Sales-1', signature: undefined });
  eq(d.body, 'تم الحجز', 'display: legacy glued body split');
  eq(d.signature, '*أحمد* — واتساب Sales-1', 'display: legacy signature extracted');
}
{
  const d = resolveDisplayMessage({ body: 'تم الحجز\n\nأحمد · ● · واتساب Sales-1', signature: '   ' });
  eq(d.body, 'تم الحجز', 'display: new-format glued body split (blank field ignored)');
  eq(d.signature, 'أحمد · ● · واتساب Sales-1', 'display: new-format signature extracted');
}
{
  const d = resolveDisplayMessage({ body: 'رسالة عادية بلا توقيع', signature: undefined });
  eq(d, { body: 'رسالة عادية بلا توقيع', signature: undefined }, 'display: plain body unchanged');
}
{
  const body = 'فقرة أولى\n\nفقرة ثانية ليست توقيعاً';
  const d = resolveDisplayMessage({ body, signature: undefined });
  eq(d.body, body, 'display: non-signature tail is NOT guessed');
  eq(d.signature, undefined, 'display: no fabricated signature');
}

/* ═══════════════ 4) حسم نص الإرسال — تطابق المفتاح المُطفأ إلزامي ═══════════════ */

function jsonResponse(payload: any, isOk = true): any {
  return { ok: isOk, json: async () => payload };
}

{
  // المفتاح مُطفأ: الخادم يرد applied:false → النص القديم حرفياً وبلا حقل signature
  let seenBody: any = null;
  const fetchFn = async (_url: string, init: any) => {
    seenBody = JSON.parse(init.body);
    return jsonResponse({ applied: false, reason: 'flag_disabled', signature: '', text: 'أهلاً' });
  };
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    staffId: 'staff-1',
    legacySignature: '\n\n*أحمد* — واتساب Master',
    fetchFn: fetchFn as any,
  });
  eq(seenBody, { signature_mode: 'auto', line: 'Master', text: 'أهلاً', is_group: false }, 'send: compose called with auto mode + line + raw text + is_group flag (P14)');
  eq(r.applied, false, 'send: flag off → not applied');
  eq(r.textToSend, 'أهلاً\n\n*أحمد* — واتساب Master', 'send: flag off → legacy text byte-identical');
  eq(r.localSignature, '*أحمد* — واتساب Master', 'send: flag off → local optimistic signature is legacy trimmed');
  eq(r.storedSignature, undefined, 'send: flag off → NO signature field sent to server (legacy request shape)');
}
{
  // المفتاح مفعّل وانطبقت السياسة: نص الخادم كما هو + حقل signature للعمود
  const fetchFn = async () =>
    jsonResponse({ applied: true, signature: 'أحمد · ● · واتساب Master', text: 'أهلاً\n\nأحمد · ● · واتساب Master' });
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    staffId: 'staff-1',
    legacySignature: '\n\n*أحمد* — واتساب Master',
    fetchFn: fetchFn as any,
  });
  eq(r.applied, true, 'send: flag on → applied');
  eq(r.textToSend, 'أهلاً\n\nأحمد · ● · واتساب Master', 'send: flag on → server-composed text sent verbatim');
  eq(r.localSignature, 'أحمد · ● · واتساب Master', 'send: flag on → preview (local) equals composed');
  eq(r.storedSignature, 'أحمد · ● · واتساب Master', 'send: flag on → signature field fills messages.signature');
}
{
  // فشل الشبكة → تراجع قديم كامل
  const fetchFn = async () => {
    throw new Error('network down');
  };
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    legacySignature: '\n\n*أحمد* — واتساب Master',
    fetchFn: fetchFn as any,
  });
  eq(r.applied, false, 'send: network failure → legacy fallback');
  eq(r.textToSend, 'أهلاً\n\n*أحمد* — واتساب Master', 'send: network failure → legacy text');
}
{
  // رد خادم غير سليم (500 أو applied بلا نص) → تراجع قديم
  const fetchFn = async () => jsonResponse({ applied: true, signature: 'x', text: '' }, false);
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    legacySignature: '',
    fetchFn: fetchFn as any,
  });
  eq(r.applied, false, 'send: non-ok response → legacy fallback');
  eq(r.textToSend, 'أهلاً', 'send: empty legacy signature → bare text');
  eq(r.localSignature, undefined, 'send: empty legacy signature → no local signature');
}
{
  // P14 (تطوّر قاعدة P1 بقرار المالك): بوابة المجموعات عند الخادم —
  // العميل يستدعي التركيب بـ is_group:true دائماً، والخادم بالسياسة
  // الافتراضية (inGroups مُطفأ) يرد applied:false/reason:'group'
  // فيخرج النص خاماً. المستدعون الحقيقيون يمرّرون legacySignature=''
  // للمجموعات أصلاً (قاعدة buildSignature)، فلا ذيل محلياً أبداً.
  let seenBody: any = null;
  const fetchFn = async (_url: string, init: any) => {
    seenBody = JSON.parse(init.body);
    return jsonResponse({ applied: false, reason: 'group', signature: '', text: 'أهلاً' });
  };
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    staffId: 'staff-1',
    legacySignature: '',
    isGroup: true,
    fetchFn: fetchFn as any,
  });
  eq(seenBody?.is_group, true, 'send: group → compose called with is_group:true (P14 server gate)');
  eq(r.applied, false, 'send: group → not applied under default policy');
  eq(r.textToSend, 'أهلاً', 'send: group → raw text byte-identical, no signature tail');
  eq(r.localSignature, undefined, 'send: group → no local signature');
  eq(r.storedSignature, undefined, 'send: group → no signature field');
}
{
  // P14: المدير فعّل شمول المجموعات — الخادم يركّب ويُطبَّق نصه وحقله
  const fetchFn = async () =>
    jsonResponse({ applied: true, signature: 'أحمد · ● · واتساب Master', text: 'أهلاً\n\nأحمد · ● · واتساب Master' });
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    staffId: 'staff-1',
    legacySignature: '',
    isGroup: true,
    fetchFn: fetchFn as any,
  });
  eq(r.applied, true, 'send: group + manager inGroups on → applied');
  eq(r.textToSend, 'أهلاً\n\nأحمد · ● · واتساب Master', 'send: group + inGroups on → server text verbatim');
  eq(r.storedSignature, 'أحمد · ● · واتساب Master', 'send: group + inGroups on → signature field set');
}
{
  // P14: فشل شبكة في مجموعة → التراجع المحلي بلا توقيع (legacySignature='')
  const fetchFn = async () => {
    throw new Error('network down');
  };
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    legacySignature: '',
    isGroup: true,
    fetchFn: fetchFn as any,
  });
  eq(r.applied, false, 'send: group network failure → not applied');
  eq(r.textToSend, 'أهلاً', 'send: group network failure → raw text, no signature leak');
  eq(r.storedSignature, undefined, 'send: group network failure → no signature field');
}
{
  // مفتاح الموظف مُطفأ: يحكم المسارين معاً — لا تركيب خادمي حتى لو كان
  // مفتاح SIGNATURE_AUTO_COMPOSE مفعّلاً، والنص يخرج خاماً بلا توقيع محلي
  let composeCalled = false;
  const fetchFn = async () => {
    composeCalled = true;
    return jsonResponse({ applied: true, signature: 'أحمد · ● · واتساب Master', text: 'أهلاً\n\nأحمد · ● · واتساب Master' });
  };
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    staffId: 'staff-1',
    legacySignature: '',
    staffOptOut: true,
    fetchFn: fetchFn as any,
  });
  eq(composeCalled, false, 'send: staff opt-out → compose NEVER called');
  eq(r.applied, false, 'send: staff opt-out → not applied');
  eq(r.textToSend, 'أهلاً', 'send: staff opt-out → raw text');
  eq(r.storedSignature, undefined, 'send: staff opt-out → no signature field');
}

/* ═══════════════ 5) WP5: حالات الإيصال الست + تفكيك التوقيع ═══════════════ */

{
  // PLAYED من Evolution ← played (رسالة صوتية شُغّلت) للصادرة فقط
  const out = mapEvolutionMessages(
    [
      { ...raw({ key: { id: 'A1', fromMe: true }, status: 'PLAYED', message: { audioMessage: { url: 'x' } } }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'A2', fromMe: false }, status: 'PLAYED', message: { audioMessage: { url: 'x' } } }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'A3', fromMe: true }, status: 'READ', message: { conversation: 'نص' } }), _originInstance: 'Master' },
    ],
    JID,
    'Master'
  );
  const byId = Object.fromEntries(out.map((m) => [m.id, m]));
  eq(byId.A1.status, 'played', 'wp5: outgoing PLAYED maps to played');
  eq(byId.A2.status, 'delivered', 'wp5: incoming PLAYED stays delivered');
  eq(byId.A3.status, 'read', 'wp5: READ still maps to read');
}
{
  // played حالة مستقرة قابلة للضم كالقراءة تماماً
  const p = msg({ ts: T0, direction: 'out', sender_name: 'أنا', status: 'played' });
  eq(isStandaloneMessage(p), false, 'wp5: played is groupable (not standalone)');
  const g = groupMessages([p, msg({ ts: T0 + MIN, direction: 'out', sender_name: 'أنا', status: 'played' })]);
  eq(g.length, 1, 'wp5: consecutive played messages join');
}
{
  eq(parseSignatureLine('م. أيمن مريعي · ● · واتساب المبيعات 1'), { name: 'م. أيمن مريعي', lineLabel: 'واتساب المبيعات 1' }, 'wp5: signature parsed to name + line');
  eq(parseSignatureLine('سارة العمري — واتساب Sales-1'), { name: 'سارة العمري', lineLabel: 'واتساب Sales-1' }, 'wp5: legacy dash signature parsed');
  eq(parseSignatureLine('أحمد'), { name: 'أحمد', lineLabel: undefined }, 'wp5: bare name signature');
  eq(parseSignatureLine(''), undefined, 'wp5: empty signature → undefined');
  eq(parseSignatureLine(undefined), undefined, 'wp5: missing signature → undefined');
}

/* ═══════════════ 6) WP5: محلِّل تنسيق واتساب (عرض فقط) ═══════════════ */

/** يسطّح شجرة عناصر React التي يبنيها المحلِّل: الوسوم والنصوص والروابط ومقاطع bdi */
interface FlatTree { tags: string[]; text: string; hrefs: string[]; bdis: string[] }
function flatten(node: unknown, acc: FlatTree = { tags: [], text: '', hrefs: [], bdis: [] }): FlatTree {
  if (node == null || typeof node === 'boolean') return acc;
  if (typeof node === 'string' || typeof node === 'number') {
    acc.text += String(node);
    return acc;
  }
  if (Array.isArray(node)) {
    node.forEach((n) => flatten(n, acc));
    return acc;
  }
  const el = node as { type?: unknown; props?: any };
  if (typeof el.type === 'string') {
    acc.tags.push(el.type);
    if (el.type === 'a' && el.props?.href) acc.hrefs.push(el.props.href);
    if (el.type === 'bdi') {
      const inner: FlatTree = { tags: [], text: '', hrefs: [], bdis: [] };
      flatten(el.props?.children, inner);
      acc.bdis.push(inner.text);
    }
  }
  flatten(el.props?.children, acc);
  return acc;
}
const fmt = (s: string) => flatten(renderWhatsAppText(s));

{
  const bold = fmt('هذا *عريض* هنا');
  ok(bold.tags.includes('strong') && bold.text.includes('عريض'), 'fmt: *bold* renders strong');
  ok(fmt('هذا _مائل_ هنا').tags.includes('em'), 'fmt: _italic_ renders em');
  ok(fmt('هذا ~مشطوب~ هنا').tags.includes('s'), 'fmt: ~strike~ renders s');
  const nested = fmt('*عريض و _مائل_ داخله*');
  ok(nested.tags.includes('strong') && nested.tags.includes('em'), 'fmt: nested italic inside bold');
  const unclosed = fmt('علامة *ناقصة بلا إغلاق');
  ok(!unclosed.tags.includes('strong') && unclosed.text.includes('*ناقصة'), 'fmt: unclosed marker stays literal');
  ok(!fmt('الملف file_name_here جاهز').tags.includes('em'), 'fmt: snake_case is NOT italicized');
  ok(!fmt('السعر 5*3*2 ريال').tags.includes('strong'), 'fmt: asterisk glued to digits is NOT bold');
  const spaced = fmt('* أهلاً *');
  ok(!spaced.tags.includes('strong') && spaced.text.includes('* أهلاً *'), 'fmt: spaced markers stay literal (WhatsApp rule)');
  ok(fmt('العرض على https://example.com/offer متاح الآن').hrefs.includes('https://example.com/offer'), 'fmt: URL still linkified');
  const code = fmt('الكود ```نص *خام*``` انتهى');
  ok(code.tags.includes('code') && code.text.includes('*خام*') && !code.tags.includes('strong'), 'fmt: code block is literal, no inner formatting');
  ok(fmt('الرقم 123456 وصل').bdis.includes('123456'), 'fmt: digits isolated with <bdi>');
  ok(fmt('أرسل إلى sara@example.com اليوم').bdis.includes('sara@example.com'), 'fmt: latin email isolated with <bdi>');
  eq(renderWhatsAppText(''), null, 'fmt: empty content → null');
}

/* ═══════════════ 7) WP5: عقود مصدرية (النقل والتجميع والبطاقة) ═══════════════ */

{
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/hub-web/src');
  const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const sidebar = read('components/navigation/Sidebar.tsx');
  const composer = read('components/desktop/inbox/Composer.tsx');
  const messageList = read('components/desktop/inbox/MessageList.tsx');
  const bubble = read('components/desktop/inbox/MessageBubble.tsx');
  const header = read('components/desktop/inbox/ConversationHeader.tsx');
  const card = read('components/desktop/inbox/ContactCard.tsx');
  const ticks = read('components/desktop/inbox/MessageStatus.tsx');

  ok(!sidebar.includes('النظام متصل ونشط'), 'wp5-src: system chip removed from rail (G24)');
  ok(!sidebar.includes('تسخين آمن'), 'wp5-src: warmup chip removed from rail (G24)');
  ok(composer.includes('data-composer-status'), 'wp5-src: composer hosts the status row (G24)');
  ok(composer.includes('AR.chat.systemOnline') && composer.includes('AR.chat.warmupChip'), 'wp5-src: composer chips read AR texts');
  ok(messageList.includes('groupMessages(messages, selectedMsgIds)'), 'wp5-src: MessageList renders groups with selection break-out');
  ok(bubble.includes('max-w-bubble bubble-pad text-base-ui'), 'wp5-src: bubble uses plan tokens (560px / 8×12 / 14px)');
  ok(bubble.includes('renderWhatsAppText(display.body)'), 'wp5-src: bubble body goes through the WhatsApp formatter');
  ok(bubble.includes('MessageStatusTicks'), 'wp5-src: bubble renders the six-state ticks');
  ok(ticks.includes("case 'played'") && ticks.includes('AR.chat.statusPlayed'), 'wp5-src: played state rendered with Arabic label');
  ok(ticks.includes("status === 'failed'") && ticks.includes('AR.chat.statusRetry'), 'wp5-src: failed state offers retry');
  ok(header.includes('onOpenContactCard') && header.includes('avatar-ring p-[2px]'), 'wp5-src: header photo ring animated + opens contact card');
  // البطاقة المشتركة الواحدة كما بنتها WP7 عند بوابتها — تُستهلك حرفياً
  // (ملاحظة توجيه المنسق: نسخة WP7 هي المعتمدة ومسودة WP5 حُذفت)
  ok(card.includes('WP7 (إضافة المالك على صفحة الرؤية)'), 'wp5-src: shared ContactCard is WP7 gated version, consumed verbatim');
  ok(card.includes("method: 'PUT'") && card.includes('/api/contacts/check'), 'wp5-src: contact card saves through the existing contacts API');
  ok(card.includes('const T = AR.infoPanel') && card.includes('T.editDirect') && card.includes('T.cardTitle'), 'wp5-src: contact card quick-read + direct-edit with its AR texts');
  const inbox = read('components/desktop/inbox/NativeChatInbox.tsx');
  ok(inbox.includes('<ContactCard') && inbox.includes('jid={activeConversation.chat_jid}') && inbox.includes('onChanged={handleContactCardChanged}'), 'wp5-src: header path renders the shared card with instant reflection');
}

/* ═══════════════ 8) P3: حالات الإيصال الأربع متميزة + ترقية أحادية ═══════════════ */

{
  // التحويل المباشر: SENT/SERVER_ACK ⇒ sent (كانت تنهار إلى delivered)
  eq(mapEvolutionOutgoingStatus('SENT'), 'sent', 'p3: SENT → sent');
  eq(mapEvolutionOutgoingStatus('SERVER_ACK'), 'sent', 'p3: SERVER_ACK → sent');
  eq(mapEvolutionOutgoingStatus('DELIVERY_ACK'), 'delivered', 'p3: DELIVERY_ACK → delivered');
  eq(mapEvolutionOutgoingStatus('PENDING'), 'sending', 'p3: PENDING → sending');
  eq(mapEvolutionOutgoingStatus('ERROR'), 'failed', 'p3: ERROR → failed');
  eq(mapEvolutionOutgoingStatus('READ'), 'read', 'p3: READ → read (بلا تغيير)');
  eq(mapEvolutionOutgoingStatus('PLAYED'), 'played', 'p3: PLAYED → played (بلا تغيير)');
  // عبر مسار التحويل الكامل: الصادر SENT يظهر sent، والوارد يبقى delivered
  const out = mapEvolutionMessages(
    [
      { ...raw({ key: { id: 'S1', fromMe: true }, status: 'SERVER_ACK', message: { conversation: 'نص' } }), _originInstance: 'Master' },
      { ...raw({ key: { id: 'S2', fromMe: false }, status: 'SERVER_ACK', message: { conversation: 'نص' } }), _originInstance: 'Master' },
    ],
    JID,
    'Master'
  );
  const byId = Object.fromEntries(out.map((m) => [m.id, m]));
  eq(byId.S1.status, 'sent', 'p3: mapped outgoing SERVER_ACK = sent');
  eq(byId.S2.status, 'delivered', 'p3: mapped incoming stays delivered');
  // الترقية الأحادية: لا إنزال أبداً، وfailed لا تطغى على تسليم محقّق
  eq(monotonicMessageStatus('sent', 'delivered'), 'delivered', 'p3: sent ↑ delivered');
  eq(monotonicMessageStatus('read', 'delivered'), 'read', 'p3: read لا تُنزَل إلى delivered');
  eq(monotonicMessageStatus('delivered', 'sent'), 'delivered', 'p3: delivered لا تُنزَل إلى sent');
  eq(monotonicMessageStatus('read', 'failed'), 'read', 'p3: failed لا تطغى على read');
  eq(monotonicMessageStatus('sent', 'failed'), 'failed', 'p3: failed قبل التسليم تُقبل');
  eq(monotonicMessageStatus('failed', 'delivered'), 'failed', 'p3: failed نهائية لا تُرقّى');
  // مصدر الويب هوك: يقبل sent/delivery_ack ويحرس الترقية في SQL
  const hook = fs.readFileSync(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/hub-web/src/app/api/evolution/webhooks/route.ts'),
    'utf8'
  );
  ok(hook.includes("rawStatus === 'server_ack'") && hook.includes("rawStatus === 'delivery_ack'"), 'p3-src: webhook accepts server_ack/delivery_ack');
  ok(hook.includes("when 'failed' then 5") && hook.includes("not ($2 = 'failed'"), 'p3-src: webhook update is monotonic (rank guard)');
}

/* ═══════════════ 9) P4: هوية مرسل المجموعة على سطح المكتب ═══════════════ */

{
  eq(senderAvatarSrc({ sender_avatar_url: 'https://x/y.jpg', key_participant: '111@s.whatsapp.net', line_id: 'L1' }), 'https://x/y.jpg', 'p4: direct avatar url wins');
  eq(
    senderAvatarSrc({ key_participant: '111@s.whatsapp.net', line_id: 'Master' }),
    '/api/avatars/111%40s.whatsapp.net?instance=Master',
    'p4: proxy src from participant + own line'
  );
  eq(
    senderAvatarSrc({ key_participant: '222@s.whatsapp.net' }, 'ConvLine'),
    '/api/avatars/222%40s.whatsapp.net?instance=ConvLine',
    'p4: falls back to conversation line'
  );
  eq(senderAvatarSrc({ sender_name: 'x' } as any), undefined, 'p4: no participant → no src (initials fallback)');
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/hub-web/src');
  const list = fs.readFileSync(path.join(SRC, 'components/desktop/inbox/MessageList.tsx'), 'utf8');
  const bubble = fs.readFileSync(path.join(SRC, 'components/desktop/inbox/MessageBubble.tsx'), 'utf8');
  const album = fs.readFileSync(path.join(SRC, 'components/desktop/inbox/AlbumBubble.tsx'), 'utf8');
  // المسار المجمّع (الافتراضي) يمرّر isGroupFirst للفقاعات المفردة كما للألبوم
  ok((list.match(/isGroupFirst=\{ui === 0\}/g) || []).length >= 2, 'p4-src: grouped path passes isGroupFirst to singles AND albums');
  ok(bubble.includes('src={senderAvatarSrc(msg, convLineId, fallbackInstance)}'), 'p4-src: desktop bubble avatar carries src');
  ok(album.includes('src={senderAvatarSrc(first, convLineId, fallbackInstance)}'), 'p4-src: album avatar carries src');
}

/* ═══════════════ 10) P6: تلميع اللوحة/القائمة/التحديد + إدارة المجموعة ═══════════════ */

{
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/hub-web/src');
  const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const bubble = read('components/desktop/inbox/MessageBubble.tsx');
  const row = read('components/desktop/inbox/ConversationRow.tsx');
  const header = read('components/desktop/inbox/ConversationHeader.tsx');
  const inbox = read('components/desktop/inbox/NativeChatInbox.tsx');
  const groupsRoute = read('app/api/groups/route.ts');
  // (أ) شريط التفاعل داخل حافة الفقاعة لا فوق السابقة
  ok(!bubble.includes('absolute -top-12'), 'p6-src: reaction bar no longer floats above the bubble');
  ok(bubble.includes('absolute top-1'), 'p6-src: reaction bar sits inside the bubble top edge');
  // (ب) خانة SLA مشروطة بانطباق العدّاد فعلاً
  ok(row.includes('slaAppliesTo(conv.status)') && row.includes('!!conv.last_customer_message_timestamp'), 'p6-src: SLA slot reserved only when the timer will render');
  // (ج) نقر جسم الفقاعة يبدّل التحديد في وضع التحديد (مثبت — كان قائماً)
  ok(bubble.includes('onClick={selectionMode ? () => toggleMsgSelection(msg.id) : undefined}'), 'p6-src: bubble body click toggles selection in selection mode');
  // (د) إدارة المجموعة من المحادثة: زر ترويسة + الدرج نفسه + جلب بمجموعة واحدة
  ok(header.includes('onOpenGroupManage') && header.includes('إدارة المجموعة'), 'p6-src: header hosts the group-manage button');
  ok(inbox.includes('<GroupDetailsDrawer') && inbox.includes('/api/groups?jid='), 'p6-src: inbox opens the real drawer for the conversation group');
  ok(groupsRoute.includes("searchParams.get('jid')"), 'p6-src: groups route supports single-group fetch');
}

/* ═══════════════ 11) P7: إشعارات الإشارة @للزملاء ═══════════════ */

{
  const staff = [
    { id: 's1', full_name: 'أحمد' },
    { id: 's2', full_name: 'أحمد سامي' },
    { id: 's3', full_name: 'سارة العمري' },
  ];
  eq(extractMentionedStaff('مرحباً بالجميع', staff).length, 0, 'p7: no @ → no mentions');
  eq(extractMentionedStaff('@سارة العمري هل راجعت الحجز؟', staff).map((s) => s.id), ['s3'], 'p7: full-name mention matched');
  eq(extractMentionedStaff('@أحمد سامي تابع معي', staff).map((s) => s.id), ['s2'], 'p7: longest name wins — not the prefix colleague');
  eq(extractMentionedStaff('@أحمد و @سارة العمري', staff).map((s) => s.id).sort(), ['s1', 's3'], 'p7: two mentions both matched');
  eq(extractMentionedStaff('@أحمد شكراً', staff, 's1').length, 0, 'p7: sender excluded from own mention');
  eq(extractMentionedStaff('@أحمد @أحمد', staff).length, 1, 'p7: duplicate mention → one notification target');
  eq(extractMentionedStaff('@غير موجود', staff).length, 0, 'p7: unknown name → nothing');
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/hub-web/src');
  const route = fs.readFileSync(path.join(SRC, 'app/api/evolution/instances/[name]/messages/route.ts'), 'utf8');
  ok(route.includes("to.endsWith('@g.us')") && route.includes("kind: 'mention'"), 'p7-src: route notifies mentions for groups only');
  ok(route.includes('notifyStaffIds'), 'p7-src: writer is the failure-isolated notifyStaffIds');
}

/* ═══════════════ 12) P9: تصعيد SLA عند التجاوز ═══════════════ */

{
  const now = new Date('2026-12-01T12:00:00Z');
  const ago = (min: number) => new Date(now.getTime() - min * 60000).toISOString();
  eq(isSlaBreached({ status: 'open', lastCustomerMessageAt: ago(11), lastDirection: 'in', notifiedAt: null }, now), true, 'p9: 11min waiting, no reply → breach');
  eq(isSlaBreached({ status: 'open', lastCustomerMessageAt: ago(9), lastDirection: 'in', notifiedAt: null }, now), false, 'p9: 9min → not yet');
  eq(isSlaBreached({ status: 'open', lastCustomerMessageAt: ago(30), lastDirection: 'out', notifiedAt: null }, now), false, 'p9: staff replied → window closed');
  eq(isSlaBreached({ status: 'resolved', lastCustomerMessageAt: ago(30), lastDirection: 'in', notifiedAt: null }, now), false, 'p9: resolved → SLA does not apply');
  eq(isSlaBreached({ status: 'open', lastCustomerMessageAt: ago(30), lastDirection: 'in', notifiedAt: ago(20) }, now), false, 'p9: already notified for this window → no duplicate');
  eq(isSlaBreached({ status: 'open', lastCustomerMessageAt: ago(15), lastDirection: 'in', notifiedAt: ago(40) }, now), true, 'p9: newer customer message re-arms (new window)');
  eq(isSlaBreached({ status: 'open', lastCustomerMessageAt: null, lastDirection: null, notifiedAt: null }, now), false, 'p9: no customer message → no breach');
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/hub-web/src');
  const route = fs.readFileSync(path.join(SRC, 'app/api/conversations/sla-breach/route.ts'), 'utf8');
  ok(route.includes('sla_breach_notified_at = now()') && route.includes('returning id'), 'p9-src: atomic claim before notifying');
  ok(route.includes("kind: 'sla_breach'") && route.includes('pending_migration'), 'p9-src: notifies sla_breach + pre-migration calm response');
  const timer = fs.readFileSync(path.join(SRC, 'components/desktop/inbox/SlaTimer.tsx'), 'utf8');
  ok(timer.includes("'/api/conversations/sla-breach'") && timer.includes('slaEscalationSent'), 'p9-src: timer fires once per waiting window');
  const mig = fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../db/migrations/0019_sla_breach_escalation.sql'), 'utf8');
  ok(mig.includes('add column if not exists sla_breach_notified_at timestamptz'), 'p9-src: migration 0019 ready (not applied locally)');
}

/* ═══════════════ 13) P10: نقاط صحة الخطوط + طابور الإرسال عند الانقطاع ═══════════════ */

{
  eq(lineHealthMeta('open').key, 'open', 'p10: open → متصل');
  eq(lineHealthMeta('connecting').key, 'connecting', 'p10: connecting → يعيد الاتصال');
  eq(lineHealthMeta('close').key, 'down', 'p10: close → منقطع');
  eq(lineHealthMeta(undefined).key, 'down', 'p10: unknown → منقطع (لا ادّعاء اتصال)');
  // تصنيف محاولات الإرسال: شبكة ترمي = offline، ردّ خادمي = rejected نهائي
  const throwFetch = (async () => { throw new TypeError('Failed to fetch'); }) as any;
  eq((await attemptTextSend(throwFetch, '/x', {})).kind, 'offline', 'p10: fetch throw → offline (queued)');
  const okFetch = (async () => ({ ok: true, status: 200, json: async () => ({}) })) as any;
  eq((await attemptTextSend(okFetch, '/x', {})).kind, 'ok', 'p10: 200 → ok');
  const rejectFetch = (async () => ({ ok: false, status: 423, json: async () => ({ error: 'quiet' }) })) as any;
  const rej = await attemptTextSend(rejectFetch, '/x', {});
  eq(rej.kind, 'rejected', 'p10: server refusal → rejected (never queued)');
  eq(rej.kind === 'rejected' ? rej.error : '', 'quiet', 'p10: rejection carries the server error');
  // الطابور الذاكري: إضافة بلا تكرار + إزالة + ترتيب
  const q = new MemorySendQueue();
  q.add({ id: 'a', url: '/x', body: {} });
  q.add({ id: 'a', url: '/x', body: {} });
  q.add({ id: 'b', url: '/x', body: {} });
  eq(q.size, 2, 'p10: queue dedupes by id');
  q.remove('a');
  eq(q.list().map((i) => i.id), ['b'], 'p10: queue remove keeps order of the rest');
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/hub-web/src');
  const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  const composer = read('components/desktop/inbox/Composer.tsx');
  ok(composer.includes('lineHealthMeta(lineHealth?.[effectiveSendInstance])'), 'p10-src: composer pill carries the health dot');
  const pipe = read('components/desktop/inbox/useSendPipeline.ts');
  const mpipe = read('components/mobile/useMobileInboxData.ts');
  ok(pipe.includes("status: 'queued'") && pipe.includes('flushSendQueue') && pipe.includes("addEventListener('online'"), 'p10-src: desktop pipeline queues + flushes on reconnect');
  ok(mpipe.includes("status: 'queued'") && mpipe.includes('flushSendQueue'), 'p10-src: mobile pipeline queues + flushes');
  const msgs = read('components/desktop/inbox/useMessages.ts');
  ok(msgs.includes("m.status === 'queued'"), 'p10-src: queued locals survive silent refresh');
}

/* ═══════════════ 14) P12: تجاوز المدير الأعلى لقفل المحادثات ═══════════════ */

{
  // قرار البوابة النقي: المدير الأعلى وحده — المشرف/الموظف مرفوضان
  eq(forceUnlockGate(true), 'allowed', 'p12: super_admin → allowed');
  eq(forceUnlockGate(false), 'forbidden', 'p12: supervisor/employee → forbidden');
  eq(LOCK_ADMIN_OVERRIDE_ACTION, 'lock.admin_override', 'p12: distinct audit event kind');
  // تفاصيل التدقيق تسمّي صاحب القفل الأصلي والمحادثة
  eq(
    adminOverrideAuditDetail({
      chatJid: '963900000000@s.whatsapp.net',
      instance: 'Sells_2',
      lockedByStaffId: 'staff-7',
      lockedByName: 'موظف المبيعات',
      lockedAt: '2026-12-01T04:00:02.000Z',
    }),
    {
      chat_jid: '963900000000@s.whatsapp.net',
      instance: 'Sells_2',
      locked_by_staff_id: 'staff-7',
      locked_by_name: 'موظف المبيعات',
      locked_at: '2026-12-01T04:00:02.000Z',
      method: 'admin_override',
    },
    'p12: audit detail names conversation + original locker'
  );
  const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../apps/hub-web/src');
  const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');
  // المسار: بوابة خادمية صلبة + تدقيق + بلا رمز وبلا مساس بصفوف الرموز
  const route = read('app/api/conversations/locks/force-unlock/route.ts');
  ok(route.includes("forceUnlockGate(auth.isSuper) !== 'allowed'") && route.includes('status: 403'), 'p12-src: route hard-refuses non-super with 403');
  ok(route.includes('LOCK_ADMIN_OVERRIDE_ACTION') && route.includes('writeAudit'), 'p12-src: route audits every override');
  ok(route.includes('forceUnlockConversation(convId)'), 'p12-src: route clears the conversation lock');
  ok(!route.includes('from hub.staff_lock_pins') && !route.includes('checkStaffPin') && !route.includes('body?.pin'), 'p12-src: route never queries PIN rows nor asks for a PIN');
  // طبقة القفل: الحذف على مستوى المحادثة فقط، والرموز خارج الجسم تماماً
  const locksLib = read('lib/inbox/locks.ts');
  const fnStart = locksLib.indexOf('export async function forceUnlockConversation');
  const fnBody = locksLib.slice(fnStart, locksLib.indexOf('\n}', fnStart));
  ok(fnBody.includes('listConversationLockOwners(conversationId)'), 'p12-src: owners captured before clearing (for audit)');
  ok(fnBody.includes('delete from hub.conversation_locks where conversation_id = $1'), 'p12-src: clears lock rows of this conversation only');
  ok(fnBody.includes('delete from hub.conversation_unlock_grants where conversation_id = $1'), 'p12-src: clears grants of this conversation only');
  ok(!fnBody.includes('staff_lock_pins'), 'p12-src: force unlock never touches staff_lock_pins');
  // العميل: زر ظاهر للمدير الأعلى فقط على السطحين + تأكيد ask()
  const client = read('lib/profile/lockSecurityClient.ts');
  ok(client.includes('`${BASE}/force-unlock`'), 'p12-src: lockApi.forceUnlock wired');
  const list = read('components/desktop/inbox/MessageList.tsx');
  ok(list.includes('فتح القفل — مدير أعلى') && list.includes('isSuperAdmin && onAdminForceUnlock'), 'p12-src: desktop placeholder shows override button to super only');
  const ops = read('components/desktop/inbox/useConversationOps.ts');
  ok(ops.includes('handleAdminForceUnlock') && ops.includes('lockApi.forceUnlock') && ops.includes('if (!isSuperAdmin) return'), 'p12-src: desktop handler gated + calls force unlock');
  const mData = read('components/mobile/useMobileInboxData.ts');
  ok(mData.includes('forceUnlockConversation') && mData.includes('lockApi.forceUnlock'), 'p12-src: mobile data exposes forceUnlockConversation');
  const mConv = read('components/mobile/MobileConversation.tsx');
  ok(mConv.includes('فتح القفل — مدير أعلى') && mConv.includes('data.isSuperAdmin') && mConv.includes('data.forceUnlockConversation'), 'p12-src: mobile placeholder shows override button to super only');
}

console.log(`tests/inbox (p89): ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
