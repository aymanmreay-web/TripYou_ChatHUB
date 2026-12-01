/**
 * اختبارات FIX-INBOX-2 — تجزئة دمج القاعدة وإظهار فشله وربط db_id.
 *
 * الخلفية (تشخيص 2026-11-24، البند ٤): mergeDbTagsAndStatus كانت ترسل
 * كل معرّفات القائمة في طلب GET واحد؛ عند 926 محادثة يتجاوز سطر الطلب
 * حدّ ترويسات Node (16KB) فيفشل الطلب كلياً وتنسحب الدالة بصمت
 * (`if (!res.ok) return`) — فلا تصل حالة/إسناد/وصول أي محادثة إلى
 * الواجهة (عدّاد «غير مسندة» = عدّاد «الكل»).
 *
 * تُثبّت هذه الاختبارات العقد الجديد في lib/inbox/mergeBatch:
 * 1) التجزئة: لا طلب يحمل أكثر من MERGE_CHUNK_SIZE معرّفاً أبداً.
 * 2) الفشل الجزئي: دفعة فاشلة لا تُسقط نتائج الدفعات الناجحة، وتُحصى.
 * 3) الفشل الكلي يُحصى كاملاً (المستهلك يُعلنه للمستخدم — لا صمت).
 * 4) pickDbId: صف القاعدة الصحيح هو صف خطّ العنصر نفسه، لا أي صف.
 * التشغيل من جذر المستودع: node tests/inbox/run.mjs
 */
import {
  fetchConversationsBatch,
  pickDbId,
  pickDbRow,
  unionDbTagNames,
  realtimeUpdateAppliesTo,
  MERGE_CHUNK_SIZE,
  type DbConversationBatchItem,
} from '../../apps/hub-web/src/lib/inbox/mergeBatch';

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

type StubResponse = { ok: boolean; json: () => Promise<any> };

/** fetch وهمي يسجّل عناوين الطلبات ويردّ بعناصر لكل معرّف مطلوب */
function recordingFetch(failChunks?: (chunkIndex: number) => boolean, throwChunks?: (chunkIndex: number) => boolean) {
  const urls: string[] = [];
  let call = 0;
  const fn = async (url: string): Promise<StubResponse> => {
    const idx = call++;
    urls.push(url);
    if (throwChunks?.(idx)) throw new Error('network down');
    if (failChunks?.(idx)) return { ok: false, json: async () => ({}) };
    const jids = decodeURIComponent(url.split('jids=')[1].split('&')[0]).split(',');
    return {
      ok: true,
      json: async () => ({
        items: jids.map((j) => ({ chat_jid: j, status: 'open' })),
      }),
    };
  };
  return { fn: fn as any, urls };
}

function chunkSizes(urls: string[]): number[] {
  return urls.map((u) => decodeURIComponent(u.split('jids=')[1].split('&')[0]).split(',').length);
}

