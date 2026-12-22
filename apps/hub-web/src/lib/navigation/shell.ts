/**
 * هيكل المظلة (الهيكلية، المرحلة 1.3) — منطق نقي مثبّت بالاختبارات:
 * المنظورات الثلاثة (مدير أعلى/مشرف/موظف) وتسمية تبويب المظلة حسب
 * الدور، أقسام اللوحة المعتمدة بفروعها ومجموعاتها، نطاق المشرف
 * الجزئي، حسم القسم من المسار (الغوص Drill-down)، ولوحة الأوامر
 * (تجميع/تصفية/الأخيرة)، وحارس التغييرات غير المحفوظة (لقطة/قرار).
 *
 * اللوحة المرجعية: lwh-l-dr-wl-shrf (الصيغة النهائية). الفرض الخادمي
 * لنطاق المشرف مرحلة 2؛ هنا التسمية والظهور في الواجهة فقط.
 */

export type Perspective = 'admin' | 'supervisor' | 'employee';

/**
 * حسم المنظور من نموذج الأدوار الحقيقي:
 * - super_admin/admin ← «الإدارة والإشراف» بالأقسام الخمسة عشر.
 * - sales_lead (بوابة الإشراف الحالية) أو من يشرف على صندوق فعلاً
 *   (hub.inboxes.supervisor_id = هو) أو حامل inbox.approve_access
 *   ← «الإشراف» بنطاقه الجزئي.
 * - غيرهم ← موظف: «الإعدادات» الشخصية فقط، بلا أي قسم إداري.
 */
export function resolvePerspective(input: {
  role: string | null | undefined;
  supervisesInbox?: boolean;
  permissions?: string[];
}): Perspective {
  const role = input.role || '';
  if (role === 'super_admin' || role === 'admin') return 'admin';
  if (
    role === 'sales_lead' ||
    input.supervisesInbox === true ||
    (input.permissions || []).includes('inbox.approve_access')
  ) {
    return 'supervisor';
  }
  return 'employee';
}

/** اسم تبويب المظلة حسب المنظور (اللوحة: التسمية بالدور). */
export function umbrellaName(p: Perspective): string {
  if (p === 'admin') return 'الإدارة والإشراف';
  if (p === 'supervisor') return 'الإشراف';
  return 'الإعدادات';
}

/** بيت المظلة: المدير والمشرف في /admin، والموظف في إعداداته /settings. */
export function umbrellaHomeHref(p: Perspective): string {
  return p === 'employee' ? '/settings' : '/admin';
}

export interface SectionBranch {
  key: string;
  label: string;
}

export interface SectionMeta {
  /** مفتاح الكتالوج (أو access لقسم طلبات الوصول المشرفي). */
  key: string;
  /** مقطع المسار تحت /admin أو /settings. */
  slug: string;
  area: 'admin' | 'personal';
  /** وصف اللوحة المختصر لبطاقة بيت المظلة. */
  sum: string;
  branches: SectionBranch[];
  /** قائمة سريعة في قائمة القسم إن وجدت في اللوحة. */
  quick?: 'inboxes' | 'lines' | 'staff';
  /** يظهر في نطاق المشرف الجزئي؟ */
  supervisor?: boolean;
  /** فروع المشرف المختصرة إن اختلفت عن فروع المدير. */
  supervisorBranches?: SectionBranch[];
  /** اسم القسم في منظور المشرف إن اختلف. */
  supervisorName?: string;
  supervisorSum?: string;
}

const B = (pairs: [string, string][]): SectionBranch[] =>
  pairs.map(([key, label]) => ({ key, label }));

