/**
 * WP6: مسودات المؤلّف لكل محادثة — تُخزَّن في الخادم (hub.app_settings
 * بمفتاح لكل موظف: inbox_drafts:<staff_id>) بنفس نمط إعدادات المظهر،
 * لا في localStorage: المسودة تتبع الموظف عبر أجهزته وتُقرأ/تُكتب له وحده
 * (المفتاح يُشتق من هوية الجلسة في الخادم، لا من جسم الطلب أبداً).
 */

export const DRAFTS_KEY_PREFIX = 'inbox_drafts:';
export const MAX_DRAFTS_PER_STAFF = 100;
export const MAX_DRAFT_LENGTH = 4000;

export type DraftMap = Record<string, string>;

export function draftsKeyFor(staffId: string): string {
  return `${DRAFTS_KEY_PREFIX}${staffId}`;
}

/** تطبيع قيمة مخزّنة/واردة إلى خريطة مسودات نظيفة (نصوص غير فارغة فقط) */
export function normalizeDraftMap(value: any): DraftMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: DraftMap = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof k !== 'string' || !k) continue;
    if (typeof v !== 'string') continue;
    const text = v.slice(0, MAX_DRAFT_LENGTH);
    if (text) out[k] = text;
  }
  return out;
}

/** تطبيق مسودة واحدة على الخريطة (نص فارغ = حذف المسودة) مع سقف العدد */
export function applyDraft(map: DraftMap, chatJid: string, text: string): DraftMap {
  const next: DraftMap = { ...map };
  const clean = (text || '').slice(0, MAX_DRAFT_LENGTH);
  if (!clean) {
    delete next[chatJid];
    return next;
  }
  next[chatJid] = clean;
  const keys = Object.keys(next);
  if (keys.length > MAX_DRAFTS_PER_STAFF) {
    // إسقاط الأقدم إدراجاً (ترتيب الإدراج محفوظ في كائنات JS)
    for (const k of keys.slice(0, keys.length - MAX_DRAFTS_PER_STAFF)) delete next[k];
  }
  return next;
}

export function validateDraftInput(body: any): { ok: true; chatJid: string; text: string } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'جسم الطلب غير صالح' };
  const chatJid = typeof body.chat_jid === 'string' ? body.chat_jid : '';
  if (!chatJid || !chatJid.includes('@')) return { ok: false, error: 'معرّف المحادثة غير صالح' };
  const text = typeof body.text === 'string' ? body.text : '';
  if (text.length > MAX_DRAFT_LENGTH) return { ok: false, error: 'نص المسودة أطول من المسموح' };
  return { ok: true, chatJid, text };
}
