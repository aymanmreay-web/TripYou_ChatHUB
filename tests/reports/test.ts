/**
 * اختبارات R-0 — تجهيز القياس (دراسة التقارير م-5-ج):
 *  1) صيغة أول رد المصحّحة (مرآة نقية + عقد SQL): تجميع بالمحادثة وحدها،
 *     أول صادرة منسوبة لاحقة لأول واردة — الواردة بـsent_by = NULL (شكلها
 *     الحي الدائم) تُرسّخ أول واردة ولا تُقصي المحادثة كما فعلت الصيغة القديمة.
 *  2) استخراج وقت واتساب الحقيقي من raw_payload (G-3 قراءةً).
 *  3) اشتقاقات أحداث المحادثة (إسناد/حالة) وكتّابها المحروسة (G-2).
 *  4) كاتب أحداث حالة الرسالة واختصاراتها (G-1) وكاتب أحداث الخطوط (G-6).
 *  5) عقود مصدرية: المسارات المستهلكة موصولة فعلاً بالكتّاب.
 * التشغيل من جذر المستودع: node tests/reports/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// R-1: استيراد ساكن لقالب PDF حتى يحزمه esbuild (استيراده الديناميكي يفشل
// في حلّ './fontData' بلا لاحقة تحت Node)
import { buildReportPdfHtml } from '../../apps/hub-web/src/lib/reports/pdfTemplate';

import {
  extractWaTimestampSeconds,
  effectiveMessageTime,
  isApproximateTime,
} from '../../apps/hub-web/src/lib/reports/waTime';
import {
  FIRST_RESPONSE_CTES,
  computeFirstResponses,
  type MessageTimingRow,
} from '../../apps/hub-web/src/lib/reports/firstResponse';
import {
  deriveAssignmentEvent,
  deriveStatusEvent,
  recordAssignmentConversationEvent,
  recordConversationEvent,
  recordStatusConversationEvent,
} from '../../apps/hub-web/src/lib/reports/conversationEvents';
import {
  recordMessageStatusEvent,
  shortcutColumnForStatus,
} from '../../apps/hub-web/src/lib/reports/messageStatusEvents';
import {
  evolutionConnectionEventName,
  recordLineConnectionEvent,
} from '../../apps/hub-web/src/lib/reports/lineEvents';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '../../apps/hub-web/src');
const REPO = path.join(HERE, '../..');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

let passed = 0;
let failed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
  } catch (e: any) {
    failed++;
    console.error(`✗ ${name}: ${e.message}`);
  }
}

/* ── قاعدة بيانات وهمية تسجّل الاستعلامات ─────────────────────────── */
type Call = { sql: string; params: any[] };
function fakeQ(responder?: (sql: string) => any[]) {
  const calls: Call[] = [];
  const q = async (sql: string, params: any[] = []) => {
    calls.push({ sql, params });
    return responder ? responder(sql) : [];
  };
  return { q: q as any, calls };
}
const missingTableQ = async (): Promise<any[]> => {
  const e: any = new Error('relation "hub.conversation_events" does not exist');
  e.code = '42P01';
  throw e;
};

const T = (iso: string) => new Date(iso);

