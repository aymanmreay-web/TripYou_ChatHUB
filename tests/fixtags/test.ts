/**
 * اختبارات FIX-TAGS: حالات المحادثات (انحراف المخطط)، تجميع الوسوم
 * المصنّفة، وتطبيع تسميات واتساب وبناء ارتباطاتها.
 * التشغيل من جذر المستودع: node tests/fixtags/run.mjs
 */
import assert from 'node:assert/strict';
import { fetchStatuses, saveStatus, type StatusRow } from '../../apps/hub-web/src/lib/hubDb';
import {
  groupTagsByCategory,
  filterTagGroups,
  filterTagsByScope,
  type CategorizedTag,
  type TagCategoryDef,
} from '../../apps/hub-web/src/lib/tags/grouping';
import {
  normalizeWaLabel,
  normalizeWaLabels,
  extractChatLabelIds,
  buildLabelAssociations,
  WA_LABEL_COLORS,
} from '../../apps/hub-web/src/lib/tags/whatsapp';
import { __mockControl, type RecordedCall } from './mock-supabase';
import {
  setDynamicStatuses,
  getDynamicStatuses,
  statusLabel,
  statusBadge,
  statusBadgeStyle,
  badgeStyleFromHex,
} from '../../apps/hub-web/src/lib/inbox/uiMaps';

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (e: any) {
    console.error(`  ✗ ${name}: ${e?.message || e}`);
    process.exitCode = 1;
  }
}

const REAL_STATUS_COLUMNS = [
  'title_ar', 'description', 'color', 'sla_minutes', 'sort_order', 'code', 'is_system',
];

function sampleStatus(partial: Partial<StatusRow> = {}): StatusRow {
  return {
    key: 'promotion',
    title_ar: 'ترويج',
    title_en: 'PROMOTION',
    description_ar: '',
    hex_color: '#f59e0b',
    sla_max_minutes: 0,
    ordinal: 7,
    is_custom: true,
    ...partial,
  };
}

/** صفوف بشكل المخطط الحي الحالي (بلا ordinal/key/is_custom) */
const LIVE_ROWS = [
  { code: 'OPEN', title_ar: 'مفتوحة', description: '', color: '#22c55e', sla_minutes: null, sort_order: 1, is_system: true },
  { code: 'PROMOTION', title_ar: 'ترويج', description: 'عروض', color: '#f59e0b', sla_minutes: 30, sort_order: 7, is_system: false },
];

