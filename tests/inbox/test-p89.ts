/**
 * اختبارات المرحلتين 8 و9 (القسم 14 من الخطة): تثبيت سلوك تحويل الرسائل
 * الخام كما كان داخل fetchMessagesForChat، ودالة التجميع (القسم 8)، وفصل
 * التوقيع للعرض (17-د)، وحسم نص الإرسال مع مفتاح SIGNATURE_AUTO_COMPOSE
 * (تطابق تام مع السلوك القديم عند إطفائه — شرط الإطلاق).
 * التشغيل من جذر المستودع: node tests/inbox/run.mjs
 */
import { mapEvolutionMessages } from '../../apps/hub-web/src/lib/inbox/messageMapping';
import {
  groupMessages,
  isStandaloneMessage,
  MESSAGE_GROUPING_ENABLED,
  MESSAGE_GROUP_MAX_GAP_MS,
} from '../../apps/hub-web/src/lib/inbox/messageGroups';
import { resolveDisplayMessage, parseSignatureLine } from '../../apps/hub-web/src/lib/inbox/messageDisplay';
import { resolveSendText } from '../../apps/hub-web/src/lib/inbox/signatureSend';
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
  eq(seenBody, { signature_mode: 'auto', line: 'Master', text: 'أهلاً' }, 'send: compose called with auto mode + line + raw text');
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
  // قاعدة المالك: المجموعات بلا توقيع أبداً — حتى لو مرّر المستدعي توقيعاً
  // محلياً بالخطأ وحتى لو كان مفتاح الخادم مفعّلاً: لا يُستدعى التركيب أصلاً
  let composeCalled = false;
  const fetchFn = async () => {
    composeCalled = true;
    return jsonResponse({ applied: true, signature: 'أحمد · ● · واتساب Master', text: 'أهلاً\n\nأحمد · ● · واتساب Master' });
  };
  const r = await resolveSendText({
    text: 'أهلاً',
    line: 'Master',
    staffId: 'staff-1',
    legacySignature: '\n\n*أحمد* — واتساب Master',
    isGroup: true,
    fetchFn: fetchFn as any,
  });
  eq(composeCalled, false, 'send: group → compose NEVER called');
  eq(r.applied, false, 'send: group → not applied');
  eq(r.textToSend, 'أهلاً', 'send: group → raw text byte-identical, no signature tail');
  eq(r.localSignature, undefined, 'send: group → no local signature');
  eq(r.storedSignature, undefined, 'send: group → no signature field');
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
  const composer = read('components/inbox/Composer.tsx');
  const messageList = read('components/inbox/MessageList.tsx');
  const bubble = read('components/inbox/MessageBubble.tsx');
  const header = read('components/inbox/ConversationHeader.tsx');
  const card = read('components/inbox/ContactCard.tsx');
  const ticks = read('components/inbox/MessageStatus.tsx');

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
  const inbox = read('components/inbox/NativeChatInbox.tsx');
  ok(inbox.includes('<ContactCard') && inbox.includes('jid={activeConversation.chat_jid}') && inbox.includes('onChanged={handleContactCardChanged}'), 'wp5-src: header path renders the shared card with instant reflection');
}

console.log(`tests/inbox (p89): ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
