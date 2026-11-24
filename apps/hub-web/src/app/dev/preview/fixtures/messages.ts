/**
 * رسائل ثابتة لحزام المعاينة WP0 — خطة التنفيذ v2، القسم 3-أ.
 *
 * مجموعتان: محادثة المجموعة (مرسلون متعددون) ومحادثة فردية، وتغطيان
 * الأنواع المطلوبة: نص عربي / إنجليزي / مختلط، عينة تنسيق *عريض*، رابط،
 * صورة، PDF، صوت، رد مقتبس، تفاعل، فشل إرسال، محذوفة، رسالة نظام، توقيع.
 *
 * ملاحظات صدق عن سلوك اليوم (هي جوهر الخط المرجعي):
 * - التفاعل (ما قبل WP6): كان يُقرأ كنص مستقل (الفجوة G19). بعد WP6
 *   يُطوى على هدفه — الشكل أدناه يعكس ما بعد WP6: رقاقات reactions على
 *   الرسالة المستهدفة، ولا فقاعة مستقلة للرمز.
 * - المحذوفة (ما قبل WP6): لم يكن لها تمثيل مخصص (الفجوة G20). بعد WP6
 *   شاهدة is_deleted بلا محتوى.
 * - المحوّلة: وسم is_forwarded من contextInfo (WP6).
 * - رسالة النظام: تحمل العلم الإضافي is_system الذي تتعرف عليه دالة
 *   التجميع، ولا رسم مخصص لها في الفقاعة اليوم.
 * - التوقيع بالشكل المعتمد من composeSignature:
 *   «الاسم · ● · واتساب اسم-الخط».
 */
import type { ChatMessage } from '../../../../types';

const GROUP_JID = '120363040000000001@g.us';
const DIRECT_JID = '966551234567@s.whatsapp.net';
const STAFF_SIGNATURE = 'م. أيمن مريعي · ● · واتساب المبيعات 1';

/** صورة ثابتة مضمّنة (SVG) حتى تُرسم دون أي شبكة. */
const FIXTURE_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#2b3a55"/><circle cx="500" cy="90" r="42" fill="#f5c04e"/><path d="M0 400 L200 220 L340 330 L470 200 L640 340 L640 400 Z" fill="#3f5a86"/><text x="320" y="385" font-family="sans-serif" font-size="22" fill="#dbe6f5" text-anchor="middle">Antalya — fixture image</text></svg>`
  );

/** مقطع صوتي صامت قصير (WAV) حتى لا يطلب المشغّل أي شبكة. */
const FIXTURE_AUDIO =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

let seq = 0;
function msg(partial: Partial<ChatMessage> & Pick<ChatMessage, 'direction' | 'body' | 'sender_name'>): ChatMessage {
  seq += 1;
  const minute = 14 * 60 + seq; // أوقات عرض متدرجة 14:01+
  const hh = String(Math.floor(minute / 60)).padStart(2, '0');
  const mm = String(minute % 60).padStart(2, '0');
  return {
    id: `fx-msg-${seq}`,
    conversation_id: '',
    chat_jid: '',
    media_type: 'text',
    status: partial.direction === 'out' ? 'read' : 'delivered',
    line_id: 'line-02',
    created_at: `${hh}:${mm}`,
    ts: Date.now() - (60 - seq) * 60 * 1000,
    ...partial,
  };
}

/** رسائل محادثة المجموعة — مرسلون متعددون وكل الأنواع. */
export const FIXTURE_GROUP_MESSAGES: ChatMessage[] = [
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'أحمد الشريف', key_participant: '966551110001@s.whatsapp.net',
    body: 'السلام عليكم، هل ما زالت رحلة أنطاليا متاحة في نهاية الشهر؟ نحن 4 أشخاص ونفضّل فندقاً قريباً من الشاطئ',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'أحمد الشريف', key_participant: '966551110001@s.whatsapp.net',
    body: 'وهل السعر يشمل النقل من المطار؟',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'out',
    sender_name: 'أنا',
    body: 'أهلاً بكم، نعم الرحلة متاحة، والسعر يشمل النقل من المطار ذهاباً وإياباً',
    signature: STAFF_SIGNATURE,
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'Sara', key_participant: '966551110002@s.whatsapp.net',
    body: 'Hi, could you please send the hotel names in English? We want to check the reviews first',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'خالد المنصور', key_participant: '966551110003@s.whatsapp.net',
    body: 'تم تأكيد الحجز *بنجاح* ورقم التأكيد *TY-2481* — أرسلوا التفاصيل من فضلكم',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'أحمد الشريف', key_participant: '966551110001@s.whatsapp.net',
    body: 'وجدت هذا العرض على موقعكم https://tripyou.example/offers/antalya هل ينطبق علينا؟ شكراً',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'Sara', key_participant: '966551110002@s.whatsapp.net',
    media_type: 'image', media_url: FIXTURE_IMAGE,
    body: 'هذه صورة الفندق الذي نقترحه',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'out',
    sender_name: 'أنا', media_type: 'document',
    file_name: 'عرض-سعر-أنطاليا.pdf', file_size: '240 KB',
    body: 'عرض-سعر-أنطاليا.pdf',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'خالد المنصور', key_participant: '966551110003@s.whatsapp.net',
    media_type: 'audio', media_url: FIXTURE_AUDIO, body: '',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'out',
    sender_name: 'أنا',
    body: 'نعم ينطبق عليكم، وسأضيف خصم المجموعات قبل إرسال الفاتورة',
    reply_to: { id: 'fx-msg-6', sender_name: 'أحمد الشريف', body: 'وجدت هذا العرض على موقعكم https://tripyou.example/offers/antalya هل ينطبق علينا؟ شكراً' },
    signature: STAFF_SIGNATURE,
    // WP6: تفاعلات مطوية على هذه الرسالة (رقاقات تحت الفقاعة)
    reactions: [
      { emoji: '❤️', count: 2, mine: false, names: ['Sara', 'أحمد الشريف'] },
      { emoji: '👍', count: 1, mine: true, names: ['أنت'] },
    ],
  }),
  msg({
    // WP6: محذوفة للجميع — شاهدة بلا محتوى
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'أحمد الشريف', key_participant: '966551110001@s.whatsapp.net',
    body: '', is_deleted: true,
  }),
  msg({
    // WP6: رسالة محوّلة — وسم «محوّلة»
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'Sara', key_participant: '966551110002@s.whatsapp.net',
    body: 'عرض الفندق الثاني وصلني من صديقة — أرسلته لكم كما هو للمراجعة',
    is_forwarded: true,
  }),
  msg({
    // رسالة نظام — علم is_system بلا رسم مخصص اليوم
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: '', body: 'انضم خالد المنصور إلى المجموعة',
    ...({ is_system: true } as Partial<ChatMessage>),
  }),
  msg({
    // فشل إرسال صادر
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'out',
    sender_name: 'أنا', status: 'failed',
    body: 'أرسلت لكم الفاتورة الأولى، راجعوها من فضلكم',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'in',
    sender_name: 'خالد المنصور', key_participant: '966551110003@s.whatsapp.net',
    body: 'ممتاز، بانتظار تأكيد توفر الغرف المطلة على البحر',
  }),
  msg({
    conversation_id: 'conv-group-trip', chat_jid: GROUP_JID, direction: 'out',
    sender_name: 'أنا',
    body: 'تمام، سأتحقق من توفر الغرف وأرد عليكم خلال دقائق',
    signature: STAFF_SIGNATURE,
  }),
];

