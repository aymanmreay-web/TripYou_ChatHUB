/**
 * دوال نقية لصفحة «إدارة الحملات» (campaigns_admin):
 * - قائمة انتظار موافقات الإطلاق من صفوف الحملات الخام،
 * - التحقق من السقف اليومي وبناء حمولة تحديث الخط عبر مسار الخطوط القائم،
 * - تصفية قائمة الاستثناءات (opt_out) بالاسم/الرقم.
 * لا استيراد من Next ولا من قاعدة البيانات — تُختبر مباشرة.
 */
import { normalizeApproval } from './guard';
import type { ApprovalState } from './types';

/** شكل صف حملة كما يعيده GET /api/campaigns (الحقول التي تهم الإدارة) */
export interface AdminCampaignRow {
  id: string;
  title: string;
  status: string;
  throttle: any;
  recipients_count: number;
  created_by: string | null;
  created_at: string;
}

export interface PendingApprovalRow extends AdminCampaignRow {
  approval: ApprovalState;
}

/**
 * الحملات بانتظار موافقة الإطلاق — الحالة الحقيقية المخزّنة في
 * throttle.approval (تُضبط عند الإنشاء أو بطلب submit، وتُحسم عبر
 * PATCH /api/campaigns). الأقدم أولاً: طابور قرارات لا لوحة أخبار.
 */
export function pendingApprovals(rows: AdminCampaignRow[]): PendingApprovalRow[] {
  return rows
    .map((r) => ({ ...r, approval: normalizeApproval(r.throttle?.approval) }))
    .filter((r) => r.approval.status === 'pending')
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}

/** حدود السقف اليومي كما يفرضها PATCH /api/lines حرفياً (0..100000، عدد صحيح) */
export function validateDailyCap(raw: unknown): { ok: true; value: number } | { ok: false; error: string } {
  const n = typeof raw === 'string' ? Number(raw.trim()) : Number(raw);
  if (raw === '' || raw === null || raw === undefined || !Number.isFinite(n)) {
    return { ok: false, error: 'أدخل السقف اليومي رقماً صحيحاً' };
  }
  if (n < 0 || n > 100000) {
    return { ok: false, error: 'الحصة اليومية يجب أن تكون رقماً بين 0 و100000' };
  }
  return { ok: true, value: Math.round(n) };
}

/** حمولة تحديث سقف خط عبر مسار الخطوط القائم نفسه الذي تستخدمه لوحة الخطوط */
export function buildCapPatch(instanceName: string, cap: number): { instance_name: string; daily_cap: number } {
  return { instance_name: instanceName, daily_cap: Math.round(cap) };
}

/** تطبيق حمولة السقف على صف خط محلي (تحديث متفائل + اختبار رحلة الذهاب والعودة) */
export function applyCapPatchToRow<T extends { instance_name: string; daily_cap: number | null }>(
  row: T,
  patch: { instance_name: string; daily_cap: number }
): T {
  if (row.instance_name !== patch.instance_name) return row;
  return { ...row, daily_cap: patch.daily_cap };
}

/** صف استثناء كما يعيده GET /api/campaigns/suppressions */
export interface SuppressionRow {
  id: string;
  full_name: string | null;
  display_name: string | null;
  primary_phone_e164: string | null;
  opt_out: boolean;
  created_at: string | null;
}

const digitsOnly = (s: string) => s.replace(/[^\d]/g, '');

/** تصفية الاستثناءات بالاسم أو برقم الهاتف (مقارنة بالأرقام فقط للهاتف) */
export function filterSuppressions(rows: SuppressionRow[], query: string): SuppressionRow[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  const qDigits = digitsOnly(q);
  return rows.filter((r) => {
    const name = `${r.full_name || ''} ${r.display_name || ''}`.toLowerCase();
    if (name.includes(q)) return true;
    if (qDigits.length >= 3 && digitsOnly(r.primary_phone_e164 || '').includes(qDigits)) return true;
    return false;
  });
}
