/**
 * مطابقة أرقام الهاتف متعددة الصيغ + حلّ معرّفات @lid — WP7 (G26).
 *
 * المشكلة: المحادثة الفردية قد تصل بمعرّف مشفّر `XXXX@lid` لا يحمل رقماً،
 * بينما الجهة محفوظة برقمها الحقيقي (`963…@s.whatsapp.net` /
 * primary_phone_e164). المطابقة الحرفية وحدها تقول «غير محفوظة» كذباً.
 *
 * الحل بطبقتين نقيّتين هنا (تُختبَران بلا قاعدة):
 * 1) phoneVariants: كل الصيغ المكافئة لرقم ما (دولية/محلية) لمقارنة
 *    الأرقام المخزّنة بصيغ مختلفة: `09…` ↔ `+963…`، `05…` ↔ `+966…`.
 * 2) phonesMatch: تقاطع مجموعتي الصيغ.
 * أما حلّ الـ lid نفسه إلى رقم فيحتاج بيانات الأعضاء/الجهات — يتم في
 * مسار /api/contacts/check فوق hub.whatsapp_group_members وhub.contacts،
 * ثم تُستخدم هذه الدوال للمطابقة النهائية.
 */

/** رموز دول تُعرف صيغتها المحلية (مفتاح دولي بلا + ← بادئة محلية) */
const LOCAL_TRUNK_COUNTRIES: Record<string, string> = {
  '963': '0', // سوريا: 09… ↔ +963 9…
  '966': '0', // السعودية: 05… ↔ +966 5…
};

/** أرقام فقط من أي نص (يُسقِط + والمسافات والأقواس) */
export function digitsOnly(v: string | null | undefined): string {
  return (v || '').replace(/\D/g, '');
}

/** هل المعرّف معرّف واتساب مشفّر (@lid)؟ أرقامه ليست رقم هاتف أبداً */
export function isLidJid(jid: string | null | undefined): boolean {
  return !!jid && jid.trim().endsWith('@lid');
}

/** هل المعرّف مجموعة؟ */
export function isGroupJid(jid: string | null | undefined): boolean {
  return !!jid && jid.trim().endsWith('@g.us');
}

/**
 * الجزء الرقمي من معرّف هاتف حقيقي (`963…@s.whatsapp.net` ← `963…`).
 * يعيد '' للمجموعات وللمشفّرات — أرقامهما ليست أرقام هواتف.
 */
export function phoneDigitsFromJid(jid: string | null | undefined): string {
  if (!jid) return '';
  const t = jid.trim();
  if (isLidJid(t) || isGroupJid(t)) return '';
  return digitsOnly(t.split('@')[0]);
}

/**
 * كل الصيغ الرقمية المكافئة لرقم مُدخَل (بلا +):
 * - كما هو، وبلا بادئة الاتصال الدولي 00.
 * - محلي يبدأ بـ 0 في دولة معروفة ← الصيغة الدولية (باستبدال الـ 0 برمز الدولة).
 * - دولي يبدأ برمز دولة معروفة ← الصيغة المحلية (بإضافة الـ 0 قبل الباقي).
 * الصيغ تُرجَع مفرَّدة وبلا أي رموز غير رقمية.
 */
export function phoneVariants(raw: string | null | undefined): string[] {
  let d = digitsOnly(raw);
  if (!d) return [];
  if (d.startsWith('00')) d = d.slice(2);
  const out = new Set<string>([d]);
  for (const [cc, trunk] of Object.entries(LOCAL_TRUNK_COUNTRIES)) {
    if (d.startsWith(trunk) && !d.startsWith(cc) && d.length >= 9) {
      // محلي: 09… ← 9639…
      out.add(cc + d.slice(trunk.length));
    }
    if (d.startsWith(cc)) {
      // دولي: 9639… ← 09…
      const rest = d.slice(cc.length);
      if (rest && !rest.startsWith(trunk)) out.add(trunk + rest);
    }
  }
  return Array.from(out);
}

/** هل يطابق الرقمان بعضهما في أي صيغة مكافئة؟ */
export function phonesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const va = phoneVariants(a);
  if (va.length === 0) return false;
  const sb = new Set(phoneVariants(b));
  return va.some((v) => sb.has(v));
}

/** عرض الرقم بصيغة دولية موحّدة (+…) إن عُرفت أرقامه، وإلا كما هو */
export function formatE164(raw: string | null | undefined): string | null {
  const d = digitsOnly(raw);
  if (!d) return null;
  return `+${d}`;
}

/**
 * الرقم الحقيقي لمحادثة من حمولة Evolution (قاعدة المالك 2026-12-01
 * 21:16: أرقام المعرّف المشفّر ليست رقماً ولا تُعرَض ولا تُحفَظ أبداً):
 * - مجموعة ← null (لا رقم هاتف لجهة مجموعة).
 * - معرّف هاتف حقيقي (@s.whatsapp.net) ← أرقامه.
 * - معرّف مشفّر (@lid) ← أرقام المعرّف البديل (remoteJidAlt /
 *   participantAlt) إن كان معرّف هاتف حقيقياً، وإلا null — الغياب
 *   الصادق خير من رقم مختلَق.
 * يعيد الأرقام فقط (بلا +) أو null.
 */
export function realPhoneDigitsFromChat(
  jid: string | null | undefined,
  altJid?: string | null | undefined
): string | null {
  if (!jid || isGroupJid(jid)) return null;
  // قنوات/بث/معرّفات نظام: أرقامها ليست هاتفاً
  if (!jid.endsWith('@s.whatsapp.net') && !isLidJid(jid)) return null;
  if (!isLidJid(jid)) {
    const d = phoneDigitsFromJid(jid);
    return d || null;
  }
  const alt = (altJid || '').trim();
  if (alt && !isLidJid(alt) && !isGroupJid(alt)) {
    const d = phoneDigitsFromJid(alt);
    if (d) return d;
  }
  return null;
}

/**
 * هل «رقم» مخزّن ما هو في الحقيقة أرقام معرّف مشفّر؟ (صف جهة حُفظ
 * قبل إصلاح الرقم الحقيقي: primary_phone_e164 يساوي أرقام wa_jid
 * المشفّر). تُستخدَم لحجب الرقم المزيّف عن العرض/الحلّ دون مسح بيانات.
 */
export function isAltIdDigits(
  phone: string | null | undefined,
  jid: string | null | undefined
): boolean {
  if (!isLidJid(jid)) return false;
  const pd = digitsOnly(phone);
  if (!pd) return false;
  return pd === digitsOnly((jid || '').split('@')[0]);
}