/** أقسام المظلة الخمسة عشر + طلبات الوصول + الأقسام الشخصية الأربعة، بفروع اللوحة حرفياً. */
export const SECTION_META: SectionMeta[] = [
  { key: 'admin_dashboard', slug: 'dash', area: 'admin', supervisor: true, supervisorName: 'لوحة الإشراف', supervisorSum: 'نظرة عامة على صندوقك وفريقك اليوم', sum: 'نظرة عامة على تشغيل المنصة اليوم', branches: B([['overview', 'نظرة عامة'], ['today', 'مؤشرات اليوم']]), supervisorBranches: B([['overview', 'نظرة عامة']]) },
  { key: 'inboxes', slug: 'inboxes', area: 'admin', supervisor: true, quick: 'inboxes', supervisorSum: 'صندوقك — بطاقته وسياساته وقواعد استجابته', sum: 'إدارة صناديق المحادثات وإعداداتها', branches: B([['cards', 'الصناديق'], ['general', 'إعدادات عامة'], ['custom', 'إعدادات مخصصة للصناديق']]), supervisorBranches: B([['cards', 'الصناديق'], ['custom', 'إعدادات الصندوق المخصصة']]) },
  { key: 'access', slug: 'access', area: 'admin', supervisor: true, sum: 'طلبات الوصول إلى صندوقك — اعتماد أو رفض', branches: B([['requests', 'الطلبات الواردة']]) },
  { key: 'channels', slug: 'channels', area: 'admin', quick: 'lines', sum: 'خطوط واتس وبقية القنوات في صندوق موحّد واحد', branches: B([['whatsapp', 'خطوط واتس'], ['protect', 'حماية الحملات عند الإرسال'], ['email', 'البريد الإلكتروني'], ['meetings', 'مزوّدو الاجتماعات'], ['gif', 'صور GIF المتحركة'], ['telegram', 'تيليجرام'], ['social', 'إنستغرام ومسنجر']]) },
  { key: 'campaigns_admin', slug: 'campadmin', area: 'admin', sum: 'إشراف الحملات واعتمادها وسقوفها وقوالبها واستثناءاتها', branches: B([['approvals', 'الموافقات المعلقة'], ['caps', 'السقوف اليومية لكل خط'], ['library', 'القوالب والقوائم والجماهير'], ['analytics', 'تحليلات الردود وسجل القرارات'], ['suppressions', 'الاستثناءات']]) },
  { key: 'automations', slug: 'automations', area: 'admin', sum: 'أتمتة شرطية عابرة للصناديق وأهداف زمن الاستجابة والحل', branches: B([['rules', 'قواعد الأتمتة'], ['sla', 'قواعد SLA'], ['ooh', 'الرد خارج الدوام وضبط العتبات']]) },
  { key: 'labels', slug: 'tags', area: 'admin', sum: 'وسوم المحادثات وتصنيفاتها وقواعد وسمها وحالاتها وتسميات واتساب', branches: B([['tags', 'الوسوم'], ['cats', 'تصنيفات الوسوم'], ['autorules', 'قواعد الوسم التلقائي'], ['states', 'دورة الحالات ومهل الاستجابة'], ['walabels', 'تسميات واتساب المزامنة']]) },
  { key: 'groups_admin', slug: 'groups', area: 'admin', sum: 'مجموعات واتساب وقواعد إدارتها', branches: B([['wgroups', 'مجموعات واتساب'], ['grules', 'قواعد المجموعات']]) },
  { key: 'signatures', slug: 'signatures', area: 'admin', sum: 'سياسة توقيع الموظفين في المحادثات', branches: B([['policy', 'سياسة التواقيع العامة'], ['ingroups', 'التوقيع في المجموعات']]) },
  { key: 'staff', slug: 'staff', area: 'admin', supervisor: true, quick: 'staff', supervisorName: 'فريقي والورديات', supervisorSum: 'موظفو صندوقك فقط — وردياتهم وحضورهم', sum: 'فريق العمل وأقسام الشركة والورديات والحضور والتوزيع والربط', branches: B([['staff', 'الموظفون'], ['departments', 'أقسام الشركة'], ['shifts', 'الورديات والحضور'], ['distribution', 'التوزيع والربط']]) },
  { key: 'roles', slug: 'roles', area: 'admin', sum: 'أدوار الفريق وصلاحيات كل دور', branches: B([['roles', 'الأدوار'], ['matrix', 'مصفوفة الصلاحيات']]) },
  { key: 'csat', slug: 'csat', area: 'admin', supervisor: true, supervisorSum: 'اعتماد حلول فريقك ونتائج رضا عملاء صندوقك', sum: 'قوالب تقييم الرضا ونتائجها', branches: B([['templates', 'قوالب التقييم'], ['results', 'النتائج']]), supervisorBranches: B([['approvals', 'اعتماد الحلول'], ['results', 'النتائج']]) },
  { key: 'reports', slug: 'reports', area: 'admin', supervisor: true, supervisorName: 'تقارير نطاقي', supervisorSum: 'تقارير صندوقك وفريقك فقط', sum: 'تقارير الإدارة وجدولة إرسالها', branches: B([['admin', 'تقارير الإدارة'], ['schedule', 'جدولة الإرسال']]), supervisorBranches: B([['admin', 'تقارير نطاقي']]) },
  { key: 'audit', slug: 'audit', area: 'admin', supervisor: true, supervisorSum: 'أحداث صندوقك وفريقك فقط', sum: 'سجل أحداث الإدارة العام', branches: B([['log', 'السجل العام']]), supervisorBranches: B([['log', 'سجل نطاقي']]) },
  { key: 'health', slug: 'health', area: 'admin', sum: 'حالة الخدمات والنسخ والترحيلات — وحدة قيد التجهيز', branches: B([['status', 'الحالة'], ['backup', 'النسخ والترحيلات']]) },
  { key: 'system', slug: 'system', area: 'admin', sum: 'هوية الشركة والمظهر وإعدادات النظام', branches: B([['general', 'عام'], ['appearance', 'المظهر والثيمات'], ['gamify', 'إعدادات التحفيز'], ['quiet', 'ساعات الهدوء'], ['integrations', 'التكاملات والربط'], ['trash', 'سلة المحذوفات']]) },
  { key: 'myspace', slug: 'space', area: 'personal', sum: 'نقاطك وترتيبك وشاراتك', branches: B([['space', 'مساحتي']]) },
  { key: 'myappearance', slug: 'appearance', area: 'personal', sum: 'ثيمك الشخصي وكثافة العرض', branches: B([['appearance', 'المظهر الشخصي']]) },
  { key: 'myquiet', slug: 'quiet', area: 'personal', sum: 'صمت إشعاراتك خارج ورديتك', branches: B([['quiet', 'ساعات الهدوء']]) },
  { key: 'mynotifs', slug: 'notifications', area: 'personal', sum: 'ما يصلك من تنبيهات ومتى يصلك', branches: B([['notifs', 'تفضيلات الإشعارات']]) },
];

