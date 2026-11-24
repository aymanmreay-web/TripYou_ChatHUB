/**
 * اختبارات WP6 (خطة V2 §WP6 — G19–G23): طيّ التفاعلات على الهدف، شاهدة
 * الحذف للجميع (REVOKE)، وسم «محوّلة»، التوحيد العربي للبحث بمواضع أصلية،
 * وخريطة المسودات النقية.
 * التشغيل من جذر المستودع: node tests/inbox/run.mjs
 */
import { mapEvolutionMessages } from '../../apps/hub-web/src/lib/inbox/messageMapping';
import {
  normalizeArabic,
  findMatchesInText,
  findMatchesInMessages,
} from '../../apps/hub-web/src/lib/inbox/searchNormalize';
import { applyDraft, normalizeDraftMap, validateDraftInput } from '../../apps/hub-web/src/lib/inbox/drafts';

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) {
    passed++;
  } else {
    failed++;
    console.error(`✗ ${label}\n  expected: ${e}\n  actual:   ${a}`);
  }
}
function ok(cond: boolean, label: string) {
  eq(cond, true, label);
}

const JID = '963900000000@s.whatsapp.net';
const GJID = '120363040000000001@g.us';
function raw(partial: any): any {
  return { messageTimestamp: 1700000000, ...partial };
}

/* ═══════════════ 1) G19: التفاعلات تُطوى على الهدف ولا تُنشئ فقاعة ═══════════════ */
{
  const out = mapEvolutionMessages(
    [
      raw({ key: { id: 'T1', fromMe: false }, message: { conversation: 'أهلاً بالحجز' }, pushName: 'عميل' }),
      raw({ key: { id: 'R1', fromMe: false }, message: { reactionMessage: { key: { id: 'T1', remoteJid: JID }, text: '❤️' } }, pushName: 'عميل' }),
      raw({ key: { id: 'R2', fromMe: true }, message: { reactionMessage: { key: { id: 'T1', remoteJid: JID }, text: '❤️' } } }),
      raw({ key: { id: 'R3', fromMe: false }, message: { reactionMessage: { key: { id: 'T1', remoteJid: JID }, text: '👍' } }, pushName: 'عميل' }),
    ],
    JID,
    'Master'
  );
  eq(out.length, 1, 'WP6: التفاعلات لا تُنشئ عناصر رسائل');
  // واحد لكل مشارك: العميل بدّل ❤️ إلى 👍 (الأحدث يلغي السابق)، ونحن ❤️
  eq(out[0].reactions?.length, 2, 'WP6: رقاقة لكل رمز بعد التبديل');
  const heart = out[0].reactions?.find((r) => r.emoji === '❤️');
  const thumb = out[0].reactions?.find((r) => r.emoji === '👍');
  eq(heart?.count, 1, 'WP6: قلبنا واحد فقط (تبديل العميل أزال قلبه)');
  eq(heart?.mine, true, 'WP6: تفاعلنا ضمن الرقاقة (mine)');
  eq(thumb?.count, 1, 'WP6: إبهام العميل الأحدث باقٍ');
  eq(thumb?.mine, false, 'WP6: إبهام العميل ليس تفاعلنا');
}
{
  // إزالة التفاعل: رمز فارغ من نفس المشارك يمحو تفاعله
  const out = mapEvolutionMessages(
    [
      raw({ key: { id: 'T1', fromMe: false }, message: { conversation: 'نص' }, pushName: 'عميل' }),
      raw({ key: { id: 'R1', fromMe: false }, message: { reactionMessage: { key: { id: 'T1' }, text: '😂' } }, pushName: 'عميل' }),
      raw({ key: { id: 'R2', fromMe: false }, message: { reactionMessage: { key: { id: 'T1' }, text: '' } }, pushName: 'عميل' }),
    ],
    JID,
    'Master'
  );
  eq(out[0].reactions, undefined, 'WP6: الرمز الفارغ يزيل التفاعل');
}
{
  // مجموعات: مشاركان مختلفان (participant) برمزين مختلفين
  const out = mapEvolutionMessages(
    [
      raw({ key: { id: 'G1', fromMe: false, participant: '111@s.whatsapp.net' }, message: { conversation: 'سؤال' }, pushName: 'أ' }),
      raw({ key: { id: 'R1', fromMe: false, participant: '222@s.whatsapp.net' }, message: { reactionMessage: { key: { id: 'G1' }, text: '👍' } }, pushName: 'ب' }),
      raw({ key: { id: 'R2', fromMe: false, participant: '333@s.whatsapp.net' }, message: { reactionMessage: { key: { id: 'G1' }, text: '😮' } }, pushName: 'ج' }),
    ],
    GJID,
    'Master'
  );
  eq(out.length, 1, 'WP6/مجموعة: فقاعة واحدة');
  eq(out[0].reactions?.map((r) => r.emoji).sort(), ['👍', '😮'], 'WP6/مجموعة: رقاقتان لمشاركين مختلفين');
  // تفاعل على هدف غير موجود في النافذة: يُسقَط بصمت
  const orphan = mapEvolutionMessages(
    [raw({ key: { id: 'R9', fromMe: false }, message: { reactionMessage: { key: { id: 'MISSING' }, text: '❤️' } }, pushName: 'عميل' })],
    JID,
    'Master'
  );
  eq(orphan.length, 0, 'WP6: تفاعل يتيم لا يظهر كفقاعة');
}

