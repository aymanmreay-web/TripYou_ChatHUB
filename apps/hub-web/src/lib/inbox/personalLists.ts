/**
 * WP9 (G27): قوائم الموظف الشخصية في الصندوق — كتم المحادثات بمدة، وعلامات
 * «غير مقروء» اليدوية. تُخزَّن في الخادم (hub.app_settings بمفتاح لكل موظف،
 * بنمط مسودات WP6 حرفياً): الكتم `inbox_mutes:<staff_id>` والعلم
 * `inbox_unread:<staff_id>`، والمفتاح يُشتق من هوية الجلسة في الخادم حصراً.
 * لا localStorage ولا جداول جديدة: الحالة تتبع الموظف عبر أجهزته، وكل موظف
 * يرى قائمتيه وحده.
 *
 * دلالات الكتم (واتساب): المحادثة المكتومة تبقى في «الكل» مع شارة كتم،
 * وتخرج من تبويب «غير مقروءة» وعدّاده لهذا الموظف وحده (الكتم صمتٌ شخصي
 * لا تغيير في بيانات المحادثة). دلالات علم «غير مقروء»: يعيد المحادثة إلى
 * غير المقروءة لهذا الموظف (عدّاد 1 على الأقل) حتى يفتحها — الفتح يمسح
 * العلم عبر مسار القراءة القائم نفسه.
 */

export const MUTES_KEY_PREFIX = 'inbox_mutes:';
export const UNREAD_KEY_PREFIX = 'inbox_unread:';
export const MAX_PERSONAL_ENTRIES = 2000;

/** قيمة الكتم الدائم (بلا انتهاء) */
export const MUTE_ALWAYS = 'always';

export type MuteDuration = '8h' | 'week' | 'always';
export const MUTE_DURATIONS: MuteDuration[] = ['8h', 'week', 'always'];

/** خريطة كتم: chat_jid ← (طابع ISO للانتهاء | 'always') */
export type MuteMap = Record<string, string>;
/** خريطة أعلام غير المقروء: chat_jid ← طابع ISO لوضع العلم */
export type UnreadFlagMap = Record<string, string>;

export function mutesKeyFor(staffId: string): string {
  return `${MUTES_KEY_PREFIX}${staffId}`;
}

export function unreadKeyFor(staffId: string): string {
  return `${UNREAD_KEY_PREFIX}${staffId}`;
}

/** نهاية الكتم لمدة نسبية من لحظة `now` (الدائم = MUTE_ALWAYS) */
export function muteUntilFor(duration: MuteDuration, now: number): string {
  if (duration === 'always') return MUTE_ALWAYS;
  const ms = duration === '8h' ? 8 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  return new Date(now + ms).toISOString();
}

/** هل قيمة كتم مخزّنة سارية عند `now`؟ (منتهية = ليست كتماً) */
export function isMuteActive(until: string | undefined, now: number): boolean {
  if (!until) return false;
  if (until === MUTE_ALWAYS) return true;
  const t = Date.parse(until);
  return Number.isFinite(t) && t > now;
}

function normalizeStringMap(value: any): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof k !== 'string' || !k.includes('@')) continue;
    if (typeof v !== 'string' || !v) continue;
    out[k] = v;
  }
  return out;
}

export function normalizeMuteMap(value: any, now: number): MuteMap {
  const raw = normalizeStringMap(value);
  const out: MuteMap = {};
  for (const [k, v] of Object.entries(raw)) {
    if (isMuteActive(v, now)) out[k] = v;
  }
  return out;
}

export function normalizeUnreadFlagMap(value: any): UnreadFlagMap {
  return normalizeStringMap(value);
}

/** تطبيق تحديثات كتم دفعة واحدة: قيمة null = إلغاء الكتم. يعيد خريطة جديدة منقّاة من المنتهي. */
export function applyMuteEntries(
  map: MuteMap,
  entries: Record<string, string | null>,
  now: number
): MuteMap {
  const next: MuteMap = { ...normalizeMuteMap(map, now) };
  for (const [jid, until] of Object.entries(entries)) {
    if (until === null) delete next[jid];
    else if (isMuteActive(until, now)) next[jid] = until;
  }
  return capMap(next);
}

/** تطبيق تحديثات أعلام غير المقروء: قيمة null = مسح العلم. */
export function applyUnreadEntries(
  map: UnreadFlagMap,
  entries: Record<string, string | null>
): UnreadFlagMap {
  const next: UnreadFlagMap = { ...map };
  for (const [jid, at] of Object.entries(entries)) {
    if (at === null) delete next[jid];
    else next[jid] = at;
  }
  return capMap(next);
}

function capMap<T>(map: Record<string, T>): Record<string, T> {
  const keys = Object.keys(map);
  if (keys.length <= MAX_PERSONAL_ENTRIES) return map;
  const out: Record<string, T> = {};
  for (const k of keys.slice(keys.length - MAX_PERSONAL_ENTRIES)) out[k] = map[k];
  return out;
}

/**
 * تحقق من جسم تحديث دفعة (كتم/غير مقروء): { entries: { [chat_jid]: string | null } }.
 * قيم الكتم المقبولة: 'always' أو طابع ISO صالح؛ قيم العلم: أي طابع ISO.
 */
export function validateEntriesInput(
  body: any,
  kind: 'mute' | 'unread'
): { ok: true; entries: Record<string, string | null> } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'جسم الطلب غير صالح' };
  const raw = body.entries;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'entries مطلوبة' };
  }
  const entries: Record<string, string | null> = {};
  for (const [jid, v] of Object.entries(raw)) {
    if (!jid.includes('@')) return { ok: false, error: 'معرّف محادثة غير صالح' };
    if (v === null) {
      entries[jid] = null;
      continue;
    }
    if (typeof v !== 'string' || !v) return { ok: false, error: 'قيمة غير صالحة' };
    if (kind === 'mute' && v !== MUTE_ALWAYS && !Number.isFinite(Date.parse(v))) {
      return { ok: false, error: 'قيمة كتم غير صالحة' };
    }
    if (kind === 'unread' && !Number.isFinite(Date.parse(v))) {
      return { ok: false, error: 'قيمة علم غير صالحة' };
    }
    entries[jid] = v;
  }
  if (Object.keys(entries).length === 0) return { ok: false, error: 'لا تحديثات في الطلب' };
  if (Object.keys(entries).length > 1000) return { ok: false, error: 'الدفعة أكبر من المسموح' };
  return { ok: true, entries };
}