async function main() {
  // ── 1) حجم القائمة الحقيقي: 926 معرّفاً ──
  const jids926 = Array.from({ length: 926 }, (_, i) => `120363000000${String(i).padStart(4, '0')}@g.us`);
  {
    const { fn, urls } = recordingFetch();
    const res = await fetchConversationsBatch(jids926, ['Master', 'Sells_2'], fn);
    eq(res.totalChunks, Math.ceil(926 / MERGE_CHUNK_SIZE), 'chunking: 926 jids → ceil(926/100) chunks');
    ok(chunkSizes(urls).every((n) => n <= MERGE_CHUNK_SIZE), 'chunking: no request exceeds the chunk size');
    eq(res.failedChunks, 0, 'chunking: no failures when all chunks succeed');
    eq(res.items.length, 926, 'chunking: all 926 items merged from chunks');
    // سطر الطلب الأطول يبقى بعيداً جداً عن حدّ ترويسات Node (16KB)
    const longest = Math.max(...urls.map((u) => u.length));
    ok(longest < 8000, `chunking: longest request line ${longest} chars << 16KB header limit`);
  }

  // ── 2) فشل دفعة واحدة لا يُسقط الباقي ──
  {
    const { fn } = recordingFetch((idx) => idx === 1);
    const res = await fetchConversationsBatch(jids926, ['Master'], fn);
    eq(res.failedChunks, 1, 'partial failure: exactly one failed chunk counted');
    eq(res.items.length, 926 - MERGE_CHUNK_SIZE, 'partial failure: surviving chunks still merged');
  }

  // ── 3) استثناء شبكة في دفعة = فشل محسوب لا انهيار ──
  {
    const { fn } = recordingFetch(undefined, (idx) => idx === 0);
    const res = await fetchConversationsBatch(jids926.slice(0, 150), ['Master'], fn);
    eq(res.failedChunks, 1, 'network throw: counted as a failed chunk');
    eq(res.items.length, 50, 'network throw: the other chunk still merged');
  }

  // ── 4) الفشل الكلي: كل الدفعات محسوبة، صفر عناصر — المستهلك يُعلن ──
  {
    const { fn } = recordingFetch(() => true);
    const res = await fetchConversationsBatch(jids926.slice(0, 250), ['Master'], fn);
    eq(res.totalChunks, 3, 'total failure: chunk count');
    eq(res.failedChunks, 3, 'total failure: all chunks counted failed (never silent)');
    eq(res.items.length, 0, 'total failure: no items');
  }

  // ── 5) قائمة صغيرة (حجم تجهيزات الاختبار القديم) = طلب واحد ──
  {
    const { fn, urls } = recordingFetch();
    const res = await fetchConversationsBatch(jids926.slice(0, 12), ['Master'], fn);
    eq(urls.length, 1, 'small list: single request');
    eq(res.items.length, 12, 'small list: all items');
  }

  // ── 6) إزالة التكرار قبل التجزئة ──
  {
    const { fn, urls } = recordingFetch();
    const res = await fetchConversationsBatch(['a@g.us', 'a@g.us', 'b@g.us'], ['Master'], fn);
    eq(urls.length, 1, 'dedup: one request');
    eq(res.items.length, 2, 'dedup: unique jids only');
  }

  // ── 7) pickDbId: صف الخطّ نفسه أولاً ──
  const rows: DbConversationBatchItem[] = [
    { chat_jid: 'g@g.us', instance_name: 'Master', db_id: 'uuid-master' },
    { chat_jid: 'g@g.us', instance_name: 'Sells_2', db_id: 'uuid-sells2' },
    { chat_jid: 'x@s.whatsapp.net', instance_name: 'Master', db_id: 'uuid-x' },
  ];
  eq(pickDbId(rows, 'g@g.us', 'Sells_2'), 'uuid-sells2', 'pickDbId: exact line row wins');
  eq(pickDbId(rows, 'g@g.us', 'Master'), 'uuid-master', 'pickDbId: master row');
  eq(pickDbId(rows, 'g@g.us', 'UnknownLine'), 'uuid-master', 'pickDbId: falls back to first row for the jid');
  eq(pickDbId(rows, 'g@g.us'), 'uuid-master', 'pickDbId: no line → first row');
  eq(pickDbId(rows, 'absent@g.us', 'Master'), undefined, 'pickDbId: unknown jid → undefined');
  eq(pickDbId([{ chat_jid: 'g@g.us', instance_name: 'Master' }], 'g@g.us', 'Master'), undefined, 'pickDbId: row without db_id → undefined');

  // ── 8) P5 pickDbRow: اختيار حتمي — خطّ العنصر، ثم المُسند، ثم الأحدث ──
  const multi: DbConversationBatchItem[] = [
    { chat_jid: 'm@g.us', instance_name: 'Master', db_id: 'r-master', updated_at: '2026-12-01T01:00:00Z' },
    { chat_jid: 'm@g.us', instance_name: 'Sells_2', db_id: 'r-sells', assigned_staff_id: 'staff-9', assigned_staff_name: 'دينيس', updated_at: '2026-11-30T01:00:00Z' },
  ];
  eq(pickDbRow(multi, 'm@g.us', 'Master')?.db_id, 'r-master', 'pickDbRow: own-line row wins over assigned/newer logic');
  eq(pickDbRow(multi, 'm@g.us', 'Sells_2')?.db_id, 'r-sells', 'pickDbRow: sells row for sells item');
  eq(pickDbRow(multi, 'm@g.us', 'OtherLine')?.db_id, 'r-sells', 'pickDbRow: unknown line → assigned row wins (يظهر مسنداً)');
  eq(pickDbRow(multi, 'm@g.us')?.assigned_staff_id, 'staff-9', 'pickDbRow: no line → assigned row (لا «غير مسندة» كاذبة)');
  const unassigned: DbConversationBatchItem[] = [
    { chat_jid: 'u@g.us', instance_name: 'Master', db_id: 'r-old', updated_at: '2026-11-01T00:00:00Z' },
    { chat_jid: 'u@g.us', instance_name: 'Sells_2', db_id: 'r-new', updated_at: '2026-12-01T00:00:00Z' },
  ];
  eq(pickDbRow(unassigned, 'u@g.us')?.db_id, 'r-new', 'pickDbRow: all unassigned → newest updated_at wins');
  eq(pickDbRow([...unassigned].reverse(), 'u@g.us')?.db_id, 'r-new', 'pickDbRow: deterministic regardless of arrival order');
  eq(pickDbRow(multi, 'absent@g.us', 'Master'), undefined, 'pickDbRow: unknown jid → undefined');

  // ── 9) P5 unionDbTagNames: وسوم كل الصفوف ──
  const tagged: DbConversationBatchItem[] = [
    { chat_jid: 't@g.us', instance_name: 'Master', tags: [{ id: '1', name: 'طيران', color: '' }] },
    { chat_jid: 't@g.us', instance_name: 'Sells_2', tags: [{ id: '2', name: 'عاجل', color: '' }, { id: '1', name: 'طيران', color: '' }] },
    { chat_jid: 'z@g.us', instance_name: 'Master', tags: [{ id: '3', name: 'أخرى', color: '' }] },
  ];
  eq(unionDbTagNames(tagged, 't@g.us').sort(), ['طيران', 'عاجل'], 'unionDbTagNames: tags from all rows of the jid, deduped');
  eq(unionDbTagNames(tagged, 'absent@g.us'), [], 'unionDbTagNames: unknown jid → empty');

  // ── 10) P5 realtimeUpdateAppliesTo: مطابقة صفّية متى توفّر معرّف الصف ──
  const known = new Set(['row-a', 'row-b']);
  ok(realtimeUpdateAppliesTo({ id: 'row-b', chat_jid: 'm@g.us' }, known, { chat_jid: 'm@g.us', db_id: 'row-b' }), 'realtime: own row applies');
  eq(realtimeUpdateAppliesTo({ id: 'row-b', chat_jid: 'm@g.us' }, known, { chat_jid: 'm@g.us', db_id: 'row-a' }), false, 'realtime: other line row does NOT apply');
  ok(realtimeUpdateAppliesTo({ chat_jid: 'm@g.us' }, known, { chat_jid: 'm@g.us', db_id: 'row-a' }), 'realtime: no row id in payload → jid match (legacy)');
  ok(realtimeUpdateAppliesTo({ id: 'row-b', chat_jid: 'm@g.us' }, new Set(), { chat_jid: 'm@g.us' }), 'realtime: list knows no row ids yet → jid match');
  eq(realtimeUpdateAppliesTo({ id: 'row-b', chat_jid: 'm@g.us' }, known, { chat_jid: 'other@g.us', db_id: 'row-b' }), false, 'realtime: different jid never applies');

  console.log(`tests/inbox (fixinbox2): ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

void main();