/* ═══════════════ 2) G20: الحذف للجميع شاهدة بلا محتوى ═══════════════ */
{
  const out = mapEvolutionMessages(
    [
      raw({ key: { id: 'D1', fromMe: false }, message: { conversation: 'سرّي' }, pushName: 'عميل' }),
      raw({ key: { id: 'P1', fromMe: false }, message: { protocolMessage: { type: 0, key: { id: 'D1' } } } }),
      raw({ key: { id: 'D2', fromMe: false }, message: { conversation: 'يبقى' }, pushName: 'عميل' }),
    ],
    JID,
    'Master'
  );
  eq(out.length, 2, 'WP6: بروتوكول الحذف لا يُنشئ فقاعة');
  eq(out[0].is_deleted, true, 'WP6: الهدف موسوم محذوفاً');
  eq(out[0].body, '', 'WP6: محتوى المحذوفة مُفرَّغ');
  eq(out[1].is_deleted, undefined, 'WP6: غير المستهدفة سليمة');
}

/* ═══════════════ 3) وسم «محوّلة» ═══════════════ */
{
  const out = mapEvolutionMessages(
    [
      raw({
        key: { id: 'F1', fromMe: false },
        message: { extendedTextMessage: { text: 'عرض', contextInfo: { isForwarded: true, forwardingScore: 2 } } },
        pushName: 'عميل',
      }),
      raw({ key: { id: 'F2', fromMe: false }, message: { conversation: 'عادية' }, pushName: 'عميل' }),
    ],
    JID,
    'Master'
  );
  eq(out[0].is_forwarded, true, 'WP6: isForwarded يُلتقط من السياق');
  eq(out[1].is_forwarded, undefined, 'WP6: العادية بلا وسم');
}

/* ═══════════════ 4) G22: التوحيد العربي والبحث بمواضع أصلية ═══════════════ */
{
  eq(normalizeArabic('السَّلَامُ عَلَيْكُم'), 'السلام عليكم', 'WP6: إزالة التشكيل');
  eq(normalizeArabic('أهلاً وسهلاً'), 'اهلا وسهلا', 'WP6: ألف وتنوين وتاء مربوطة');
  eq(normalizeArabic('مستشفى'), 'مستشفي', 'WP6: ألف مقصورة → ياء');
  eq(normalizeArabic('رقم ١٢٣ و ٤٥'), 'رقم 123 و 45', 'WP6: أرقام مشرقية → لاتينية');
  const body = 'الحجز مُؤكَّد غداً';
  const ms = findMatchesInText(body, 'مؤكد');
  eq(ms.length, 1, 'WP6: تطابق رغم التشكيل والهمزة');
  eq(body.slice(ms[0].start, ms[0].end), 'مُؤكَّد', 'WP6: الموضع على النص الأصلي صحيح');
  const many = findMatchesInMessages(
    [
      { id: 'a', body: 'فندق في أنطاليا' },
      { id: 'b', body: 'لا شيء هنا' },
      { id: 'c', body: 'أنطاليا مجدداً وأنطاليا دائماً' },
    ],
    'انطاليا'
  );
  eq(many.map((m) => m.messageId), ['a', 'c', 'c'], 'WP6: تطابقات عبر الرسائل بالترتيب');
  eq(findMatchesInText('نص', '  ').length, 0, 'WP6: استعلام فارغ = لا تطابقات');
}

/* ═══════════════ 5) المسودات النقية ═══════════════ */
{
  eq(normalizeDraftMap(null), {}, 'WP6: مسودات فارغة من لا قيمة');
  eq(normalizeDraftMap({ a: 'نص', b: 5, c: '' }), { a: 'نص' }, 'WP6: تطبيع يبقي النصوص غير الفارغة فقط');
  const m1 = applyDraft({}, 'x@g.us', 'مسودة');
  eq(m1, { 'x@g.us': 'مسودة' }, 'WP6: إضافة مسودة');
  eq(applyDraft(m1, 'x@g.us', ''), {}, 'WP6: نص فارغ يحذف المسودة');
  ok(validateDraftInput({ chat_jid: 'a@s.whatsapp.net', text: 'هلا' }).ok, 'WP6: إدخال مسودة صالح');
  eq(validateDraftInput({ chat_jid: 'bad', text: 'هلا' }).ok, false, 'WP6: معرّف محادثة مرفوض');
}

console.log(`WP6 pure: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
