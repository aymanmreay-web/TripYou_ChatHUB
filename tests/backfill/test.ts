/**
 * اختبارات P15 — التعبئة الخلفية للوارد المفقود (Q-031، قرار المالك
 * 2026-12-01): بوابة المدير الأعلى، حدود النافذة، تكييف سجلات
 * findMessages، مساواة التطبيع مع مسار الويب هوك الحي، إزالة الازدواج
 * (قاعدة/تشغيل/صفحة)، الوضع التجريبي، والعدّ اليومي — كلها بتبعيات
 * مزيفة (لا شبكة ولا قاعدة). التشغيل من جذر المستودع:
 *   node tests/backfill/run.mjs
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  BACKFILL_AUDIT_ACTION,
  BACKFILL_INSTANCE,
  BACKFILL_WINDOW_END,
  BACKFILL_WINDOW_START,
  MSG_BACKFILL_SUPER_ONLY,
  adaptFindMessageRecord,
  backfillGate,
  dedupeKey,
  extractMessagesPage,
  inBackfillWindow,
  planPageCandidates,
  runBackfill,
  utcDayKey,
  type BackfillDeps,
  type PlannedCandidate,
} from '../../apps/hub-web/src/lib/inbox/backfill';
import { normalizeEvolutionMessage } from '../../apps/hub-web/src/lib/webhookHandlers/storeMessage';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'hub-web', 'src');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

let passed = 0;
let failed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => { passed++; console.log(`  ✓ ${name}`); })
    .catch((e) => { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; });
}

/* ─── أدوات بناء السجلات ─── */
const T = (d: number, h = 0, m = 0, s = 0) => Math.floor(Date.UTC(2026, 10, d, h, m, s) / 1000);
const JID = '966500000000@s.whatsapp.net';
const JID2 = '966500000001@s.whatsapp.net';
const GJID = '120363000000000000@g.us';
const START = BACKFILL_WINDOW_START;
const END = BACKFILL_WINDOW_END;

/** سجل findMessages بالشكل المتداخل (كما تستهلكه مسارات المشروع القائمة) */
function rec(over: Record<string, any> = {}, keyOver: Record<string, any> = {}): any {
  return {
    key: { remoteJid: JID, fromMe: false, id: 'WAID1', ...keyOver },
    pushName: 'عميل تجريبي',
    message: { conversation: 'مرحباً' },
    messageType: 'conversation',
    messageTimestamp: T(20, 12),
    ...over,
  };
}

/** تبعيات مزيفة: صفحات ثابتة + مفاتيح قاعدة معطاة + إدخال يسجّل ما وصله */
function makeDeps(
  pagesMap: Record<number, any[]>,
  existing: Set<string>,
  reportedPages = 999
): { deps: BackfillDeps; calls: { fetchedPages: number[]; insertCalls: PlannedCandidate[][] } } {
  const calls = { fetchedPages: [] as number[], insertCalls: [] as PlannedCandidate[][] };
  const deps: BackfillDeps = {
    fetchPage: async (page) => {
      calls.fetchedPages.push(page);
      return extractMessagesPage({
        messages: { records: pagesMap[page] ?? [], total: null, pages: reportedPages, currentPage: page },
      });
    },
    fetchExistingKeys: async (pairs) =>
      new Set(
        pairs
          .map((p) => dedupeKey(p.chatJid, p.waMessageId))
          .filter((k) => existing.has(k))
      ),
    insertBatch: async (rows) => {
      calls.insertCalls.push(rows);
      return { insertedKeys: new Set(rows.map((r) => r.key)) };
    },
  };
  return { deps, calls };
}

