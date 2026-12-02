/**
 * بيانات وواجهات مشتركة لإدارة الصناديق (إعادة هيكلة إدارة الصناديق،
 * المرحلة 2) — تستعملها بطاقات الصناديق ونافذة الإنشاء/التعديل والشريط
 * الجانبي المتحول، وستستعملها تبويبات المرحلة 3.
 *
 * مصادر البيانات (واجهات المرحلة 1):
 * - GET /api/inboxes → { inboxes: [...] } — line_ids هنا أسماء نسخ
 *   (instance_name) لا معرّفات؛ معرّفات الخطوط uuid تأتي من GET /api/lines.
 * - GET /api/staff → { data: [...] } — القراءة من .data حصراً (الخطأ
 *   التاريخي st.staff أبقى القوائم فارغة دائماً).
 * - GET /api/inboxes/[id]/members → { members: [...] } مع علمَي الرد/الإسناد.
 * - GET /api/inboxes/[id]/policy → { policy } — قسم مخزّن غير فارغ = مخصص.
 */

export type InboxFilterType = 'all' | 'dm' | 'groups' | 'tags';

export interface InboxAdminItem {
  id: string;
  name_ar: string;
  description: string;
  color_hex: string;
  filter_type: InboxFilterType;
  /** أسماء نسخ الخطوط المرتبطة (instance_name) كما يعيدها GET /api/inboxes */
  line_ids: string[];
  supervisor_id: string | null;
  tag_ids: string[];
  staff_count: number;
}

export interface StaffOption {
  id: string;
  full_name: string;
  role_name?: string | null;
  role_key?: string | null;
}

export interface LineOptionFull {
  id: string;
  instance_name: string;
  title_ar: string | null;
  status: string | null;
}

export interface InboxMemberFull {
  staff_id: string;
  full_name: string;
  role_key: string | null;
  can_reply: boolean;
  can_assign: boolean;
}

export const INBOX_FILTER_LABELS: Record<InboxFilterType, string> = {
  all: 'الكل',
  dm: 'فردية فقط',
  groups: 'مجموعات فقط',
  tags: 'حسب الوسوم',
};

/** ألوان الصناديق الجاهزة في نافذة الإنشاء/التعديل (نفس لوحة اللوحة المعتمدة) */
export const INBOX_COLOR_SWATCHES = ['#8b5cf6', '#22d3ee', '#d97706', '#2563eb', '#1d9e57', '#c62f3b'];

/** حدث تحديث الصناديق — الشريط الجانبي المتحول يعيد الجلب عند سماعه */
export const INBOXES_UPDATED_EVENT = 'inboxes-updated';

export function emitInboxesUpdated(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(INBOXES_UPDATED_EVENT));
}

export async function apiJson(path: string, method = 'GET', body?: unknown): Promise<any> {
  const res = await fetch(path, {
    method,
    headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || `خطأ ${res.status}`);
  return json;
}

export async function fetchInboxesAdmin(): Promise<InboxAdminItem[]> {
  const j = await apiJson('/api/inboxes');
  return (j.inboxes || []) as InboxAdminItem[];
}

export async function fetchStaffOptions(): Promise<StaffOption[]> {
  const j = await apiJson('/api/staff');
  return (Array.isArray(j?.data) ? j.data : []) as StaffOption[];
}

export async function fetchLineOptions(): Promise<LineOptionFull[]> {
  const j = await apiJson('/api/lines');
  return (j.lines || []) as LineOptionFull[];
}

export async function fetchInboxMembers(inboxId: string): Promise<InboxMemberFull[]> {
  const j = await apiJson(`/api/inboxes/${inboxId}/members`);
  return (j.members || []) as InboxMemberFull[];
}

export function lineDisplayName(line: LineOptionFull): string {
  return line.title_ar || line.instance_name;
}

/** هل يملك الصندوق أي قسم سياسات مخزّن؟ (قسم غير فارغ = إعداد مخصص) */
export function policyHasCustomSections(policyJson: any): boolean {
  const policy = policyJson?.policy;
  if (!policy || typeof policy !== 'object') return false;
  return ['auto_assign', 'visibility', 'first_responder'].some((key) => {
    const v = policy[key];
    return v !== null && typeof v === 'object' && Object.keys(v).length > 0;
  });
}
