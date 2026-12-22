/**
 * نموذج قائمة تصفية المحادثات (بند المالك 2026-12-01 21:35):
 * - قسم «الخطوط»: خطوط الصناديق الظاهرة للمستخدم فقط — منظور تصفية
 *   (عدسة) لا يكتب اسم أي خط على محادثة؛ القائمة نفسها تبقى محايدة.
 * - وسوم القائمة تُبنى بفئاتها القائمة (lib/tags/grouping) — عرض فقط،
 *   لا مساس بتعريفات الوسوم ولا بياناتها («لا تلعب بالوسوم»).
 */

export interface FilterInboxLike {
  id: string;
  line_ids?: string[] | null;
}

export interface FilterInstanceLike {
  name: string;
  id?: string | null;
  connectionStatus?: string | null;
}

/**
 * أسماء خطوط (instances) الصناديق المحددة: الصندوق المختار، أو اتحاد
 * خطوط كل الصناديق الظاهرة عند اختيار «الكل». المداخل التي لا تطابق
 * instance معروفاً (باسمه أو معرّفه) تُتخطّى — مرشّح الخط يقارن باسم
 * الـ instance كما في buildSourceList.
 */
export function inboxLineFilterOptions(
  inboxes: FilterInboxLike[],
  selectedInboxId: string,
  instances: FilterInstanceLike[],
  isSuperAdmin = false
): { name: string }[] {
  // قاعدة صارمة: لا يظهر في التصفية إلا خط متصل بنجاح، والمدير الأعلى
  // يرى كل الخطوط المتصلة تلقائياً ولو لم تكن في صندوق محدد
  const open = instances.filter((i) => i.connectionStatus === 'open');
  if (isSuperAdmin) return open.map((i) => ({ name: i.name }));
  instances = open;
  const source =
    selectedInboxId === 'all'
      ? inboxes
      : inboxes.filter((ib) => ib.id === selectedInboxId);
  const out: { name: string }[] = [];
  const seen = new Set<string>();
  for (const ib of source) {
    for (const raw of ib.line_ids || []) {
      const entry = String(raw || '').trim();
      if (!entry) continue;
      const inst = instances.find((i) => i.name === entry || (i.id && i.id === entry));
      const name = inst?.name || '';
      if (!name || seen.has(name)) continue;
      seen.add(name);
      out.push({ name });
    }
  }
  return out;
}
