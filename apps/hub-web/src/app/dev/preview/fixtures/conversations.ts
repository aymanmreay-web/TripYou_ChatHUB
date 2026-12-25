/**
 * بيانات ثابتة (fixtures) لحزام المعاينة WP0 — خطة التنفيذ v2، القسم 3-أ.
 *
 * 12 محادثة تغطي الحالات التي تطلبها الخطة: فردية / مجموعة / مثبتة /
 * غير مقروءة / تنتظر رداً / خط مقطوع، وحالات إضافية من مفردات الحالة
 * الحقيقية (مصعّدة / محلولة / مؤجلة / بلا إسناد / وسوم).
 *
 * ملاحظتان صدق (لا بيانات مختلقة عن قدرات غير موجودة):
 * - «المثبتة»: لا توجد بيانات تثبيت في الإنتاج بعد (الفجوة G28 —
 *   جداول WP8). WP4 صار يرسم قسم «المثبتة» في القائمة من حقل
 *   `is_pinned`، فيظهر القسم في الحزام بهذه الثوابت؛ في الإنتاج يبقى
 *   القسم مخفياً حتى تصل بيانات WP8 (لا يُرسم أبداً بلا مثبتات).
 * - حقول `last_message_kind`/`last_message_from_me` (WP4) تحاكي ما
 *   يبنيه رسم Evolution في الإنتاج لمعاينة القائمة.
 * - أوقات «آخر رسالة» سلاسل عرض كما يمرّرها useConversationList فعلياً.
 */
import type { ConversationItem } from '../../../../types';

export type FixtureConversation = ConversationItem & { is_pinned?: boolean };

const STAFF_ME = 'preview-staff-1';
const STAFF_OTHER = 'preview-staff-2';

/** WP5: صور أفاتار للمحادثتين النشطتين حتى تظهر صورة المحادثة في الترويسة داخل الحزام كما في الإنتاج (حيث تأتي من Evolution) */
const FIXTURE_AVATAR_SARA =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="mediumpurple"/><circle cx="48" cy="38" r="17" fill="lavender"/><path d="M16 96c4-20 16-28 32-28s28 8 32 28" fill="lavender"/></svg>'
  );
const FIXTURE_AVATAR_GROUP =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="teal"/><circle cx="34" cy="40" r="13" fill="mintcream"/><circle cx="63" cy="40" r="13" fill="paleturquoise"/><path d="M8 96c3-16 12-23 26-23s23 7 26 23M37 96c3-16 12-23 26-23s23 7 26 23" fill="mintcream"/></svg>'
  );

