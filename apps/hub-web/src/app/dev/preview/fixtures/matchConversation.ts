/**
 * تجهيزات بوابة مطابقة الجوال — W-02 نافذة المحادثة (2026-11-27).
 *
 * مرآة حرفية لمحادثة التصميم المعتمد التجريبية «test5» (نفس النصوص
 * والأوقات والمرسلين والخط «المبيعات 2») حتى تُقارن النافذة المبنية
 * بالتصميم على محتوى مكافئ تمامًا — التجهيزات في الحزام فقط، ولا
 * تصل إلى كود الإنتاج.
 *
 * مفاتيح المرسلين اختيرت بحيث تسند دالة senderNameColor لكل مرسل
 * لون التصميم نفسه (أبو أحمد كهرماني، سارة الحربي سماوي، علي طارق
 * زمردي — ألوان التصميم الموثّقة في lib/inbox/senderColor) —
 * تحقق حسابي من تجزئة djb2. ألوان رسوم SVG هنا أسماء CSS لونية
 * (بيانات محتوى توضيحية كما في تجهيزات messages.ts).
 */
import type { ChatMessage } from '../../../../types';
import { FIXTURE_ACTIVE_GROUP_ID, type FixtureConversation } from './conversations';

const MATCH_JID = '120363040000000099@g.us';
const JID_ABU_AHMAD = '966551110007@s.whatsapp.net'; // → كهرماني
const JID_SARA = '966551110001@s.whatsapp.net'; // → سماوي
const JID_ALI = '966551110010@s.whatsapp.net'; // → زمردي

function portrait(bg: string, shirt: string): string {
  return (
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${bg}"/><circle cx="48" cy="38" r="17" fill="peachpuff"/><path d="M14 96c3-20 16-28 34-28s31 8 34 28Z" fill="${shirt}"/></svg>`
    )
  );
}

const AVATAR_ABU_AHMAD = portrait('orange', 'saddlebrown');
const AVATAR_SARA = portrait('deepskyblue', 'navy');
const AVATAR_ALI = portrait('mediumseagreen', 'darkgreen');

const MATCH_GROUP_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="teal"/><circle cx="34" cy="40" r="13" fill="mintcream"/><circle cx="63" cy="40" r="13" fill="paleturquoise"/><path d="M8 96c3-16 12-23 26-23s23 7 26 23M37 96c3-16 12-23 26-23s23 7 26 23" fill="mintcream"/></svg>'
  );

/** صورة الغرفة في رسالة سارة — نسبة 640×424 ≈ 1.51 كما في التصميم. */
const MATCH_ROOM_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="424"><rect width="640" height="424" fill="tan"/><rect x="40" y="40" width="250" height="180" fill="lightblue"/><rect x="40" y="40" width="250" height="180" fill="none" stroke="saddlebrown" stroke-width="8"/><circle cx="540" cy="90" r="26" fill="gold"/><rect y="300" width="640" height="124" fill="sienna"/><rect x="70" y="262" width="500" height="66" rx="12" fill="beige"/><rect x="70" y="238" width="130" height="42" rx="10" fill="ivory"/><rect x="215" y="238" width="130" height="42" rx="10" fill="ivory"/></svg>'
  );

export const MATCH_CONVERSATION: FixtureConversation = {
  id: FIXTURE_ACTIVE_GROUP_ID,
  db_id: '22222222-2222-4222-8222-222222222222',
  chat_jid: MATCH_JID,
  title: 'test5',
  phone_or_jid: MATCH_JID,
  avatar_url: MATCH_GROUP_AVATAR,
  avatar_letter: 't',
  is_group: true,
  participant_count: 4,
  line_id: 'Sells_2',
  line_title: 'المبيعات 2',
  last_message_text: 'تم تأكيد حجز الفندق للعميل، شكرًا لكم جميعًا.',
  last_message_kind: 'text',
  last_message_from_me: false,
  last_message_at: '13:41',
  unread_count: 0,
  tags: [],
  status: 'open',
  assigned_staff_id: 'preview-staff-1',
  assigned_staff_name: 'م. أيمن مريعي',
  is_pinned: false,
};