async function main() {
  /* ═══ 1) وقت واتساب الحقيقي (G-3) ═══ */
  await check('waTime: استخراج طابع رقمي', () => {
    assert.equal(extractWaTimestampSeconds({ messageTimestamp: 1794378931 }), 1794378931);
  });
  await check('waTime: استخراج طابع نصي', () => {
    assert.equal(extractWaTimestampSeconds({ messageTimestamp: '1794378931' }), 1794378931);
  });
  await check('waTime: غياب الحقل ⇒ null', () => {
    assert.equal(extractWaTimestampSeconds({ key: {} }), null);
    assert.equal(extractWaTimestampSeconds(null), null);
    assert.equal(extractWaTimestampSeconds('x'), null);
  });
  await check('waTime: قيم فاسدة/خارج النطاق ⇒ null', () => {
    assert.equal(extractWaTimestampSeconds({ messageTimestamp: 'abc' }), null);
    assert.equal(extractWaTimestampSeconds({ messageTimestamp: 123 }), null);
    assert.equal(extractWaTimestampSeconds({ messageTimestamp: 99999999999 }), null);
  });
  await check('waTime: الوقت الفعّال يفضّل طابع واتساب', () => {
    const eff = effectiveMessageTime({ messageTimestamp: 1794378931 }, T('2026-01-01T00:00:00Z'));
    assert.equal(eff.getTime(), 1794378931 * 1000);
  });
  await check('waTime: بلا طابع ⇒ وقت التخزين وموسوم تقريبي', () => {
    const created = T('2026-01-01T00:00:00Z');
    assert.equal(effectiveMessageTime({}, created).getTime(), created.getTime());
    assert.equal(isApproximateTime({}), true);
    assert.equal(isApproximateTime({ messageTimestamp: 1794378931 }), false);
  });

  /* ═══ 2) صيغة أول رد — المرآة النقية ═══ */
  const rows: MessageTimingRow[] = [
    // محادثة 1: واردة (sent_by NULL كالحي دائماً) ثم ردّ من Denis بعد 10 دقائق
    { conversation_id: 'c1', direction: 'in', sent_by: null, at: T('2026-11-24T08:00:00Z') },
    { conversation_id: 'c1', direction: 'out', sent_by: 'denis', at: T('2026-11-24T08:10:00Z') },
    // محادثة 2: صادرة من الهاتف (بلا موظف) أولاً — لا تُنسب؛ ردّ الموظف بعده هو المنسوب
    { conversation_id: 'c2', direction: 'in', sent_by: null, at: T('2026-11-24T08:00:00Z') },
    { conversation_id: 'c2', direction: 'out', sent_by: null, at: T('2026-11-24T08:05:00Z') },
    { conversation_id: 'c2', direction: 'out', sent_by: 'sara', at: T('2026-11-24T08:20:00Z') },
    // محادثة 3: صادرة قبل أي واردة — تُتجاهل؛ لا واردة أصلاً ⇒ لا أول رد
    { conversation_id: 'c3', direction: 'out', sent_by: 'denis', at: T('2026-11-24T07:00:00Z') },
    // محادثة 4: واردة فقط ⇒ لا أول رد
    { conversation_id: 'c4', direction: 'in', sent_by: null, at: T('2026-11-24T09:00:00Z') },
    // محادثة 5: واردتان — الأولى ترسّخ؛ وأول رد بعدها من الموظف الأسرع
    { conversation_id: 'c5', direction: 'in', sent_by: null, at: T('2026-11-24T10:00:00Z') },
    { conversation_id: 'c5', direction: 'in', sent_by: null, at: T('2026-11-24T10:30:00Z') },
    { conversation_id: 'c5', direction: 'out', sent_by: 'omar', at: T('2026-11-24T10:15:00Z') },
  ];
  await check('firstResponse: ثلاث محادثات فقط لها أول رد منسوب', () => {
    const fr = computeFirstResponses(rows);
    assert.equal(fr.length, 3);
  });
  await check('firstResponse: واردة بـNULL لا تُقصي المحادثة (جوهر إصلاح العيب)', () => {
    const fr = computeFirstResponses(rows);
    const c1 = fr.find((r) => r.conversation_id === 'c1');
    assert.ok(c1);
    assert.equal(c1!.staff_id, 'denis');
    assert.equal(c1!.seconds, 600);
  });
  await check('firstResponse: ردّ الهاتف بلا موظف لا يُنسب — المنسوب أول رد موظف', () => {
    const fr = computeFirstResponses(rows);
    const c2 = fr.find((r) => r.conversation_id === 'c2');
    assert.ok(c2);
    assert.equal(c2!.staff_id, 'sara');
    assert.equal(c2!.seconds, 1200);
  });
  await check('firstResponse: الترسيخ على أول واردة لا آخرها', () => {
    const fr = computeFirstResponses(rows);
    const c5 = fr.find((r) => r.conversation_id === 'c5');
    assert.ok(c5);
    assert.equal(c5!.seconds, 900);
  });
  await check('firstResponse: عقد SQL — تجميع بالمحادثة وحدها بلا ربط sent_by', () => {
    assert.ok(FIRST_RESPONSE_CTES.includes('group by conversation_id'));
    assert.ok(FIRST_RESPONSE_CTES.includes('distinct on (g.conversation_id)'));
    assert.ok(!FIRST_RESPONSE_CTES.includes('fi.sent_by'));
    assert.ok(!FIRST_RESPONSE_CTES.includes('conversation_id, m.sent_by'));
    assert.ok(FIRST_RESPONSE_CTES.includes("raw_payload->>'messageTimestamp'"));
  });

  /* ═══ 3) اشتقاقات أحداث المحادثة (G-2) ═══ */
  await check('deriveAssignmentEvent: المصفوفة كاملة', () => {
    assert.equal(deriveAssignmentEvent(null, 'a'), 'assigned');
    assert.equal(deriveAssignmentEvent('a', null), 'unassigned');
    assert.equal(deriveAssignmentEvent('a', 'b'), 'reassigned');
    assert.equal(deriveAssignmentEvent('a', 'a'), null);
    assert.equal(deriveAssignmentEvent(null, null), null);
    assert.equal(deriveAssignmentEvent(undefined, 'a'), 'assigned');
  });
  await check('deriveStatusEvent: الحلّ/إعادة الفتح/التغيّر', () => {
    assert.equal(deriveStatusEvent('open', 'resolved'), 'resolved');
    assert.equal(deriveStatusEvent('resolved', 'in_progress'), 'reopened');
    assert.equal(deriveStatusEvent('open', 'in_progress'), 'status_changed');
    assert.equal(deriveStatusEvent('open', 'escalated'), 'status_changed');
    assert.equal(deriveStatusEvent('open', 'open'), null);
    assert.equal(deriveStatusEvent(null, 'resolved'), 'resolved');
  });

  /* ═══ 4) كاتب أحداث المحادثة المحروس ═══ */
  await check('conversationEvents: إسناد يكتب صفاً مشتقاً صحيحاً', async () => {
    const { q, calls } = fakeQ();
    await recordAssignmentConversationEvent(q, {
      conversationId: 'conv-1',
      chatJid: '123@g.us',
      actorId: 'boss',
      fromStaffId: null,
      toStaffId: 'denis',
      detail: { via: 'test' },
    });
    assert.equal(calls.length, 1);
    assert.ok(calls[0].sql.includes('insert into hub.conversation_events'));
    assert.equal(calls[0].params[2], 'assigned');
    assert.equal(calls[0].params[4], null);
    assert.equal(calls[0].params[5], 'denis');
  });
  await check('conversationEvents: لا تغيّر ⇒ لا كتابة', async () => {
    const { q, calls } = fakeQ();
    await recordAssignmentConversationEvent(q, {
      conversationId: 'conv-1',
      fromStaffId: 'denis',
      toStaffId: 'denis',
    });
    await recordStatusConversationEvent(q, {
      conversationId: 'conv-1',
      fromStatus: 'open',
      toStatus: 'open',
    });
    assert.equal(calls.length, 0);
  });
  await check('conversationEvents: حلّ وحدث حالة يُكتبان', async () => {
    const { q, calls } = fakeQ();
    await recordStatusConversationEvent(q, {
      conversationId: 'conv-9',
      actorId: 'boss',
      fromStatus: 'in_progress',
      toStatus: 'resolved',
      detail: { via: 'csat_decision' },
    });
    await recordConversationEvent(q, {
      conversationId: 'conv-9',
      event: 'reopened',
      fromValue: 'resolved',
      toValue: 'in_progress',
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].params[2], 'resolved');
    assert.equal(calls[1].params[2], 'reopened');
  });

  /* ═══ 5) كاتب أحداث حالة الرسالة (G-1) ═══ */
  await check('messageStatusEvents: خريطة الاختصارات', () => {
    assert.equal(shortcutColumnForStatus('delivered'), 'delivered_at');
    assert.equal(shortcutColumnForStatus('read'), 'read_at');
    assert.equal(shortcutColumnForStatus('sent'), null);
    assert.equal(shortcutColumnForStatus('failed'), null);
  });
  await check('messageStatusEvents: delivered ⇒ حدث + اختصار delivered_at', async () => {
    const { q, calls } = fakeQ();
    await recordMessageStatusEvent(q, { waMessageId: 'W1', chatJid: 'c@g.us', status: 'delivered' });
    assert.equal(calls.length, 2);
    assert.ok(calls[0].sql.includes('insert into hub.message_status_events'));
    assert.ok(calls[1].sql.includes('delivered_at = coalesce(delivered_at, now())'));
    assert.deepEqual(calls[0].params, ['W1', 'c@g.us', 'delivered']);
  });
  await check('messageStatusEvents: read ⇒ اختصار read_at؛ sent ⇒ حدث بلا اختصار', async () => {
    const { q, calls } = fakeQ();
    await recordMessageStatusEvent(q, { waMessageId: 'W2', chatJid: 'c@g.us', status: 'read' });
    assert.ok(calls[1].sql.includes('read_at = coalesce(read_at, now())'));
    const before = calls.length;
    await recordMessageStatusEvent(q, { waMessageId: 'W3', chatJid: 'c@g.us', status: 'sent' });
    assert.equal(calls.length, before + 1);
  });
  await check('messageStatusEvents: معرّف فارغ ⇒ لا كتابة', async () => {
    const { q, calls } = fakeQ();
    await recordMessageStatusEvent(q, { waMessageId: '', chatJid: 'c@g.us', status: 'read' });
    assert.equal(calls.length, 0);
  });

  /* ═══ 6) كاتب أحداث الخطوط (G-6) ═══ */
  await check('lineEvents: خريطة حالات الاتصال', () => {
    assert.equal(evolutionConnectionEventName('open'), 'connected');
    assert.equal(evolutionConnectionEventName('close'), 'disconnected');
    assert.equal(evolutionConnectionEventName('connecting'), 'connecting');
    assert.equal(evolutionConnectionEventName('refused'), 'connection_refused');
    assert.equal(evolutionConnectionEventName('qr'), 'connection_qr');
    assert.equal(evolutionConnectionEventName(''), null);
    assert.equal(evolutionConnectionEventName(undefined), null);
    assert.equal(evolutionConnectionEventName(42), null);
  });
  await check('lineEvents: خط معروف ⇒ إدراج؛ مجهول ⇒ بحث فقط', async () => {
    const known = fakeQ((sql) => (sql.includes('select id from hub.lines') ? [{ id: 'line-1' }] : []));
    await recordLineConnectionEvent(known.q, { instanceName: 'Master', state: 'open' });
    assert.equal(known.calls.length, 2);
    assert.ok(known.calls[1].sql.includes('insert into hub.line_events'));
    assert.equal(known.calls[1].params[1], 'connected');

    const unknown = fakeQ(() => []);
    await recordLineConnectionEvent(unknown.q, { instanceName: 'Nope', state: 'close' });
    assert.equal(unknown.calls.length, 1);
  });

  /* ═══ 7) الحارس: غياب جدول المقترح يكتم الكتابة ولا يرمي أبداً ═══ */
  await check('guarded: خطأ 42P01 لا يرمي، والمحاولة التالية تُخطّى بصمت', async () => {
    // conversationEvents لم تُكتم بعد في هذا المسار — أول استدعاء يفشل محروساً
    await recordConversationEvent(missingTableQ as any, {
      conversationId: 'conv-x',
      event: 'resolved',
    });
    const { q, calls } = fakeQ();
    await recordConversationEvent(q, { conversationId: 'conv-x', event: 'resolved' });
    assert.equal(calls.length, 0); // مُكتم لبقية العملية بعد أول غياب
  });
  await check('guarded: كاتب حالة الرسالة يتحلل بنفس النمط', async () => {
    await recordMessageStatusEvent(missingTableQ as any, {
      waMessageId: 'WZ',
      chatJid: 'c@g.us',
      status: 'delivered',
    });
    const { q, calls } = fakeQ();
    await recordMessageStatusEvent(q, { waMessageId: 'WZ', chatJid: 'c@g.us', status: 'delivered' });
    assert.equal(calls.length, 0);
  });

  /* ═══ 8) عقود مصدرية — التوصيل الفعلي ═══ */
  await check('contract: kpis يستعمل الصيغة المصحّحة ولا أثر للقديمة', () => {
    const src = read('app/api/admin/kpis/route.ts');
    assert.ok(src.includes('FIRST_RESPONSE_CTES'));
    assert.ok(!src.includes('fi.sent_by = fo.sent_by'));
    assert.ok(!src.includes('group by m.conversation_id, m.sent_by'));
    assert.ok(src.includes('median_first_reply_min'));
    assert.ok(src.includes('p90_first_reply_min'));
  });
  await check('contract: الويب هوك يصل أحداث الحالة والاتصال وفكّ الصمت', () => {
    const src = read('app/api/evolution/webhooks/route.ts');
    assert.ok(src.includes('recordMessageStatusEvent'));
    assert.ok(src.includes("eventName === 'connection.update'"));
    assert.ok(src.includes('recordLineConnectionEvent'));
    const seg = src.slice(src.indexOf("eventName === 'messages.update'"), src.indexOf("eventName === 'connection.update'"));
    assert.ok(seg.includes('console.error'));
    assert.ok(!seg.includes('catch { /*'));
  });
  await check('contract: نقاط أحداث المحادثة موصولة في كل المسارات', () => {
    const conv = read('app/api/conversations/route.ts');
    assert.ok(conv.includes('recordAssignmentConversationEvent'));
    assert.ok(conv.includes('recordStatusConversationEvent'));
    const engine = read('lib/requests/engine.ts');
    assert.ok(engine.includes('recordAssignmentConversationEvent'));
    assert.ok(engine.includes('effectRowsBox'));
    const csat = read('lib/csat/server.ts');
    assert.ok(csat.includes('recordStatusConversationEvent'));
    const autoAssign = read('lib/webhookHandlers/autoAssign.ts');
    assert.ok((autoAssign.match(/recordAssignmentConversationEvent/g) || []).length >= 3);
    const autoOpen = read('lib/autoOpen.ts');
    assert.ok((autoOpen.match(/recordAssignmentConversationEvent/g) || []).length >= 3);
  });
  await check('contract: المقترح Q-025 موثّق في proposals وQUESTIONS', () => {
    const proposal = fs.readFileSync(path.join(REPO, 'coordination/proposals/R-0.md'), 'utf8');
    assert.ok(proposal.includes('hub.message_status_events'));
    assert.ok(proposal.includes('hub.conversation_events'));
    assert.ok(proposal.includes('hub.line_events'));
    assert.ok(proposal.includes('wa_at'));
    const questions = fs.readFileSync(path.join(REPO, 'coordination/QUESTIONS.md'), 'utf8');
    assert.ok(questions.includes('Q-025'));
  });

  // ==================================================================
  // R-1 — الكتالوج والمحرك والتصدير: 8 عائلات، 36 تعريفاً، فجوتان فقط
  // ==================================================================
  const catalog = await import(
    path.join(SRC, 'lib', 'reports', 'catalog.ts')
  );
  const params = await import(path.join(SRC, 'lib', 'reports', 'params.ts'));
  const settings = await import(
    path.join(SRC, 'lib', 'reports', 'settings.ts')
  );
  const exporter = await import(
    path.join(SRC, 'lib', 'reports', 'export.ts')
  );
  const pdfTemplate = { buildReportPdfHtml };

  await check('R-1 catalog: inventory, gaps, scope rules', () => {
    assert.equal(catalog.REPORT_FAMILIES.length, 8, 'eight families');
    assert.equal(catalog.REPORTS.length, 36, '36 report definitions (study tables as written)');
    const gaps = catalog.REPORTS.filter((r: any) => r.gap);
    assert.equal(gaps.length, 2, 'exactly two gap-stated reports');
    assert.deepEqual(
      gaps.map((r: any) => r.key).sort(),
      ['lines_outages', 'meetings_attendance'],
      'gaps are هـ-5 (G-6) and ح-3 (VO-2 events)',
    );
    const keys = new Set(catalog.REPORTS.map((r: any) => r.key));
    assert.equal(keys.size, 36, 'unique keys');
    for (const r of catalog.REPORTS) {
      assert.ok(r.code && r.title && (r.gap || r.formula.length > 20), `${r.key}: code/title/formula present`);
      assert.ok(catalog.REPORT_FAMILIES.some((f: any) => f.key === r.family), `${r.key}: family exists`);
    }
    // min-permission gates
    assert.equal(catalog.getReportDef('audit_permissions').minPermission, 'audit.view');
    assert.ok(catalog.getReportDef('lines_outages').gap.detail.includes('Q-025'), 'gap names its gate');
    // scope resolution: request clamped by caller max
    const all = catalog.maxScopeFor({ viewAll: true, viewTeam: true, viewOwn: true });
    const own = catalog.maxScopeFor({ viewAll: false, viewTeam: false, viewOwn: true });
    assert.equal(all, 'all');
    assert.equal(own, 'own');
    const teamOnly = catalog.getReportDef('team_compare');
    assert.equal(catalog.resolveScope(teamOnly, own), null, 'team report invisible at own scope');
    assert.equal(catalog.resolveScope(teamOnly, all, 'all'), 'all', 'manager report honors all scope');
    assert.equal(catalog.resolveScope(teamOnly, all, 'own'), 'all', 'unsupported requested scope falls back to report default');
    const mine = catalog.getReportDef('my_card');
    assert.equal(catalog.resolveScope(mine, own), 'own', 'my_card resolves own for staff');
    assert.equal(catalog.resolveScope(mine, all, 'own'), 'own', 'my_card honors explicit own');
    assert.equal(catalog.getReportDef('audit_activity').minPermission, 'audit.view');
    // my_reports subset: the study's six
    const mineKeys = catalog.REPORTS.filter((r: any) => r.mine).map((r: any) => r.key);
    assert.deepEqual(
      mineKeys.sort(),
      ['first_response', 'frt_compliance', 'my_card', 'tasks_overdue', 'tasks_productivity', 'tasks_throughput'],
    );
  });

  await check('R-1 params: Damascus presets, bounds, granularity', () => {
    const today = params.resolveRange('today', undefined, undefined, new Date('2026-11-24T10:00:00Z'));
    assert.ok(today.fromLocal.startsWith('2026-11-24'), 'today starts today');
    assert.ok(today.toLocal.startsWith('2026-11-24'), 'today ends today');
    const week = params.resolveRange('week', undefined, undefined, new Date('2026-11-25T10:00:00Z')); // Wednesday
    assert.ok(week.fromLocal.startsWith('2026-11-23'), 'week starts Monday');
    const bad = params.normalizeParams(new URLSearchParams({ preset: 'custom', from: '2026-01-01', to: '2025-01-01' }));
    assert.equal(bad.ok, false, 'from>to rejected');
    const tooLong = params.normalizeParams(new URLSearchParams({ preset: 'custom', from: '2024-01-01', to: '2026-01-01' }));
    assert.equal(tooLong.ok, false, '>366 days rejected');
    const ok = params.normalizeParams(new URLSearchParams({ preset: '7d', granularity: 'hour' }));
    assert.equal(ok.ok, true);
    assert.equal(ok.value.granularity, 'day', 'hour clamped to day for 7d range');
    const hourOk = params.normalizeParams(new URLSearchParams({ preset: 'today', granularity: 'hour' }));
    assert.equal(hourOk.ok, true);
    assert.equal(hourOk.value.granularity, 'hour');
    const badUuid = params.normalizeParams(new URLSearchParams({ line_id: 'not-a-uuid' }));
    assert.equal(badUuid.ok, false, 'invalid line id rejected');
  });

  await check('R-1 settings: default 5 min, clamps, formatters', () => {
    const d = settings.normalizeReportsSettings(null);
    assert.equal(d.first_response_target_sec, 300, 'default 5 minutes (coordinator default)');
    const v = settings.validateReportsSettingsInput({ first_response_target_sec: 99999 });
    assert.equal(v.ok, false, 'out-of-range target rejected, not silently clamped');
    const vMax = settings.validateReportsSettingsInput({ first_response_target_sec: 3600 });
    assert.equal(vMax.ok, true);
    assert.equal(vMax.value.first_response_target_sec, 3600, 'boundary 1h accepted');
    const bad = settings.validateReportsSettingsInput({ first_response_target_sec: 'x' });
    assert.equal(bad.ok, false);
    assert.ok(settings.formatDurationSec(518379).includes('أيام'), 'long durations humanized in days');
    assert.equal(settings.formatDurationSec(null), '—');
  });

  await check('R-1 exports: CSV BOM + XLSX + PDF template branding', () => {
    const fake: any = {
      key: 'traffic', code: 'أ-1', family: 'traffic', familyTitle: 'المحادثات والرسائل',
      title: 'حركة الرسائل', formula: 'صيغة تجريبية للاختبار — طويلة بما يكفي',
      scope: 'all', scopeLabel: 'كل النظام', timezone: 'Asia/Damascus',
      generatedAt: new Date().toISOString(), rangeLabel: 'آخر 30 يوماً',
      kpis: [{ key: 'total', label: 'الإجمالي', value: '123' }],
      columns: [{ key: 'name', label: 'الاسم' }, { key: 'n', label: 'العدد' }],
      rows: [{ name: 'سطر, بفاصلة', n: 5 }], totalRows: 1,
      series: [{ name: 'واردة', points: [{ label: '2026-11-24', value: 3 }] }],
      heatmap: null, note: null,
    };
    const csv = exporter.resultToCsv(fake);
    assert.ok(csv.startsWith('﻿'), 'CSV starts with UTF-8 BOM'); // U+FEFF
    assert.ok(csv.includes('"سطر, بفاصلة"'), 'CSV quoting');
    const xlsx = exporter.resultToXlsx(fake);
    assert.ok(xlsx.length > 1000 && xlsx.subarray(0, 2).toString() === 'PK', 'XLSX is a zip');
    const html = pdfTemplate.buildReportPdfHtml(fake, {
      companyName: 'TripYou', primaryColor: '#0d6e5f',
    });
    assert.ok(html.includes('dir="rtl"'), 'PDF template is RTL');
    assert.ok(html.includes('@font-face'), 'PDF template embeds the Arabic font');
    assert.ok(html.includes('حركة الرسائل'), 'PDF template carries the report title');
    assert.ok(html.includes('TripYou'), 'PDF template carries branding');
    assert.ok(html.includes('كيف يُحسب؟'), 'PDF template carries the formula box');
    const xss = pdfTemplate.buildReportPdfHtml({ ...fake, title: '<script>x</script>' }, { companyName: 'T' });
    assert.ok(!xss.includes('<script>x</script>'), 'template escapes HTML');
    const badColor = pdfTemplate.buildReportPdfHtml(fake, { companyName: 'T', primaryColor: 'red;evil' });
    assert.ok(badColor.includes('#0d6e5f'), 'invalid brand color falls back to default');
  });

  await check('R-1 surfaces: routes, pages, flips, Dockerfile chromium', () => {
    const routes = [
      'app/api/reports/catalog/route.ts',
      'app/api/reports/[key]/route.ts',
      'app/api/reports/[key]/export/route.ts',
      'app/api/reports/settings/route.ts',
      'app/module/reports/page.tsx',
      'app/module/my_reports/page.tsx',
      'components/reports/ReportsExplorer.tsx',
      'lib/reports/engine.ts',
      'lib/reports/pdf.ts',
    ];
    for (const r of routes) {
      assert.ok(fs.existsSync(path.join(SRC, r)), `exists: ${r}`);
    }
    const mock = read('lib/mock-data.ts');
    assert.ok(!mock.includes("'my_reports', area: 'user', title_ar: 'تقاريري', status: 'coming_soon'"), 'my_reports flipped live');
    assert.ok(!mock.includes("'reports', area: 'admin', title_ar: 'التقارير', status: 'coming_soon'"), 'reports flipped live');
    const contracts = fs.readFileSync(
      path.join(process.cwd(), 'packages/contracts/modules.json'), 'utf8',
    );
    assert.ok(!contracts.includes('"key":"reports","area":"admin","title_ar":"التقارير","status":"coming_soon"'), 'contracts mirror flipped');
    const dockerfile = fs.readFileSync(path.join(process.cwd(), 'Dockerfile'), 'utf8');
    assert.ok(dockerfile.includes('chromium') && dockerfile.includes('CHROMIUM_PATH'), 'Dockerfile installs chromium for PDF');
    const questions = fs.readFileSync(
      path.join(process.cwd(), 'coordination/QUESTIONS.md'), 'utf8',
    );
    assert.ok(questions.includes('Q-028'), 'Q-028 contracts mirror line present');
    const explorer = read('components/reports/ReportsExplorer.tsx');
    assert.ok(!/window\.(confirm|alert|prompt)/.test(explorer), 'no native dialogs in explorer');
    const page = read('app/module/reports/page.tsx');
    assert.ok(page.includes('ReportsExplorer'), 'reports page renders the explorer');
  });

  console.log(`\nREPORTS R-0+R-1: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

main();