/** رسائل المحادثة الفردية — مشهد conversation-only. */
export const FIXTURE_DIRECT_MESSAGES: ChatMessage[] = [
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'in',
    sender_name: 'سارة العمري', line_id: 'line-01',
    body: 'مرحباً، أرغب بحجز رحلة عائلية إلى إسطنبول لمدة 5 أيام في إجازة منتصف العام',
  }),
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'out',
    sender_name: 'أنا', line_id: 'line-01',
    body: 'أهلاً سارة، يسعدنا خدمتك. كم عدد المسافرين، وهل تفضّلون فندقاً في السلطان أحمد أم تقسيم؟',
    signature: 'م. أيمن مريعي · ● · واتساب الرقم الرئيسي',
  }),
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'in',
    sender_name: 'سارة العمري', line_id: 'line-01',
    body: 'نحن 5 أشخاص، ونفضّل السلطان أحمد لقربه من المعالم. الميزانية التقريبية 18 ألف ريال',
  }),
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'in',
    sender_name: 'سارة العمري', line_id: 'line-01',
    media_type: 'image', media_url: FIXTURE_IMAGE,
    body: 'هذا الفندق أعجبنا من بحث سابق',
  }),
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'out',
    sender_name: 'أنا', line_id: 'line-01', media_type: 'document',
    file_name: 'برنامج-إسطنبول-5-أيام.pdf', file_size: '512 KB',
    body: 'برنامج-إسطنبول-5-أيام.pdf',
  }),
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'out',
    sender_name: 'أنا', line_id: 'line-01',
    body: 'أعددت لكم برنامجاً ضمن الميزانية، يشمل الطيران والفندق والجولات اليومية',
    reply_to: { id: 'fx-msg-19', sender_name: 'سارة العمري', body: 'نحن 5 أشخاص، ونفضّل السلطان أحمد لقربه من المعالم. الميزانية التقريبية 18 ألف ريال' },
    signature: 'م. أيمن مريعي · ● · واتساب الرقم الرئيسي',
    // WP6: تفاعل العميلة مطوي على هذه الرسالة + تفاعلنا
    reactions: [
      { emoji: '❤️', count: 1, mine: false, names: ['سارة العمري'] },
      { emoji: '👍', count: 1, mine: true, names: ['أنت'] },
    ],
  }),
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'in',
    sender_name: 'سارة العمري', line_id: 'line-01',
    media_type: 'audio', media_url: FIXTURE_AUDIO, body: '',
  }),
  msg({
    // WP6: رسالة حذفتها العميلة للجميع — شاهدة
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'in',
    sender_name: 'سارة العمري', line_id: 'line-01',
    body: '', is_deleted: true,
  }),
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'out',
    sender_name: 'أنا', line_id: 'line-01', status: 'sending',
    body: 'سأرسل رابط الدفع الآن',
  }),
  msg({
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'in',
    sender_name: 'سارة العمري', line_id: 'line-01',
    body: 'شكراً لكم، وصلني العرض وسأراجعه الليلة',
  }),
  msg({
    // WP6: رسالة محوّلة أرسلتها العميلة — وسم «محوّلة»
    conversation_id: 'conv-direct-sara', chat_jid: DIRECT_JID, direction: 'in',
    sender_name: 'سارة العمري', line_id: 'line-01',
    body: 'حوّلت لكم عرضاً وصلني من وكالة أخرى للمقارنة: فندق 5 نجوم بإفطار — 4200 ريال للشخص',
    is_forwarded: true,
  }),
];
