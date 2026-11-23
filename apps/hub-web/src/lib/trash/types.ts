/**
 * أنواع سلة المحذوفات (HUB-103) — تطابق مقترح الجدول hub.trash_registry في
 * coordination/proposals/HUB-103.md (القسم 16 من الخطة الرئيسية).
 * الجداول غير موجودة في القاعدة بعد؛ الكود يتعامل مع غيابها برسالة عربية واضحة.
 */

export const TRASH_ENTITY_TYPES = [
  'conversation',
  'message',
  'contact',
  'task',
  'canned_reply',
  'tag',
  'list',
] as const;
export type TrashEntityType = (typeof TRASH_ENTITY_TYPES)[number];

export const TRASH_ENTITY_LABELS: Record<TrashEntityType, string> = {
  conversation: 'محادثة',
  message: 'رسالة',
  contact: 'جهة اتصال',
  task: 'مهمة',
  canned_reply: 'رد جاهز',
  tag: 'وسم',
  list: 'قائمة',
};

export const TRASH_STATES = ['trashed', 'restored', 'purged'] as const;
export type TrashState = (typeof TRASH_STATES)[number];

export const TRASH_STATE_LABELS: Record<TrashState, string> = {
  trashed: 'في السلة',
  restored: 'مُستعاد',
  purged: 'محذوف نهائياً',
};

/** صف من hub.trash_registry كما يعود من API */
export interface TrashItem {
  id: string;
  entity_type: TrashEntityType;
  entity_id: string;
  chat_jid: string | null;
  title_snapshot: string | null;
  summary: Record<string, unknown> | null;
  deleted_by: string | null;
  deleted_at: string;
  delete_reason: string | null;
  purge_after: string | null;
  state: TrashState;
  restored_by: string | null;
  restored_at: string | null;
  purged_by: string | null;
  purged_at: string | null;
  deleted_by_name?: string | null;
}

export interface TrashListFilters {
  entity_type?: TrashEntityType;
  state?: TrashState;
  search?: string;
  page?: number;
  page_size?: number;
}

export interface TrashListResult {
  data: TrashItem[];
  total: number;
  page: number;
  page_size: number;
}

/** سياسة الاحتفاظ (القسم 16-و): التطهير التلقائي معطّل افتراضياً، والمدة 30 يوماً */
export interface RetentionPolicy {
  retention_days: number;
  auto_purge: boolean;
}

export const RETENTION_DAY_OPTIONS = [7, 30, 90] as const;
export const DEFAULT_RETENTION: RetentionPolicy = { retention_days: 30, auto_purge: false };

/** كلمة التأكيد المكتوبة المطلوبة قبل الحذف النهائي (القسم 16-هـ) */
export const PURGE_TYPED_WORD = 'حذف';
/** صلاحية رمز تأكيد التطهير بالدقائق */
export const PURGE_TOKEN_TTL_MINUTES = 10;
