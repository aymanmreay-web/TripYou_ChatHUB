/** تحقق مدخلات سلة المحذوفات (HUB-103) — صارم، ورسائل عربية. */
import { TRASH_ENTITY_TYPES, TRASH_STATES, type TrashEntityType, type TrashListFilters, type TrashState } from './types';

const UUID_RE = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function isUuid(v: unknown): v is string {
  return typeof v === 'string' && UUID_RE.test(v);
}

export type ListQueryResult = { ok: true; value: Required<Omit<TrashListFilters, 'entity_type' | 'state' | 'search'>> & Pick<TrashListFilters, 'entity_type' | 'state' | 'search'> } | { ok: false; error: string };

export function validateTrashListQuery(sp: URLSearchParams): ListQueryResult {
  const entity = sp.get('entity_type');
  if (entity && !(TRASH_ENTITY_TYPES as readonly string[]).includes(entity)) {
    return { ok: false, error: 'نوع العنصر غير صالح' };
  }
  const state = sp.get('state');
  if (state && !(TRASH_STATES as readonly string[]).includes(state)) {
    return { ok: false, error: 'حالة العنصر غير صالحة' };
  }
  const searchRaw = sp.get('search')?.trim() || undefined;
  if (searchRaw && searchRaw.length > 100) return { ok: false, error: 'نص البحث طويل جداً' };
  const page = Math.max(1, Math.floor(Number(sp.get('page')) || 1));
  const pageSizeRaw = Math.floor(Number(sp.get('page_size')) || 20);
  const page_size = Math.min(100, Math.max(1, pageSizeRaw));
  return {
    ok: true,
    value: {
      entity_type: (entity as TrashEntityType) || undefined,
      state: (state as TrashState) || undefined,
      search: searchRaw,
      page,
      page_size,
    },
  };
}

/** هل هذا خطأ «الجدول غير موجود» من Postgres؟ (المقترح لم يُطبَّق بعد) */
export function isMissingRelationError(err: unknown): boolean {
  const e = err as any;
  if (!e) return false;
  if (e.code === '42P01') return true;
  const msg = String(e.message || '');
  return /does not exist/i.test(msg) && /relation|table/i.test(msg) || /relation .* does not exist/i.test(msg);
}

export const TRASH_NOT_APPLIED_ERROR =
  'سلة المحذوفات غير مفعّلة بعد — بانتظار تطبيق مقترح قاعدة البيانات HUB-103 من المنسق';
