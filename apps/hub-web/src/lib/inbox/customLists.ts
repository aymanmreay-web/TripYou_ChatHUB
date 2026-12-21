/**
 * قوائم المحادثات المخصصة (مطابقة واتساب — بند 5): قوائم مسمّاة
 * ينشئها المدير/الموظفون، تُضاف إليها محادثات بمعرّفها الموحّد
 * chat_jid (المجموعة بهويتها المدمجة — نسخ الخطوط كلها محادثة عرض
 * واحدة — والفردية بمعرّفها). القوائم منظور تصفية إضافي يتعايش مع
 * الصناديق والوسوم، ولا تمسّ الوسوم لا تعريفاً ولا بيانات.
 */

export interface CustomListDef {
  id: string;
  name: string;
  created_by: string | null;
  created_at: string;
  item_count: number;
}

export const MAX_LIST_NAME_LEN = 60;
export const MAX_LIST_ITEMS_PER_ADD = 500;

/** تنظيف اسم قائمة والتحقق منه — يرجع الاسم النظيف أو null */
export function normalizeListName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name || name.length > MAX_LIST_NAME_LEN) return null;
  return name;
}

/** تنظيف دفعة معرّفات محادثات للإضافة/الإزالة (إزالة التكرار والفراغات) */
export function normalizeChatJids(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const v of raw) {
    if (typeof v !== 'string') continue;
    const jid = v.trim();
    if (jid) seen.add(jid);
    if (seen.size >= MAX_LIST_ITEMS_PER_ADD) break;
  }
  return Array.from(seen);
}

/** هل المحادثة (بأي من معرّفات عرضها) عضو في مجموعة عضوية القائمة؟ */
export function conversationInList(
  memberJids: ReadonlySet<string>,
  candidateJids: readonly (string | null | undefined)[]
): boolean {
  for (const jid of candidateJids) {
    if (jid && memberJids.has(jid)) return true;
  }
  return false;
}
