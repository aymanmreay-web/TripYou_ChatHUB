/**
 * اختبارات TAGS-V3: لوحة الألوان (11 عائلة × 8 درجات)، فروق تحديد وسوم
 * الكيانات وتنظيف المعرّفات، تطبيع تسميات واتساب (الأسماء الفارغة والألوان
 * الرقمية النصية)، وعقود مصدرية على المسارات والمنتقي وصفحة الوسوم.
 * التشغيل من جذر المستودع: node tests/tagsv3/run.mjs
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TAG_COLOR_FAMILIES,
  familyBaseColor,
  familyShade,
} from '../../apps/hub-web/src/lib/tags/palette';
import {
  diffTagSelection,
  sanitizeTagIds,
  isUuidLike,
} from '../../apps/hub-web/src/lib/tags/entityTags';
import {
  normalizeWaLabel,
  normalizeWaLabels,
  WA_UNNAMED_LABEL,
} from '../../apps/hub-web/src/lib/tags/whatsapp';
import {
  groupTagsByCategory,
  filterTagsByScope,
} from '../../apps/hub-web/src/lib/tags/grouping';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '../../apps/hub-web/src');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

let checks = 0;
const ok = (cond: any, msg: string) => { checks += 1; assert.ok(cond, msg); };
const eq = (a: any, b: any, msg: string) => { checks += 1; assert.deepEqual(a, b, msg); };

/* ── اللوحة: 11 عائلة × 8 درجات ─────────────────────────── */
eq(TAG_COLOR_FAMILIES.length, 11, 'إحدى عشرة عائلة لونية');
for (const f of TAG_COLOR_FAMILIES) {
  eq(f.shades.length, 8, `عائلة ${f.key} لها 8 درجات`);
  ok(f.shades.every((s) => /^#[0-9a-f]{6}$/i.test(s)), `درجات ${f.key} hex صالحة`);
  ok(f.shades.includes(f.base), `لون ${f.key} الأساسي داخل درجاته`);
}
eq(
  TAG_COLOR_FAMILIES.map((f) => f.key).sort(),
  ['booking_stage', 'client_type', 'follow_up', 'general', 'geo', 'marketing', 'outcome', 'payment', 'req_type', 'request_nature', 'staff_clients'],
  'مفاتيح العائلات تطابق تصنيفات القاعدة الأحد عشر'
);
eq(familyShade('marketing', 0), '#fed7aa', 'أول درجة تسويق');
eq(familyShade('marketing', 8), '#fed7aa', 'الدرجات دورية كل 8');
eq(familyShade('geo', 3), '#bd8433', 'درجة النطاق الجغرافي الرابعة = الأساسي');
eq(familyBaseColor(null), '#64748b', 'غياب التصنيف ⇒ عائلة عام');
eq(familyBaseColor('staff_clients'), '#ef4444', 'أساسي عملاء الموظفين');

/* ── فروق التحديد وتنظيف المعرّفات ──────────────────────── */
eq(diffTagSelection(['a', 'b'], ['b', 'c']), { toAdd: ['c'], toRemove: ['a'] }, 'فرق أساسي');
eq(diffTagSelection([], []), { toAdd: [], toRemove: [] }, 'فرق فارغ');
eq(diffTagSelection(['a'], ['a']), { toAdd: [], toRemove: [] }, 'لا فرق عند التطابق');
eq(sanitizeTagIds([' x ', 'x', '', 5, null, 'y']), ['x', 'y'], 'تنظيف: قصّ وتكرار وأنواع');
eq(sanitizeTagIds('nope'), [], 'غير المصفوفة ⇒ فارغ');
ok(isUuidLike('15a4c56b-1bfd-409d-8bcb-2bf1cbe86770'), 'uuid صالح');
ok(!isUuidLike('tag_123'), 'ليس uuid');

/* ── تطبيع واتساب: أسماء فارغة وألوان رقمية نصية ────────── */
const blank = normalizeWaLabel({ id: '10', name: '    ', color: '0' });
eq(blank?.name, WA_UNNAMED_LABEL, 'اسم مسافات ⇒ الاسم البديل الصادق');
eq(blank?.color, '#ff8a65', 'لون "0" النصي ⇒ فهرس اللوحة لا ‎#0');
const empty = normalizeWaLabel({ id: '31', name: '', color: '13' });
eq(empty?.name, WA_UNNAMED_LABEL, 'اسم فارغ ⇒ البديل');
eq(empty?.color, '#90a4ae', 'لون "13" ⇒ فهرس 13 من لوحة واتساب');
const named = normalizeWaLabel({ id: '1', name: 'Unread', color: 1 });
eq(named?.name, 'Unread', 'الاسم الحقيقي يبقى');
eq(normalizeWaLabel({ name: 'x' }), null, 'غياب المعرّف ⇒ null');
eq(normalizeWaLabels([{ id: '1', name: ' ' }, { id: '1', name: 'مكرر' }, { id: '2', name: 'AI handoff' }]).length, 2, 'إزالة تكرار المعرّف');

/* ── التجميع والنطاق (دلالات المنتقي لم تتغيّر) ─────────── */
const cats = [
  { key: 'general', name_ar: 'عام', sort_order: 0 },
  { key: 'marketing', name_ar: 'تسويق وحملات', sort_order: 8 },
  { key: 'geo', name_ar: 'النطاق الجغرافي', sort_order: 9 },
];
const sample = [
  { id: '1', name: 'أ', scope: 'both', category_key: 'marketing' },
  { id: '2', name: 'ب', scope: 'contact', category_key: 'geo' },
  { id: '3', name: 'ج', scope: 'conversation', category_key: null },
];
const groups = groupTagsByCategory(sample as any, cats as any);
eq(groups.find((g) => g.category.key === 'general')?.tags.length, 1, 'بلا تصنيف ⇒ عام');
eq(groups.find((g) => g.category.key === 'geo')?.tags.length, 1, 'التصنيف الجديد يُجمَّع');
eq(filterTagsByScope(sample as any, 'contact').map((t) => t.id), ['1', '2'], 'نطاق جهات الاتصال');
eq(filterTagsByScope(sample as any, 'all').length, 3, 'نطاق all يعرض الكل (حمولة الحملات)');

/* ── عقود مصدرية ─────────────────────────────────────────── */
const picker = read('components/tags/TagPicker.tsx');
ok(picker.includes('محدد منه'), 'المنتقي يعرض شارة «محدد منه n»');
ok(picker.includes('familyBaseColor'), 'المنتقي يلوّن التصنيفات من اللوحة');
ok(!picker.includes('useEffect'), 'حالة المنتقي داخلية بلا آثار — إغلاق النافذة يفكّكه فتعود الوضعية الافتراضية');

const labelsPage = read('app/module/labels/page.tsx');
ok(labelsPage.includes('حسب الاستخدام'), 'صفحة الوسوم: فلتر حسب الاستخدام');
ok(labelsPage.includes('محادثات:'), 'صفحة الوسوم: عدّادات منفصلة');
ok(labelsPage.includes('قواعد الوسم التلقائي') && labelsPage.includes('قيد الإنجاز'), 'قسم القواعد المصمم المعطّل موجود');
ok(labelsPage.includes('<fieldset disabled'), 'حقول القواعد معطّلة فعلياً');
ok(labelsPage.includes('TAG_COLOR_FAMILIES'), 'دليل الألوان من اللوحة الموحّدة');

const campRoute = read('app/api/campaigns/[id]/tags/route.ts');
ok(campRoute.includes('hub.campaign_tags'), 'مسار الحملات مرتبط بجدول الربط الحقيقي');
ok(campRoute.includes("requirePermission(req, 'campaigns.manage')"), 'كتابة وسوم الحملة بصلاحية campaigns.manage');
const taskRoute = read('app/api/tasks/[id]/tags/route.ts');
ok(taskRoute.includes('hub.task_tags'), 'مسار المهام مرتبط بجدول الربط الحقيقي');
ok(taskRoute.includes('taskVisibleTo'), 'وسوم المهمة تحترم رؤية المهمة');

const waRoute = read('app/api/tags/whatsapp/route.ts');
ok(waRoute.includes('result.warning'), 'تعثّر findChats تنبيه جزئي لا فشل خط كامل');

const contactsPage = read('app/module/contacts/page.tsx');
ok(contactsPage.includes('saveDraft') && contactsPage.includes('حُفظت الوسوم بنجاح'), 'جهات الاتصال: حفظ صريح بالمسودة مع إشعار');
const inbox = read('components/inbox-v2/V2DetailsPane.tsx');
ok(inbox.includes('tagPick') && inbox.includes("changeTag(tagPick, 'add')"), 'صندوق الوارد: وسوم المحادثة تُدار من التفاصيل');

console.log(`tagsv3: ${checks} checks passed`);
