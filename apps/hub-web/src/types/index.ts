export type ModuleStatus = 'live' | 'beta' | 'coming_soon' | 'hidden';
/** user = مساحة الموظف، admin = مظلة الإدارة والإشراف، personal = إعدادات الموظف الشخصية (/settings/*) */
export type ModuleArea = 'user' | 'admin' | 'personal';

export interface ModuleContract {
  key: string;
  area: ModuleArea;
  title_ar: string;
  status: ModuleStatus;
  required_permission: string | null;
  sort: number;
}

export interface StaffMe {
  id: string;
  full_name: string;
  role: string;
  role_title_ar: string;
  email_masked: string;
  phone_masked: string;
  permissions: string[];
  default_line_id: string | null;
  avatar_url?: string;
  working_hours?: string;
  assigned_line_ids?: string[];
  assigned_instances?: string[];
  assigned_inbox_ids?: string[];
}

export interface WhatsAppLine {
  id: string;
  title_ar: string;
  phone_masked: string;
  kind: 'primary' | 'sales' | 'support' | 'promo';
  status: 'online' | 'warning' | 'offline';
  unread_count: number;
  battery_level?: number;
}

export type MessageDirection = 'in' | 'out';
/** حالات الإيصال الست + الفشل (WP5 — G16): «played» لرسالة صوتية شُغّلت عند الطرف الآخر. */
export type MessageStatus = 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'played' | 'failed';
export type MediaType = 'text' | 'image' | 'audio' | 'video' | 'document' | 'location' | 'sticker' | 'contact' | 'poll';

export interface ChatMessage {
  id: string;
  msg_key_id?: string;        // Real WhatsApp key ID (from m.key.id); undefined for outgoing optimistic msgs
  conversation_id: string;
  chat_jid: string;
  direction: MessageDirection;
  body: string;
  media_type: MediaType;
  media_url?: string;
  sender_name: string;
  signature?: string;
  status: MessageStatus;
  line_id: string;
  created_at: string;
  /** طابع زمني رقمي (مللي ثانية منذ الحقبة) إن توفر من المصدر — لدالة تجميع الرسائل (القسم 8) */
  ts?: number;
  file_name?: string;
  file_size?: string;
  thumbnail_url?: string;
  video_seconds?: number;
  is_pinned?: boolean;
  pinned_duration?: '24h' | '7d' | '30d';
  is_starred?: boolean;
  // م8: مفاتيح واتساب الخام — للتحويل/الاقتباس الرسمي (موجودة للرسائل الحقيقية فقط)
  key_from_me?: boolean;
  key_participant?: string;
  /** رقم العضو الحقيقي إن توفر (participantAlt) — لإضافة مرسلي المجموعات ذوي LID كجهات اتصال */
  key_participant_alt?: string;
  reply_to?: {
    id: string;
    sender_name: string;
    body: string;
  };
  poll_data?: {
    question: string;
    options: { id: string; text: string; votes: number; userVoted?: boolean }[];
    totalVotes: number;
    selectableCount?: number;
  };
  // WP6: تفاعلات مطويّة على الرسالة الهدف (رقاقة واحدة لكل رمز)
  reactions?: MessageReactionChip[];
  /** WP6: الرسالة محوّلة (contextInfo.isForwarded من واتساب) */
  is_forwarded?: boolean;
  /** WP6: حُذفت للجميع (protocolMessage REVOKE) — تُعرض كشاهدة حذف لا كنص */
  is_deleted?: boolean;
  /** نوع شاهد الحذف: عندي أو للجميع */
  deleted_kind?: 'for_me' | 'for_everyone';
  /** بند 10 (مطابقة واتساب): الرسالة عُدّلت بعد إرسالها — شارة «معدّلة» */
  is_edited?: boolean;
  /** معرف تجميع ألبوم الصور (للعرض كشبكة واحدة في الفقاعة) */
  album_group_id?: string;
  /** بيانات الموقع الجغرافي (locationMessage) */
  location_data?: {
    latitude: number;
    longitude: number;
    name?: string;
    address?: string;
  };
  /** بيانات جهة الاتصال المُشاركة (contactMessage) */
  contact_data?: {
    displayName: string;
    phone?: string;
    vcard?: string;
  };
  /** معاينة الرابط داخل الرسالة النصية (extendedTextMessage) */
  link_preview?: {
    title?: string;
    description?: string;
    url?: string;
    domain?: string;
  };
  /** صورة مرسل المجموعة إن وفّرتْها طبقة البيانات مباشرة (تجهيزات
      المعاينة) — الإنتاج يحلّها عبر /api/avatars من key_participant */
  sender_avatar_url?: string;
}