export const FIXTURE_CONVERSATIONS: FixtureConversation[] = [
  {
    // 1) مجموعة نشطة بعدة مرسلين — المحادثة النشطة في مشهد shell-inbox
    id: 'conv-group-trip',
    // FIX-INBOX-2: معرّف صف القاعدة كما يصله الدمج في الإنتاج (لبطاقة المهام)
    db_id: '11111111-1111-4111-8111-111111111111',
    chat_jid: '120363040000000001@g.us',
    title: 'رحلة أنطاليا — مجموعة العملاء',
    phone_or_jid: '120363040000000001@g.us',
    avatar_url: FIXTURE_AVATAR_GROUP,
    avatar_letter: 'ر',
    is_group: true,
    participant_count: 12,
    line_id: 'line-02',
    line_title: 'واتساب المبيعات 1',
    last_message_text: 'تمام، سأتحقق من توفر الغرف وأرد عليكم خلال دقائق',
    last_message_kind: 'text',
    last_message_from_me: true,
    last_message_at: '14:32',
    unread_count: 0,
    tags: ['حجوزات'],
    status: 'in_progress',
    assigned_staff_id: STAFF_ME,
    assigned_staff_name: 'م. أيمن مريعي',
  },
  {
    // 2) فردية — المحادثة النشطة في مشهد conversation-only
    id: 'conv-direct-sara',
    db_id: '22222222-2222-4222-8222-222222222222',
    chat_jid: '966551234567@s.whatsapp.net',
    title: 'سارة العمري',
    phone_or_jid: '+966 55 123 4567',
    avatar_url: FIXTURE_AVATAR_SARA,
    avatar_letter: 'س',
    is_group: false,
    line_id: 'line-01',
    line_title: 'الرقم الرئيسي (الاستقبال)',
    last_message_text: 'شكراً لكم، وصلني العرض وسأراجعه الليلة',
    last_message_kind: 'text',
    last_message_from_me: false,
    last_message_at: '14:05',
    unread_count: 0,
    status: 'open',
    assigned_staff_id: STAFF_ME,
    assigned_staff_name: 'م. أيمن مريعي',
  },
  {
    // 3) فردية غير مقروءة (3 رسائل)
    id: 'conv-unread',
    chat_jid: '963991234567@s.whatsapp.net',
    title: 'أبو فهد العنزي',
    phone_or_jid: '+963 99 123 4567',
    avatar_letter: 'أ',
    is_group: false,
    line_id: 'line-01',
    line_title: 'الرقم الرئيسي (الاستقبال)',
    last_message_text: 'هل يمكن تغيير موعد الرحلة إلى الخميس؟',
    last_message_kind: 'text',
    last_message_from_me: false,
    last_message_at: '14:28',
    unread_count: 3,
    status: 'open',
    assigned_staff_id: STAFF_ME,
    assigned_staff_name: 'م. أيمن مريعي',
  },
  {
    // 4) تنتظر رداً — آخر رسالة من العميل قبل ~18 دقيقة (عدّاد SLA حي)
    id: 'conv-waiting',
    chat_jid: '966507654321@s.whatsapp.net',
    title: 'ليلى الغامدي',
    phone_or_jid: '+966 50 765 4321',
    avatar_letter: 'ل',
    is_group: false,
    line_id: 'line-02',
    line_title: 'واتساب المبيعات 1',
    last_message_text: 'أرسلت صورة الجواز، هل وصلتكم؟',
    last_message_kind: 'image',
    last_message_from_me: false,
    last_message_at: '14:14',
    unread_count: 1,
    status: 'open',
    assigned_staff_id: STAFF_ME,
    assigned_staff_name: 'م. أيمن مريعي',
    last_customer_message_timestamp: Date.now() - 18 * 60 * 1000,
  },
  {
    // 5) «مثبتة» — WP4 يرسم قسم «المثبتة» من is_pinned (بيانات الإنتاج: WP8، G28)
    id: 'conv-pinned',
    chat_jid: '966541112233@s.whatsapp.net',
    title: 'شركة الأفق للسياحة',
    phone_or_jid: '+966 54 111 2233',
    avatar_letter: 'ش',
    is_group: false,
    line_id: 'line-01',
    line_title: 'الرقم الرئيسي (الاستقبال)',
    last_message_text: 'اعتمدنا عرض المجموعة، بانتظار الفاتورة',
    last_message_kind: 'text',
    last_message_from_me: false,
    last_message_at: '12:47',
    unread_count: 0,
    status: 'in_progress',
    assigned_staff_id: STAFF_ME,
    assigned_staff_name: 'م. أيمن مريعي',
    is_pinned: true,
  },
  {
    // 6) على خط مقطوع (line-04 مضبوط offline في خطوط الحزام الثابتة)
    id: 'conv-dead-line',
    chat_jid: '966509998877@s.whatsapp.net',
    title: 'خالد المنصور',
    phone_or_jid: '+966 50 999 8877',
    avatar_letter: 'خ',
    is_group: false,
    line_id: 'line-04',
    line_title: 'واتساب العروض والترويج',
    last_message_text: 'لم يصلني رابط الدفع بعد',
    last_message_kind: 'text',
    last_message_from_me: false,
    last_message_at: 'أمس',
    unread_count: 2,
    status: 'open',
    assigned_staff_id: STAFF_OTHER,
    assigned_staff_name: 'سارة العمري',
  },
  {
    // 7) مجموعة ثانية — مرسلون متعددون، وسوم
    id: 'conv-group-ops',
    chat_jid: '120363040000000002@g.us',
    title: 'تنسيق المطار والاستقبال',
    phone_or_jid: '120363040000000002@g.us',
    avatar_letter: 'ت',
    is_group: true,
    participant_count: 6,
    line_id: 'line-03',
    line_title: 'واتساب الدعم الفني',
    last_message_text: 'تم تأكيد استقبال رحلة الغد الساعة 09:00',
    last_message_kind: 'text',
    last_message_from_me: true,
    last_message_at: '11:20',
    unread_count: 0,
    tags: ['عمليات', 'مطار'],
    status: 'open',
    assigned_staff_id: STAFF_OTHER,
    assigned_staff_name: 'سارة العمري',
  },
  {
    // 8) مصعّدة للإشراف
    id: 'conv-escalated',
    chat_jid: '963955667788@s.whatsapp.net',
    title: 'نور الدين حداد',
    phone_or_jid: '+963 95 566 7788',
    avatar_letter: 'ن',
    is_group: false,
    line_id: 'line-02',
    line_title: 'واتساب المبيعات 1',
    last_message_text: 'أحتاج حلاً اليوم، الحجز بعد غد',
    last_message_from_me: false,
    last_message_at: '10:02',
    unread_count: 1,
    status: 'escalated',
    assigned_staff_id: STAFF_OTHER,
    assigned_staff_name: 'سارة العمري',
    last_customer_message_timestamp: Date.now() - 52 * 60 * 1000,
  },
  {
    // 9) بلا إسناد (جديدة)
    id: 'conv-unassigned',
    chat_jid: '966533445566@s.whatsapp.net',
    title: 'ريم الشمري',
    phone_or_jid: '+966 53 344 5566',
    avatar_letter: 'ر',
    is_group: false,
    line_id: 'line-01',
    line_title: 'الرقم الرئيسي (الاستقبال)',
    last_message_text: 'مرحباً، أستفسر عن رحلات ديسمبر',
    last_message_from_me: false,
    last_message_at: '09:41',
    unread_count: 1,
    status: 'open',
    last_customer_message_timestamp: Date.now() - 35 * 60 * 1000,
  },
  {
    // 10) محلولة
    id: 'conv-resolved',
    chat_jid: '966567778899@s.whatsapp.net',
    title: 'عمر فاروق',
    phone_or_jid: '+966 56 777 8899',
    avatar_letter: 'ع',
    is_group: false,
    line_id: 'line-03',
    line_title: 'واتساب الدعم الفني',
    last_message_text: 'تم استلام التذاكر، شكراً جزيلاً',
    last_message_kind: 'text',
    last_message_from_me: false,
    last_message_at: 'أمس',
    unread_count: 0,
    status: 'resolved',
    assigned_staff_id: STAFF_ME,
    assigned_staff_name: 'م. أيمن مريعي',
  },
  {
    // 11) مؤجلة
    id: 'conv-snoozed',
    chat_jid: '963944332211@s.whatsapp.net',
    title: 'هيا القحطاني',
    phone_or_jid: '+963 94 433 2211',
    avatar_letter: 'ه',
    is_group: false,
    line_id: 'line-02',
    line_title: 'واتساب المبيعات 1',
    last_message_text: '🎵 تسجيل صوتي',
    last_message_kind: 'audio',
    last_message_from_me: false,
    last_message_at: 'أمس',
    unread_count: 0,
    status: 'snoozed',
    assigned_staff_id: STAFF_ME,
    assigned_staff_name: 'م. أيمن مريعي',
  },
  {
    // 12) قيد المعالجة لدى زميل + وسوم VIP
    id: 'conv-vip',
    chat_jid: '966500011222@s.whatsapp.net',
    title: 'م. سامر النجار',
    phone_or_jid: '+966 50 001 1222',
    avatar_letter: 'س',
    is_group: false,
    line_id: 'line-01',
    line_title: 'الرقم الرئيسي (الاستقبال)',
    last_message_text: 'عقد-الحجز-النهائي.pdf',
    last_message_kind: 'document',
    last_message_from_me: false,
    last_message_at: 'الاثنين',
    unread_count: 0,
    tags: ['VIP', 'شركات'],
    status: 'pending',
    assigned_staff_id: STAFF_OTHER,
    assigned_staff_name: 'سارة العمري',
  },
];

export const FIXTURE_ACTIVE_GROUP_ID = 'conv-group-trip';
export const FIXTURE_ACTIVE_DIRECT_ID = 'conv-direct-sara';

export function getFixtureConversation(id: string): FixtureConversation {
  const conv = FIXTURE_CONVERSATIONS.find((c) => c.id === id);
  if (!conv) throw new Error(`fixture conversation not found: ${id}`);
  return conv;
}

/** عناوين الخطوط كما يعرضها getLineDisplayTitle في الإنتاج (من instance إلى العنوان). */
export const FIXTURE_LINE_TITLES: Record<string, string> = {
  'line-01': 'الرئيسي',
  'line-02': 'المبيعات 1',
  'line-03': 'الدعم الفني',
  'line-04': 'العروض والترويج',
  Master: 'الرئيسي',
  'Sales-1': 'المبيعات 1',
  'Sells_2': 'المبيعات 2',
  'Support-1': 'الدعم الفني',
  'Promo-1': 'العروض والترويج',
};

export function fixtureLineDisplayTitle(id: string): string {
  return FIXTURE_LINE_TITLES[id] || id;
}