export const SECTION_BY_KEY: Record<string, SectionMeta> = Object.fromEntries(
  SECTION_META.map((s) => [s.key, s]),
);

/** مجموعات بيت المظلة في اللوحة لكل منظور (بمفاتيح الأقسام). */
export const UMBRELLA_GROUPS: Record<Perspective, { name: string; keys: string[] }[]> = {
  admin: [
    { name: 'التشغيل', keys: ['admin_dashboard', 'inboxes', 'channels', 'campaigns_admin', 'automations'] },
    { name: 'التنظيم', keys: ['labels', 'groups_admin', 'signatures'] },
    { name: 'الفريق', keys: ['staff', 'roles', 'csat'] },
    { name: 'النظام', keys: ['reports', 'audit', 'health', 'system'] },
  ],
  supervisor: [
    { name: 'التشغيل', keys: ['admin_dashboard', 'inboxes', 'access'] },
    { name: 'الفريق', keys: ['staff', 'csat'] },
    { name: 'التقارير والتدقيق', keys: ['reports', 'audit'] },
  ],
  employee: [
    { name: 'مساحتي', keys: ['myspace', 'myappearance'] },
    { name: 'تنبيهاتي', keys: ['myquiet', 'mynotifs'] },
  ],
};

/**
 * الأقسام الظاهرة لمنظور: المدير = أقسام الكتالوج الإدارية المتاحة له
 * بصلاحياته (accessibleKeys من filterModulesForUser)؛ المشرف = نطاقه
 * الجزئي المحسوم في اللوحة كاملاً (الفرض الخادمي مرحلة 2، والظهور
 * هنا لا يمنح بيانات)؛ الموظف = الشخصية فقط — صفر أقسام إدارية أبداً.
 */
export function visibleSectionKeys(p: Perspective, accessibleKeys: string[]): string[] {
  if (p === 'employee') {
    return SECTION_META.filter((s) => s.area === 'personal').map((s) => s.key);
  }
  if (p === 'supervisor') {
    return SECTION_META.filter((s) => s.supervisor).map((s) => s.key);
  }
  const accessible = new Set(accessibleKeys);
  return SECTION_META.filter((s) => s.area === 'admin' && s.key !== 'access' && accessible.has(s.key)).map(
    (s) => s.key,
  );
}

export function sectionHref(meta: SectionMeta): string {
  return meta.area === 'personal' ? `/settings/${meta.slug}` : `/admin/${meta.slug}`;
}

export function sectionName(meta: SectionMeta, p: Perspective, catalogTitle?: string): string {
  if (p === 'supervisor' && meta.supervisorName) return meta.supervisorName;
  if (meta.key === 'access') return 'طلبات الوصول';
  return catalogTitle || meta.key;
}

export function sectionBranches(meta: SectionMeta, p: Perspective): SectionBranch[] {
  if (p === 'supervisor' && meta.supervisorBranches) return meta.supervisorBranches;
  return meta.branches;
}