/** WP6: رقاقة تفاعل مجمّعة على فقاعة رسالة — تفاعل واحد لكل مشارك */
export interface MessageReactionChip {
  emoji: string;
  count: number;
  /** هل تفاعلنا نحن (من أحد خطوطنا) ضمن هذه الرقاقة؟ */
  mine: boolean;
  /** أسماء المتفاعلين بهذا الرمز (للتلميح) */
  names: string[];
}

/** حالات النظام الست المعروفة */
export type SystemConversationStatus = 'open' | 'in_progress' | 'pending' | 'resolved' | 'snoozed' | 'escalated';
/**
 * حالة المحادثة: إحدى حالات النظام، أو مفتاح حالة مخصّصة يعرّفها المدير في
 * hub.status_definitions (FIX-TAGS — المفتاح هو code بأحرف صغيرة، ويُحفظ في
 * hub.conversations.status كنص). السجل الديناميكي في lib/inbox/uiMaps
 * يعطيها عنوانها ولونها في كل الأسطح.
 */
export type ConversationStatus = SystemConversationStatus | (string & {});

export interface ConversationItem {
  id: string;
  /** FIX-INBOX-2: معرّف صف hub.conversations الحقيقي (UUID) كما يصله دمج
   *  القاعدة — بدونه كانت بطاقة المهام تستقبل المعرّف الاصطناعي فتُرفض.
   *  غائب حتى يصل الدمج (قائمة Evolution وحدها لا تعرفه). */
  db_id?: string;
  chat_jid: string;
  title: string;
  phone_or_jid: string;
  avatar_letter: string;
  avatar_url?: string;
  avatar_color?: string;
  is_group: boolean;
  /** نوع المحادثة: قناة/مجتمع يعيشان في قسمهما المستقل وحده */
  chat_kind?: 'direct' | 'group' | 'channel' | 'community';
  participant_count?: number;
  line_id: string;
  line_title: string;
  available_lines?: string[];
  last_message_text: string;
  last_message_at: string;
  unread_count: number;
  tags?: string[];
  status: ConversationStatus;
  assigned_staff_id?: string;
  assigned_staff_name?: string;
  last_customer_message_timestamp?: number;
  locked_line_id?: string;
  /** WP4: نوع آخر رسالة واتجاهها لمعاينة القائمة (أيقونة النوع + علامة الصادرة) — حقول عرض تُبنى في رسم Evolution */
  last_message_kind?: 'text' | 'image' | 'audio' | 'document' | 'video' | 'sticker' | 'poll';
  last_message_from_me?: boolean;
  /** WP4: تثبيت المحادثة — بيانات WP8 (conversation_pins)؛ غائب حتى تصل، وقسم «المثبتة» لا يُرسم بلا مثبتات */
  is_pinned?: boolean;
  /** WP9: أرشفة المحادثة لهذا الموظف (WP8 — conversation_archives)؛ المؤرشفة تخرج من كل التبويبات إلى تبويب «المؤرشفة» */
  is_archived?: boolean;
  /** LOCK-DB (Q-029): المحادثة مقفلة بقفل هذا الموظف الخادمي — شارة القفل في الصف؛ المحجوبة (بلا منحة فكّ) معاينتها «محادثة مقفلة» */
  is_locked?: boolean;
  /** WP9: كتم المحادثة لهذا الموظف سارٍ الآن (inbox_mutes) — شارة الكتم والخروج من «غير مقروءة» لهذا الموظف */
  is_muted?: boolean;
  /** WP9: نهاية الكتم المخزّنة (ISO أو 'always') لعرضها في تلميح الشارة */
  muted_until?: string;
  /** WP9: المحادثة في سلة المحذوفات (trash_registry) — تُستبعد من القائمة والعدّادات كلها حتى تُستعاد من وحدة السلة */
  is_trashed?: boolean;
}

export interface RoadmapInfo {
  version: string;
  description_ar: string;
  features_ar: string[];
  technical_note_ar?: string;
}