const startOfToday = new Date();
startOfToday.setHours(0, 0, 0, 0);
const T0 = startOfToday.getTime();
const at = (dayOffset: number, h: number, m: number, s = 0) =>
  T0 + dayOffset * 86400000 + (h * 60 + m) * 60000 + s * 1000;
const hm = (h: number, m: number) =>
  `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

function mmsg(
  n: number,
  partial: Partial<ChatMessage> &
    Pick<ChatMessage, 'direction' | 'body' | 'sender_name'>,
  ts: number,
  displayTime: string,
): ChatMessage {
  return {
    id: `fx-match-${n}`,
    conversation_id: FIXTURE_ACTIVE_GROUP_ID,
    chat_jid: MATCH_JID,
    media_type: 'text',
    status: partial.direction === 'out' ? 'read' : 'delivered',
    line_id: 'Sells_2',
    created_at: displayTime,
    ts,
    ...partial,
  };
}

/** رسائل «test5» التسع بنصوص التصميم وأوقاته حرفيًا. */
export const MATCH_MESSAGES: ChatMessage[] = [
  mmsg(1, {
    direction: 'in', sender_name: 'أبو أحمد', key_participant: JID_ABU_AHMAD,
    sender_avatar_url: AVATAR_ABU_AHMAD,
    body: 'مساء الخير جميعًا، عندي عميل يسأل عن غرفة عائلية في إسطنبول من 12 إلى 15 ديسمبر، هل في توفر؟',
  }, at(-1, 18, 24), hm(18, 24)),
  mmsg(2, {
    direction: 'in', sender_name: 'سارة الحربي', key_participant: JID_SARA,
    sender_avatar_url: AVATAR_SARA,
    body: 'أهلًا أبو أحمد، أتحقق الآن من التوفر وأرجع لك بالسعر خلال دقائق.',
  }, at(-1, 18, 26), hm(18, 26)),
  mmsg(3, {
    direction: 'in', sender_name: 'سارة الحربي', key_participant: JID_SARA,
    sender_avatar_url: AVATAR_SARA,
    media_type: 'image', media_url: MATCH_ROOM_IMAGE,
    body: 'هذه الغرفة المتوفرة — جناح عائلي مطل على المدينة، شامل الفطور.',
  }, at(0, 9, 12, 0), hm(9, 12)),
  mmsg(4, {
    direction: 'in', sender_name: 'سارة الحربي', key_participant: JID_SARA,
    sender_avatar_url: AVATAR_SARA,
    body: 'السعر 3 ليالٍ: 1,240$، والحجز المؤقت متاح حتى مساء اليوم.',
  }, at(0, 9, 12, 40), hm(9, 12)),
  mmsg(5, {
    direction: 'in', sender_name: 'علي طارق', key_participant: JID_ALI,
    sender_avatar_url: AVATAR_ALI,
    body: 'ممتاز، هل يشمل السعر النقل من المطار؟',
  }, at(0, 9, 15), hm(9, 15)),
  mmsg(6, {
    direction: 'out', sender_name: 'أنا',
    body: 'نعم، النقل من المطار مشمول ذهابًا وإيابًا. أرسلت العرض الكامل للعميل.',
  }, at(0, 9, 17, 0), hm(9, 17)),
  mmsg(7, {
    direction: 'out', sender_name: 'أنا',
    body: 'بانتظار تأكيده للدفع قبل انتهاء الحجز المؤقت.',
  }, at(0, 9, 17, 30), hm(9, 17)),
  mmsg(8, {
    direction: 'in', sender_name: 'أبو أحمد', key_participant: JID_ABU_AHMAD,
    sender_avatar_url: AVATAR_ABU_AHMAD,
    body: 'العميل وافق على العرض، سيرسل الدفعة الأولى اليوم إن شاء الله.',
  }, at(0, 13, 38), hm(13, 38)),
  mmsg(9, {
    direction: 'in', sender_name: 'أبو أحمد', key_participant: JID_ABU_AHMAD,
    sender_avatar_url: AVATAR_ABU_AHMAD,
    body: 'تم تأكيد حجز الفندق للعميل، شكرًا لكم جميعًا.',
  }, at(0, 13, 41), hm(13, 41)),
];
