/**
 * تسميات WhatsApp Business (FIX-TAGS) — تطبيع حمولات Evolution API وبناء
 * ارتباطات (تسمية ↔ محادثة). دوال نقية قابلة للاختبار؛ الاستدعاءات الفعلية
 * في app/api/tags/whatsapp/route.ts.
 *
 * حقائق Evolution API v2 المستخدمة هنا:
 *  - GET /label/findLabels/{instance} → قائمة التسميات (id, name, color).
 *  - POST /chat/findChats/{instance} → المحادثات، وقد يحمل كلٌّ منها حقل
 *    labels (مصفوفة معرّفات أو كائنات) حسب إصدار الخادم — نتعامل مع كل
 *    الأشكال، وغياب الحقل يعني «لا ارتباطات متاحة من هذا الإصدار».
 */

/** لوحة ألوان تسميات واتساب (تُستخدم فقط إن أعاد الخادم اللون كرقم فهرسي) */
export const WA_LABEL_COLORS: string[] = [
  '#ff8a65', '#ffb74d', '#fff176', '#aed581', '#81c784',
  '#4db6ac', '#4fc3f7', '#64b5f6', '#7986cb', '#ba68c8',
  '#f06292', '#a1887f', '#e0e0e0', '#90a4ae', '#ff7043',
  '#ffca28', '#ec407a', '#ab47bc', '#26a69a', '#78909c',
];

export const WA_LABEL_FALLBACK_COLOR = '#8b5cf6';

export interface WaLabel {
  /** معرّف التسمية عند واتساب/Evolution كما هو */
  id: string;
  name: string;
  color: string;
}

function colorFromRaw(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim()) {
    const s = raw.trim();
    if (s.startsWith('#')) return s;
    // TAGS-V3: Evolution يعيد اللون غالباً كرقم فهرسي داخل نص ("1"، "13") —
    // تحويله إلى «#1» كان ينتج لوناً غير صالح؛ الرقم النصي = فهرس اللوحة.
    if (/^\d+$/.test(s)) {
      return WA_LABEL_COLORS[Number.parseInt(s, 10) % WA_LABEL_COLORS.length];
    }
    return `#${s}`;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return WA_LABEL_COLORS[Math.abs(Math.trunc(raw)) % WA_LABEL_COLORS.length];
  }
  return WA_LABEL_FALLBACK_COLOR;
}

/** اسم بديل صادق للتسميات التي تصل من واتساب بلا اسم (مسافات فقط أو فارغة) */
export const WA_UNNAMED_LABEL = 'تسمية واتساب بلا اسم';

/** تطبيع تسمية واحدة من أي شكل يعيده Evolution — null إن غاب المعرّف فقط.
 *  TAGS-V3: أسماء فارغة/مسافات في المصدر (حالة حية مثبتة على الخطوط الثلاثة)
 *  لم تعد تُسقِط التسمية ولا تترك بطاقتها بلا اسم: تُحفَظ باسم بديل واضح. */
export function normalizeWaLabel(raw: any): WaLabel | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.id ?? raw.labelId ?? raw.label_id;
  if (id === undefined || id === null) return null;
  const rawName = raw.name ?? raw.labelName ?? raw.title;
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  return { id: String(id), name: name || WA_UNNAMED_LABEL, color: colorFromRaw(raw.color) };
}

export function normalizeWaLabels(payload: any): WaLabel[] {
  const arr = Array.isArray(payload)
    ? payload
    : payload?.labels ?? payload?.response ?? payload?.data ?? [];
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: WaLabel[] = [];
  for (const item of arr) {
    const l = normalizeWaLabel(item);
    if (l && !seen.has(l.id)) {
      seen.add(l.id);
      out.push(l);
    }
  }
  return out;
}

/** استخراج معرّفات التسميات من كائن محادثة واحد بأي شكل معروف */
export function extractChatLabelIds(chat: any): string[] {
  const raw = chat?.labels ?? chat?.labelIds ?? chat?.label_ids;
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' || typeof item === 'number') out.push(String(item));
    else if (item && typeof item === 'object') {
      const id = item.id ?? item.labelId ?? item.label_id;
      if (id !== undefined && id !== null) out.push(String(id));
    }
  }
  return Array.from(new Set(out));
}

export interface LabelAssociation {
  conversation_id: string;
  whatsapp_label_id: string;
  chat_jid: string;
}

/**
 * بناء الارتباطات: لكل محادثة من Evolution تحمل تسميات، نطابقها بصف
 * hub.conversations عبر chat_jid (نفس الخط حصراً — يبنيه المستدعي).
 * التسميات غير المعروفة (غير المزامنة) تُتجاهل بصمت.
 */
export function buildLabelAssociations(
  chats: any[],
  knownLabelIds: Set<string>,
  conversationIdByJid: Map<string, string>
): LabelAssociation[] {
  const out: LabelAssociation[] = [];
  const seen = new Set<string>();
  for (const chat of Array.isArray(chats) ? chats : []) {
    const jid = chat?.remoteJid ?? chat?.id ?? chat?.jid;
    if (!jid) continue;
    const convId = conversationIdByJid.get(String(jid));
    if (!convId) continue;
    for (const labelId of extractChatLabelIds(chat)) {
      if (!knownLabelIds.has(labelId)) continue;
      const dedupe = `${convId}|${labelId}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      out.push({ conversation_id: convId, whatsapp_label_id: labelId, chat_jid: String(jid) });
    }
  }
  return out;
}