async function main() {
  console.log('FIX-TAGS tests');

  /* ─── fetchStatuses: لا ترتيب بـ ordinal، تخطيط من الأعمدة الحية ─── */
  await check('fetchStatuses: الترتيب بـ sort_order/created_at فقط (لا ordinal)', async () => {
    __mockControl.reset((call) =>
      call.table === 'status_definitions' ? { data: LIVE_ROWS, error: null } : { data: [], error: null }
    );
    const rows = await fetchStatuses();
    const sel = __mockControl.calls.find((c) => c.table === 'status_definitions');
    assert.ok(sel, 'يُتوقّع نداء على status_definitions');
    assert.deepEqual(sel!.orders, ['sort_order', 'created_at']);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].key, 'open'); // code يُصغَّر
    assert.equal(rows[0].ordinal, 1); // من sort_order عند غياب ordinal
    assert.equal(rows[0].is_custom, false); // is_system=true
    assert.equal(rows[1].key, 'promotion');
    assert.equal(rows[1].is_custom, true);
    assert.equal(rows[1].sla_max_minutes, 30);
  });

  await check('fetchStatuses: عند وجود ordinal (بعد DB-FIX) يُفضَّل على sort_order', async () => {
    const rowsWithOrdinal = [
      { ...LIVE_ROWS[0], ordinal: 50 },
      { ...LIVE_ROWS[1], ordinal: 5 },
    ];
    __mockControl.reset((call) =>
      call.table === 'status_definitions' ? { data: rowsWithOrdinal, error: null } : { data: [], error: null }
    );
    const rows = await fetchStatuses();
    // الفرز المحلي على القيمة الفعّالة: PROMOTION‏ (5) قبل OPEN‏ (50) رغم sort_order
    assert.equal(rows[0].key, 'promotion');
    assert.equal(rows[0].ordinal, 5);
    assert.equal(rows[1].ordinal, 50);
    // والاستعلام نفسه لم يطلب ordinal في الترتيب — لا ينكسر في أي عالم
    const sel = __mockControl.calls.find((c) => c.table === 'status_definitions');
    assert.ok(!sel!.orders.includes('ordinal'));
  });

  await check('fetchStatuses: خطأ القاعدة ينتشر ولا يُبتلع', async () => {
    __mockControl.reset(() => ({ data: null, error: { message: 'boom' } }));
    await assert.rejects(() => fetchStatuses(), /boom/);
  });

  /* ─── saveStatus: المسار الأساسي بالأعمدة الحية فقط ─── */
  await check('saveStatus (جديد): إدراج واحد بحمولة الأعمدة الحية فقط', async () => {
    __mockControl.reset(() => ({ data: [{ id: 'x' }], error: null }));
    await saveStatus(sampleStatus(), true);
    const inserts = __mockControl.calls.filter((c) => c.op === 'insert');
    assert.equal(inserts.length, 1);
    const keys = Object.keys(inserts[0].payload).sort();
    assert.deepEqual(keys, [...REAL_STATUS_COLUMNS].sort());
    assert.equal(inserts[0].payload.code, 'PROMOTION');
    assert.equal(inserts[0].payload.is_system, false);
  });

  await check('saveStatus (تحديث): تحديث واحد بمطابقة code فقط', async () => {
    __mockControl.reset(() => ({ data: [{ id: 'x' }], error: null }));
    await saveStatus(sampleStatus(), false);
    const updates = __mockControl.calls.filter((c) => c.op === 'update');
    assert.equal(updates.length, 1);
    assert.deepEqual(updates[0].filters, [{ op: 'eq', col: 'code', val: 'PROMOTION' }]);
    assert.ok(!('key' in updates[0].payload) && !('is_custom' in updates[0].payload));
  });

  /* ─── مسار الرجوع السابق: ما كان يُشغّل الـ fallback الوهمي ─── */
  await check('مسار الرجوع (إدراج): خطأ يحوي "code" لا يُشغّل إعادة محاولة بأعمدة وهمية', async () => {
    // هذه رسالة الخطأ التي كانت تُشغّل fallback الـ {key, is_custom} القديم
    __mockControl.reset(() => ({ data: null, error: { message: 'column "code" violates check' } }));
    await assert.rejects(() => saveStatus(sampleStatus(), true), /column "code" violates check/);
    const writes = __mockControl.calls.filter((c) => c.op === 'insert' || c.op === 'update');
    assert.equal(writes.length, 1, 'لا إعادة محاولة بعد فشل المسار الأساسي');
    for (const c of writes) {
      assert.ok(!('is_custom' in (c.payload ?? {})), 'لا is_custom في أي حمولة');
      assert.ok(!('key' in (c.payload ?? {})), 'لا key في أي حمولة');
    }
  });

  await check('مسار الرجوع (تحديث): صفر صفوف لا يُشغّل fallback الـ key — خطأ «غير موجودة» مباشرة', async () => {
    __mockControl.reset(() => ({ data: [], error: null })); // update يطابق 0 صفوف
    await assert.rejects(() => saveStatus(sampleStatus(), false), /غير موجودة/);
    const updates = __mockControl.calls.filter((c) => c.op === 'update');
    assert.equal(updates.length, 1, 'تحديث واحد فقط — لا محاولة ثانية بـ key');
    assert.ok(updates[0].filters.every((f) => f.col === 'code'));
  });

  await check('مسار الرجوع (تحديث): خطأ قاعدة حقيقي يظهر كما هو ولا يُقنَّع بـ«غير موجودة»', async () => {
    __mockControl.reset(() => ({ data: null, error: { message: 'permission denied for table status_definitions' } }));
    await assert.rejects(() => saveStatus(sampleStatus(), false), /permission denied/);
    assert.equal(__mockControl.calls.filter((c) => c.op === 'update').length, 1);
  });

  /* ─── تجميع الوسوم المصنّفة ─── */
  const cats: TagCategoryDef[] = [
    { key: 'marketing', name_ar: 'تسويق وحملات', sort_order: 2 },
    { key: 'geo', name_ar: 'جغرافيا', sort_order: 1 },
  ];
  const tags: CategorizedTag[] = [
    { id: '1', name: 'VIP', category_key: 'marketing', sort_order: 2 },
    { id: '2', name: 'حجز سابق', category_key: 'marketing', sort_order: 1 },
    { id: '3', name: 'السعودية', category_key: 'geo' },
    { id: '4', name: 'وسم حر', category_key: null },
    { id: '5', name: 'وسم بتصنيف مجهول', category_key: 'gone' },
  ];

  await check('groupTagsByCategory: التجميع + «عام» للغائب/المجهول + ترتيب المجموعات', () => {
    const groups = groupTagsByCategory(tags, cats);
    assert.deepEqual(groups.map((g) => g.category.key), ['general', 'geo', 'marketing']);
    const general = groups[0];
    assert.deepEqual(general.tags.map((t) => t.id).sort(), ['4', '5']);
    const marketing = groups[2];
    assert.deepEqual(marketing.tags.map((t) => t.id), ['2', '1']); // sort_order
  });

  await check('filterTagGroups: بحث باسم الوسم أو اسم التصنيف', () => {
    const groups = groupTagsByCategory(tags, cats);
    assert.deepEqual(filterTagGroups(groups, 'vip').flatMap((g) => g.tags.map((t) => t.id)), ['1']);
    // اسم التصنيف يُبقي كل وسومه
    assert.equal(filterTagGroups(groups, 'جغرافيا')[0].tags.length, 1);
    assert.equal(filterTagGroups(groups, 'لا يوجد').length, 0);
    assert.equal(filterTagGroups(groups, '  ').length, 3);
  });

  await check('filterTagsByScope: وسم contact لا يظهر للمحادثات والعكس', () => {
    const scoped = [
      { id: 'a', scope: 'contact' },
      { id: 'b', scope: 'conversation' },
      { id: 'c', scope: 'both' },
      { id: 'd', scope: null },
    ];
    assert.deepEqual(filterTagsByScope(scoped, 'conversation').map((t) => t.id), ['b', 'c', 'd']);
    assert.deepEqual(filterTagsByScope(scoped, 'contact').map((t) => t.id), ['a', 'c', 'd']);
  });

  await check('filterTagsByScope: النطاق all يعيد كل الوسوم بلا حصر (منشئ جمهور الحملات)', () => {
    const scoped = [
      { id: 'a', scope: 'contact' },
      { id: 'b', scope: 'conversation' },
      { id: 'c', scope: 'both' },
      { id: 'd', scope: null },
    ];
    assert.deepEqual(filterTagsByScope(scoped, 'all').map((t) => t.id), ['a', 'b', 'c', 'd']);
  });

  /* ─── تسميات واتساب: تطبيع + ارتباطات ─── */
  await check('normalizeWaLabel: لون نصي يمر، رقمي من اللوحة، ناقص المعرّف يُرفض', () => {
    assert.deepEqual(normalizeWaLabel({ id: 3, name: 'VIP', color: '#123456' }), { id: '3', name: 'VIP', color: '#123456' });
    assert.equal(normalizeWaLabel({ id: '9', name: 'جديد', color: 1 })?.color, WA_LABEL_COLORS[1]);
    assert.equal(normalizeWaLabel({ name: 'بلا معرّف' }), null);
    // TAGS-V3 (اعتماد المالك): تسمية بمعرّف وبلا اسم حقيقي (حالة حية: أسماء
    // فارغة/مسافات في واتساب نفسه) لا تُرفَض — تُحفَظ بالاسم البديل الصادق.
    assert.equal(normalizeWaLabel({ id: '1' })?.name, 'تسمية واتساب بلا اسم');
    assert.equal(normalizeWaLabel(null), null);
  });

  await check('normalizeWaLabels: أشكال الحمولة + إزالة التكرار', () => {
    const out = normalizeWaLabels({ labels: [
      { id: '1', name: 'أ' }, { id: '1', name: 'أ مكررة' }, { id: '2', name: 'ب' },
    ] });
    assert.deepEqual(out.map((l) => l.id), ['1', '2']);
    assert.equal(normalizeWaLabels([]).length, 0);
    assert.equal(normalizeWaLabels({}).length, 0);
  });

  await check('extractChatLabelIds: سلاسل وكائنات وغياب الحقل', () => {
    assert.deepEqual(extractChatLabelIds({ labels: ['1', { id: '2' }, { labelId: 3 }, '1'] }), ['1', '2', '3']);
    assert.deepEqual(extractChatLabelIds({}), []);
    assert.deepEqual(extractChatLabelIds({ labels: 'x' }), []);
  });

  await check('buildLabelAssociations: مطابقة jid + تسميات معروفة فقط + بلا تكرار', () => {
    const chats = [
      { remoteJid: '111@s.whatsapp.net', labels: ['1', '2', '99'] },
      { remoteJid: '111@s.whatsapp.net', labels: ['1'] },
      { remoteJid: '222@s.whatsapp.net', labels: ['2'] },
      { remoteJid: '333@s.whatsapp.net', labels: ['1'] }, // محادثة غير مخزّنة عندنا
    ];
    const byJid = new Map([['111@s.whatsapp.net', 'conv-1'], ['222@s.whatsapp.net', 'conv-2']]);
    const out = buildLabelAssociations(chats, new Set(['1', '2']), byJid);
    assert.deepEqual(
      out.map((a) => `${a.conversation_id}:${a.whatsapp_label_id}`).sort(),
      ['conv-1:1', 'conv-1:2', 'conv-2:2']
    );
  });

  /* ── FIX-TAGS (استكمال): سجل الحالات الديناميكي في uiMaps — العيب 3 ── */
  await check('uiMaps: حالة مخصّصة مسجّلة تُعرض بعنوانها ولونها الحقيقيين', () => {
    setDynamicStatuses([
      { key: 'PROMOTION', title_ar: 'ترويج', color: '#f59e0b', sla_minutes: 30, sort_order: 7, is_system: false },
      { key: 'open', title_ar: 'مفتوحة', color: '#22c55e', sla_minutes: null, sort_order: 1, is_system: true },
    ]);
    assert.equal(statusLabel('promotion' as any), 'ترويج');
    assert.deepEqual(statusBadgeStyle('promotion' as any), {
      backgroundColor: '#f59e0b33',
      color: '#f59e0b',
      borderColor: '#f59e0b66',
    });
    assert.equal(statusBadge('promotion' as any), 'border');
  });

  await check('uiMaps: إعادة تسمية حالة نظام من المدير تظهر، ولونها يبقى من اللوحة الثابتة', () => {
    setDynamicStatuses([
      { key: 'open', title_ar: 'جديدة واردة', color: '#000000', sla_minutes: null, sort_order: 1, is_system: true },
    ]);
    assert.equal(statusLabel('open'), 'جديدة واردة');
    assert.equal(statusBadgeStyle('open'), undefined); // نظامية: لا نمط inline
    assert.match(statusBadge('open'), /bg-purple-500\/20/); // شارة v1 الثابتة
  });

  await check('uiMaps: حالة غير مسجّلة تسقط للافتراضي بلا نمط، وقائمة السجل مرتبة بـ sort_order', () => {
    setDynamicStatuses([
      { key: 'b_status', title_ar: 'ب', color: '#111111', sort_order: 9, is_system: false },
      { key: 'a_status', title_ar: 'أ', color: '#222222', sort_order: 3, is_system: false },
    ]);
    assert.deepEqual(getDynamicStatuses().map((d) => d.key), ['a_status', 'b_status']);
    assert.equal(statusLabel('unknown_xyz' as any), 'مفتوحة');
    assert.equal(statusBadgeStyle('unknown_xyz' as any), undefined);
    setDynamicStatuses([]); // تنظيف أثر الاختبارات
  });

  await check('badgeStyleFromHex: يرفض القيم غير الصالحة ويقبل #RRGGBB فقط', () => {
    assert.equal(badgeStyleFromHex('red'), undefined);
    assert.equal(badgeStyleFromHex('#fff'), undefined);
    assert.equal(badgeStyleFromHex(''), undefined);
    assert.equal(badgeStyleFromHex(undefined), undefined);
    assert.deepEqual(badgeStyleFromHex('#0EA5E9'), {
      backgroundColor: '#0EA5E933',
      color: '#0EA5E9',
      borderColor: '#0EA5E966',
    });
  });

  await check('P11: تسميات واتساب تمرّ بـ kind وتُعرض للقراءة فقط', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    // حزمة fixtags تُبنى في /tmp — المسار يُحسم من جذر المستودع (cwd التشغيل)
    const SRC = path.resolve(process.cwd(), 'apps/hub-web/src');
    const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');
    const route = read('app/api/conversations/route.ts');
    assert.ok(route.includes("'kind', t.kind"), 'batch tags carry kind');
    assert.ok(route.includes('t.name_ar, t.color, t.kind'), 'single GET/POST tag selects carry kind');
    const panel = read('components/desktop/inbox/ConversationActions.tsx');
    assert.ok(panel.includes('وسوم واتساب — من تطبيق واتساب، للعرض فقط'), 'panel renders the read-only WA section');
    assert.ok(panel.includes('ourTagCount'), 'panel tag counter excludes WA labels');
    const top = read('components/desktop/inbox/InboxTopRow.tsx');
    assert.ok(top.includes('وسوم واتساب') && top.includes('waTags'), 'filter menu has the classified WA group');
    const hubDb = read('lib/hubDb.ts');
    assert.ok(hubDb.includes(".neq('kind', 'whatsapp')"), 'editable registry still excludes WA labels (no writes)');
    const details = read('components/mobile/MobileConversationDetails.tsx');
    assert.ok(details.includes('وسوم واتساب — من تطبيق واتساب، للعرض فقط'), 'mobile details mirror the read-only section');
  });

  console.log(`\n${passed} checks passed${process.exitCode ? ' (with failures above)' : ''}`);
}

main();