export function sectionSum(meta: SectionMeta, p: Perspective): string {
  if (p === 'supervisor' && meta.supervisorSum) return meta.supervisorSum;
  return meta.sum;
}

/**
 * حسم قسم الغوص من المسار: /admin/<slug> أو /settings/<slug> ← القسم،
 * وبيتا المظلة (/admin و/settings) ليسا قسماً (تبقى القائمة الرئيسية).
 * أي مسار آخر (مساحة الموظف والمسارات القديمة) لا غوص فيه.
 */
export function sectionForPath(pathname: string): SectionMeta | null {
  const m = pathname.match(/^\/(admin|settings)\/([^/]+)\/?$/);
  if (!m) return null;
  const area = m[1] === 'admin' ? 'admin' : 'personal';
  return SECTION_META.find((s) => s.area === area && s.slug === m[2]) || null;
}

export function isUmbrellaHomePath(pathname: string): boolean {
  return pathname === '/admin' || pathname === '/settings';
}

// ─── لوحة الأوامر ───

export type PaletteGroup = 'الأخيرة' | 'الأقسام' | 'الصناديق' | 'الموظفون' | 'الخطوط';

export interface PaletteItem {
  id: string;
  group: Exclude<PaletteGroup, 'الأخيرة'>;
  label: string;
  hint?: string;
  href: string;
  colorHex?: string;
}

export interface PaletteSection {
  name: PaletteGroup;
  items: PaletteItem[];
}

const PALETTE_GROUP_ORDER: PaletteItem['group'][] = ['الأقسام', 'الصناديق', 'الموظفون', 'الخطوط'];

/**
 * تجميع نتائج اللوحة: «الأخيرة» أولاً (بلا استعلام فقط، ومن العناصر
 * المتاحة للمنظور حصراً — لا تسريب عبر التاريخ)، ثم المجموعات بترتيب
 * اللوحة، مصفاة بالاستعلام (اسم/تلميح). العناصر نفسها تُبنى مقيّدة
 * بالمنظور عند المصدر؛ هنا لا يُضاف شيء خارجها.
 */
export function groupPaletteItems(
  items: PaletteItem[],
  query: string,
  recentIds: string[],
): PaletteSection[] {
  const q = query.trim();
  const match = (it: PaletteItem) =>
    !q || it.label.includes(q) || (it.hint || '').includes(q);
  const sections: PaletteSection[] = [];
  if (!q && recentIds.length > 0) {
    const byId = new Map(items.map((it) => [it.id, it]));
    const recents = recentIds
      .map((id) => byId.get(id))
      .filter((it): it is PaletteItem => !!it)
      .slice(0, 5);
    if (recents.length > 0) sections.push({ name: 'الأخيرة', items: recents });
  }
  for (const group of PALETTE_GROUP_ORDER) {
    const groupItems = items.filter((it) => it.group === group && match(it));
    if (groupItems.length > 0) sections.push({ name: group, items: groupItems });
  }
  return sections;
}

/** تحديث «الأخيرة»: الأحدث أولاً، بلا تكرار، بسقف 8 محفوظة. */
export function pushRecent(recentIds: string[], id: string): string[] {
  return [id, ...recentIds.filter((r) => r !== id)].slice(0, 8);
}

// ─── حارس التغييرات غير المحفوظة ───

/** لقطة عميقة لقيم النموذج (JSON — تشمل اختيارات الوسوم وقالب الرضا). */
export function snapshotOf<T>(values: T): T {
  return values === undefined ? values : JSON.parse(JSON.stringify(values));
}

export function isSnapshotDirty<T>(initial: T, current: T): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current);
}

export type GuardChoice = 'save' | 'discard' | 'stay';

/**
 * قرار المغادرة: نظيف ← مغادرة فورية؛ متسخ ← سؤال بثلاثة خيارات
 * (حفظ/تجاهل/بقاء) و«تجاهل» يسترجع اللقطة، و«حفظ» يحفظ ثم يغادر،
 * وفشل الحفظ يبقي المستخدم مكانه.
 */
export async function resolveGuardedLeave(input: {
  dirty: boolean;
  askChoice: () => Promise<GuardChoice>;
  save: () => Promise<boolean>;
  discard: () => void;
}): Promise<boolean> {
  if (!input.dirty) return true;
  const choice = await input.askChoice();
  if (choice === 'stay') return false;
  if (choice === 'discard') {
    input.discard();
    return true;
  }
  return input.save();
}