async function main() {
  /* ═══ 1) الثوابت تطابق حدود التعداد القرائي ═══ */
  await check('النافذة: البداية = آخر وارد قبل الفجوة (2026-11-17T19:55:07Z)', () => {
    assert.equal(BACKFILL_WINDOW_START, T(17, 19, 55, 7));
  });
  await check('النافذة: النهاية = أول وارد بعد الفجوة (2026-11-25T07:20:32Z)', () => {
    assert.equal(BACKFILL_WINDOW_END, T(25, 7, 20, 32));
  });
  await check('الخط المستهدف هو Sells_2 وحده', () => {
    assert.equal(BACKFILL_INSTANCE, 'Sells_2');
  });

  /* ═══ 2) البوابة النقية + عقد المسار ═══ */
  await check('البوابة: المدير الأعلى مسموح، غيره ممنوع', () => {
    assert.equal(backfillGate(true), 'allowed');
    assert.equal(backfillGate(false), 'forbidden');
  });
  await check('عقد المسار: requireStaff ثم البوابة و403 قبل أي تشغيل', () => {
    const route = read('app/api/admin/backfill-inbound/route.ts');
    assert.ok(route.includes('requireStaff'), 'يستعمل requireStaff');
    assert.ok(route.includes('backfillGate(auth.isSuper)'), 'يستعمل البوابة النقية');
    assert.ok(route.includes('MSG_BACKFILL_SUPER_ONLY'), 'رسالة الرفض من المكتبة');
    assert.ok(route.includes('status: 403'), 'الرفض 403');
    assert.ok(
      route.indexOf('backfillGate(auth.isSuper)') < route.indexOf('runBackfillLive(opts)'),
      'البوابة تسبق أي عمل فعلي'
    );
    assert.ok(route.includes('writeAudit'), 'التشغيل مُدقَّق');
    assert.ok(route.includes('BACKFILL_AUDIT_ACTION'), 'حدث التدقيق المميز');
  });
  await check('عقد المكتبة: التطبيع مشترك مع الويب هوك، والتخزين منفصل بوعي', () => {
    const lib = read('lib/inbox/backfill.ts');
    assert.ok(
      lib.includes("from '../webhookHandlers/storeMessage'") && lib.includes('normalizeEvolutionMessage'),
      'يستورد مطبِّع الويب هوك نفسه — لا تحويل موازٍ'
    );
    assert.ok(
      !/storeMessageRecord\(/.test(lib.replace(/\/\*[\s\S]*?\*\//g, '')),
      'لا يستدعي storeMessageRecord (آثارها الحية تُفسد التاريخ)'
    );
    assert.ok(
      lib.includes('on conflict (chat_jid, wa_message_id) do nothing'),
      'الإدخال بدلالة ON CONFLICT DO NOTHING نفسها'
    );
    assert.equal(MSG_BACKFILL_SUPER_ONLY.includes('للمدير الأعلى فقط'), true);
    assert.equal(BACKFILL_AUDIT_ACTION, 'messages.backfill_inbound');
  });

  /* ═══ 3) حدود النافذة ═══ */
  await check('النافذة: الحدّان مشمولان وما خارجهما مستبعد', () => {
    assert.equal(inBackfillWindow(START - 1), false);
    assert.equal(inBackfillWindow(START), true);
    assert.equal(inBackfillWindow(T(21)), true);
    assert.equal(inBackfillWindow(END), true);
    assert.equal(inBackfillWindow(END + 1), false);
    assert.equal(inBackfillWindow(NaN), false);
  });
  await check('التخطيط: سجلات عند الحدود تُقبل/تُرفض بدقة', () => {
    const plan = planPageCandidates(
      [
        rec({ messageTimestamp: START - 1 }, { id: 'B1' }),
        rec({ messageTimestamp: START }, { id: 'B2' }),
        rec({ messageTimestamp: END }, { id: 'B3' }),
        rec({ messageTimestamp: END + 1 }, { id: 'B4' }),
      ],
      { instance: BACKFILL_INSTANCE, start: START, end: END }
    );
    assert.deepEqual(plan.candidates.map((c) => c.msg.waMessageId), ['B2', 'B3']);
    assert.equal(plan.outOfWindow, 2);
  });

  /* ═══ 4) التكييف واستخراج الصفحات ═══ */
  await check('التكييف: الشكل المتداخل يمرّ بمفاتيحه وطابعه', () => {
    const ev = adaptFindMessageRecord(
      rec({}, { participant: '966511111111@s.whatsapp.net' })
    );
    assert.equal(ev.key.remoteJid, JID);
    assert.equal(ev.key.id, 'WAID1');
    assert.equal(ev.key.fromMe, false);
    assert.equal(ev.key.participant, '966511111111@s.whatsapp.net');
    assert.equal(ev.messageTimestamp, T(20, 12));
  });
  await check('التكييف: الشكل المسطّح (Prisma) يُعاد تشكيله بنفس النتيجة', () => {
    const ev = adaptFindMessageRecord({
      keyId: 'FLAT1',
      remoteJid: JID2,
      fromMe: false,
      participant: null,
      pushName: 'مسطّح',
      message: { conversation: 'أهلاً' },
      messageType: 'conversation',
      messageTimestamp: T(19, 8),
    });
    assert.equal(ev.key.id, 'FLAT1');
    assert.equal(ev.key.remoteJid, JID2);
    assert.equal(ev.messageTimestamp, T(19, 8));
  });
  await check('التكييف: سجل بلا معرّف أو بلا محادثة يُرفض', () => {
    assert.equal(adaptFindMessageRecord({ key: { remoteJid: JID } }), null);
    assert.equal(adaptFindMessageRecord({ keyId: 'X' }), null);
    assert.equal(adaptFindMessageRecord(null), null);
    assert.equal(adaptFindMessageRecord('نص'), null);
  });
  await check('استخراج الصفحة: مصفوفة / messages.records / records / فاسد', () => {
    assert.equal(extractMessagesPage([1, 2]).records.length, 2);
    const p = extractMessagesPage({ messages: { records: [1], total: 9, pages: 3, currentPage: 2 } });
    assert.deepEqual([p.records.length, p.total, p.pages, p.currentPage], [1, 9, 3, 2]);
    assert.equal(extractMessagesPage({ records: [1, 2, 3] }).records.length, 3);
    assert.equal(extractMessagesPage({ غريب: true }).records.length, 0);
  });

  /* ═══ 5) مساواة التطبيع مع مسار الويب هوك ═══ */
  await check('المساواة: صورة مجموعة بتعليق — المرشّح يطابق تطبيع الويب هوك حرفياً', () => {
    const webhookEvent = {
      key: { remoteJid: GJID, fromMe: false, id: 'G1', participant: '966511111111@s.whatsapp.net' },
      pushName: 'عضو مجموعة',
      message: { imageMessage: { caption: 'صورة التذكرة', mimetype: 'image/jpeg' } },
      messageType: 'imageMessage',
      messageTimestamp: T(21, 9),
    };
    const plan = planPageCandidates([webhookEvent], {
      instance: BACKFILL_INSTANCE, start: START, end: END,
    });
    assert.equal(plan.candidates.length, 1);
    const expected = normalizeEvolutionMessage(BACKFILL_INSTANCE, webhookEvent);
    assert.deepEqual(plan.candidates[0].msg, expected);
    assert.equal(plan.candidates[0].msg.body, 'صورة التذكرة');
    assert.equal(plan.candidates[0].msg.mediaType, 'image');
    assert.equal(plan.candidates[0].msg.senderJid, '966511111111@s.whatsapp.net');
  });
  await check('المساواة: نص ممتد فردي مع حقول Evolution إضافية في السجل', () => {
    const findRec = {
      id: 'evo-internal-uuid',
      instanceId: 'inst-uuid',
      source: 'web',
      key: { remoteJid: JID, fromMe: false, id: 'T9' },
      pushName: 'سارة',
      message: { extendedTextMessage: { text: 'أريد تعديل الحجز' } },
      messageType: 'extendedTextMessage',
      messageTimestamp: T(22, 15),
    };
    const plan = planPageCandidates([findRec], {
      instance: BACKFILL_INSTANCE, start: START, end: END,
    });
    assert.equal(plan.candidates.length, 1);
    const c = plan.candidates[0].msg;
    const expected = normalizeEvolutionMessage(BACKFILL_INSTANCE, {
      key: findRec.key,
      pushName: findRec.pushName,
      message: findRec.message,
      messageType: findRec.messageType,
      messageTimestamp: findRec.messageTimestamp,
    });
    assert.equal(c.chatJid, expected!.chatJid);
    assert.equal(c.waMessageId, expected!.waMessageId);
    assert.equal(c.body, 'أريد تعديل الحجز');
    assert.equal(c.mediaType, 'text');
    assert.equal(c.senderName, 'سارة');
    assert.equal((c.raw as any).messageTimestamp, T(22, 15));
  });

  /* ═══ 6) مرشّحات التخطيط ═══ */
  await check('التخطيط: الصادرة والبروتوكول والحالات تُتخطّى وتُحصى', () => {
    const plan = planPageCandidates(
      [
        rec({}, { id: 'OUT1', fromMe: true }),
        rec(
          { message: { protocolMessage: { type: 0, key: { id: 'X' } } }, messageType: 'protocolMessage' },
          { id: 'REV1' }
        ),
        rec({ key: { remoteJid: 'status@broadcast', fromMe: false, id: 'ST1' }, messageTimestamp: T(20) }),
        rec({ messageTimestamp: undefined }, { id: 'NOTS' }),
      ],
      { instance: BACKFILL_INSTANCE, start: START, end: END }
    );
    assert.equal(plan.candidates.length, 0);
    assert.equal(plan.outboundSkipped, 1);
    assert.equal(plan.protocolRevokesSkipped, 1);
    assert.equal(plan.unparseable, 1);
    assert.equal(plan.outOfWindow, 1);
  });

  /* ═══ 7) التشغيل: إزالة الازدواج ═══ */
  await check('التشغيل: ازدواج القاعدة والصفحة يُحذف، والجديد يُدخَل', async () => {
    const existing = new Set([dedupeKey(JID, 'C-OLD')]);
    const { deps, calls } = makeDeps(
      {
        1: [
          rec({}, { id: 'A-NEW' }),
          rec({}, { id: 'B-NEW' }),
          rec({}, { id: 'A-NEW' }),
          rec({}, { id: 'C-OLD' }),
        ],
      },
      existing,
      1
    );
    const s = await runBackfill(deps, {});
    assert.equal(s.fetched, 4);
    assert.equal(s.in_window, 4);
    assert.equal(s.inserted, 2);
    assert.equal(s.skipped_duplicates, 2);
    assert.equal(calls.insertCalls.length, 1);
    assert.deepEqual(
      calls.insertCalls[0].map((r) => r.msg.waMessageId).sort(),
      ['A-NEW', 'B-NEW']
    );
  });
  await check('التشغيل: إعادة التشغيل بعد اكتمال الإدخال لا تُدخل شيئاً', async () => {
    const all = new Set([dedupeKey(JID, 'A-NEW'), dedupeKey(JID, 'B-NEW')]);
    const { deps, calls } = makeDeps(
      { 1: [rec({}, { id: 'A-NEW' }), rec({}, { id: 'B-NEW' })] },
      all,
      1
    );
    const s = await runBackfill(deps, {});
    assert.equal(s.inserted, 0);
    assert.equal(s.skipped_duplicates, 2);
    assert.equal(calls.insertCalls.length, 0);
  });
  await check('التشغيل: امتصاص ON CONFLICT عند الإدخال يُحصى ازدواجاً لا خطأ', async () => {
    const { deps } = makeDeps({ 1: [rec({}, { id: 'R1' }), rec({}, { id: 'R2' })] }, new Set(), 1);
    deps.insertBatch = async (rows) => ({
      insertedKeys: new Set([rows[0].key]), // الثاني امتصّه تعارض متزامن
    });
    const s = await runBackfill(deps, {});
    assert.equal(s.inserted, 1);
    assert.equal(s.skipped_duplicates, 1);
  });

  /* ═══ 8) الوضع التجريبي والعدّ اليومي ═══ */
  await check('التجريبي: لا كتابة إطلاقاً، والعدّ اليومي لما كان سيُدخَل', async () => {
    const { deps } = makeDeps(
      {
        1: [
          rec({ messageTimestamp: T(18, 10) }, { id: 'D1' }),
          rec({ messageTimestamp: T(18, 22) }, { id: 'D2' }),
          rec({ messageTimestamp: T(20, 1) }, { id: 'D3' }),
        ],
      },
      new Set(),
      1
    );
    deps.insertBatch = async () => {
      throw new Error('يجب ألا يُستدعى الإدخال في الوضع التجريبي');
    };
    const s = await runBackfill(deps, { dryRun: true });
    assert.equal(s.dry_run, true);
    assert.equal(s.inserted, 0);
    assert.equal(s.would_insert, 3);
    assert.deepEqual(s.per_day, { '2026-11-18': 2, '2026-11-20': 1 });
  });
  await check('اليوم UTC: مفتاح اليوم من الطابع', () => {
    assert.equal(utcDayKey(START), '2026-11-17');
    assert.equal(utcDayKey(END), '2026-11-25');
    assert.equal(utcDayKey(T(20, 23, 59, 59)), '2026-11-20');
  });

  /* ═══ 9) التصفح: توقف مبكر واشتباه التكرار ═══ */
  await check('التصفح: يتوقف بعد أول صفحة أقدم من النافذة (ترتيب تنازلي)', async () => {
    const { deps, calls } = makeDeps(
      {
        1: [rec({ messageTimestamp: T(27, 10) }, { id: 'NEW1' })],
        2: [rec({ messageTimestamp: T(21, 10) }, { id: 'IN1' })],
        3: [rec({ messageTimestamp: T(15, 10) }, { id: 'OLD1' })],
        4: [rec({ messageTimestamp: T(21, 11) }, { id: 'NEVER' })],
      },
      new Set()
    );
    const s = await runBackfill(deps, {});
    assert.deepEqual(calls.fetchedPages, [1, 2, 3]);
    assert.equal(s.inserted, 1);
    assert.equal(s.truncated, false);
  });
  await check('التصفح: خادم يكرر الصفحة الأولى يُعلَّم مشتبهاً ومقتطعاً', async () => {
    const page = [rec({}, { id: 'SAME1' })];
    const { deps } = makeDeps({ 1: page, 2: page, 3: page }, new Set());
    const s = await runBackfill(deps, {});
    assert.equal(s.pagination_suspect, true);
    assert.equal(s.truncated, true);
    assert.equal(s.inserted, 1);
  });
  await check('التصفح: نهاية الصفحات المعلنة توقف الجلب', async () => {
    const { deps, calls } = makeDeps(
      { 1: [rec({}, { id: 'P1' })], 2: [rec({}, { id: 'P2' })] },
      new Set(),
      1 // الخادم يعلن صفحة واحدة فقط
    );
    await runBackfill(deps, {});
    assert.deepEqual(calls.fetchedPages, [1]);
  });

  console.log(`\nbackfill: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
}

main();
