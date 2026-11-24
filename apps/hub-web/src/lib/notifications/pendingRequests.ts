/**
 * FIX-OPS — منطق «طلبات بانتظار القرار» المشترك (صفحة الإشعارات + لوحة الجرس).
 *
 * مصدر الحقيقة الوحيد للقرارات هو جدول hub.line_send_requests عبر
 * /api/permission-requests (GET ?pending=1 للقائمة، وPOST action='decide'
 * للقرار — والخادم يفرض صلاحية inbox.approve_access ويطبّق أثر الموافقة:
 * إسناد المحادثة للطالب عند نوع assignment، وإشعار الطالب بالنتيجة).
 *
 * القاعدة التي يثبّتها هذا الملف (سبب العطل الأصلي): قابلية الإشعار للقرار
 * تُستمد من حالة الطلب الفعلية في القاعدة — لا من read_at. قراءة الإشعار
 * أو تعليم الكل كمقروء لا يجوز أن يُخفي زرّي الموافقة/الرفض ما دام الطلب
 * معلّقاً، وعدّاد تبويب «طلبات بانتظار قرارك» هو عدد الطلبات المعلّقة
 * الحقيقية لا عدد الإشعارات غير المقروءة.
 */

/** طلب معلّق كما يرد من GET /api/permission-requests?pending=1 */
export interface PendingRequest {
  id: string;
  type: string;
  type_label?: string;
  chat_jid: string | null;
  reason: string | null;
  status: string;
  created_at: string;
  escalated: boolean;
  /** ASSIGN-B: منتهٍ قراءةً (أكثر من 24 ساعة) — يعيّنه الخادم أو يُحسب هنا */
  expired?: boolean;
  /** ASSIGN-B-TRANSFER (Q-021): هدف طلب النقل واسمه + اسم المسند إليه الحالي */
  target_staff_id?: string | null;
  target_name?: string | null;
  assignee_name?: string | null;
  staff_name: string | null;
  line_title: string | null;
  instance_name: string | null;
  inbox_name: string | null;
  chat_name: string | null;
}

/**
 * ASSIGN-B — مهلة الطلب المعلق: 24 ساعة (الافتراضي المعتمد، تدقيق §10.3).
 * مرآة عميلة لثابت المحرك (lib/requests/engine.ts REQUEST_TTL_MS) — لا
 * تستورد هذه الوحدة المحرك لأنه يسحب طبقة القاعدة إلى حزمة العميل.
 * الانتهاء مفهوم قرائي فقط: قيد CHECK الحي لا يقبل حالة 'expired'.
 */
export const REQUEST_TTL_MS = 24 * 60 * 60 * 1000;

export function isRequestExpired(
  r: Pick<PendingRequest, 'created_at' | 'expired'>,
  now: number = Date.now()
): boolean {
  if (typeof r.expired === 'boolean') return r.expired;
  const t = Date.parse(r.created_at);
  if (Number.isNaN(t)) return false;
  return now - t > REQUEST_TTL_MS;
}

/** الحد الأدنى البنيوي من الإشعار الذي تحتاجه دوال هذا الملف */
export interface NotificationLike {
  kind: string;
  link?: string | null;
  read_at?: string | null;
  meta?: { request_id?: string } | null;
}

/**
 * نوع الإشعار الوحيد المدعوم بسجل طلب قابل للقرار في hub.line_send_requests.
 * إشعارات access_request القديمة (من /api/access-requests) تُنشأ كإشعارات فقط
 * بلا سجل طلب خلفها — لا يمكن اتخاذ قرار عليها، فلا تُعرض لها أزرار ميتة.
 * (ASSIGN-FIX: المسار القديم تقاعد نهائياً — 410 ولا يكتب شيئاً؛ الطلبات
 * الجديدة كلها صفوف حقيقية في نظام الطلبات الموحد.)
 */
export const DECIDABLE_NOTIFICATION_KIND = 'permission_request';

export function isDecidableKind(kind: string): boolean {
  return kind === DECIDABLE_NOTIFICATION_KIND;
}

/** استخراج request_id من رابط الإشعار (/module/notifications?request_id=...&chat=...) */
export function extractRequestId(link?: string | null): string | null {
  if (!link) return null;
  const m = link.match(/[?&]request_id=([^&#]+)/);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/** معرّف الطلب المرتبط بإشعار: من meta إن وُجد، وإلا من الرابط */
export function notificationRequestId(n: NotificationLike): string | null {
  return n.meta?.request_id || extractRequestId(n.link);
}

/** مجموعة معرّفات الطلبات المعلّقة فعلاً وقابلة للقرار (المنتهية مستبعدة) */
export function pendingIdSet(requests: Pick<PendingRequest, 'id' | 'status' | 'created_at' | 'expired'>[]): Set<string> {
  return new Set(
    requests.filter((r) => r.status === 'pending' && !isRequestExpired(r)).map((r) => r.id)
  );
}

/**
 * هل يظهر زرّا الموافقة/الرفض على هذا الإشعار؟
 * نعم فقط إن كان نوعه قابلاً للقرار وطلبُه ما زال معلّقاً في القاعدة.
 * read_at لا يدخل في الحساب إطلاقاً (إصلاح FIX-OPS).
 */
export function isNotificationActionable(n: NotificationLike, pendingIds: Set<string>): boolean {
  if (!isDecidableKind(n.kind)) return false;
  const rid = notificationRequestId(n);
  return !!rid && pendingIds.has(rid);
}

/** عدّاد تبويب «طلبات بانتظار قرارك» — من الطلبات نفسها لا من الإشعارات، والمنتهية لا تُعدّ */
export function countPendingRequests(requests: Pick<PendingRequest, 'status' | 'created_at' | 'expired'>[]): number {
  return requests.filter((r) => r.status === 'pending' && !isRequestExpired(r)).length;
}

/**
 * جلب الطلبات المعلّقة من الخادم.
 * يعيد null عندما لا يكون المستخدم معتمِداً (403 من الخادم) أو عند أي فشل —
 * فتُخفى واجهة القرار بدل عرض أزرار لا تعمل.
 */
export async function fetchPendingRequests(): Promise<PendingRequest[] | null> {
  try {
    const res = await fetch('/api/permission-requests?pending=1', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data.requests) ? (data.requests as PendingRequest[]) : null;
  } catch {
    return null;
  }
}

/** اتخاذ القرار عبر API الطلبات القائم — الأثر (الإسناد/الإشعار) يطبّقه الخادم */
export async function decidePermissionRequest(
  requestId: string,
  decision: 'approved' | 'rejected'
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/permission-requests', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'decide', request_id: requestId, decision }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json.success) return { ok: true };
    return { ok: false, error: json.error || 'فشل اتخاذ القرار' };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'فشل الاتصال بالخادم' };
  }
}
