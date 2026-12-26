/**
 * اختبارات P17 — إصلاح السبب الجذري لفشل فتح المحادثة المُسندة.
 *
 * الخلفية (تشخيص مُثبت على قاعدة البيانات الحية 2026-12-01):
 * فرع الدفعات (?jids=…) في GET /api/conversations كان يقارن في جملة
 * EXISTS الخاصة بسلة المحذوفات بين hub.trash_registry.entity_id
 * (نوعه TEXT) و hub.conversations.id (نوعه UUID) بلا تحويل —
 * PostgreSQL يرفض المقارنة بالخطأ 42883 في كل استدعاء، فيردّ المسار
 * بـ 500، ويفشل دمج الصندوق (fetchConversationsBatch) كلياً: لا حالة
 * ولا إسناد ولا صلاحية وصول ولا وسوم تصل إلى الواجهة على أي سطح.
 * وبالتوازي: اشتراك Realtime في طبقتَي بيانات الصندوق كان يستمع على
 * schema 'public' بينما جدول conversations يعيش في schema 'hub' —
 * فلا حدث لحظي واحد يصل أصلاً.
 *
 * تُثبّت هذه الاختبارات عقدين مصدريين:
 * 1) جملة trash_registry في استعلام الدفعات تقارن بـ c.id::text،
 *    ولا توجد في الملف كله أي مقارنة entity_id = c.id بلا تحويل.
 * 2) كل اشتراك postgres_changes على جدول conversations في
 *    useInboxData و useMobileInboxData يستخدم schema 'hub'.
 * التشغيل من جذر المستودع: node tests/merge-sql/run.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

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

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'hub-web', 'src');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

/* ─── 1) عقد SQL الدفعات: تحويل c.id إلى text في جملة السلة ─── */
{
  const route = read('app/api/conversations/route.ts');

  ok(route.includes("searchParams.get('jids')"), 'المسار: فرع الدفعات (?jids=) موجود');
  ok(route.includes('from hub.trash_registry tr'), 'المسار: جملة trash_registry موجودة في استعلام الدفعات');

  // الجملة نفسها تحمل التحويل الصريح
  const trIdx = route.indexOf('hub.trash_registry');
  const trClause = route.slice(trIdx, trIdx + 220);
  ok(
    /entity_id\s*=\s*c\.id::text/.test(trClause),
    'المسار: جملة السلة تقارن entity_id = c.id::text'
  );
  ok(/entity_id\s*=\s*c\.id::text/.test(route), 'المسار: المقارنة المحوّلة موجودة في الملف');

  // ولا مقارنة بلا تحويل في أي موضع من الملف (text = uuid ← 42883)
  ok(
    !/entity_id\s*=\s*c\.id(?!::)/.test(route),
    'المسار: لا توجد مقارنة entity_id = c.id بلا تحويل (::text) في الملف كله'
  );
}

/* ─── 2) عقد Realtime: conversations تُسمَع من schema 'hub' ─── */
for (const rel of ['components/desktop/inbox/useInboxData.ts', 'components/mobile/useMobileInboxData.ts']) {
  const src = read(rel);
  const subs = [...src.matchAll(/schema:\s*'(\w+)',\s*table:\s*'conversations'/g)];
  ok(subs.length >= 1, `${rel}: اشتراك postgres_changes على conversations موجود`);
  ok(
    subs.every((m) => m[1] === 'hub'),
    `${rel}: كل اشتراكات conversations تستخدم schema 'hub'`
  );
  ok(
    !src.includes("schema: 'public', table: 'conversations'"),
    `${rel}: لا اشتراك conversations على schema 'public'`
  );
}

console.log(`\nMERGE-SQL (P17): ${passed} passed, ${failed} failed`);
if (failed > 0) process.exitCode = 1;
