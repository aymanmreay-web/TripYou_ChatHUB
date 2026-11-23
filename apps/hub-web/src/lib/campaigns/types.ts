/**
 * C-1 — أنواع نظام الحملات v2 (أنواع نقية بلا أي اعتماد على قاعدة البيانات).
 * الطبقات المشتركة لكل الأنماط: جمهور + إيقاع + خطوط + قوالب + حماية.
 * الأنماط الأربعة متكافئة فوق محرك واحد (دراسة الحملات §2)؛ في C-1 يعمل
 * البث الكلاسيكي كاملاً، وبقية الأنماط محفوظة في نموذج البيانات وتظهر
 * «قريباً» في الواجهة حتى حزمة C-2 — لا وعود كاذبة في الواجهة.
 */

export type CampaignMode = 'classic' | 'drip' | 'reply_gated' | 'hybrid';

export const CAMPAIGN_MODES: CampaignMode[] = ['classic', 'drip', 'reply_gated', 'hybrid'];

export const MODE_LABELS: Record<CampaignMode, string> = {
  classic: 'بث كلاسيكي',
  drip: 'تنقيط زمني',
  reply_gated: 'مشروط بالرد',
  hybrid: 'هجين',
};

/** الأنماط التي يستطيع محرك C-1 تنفيذها فعلياً اليوم */
export const ENGINE_SUPPORTED_MODES: CampaignMode[] = ['classic'];

export type RotationStrategy = 'round_robin' | 'health_weighted' | 'random';

export const ROTATION_LABELS: Record<RotationStrategy, string> = {
  round_robin: 'تناوب دوري',
  health_weighted: 'مرجّح بصحة الخط',
  random: 'قفز عشوائي',
};

/** مجموعة خطوط الحملة + استراتيجية التدوير — تُخزَّن في throttle.line_set */
export interface LineSetConfig {
  instances: string[];
  strategy: RotationStrategy;
}

/** إعدادات الإيقاع v2 — تُخزَّن في throttle.pacing (دراسة الحملات §4) */
export interface PacingConfig {
  preset: 'cautious' | 'balanced' | 'fast' | 'custom';
  /** الفاصل بين رسالتين متتاليتين على الخط نفسه (ثوانٍ) — نطاق عشوائي */
  delay_min_sec: number;
  delay_max_sec: number;
  /** حجم الدفعة لكل خط قبل الاستراحة */
  batch_size: number;
  /** الاستراحة بين الدفعات (دقائق) */
  batch_pause_min: number;
  /** سقف الحملة الكلي في اليوم عبر كل خطوطها — null = بلا سقف إضافي */
  campaign_daily_cap: number | null;
}

export type ApprovalStatus = 'not_required' | 'pending' | 'approved' | 'rejected';

/** حالة موافقة الإطلاق — تُخزَّن في throttle.approval */
export interface ApprovalState {
  status: ApprovalStatus;
  by?: string | null;
  at?: string | null;
  note?: string | null;
  /** أسباب طلب الموافقة وقت الإنشاء (حجم/برودة) — للشفافية أمام المعتمِد */
  reasons?: string[];
}

/** مرحلة من منحنى تسخين الخطوط (إشراف يدوي في C-1؛ الآلي في C-3) */
export interface WarmupStage {
  /** حتى هذا العمر (بأيام الخط) يسري السقف */
  up_to_days: number;
  /** سقف الرسائل اليومي أثناء المرحلة */
  cap: number;
}

/**
 * إعدادات حماية الخطوط والحملات — تُخزَّن في hub.app_settings
 * بالمفتاح 'campaign_protection' وتُفرض خادمياً من المحرك (دراسة §7 + §8-ج).
 */
export interface ProtectionSettings {
  /** عتبة عدد المستلمين التي فوقها تلزم موافقة campaigns.approve */
  approval_threshold: number;
  /** أي جمهور بارد (بلا تفاعل سابق غالب) يلزم موافقة مهما صغُر */
  approval_for_cold: boolean;
  /** سقف التكرار العالمي على جهة الاتصال عبر كل الحملات */
  global_freq_per_day: number;
  global_freq_per_week: number;
  /** تبريد: حد أدنى من الأيام بين حملتين لنفس جهة الاتصال (0 = معطّل) */
  cooldown_days: number;
  /** فرض سطر الانسحاب في رسائل الجمهور البارد */
  forced_optout_line_cold: boolean;
  /** ساعات الهدوء: لا إرسال حملات إطلاقاً داخلها (حظر صلب، لا تأكيد بشري) */
  quiet_hours: { enabled: boolean; from_hour: number; to_hour: number; timezone: string };
  /** قواطع الدائرة (ترث مفهوم حارس المخاطر البشري: 3 أخطاء متتالية) */
  breaker: {
    consecutive_failures: number;
    failure_rate_window: number;
    failure_rate_max: number;
    optout_rate_max: number;
    optout_min_sample: number;
  };
  /** منحنى تسخين الخطوط — سقوف يومية حسب عمر الخط أثناء فترة التسخين */
  warmup_curve: WarmupStage[];
  /** حد أدنى لدرجة الصحة لدخول خط في تدوير حملة */
  min_health_for_campaign: number;
}

/** مرشحات منشئ الجمهور v2 (دراسة §3) — كل حقل اختياري؛ الغياب = بلا قيد */
export interface AudienceFilter {
  tag_ids_any?: string[];
  tag_ids_all?: string[];
  tag_ids_none?: string[];
  entity_types?: string[];
  commercial_roles?: string[];
  sources?: string[];
  source_detail?: string;
  country_codes?: string[];
  cities?: string[];
  districts?: string[];
  has_company?: boolean;
  is_favorite?: boolean;
  has_email?: boolean;
  /** الرقم مؤكد على واتساب (wa_status='yes' للهاتف الأساسي) */
  wa_confirmed?: boolean;
  wa_checked_within_days?: number;
  /** توجد رسالة واردة منه سابقاً — جمهور «تفاعل سابق» الأسلم */
  has_inbound?: boolean;
  conversation_status?: 'open' | 'pending' | 'resolved' | 'none';
  last_activity_within_days?: number;
  last_activity_older_than_days?: number;
  min_conversations?: number;
  min_inbound_messages?: number;
  last_message_from?: 'customer' | 'us';
  assigned_staff_id?: string;
  received_campaign_id?: string;
  not_received_campaign_id?: string;
  /** لم تصله أي حملة منذ X يوم (تبريد على مستوى المرشح نفسه) */
  no_campaign_within_days?: number;
  list_id?: string;
  import_batch_id?: string;
  /** اختيار يدوي صريح بمعرفات جهات الاتصال */
  contact_ids?: string[];
  /** حد أقصى لحجم الجمهور المبني (حماية من الانفجار) */
  limit?: number;
}

/** مدخلات درجة صحة الخط (تُجمع خادمياً؛ الحساب نقي هنا) */
export interface LineHealthInputs {
  status: string; // pending|qr|connected|disconnected|banned|retired
  in_warmup: boolean;
  failure_rate_7d: number; // 0..1 من نتائج إرسال الحملات
  optout_rate_7d: number; // 0..1 من المُرسل إليهم
  reply_ratio_7d: number; // وارد/صادر على الخط (قد يتجاوز 1)
  negative_events_7d: number; // أحداث حظر/انقطاع في line_events
}

export interface LineHealth {
  score: number; // 0..100
  band: 'healthy' | 'good' | 'fragile' | 'risky';
  band_label: string;
  /** تفكيك الدرجة لأغراض التشخيص — كل مكوّن بقيمته وأثره */
  components: { key: string; label: string; effect: number; detail: string }[];
  eligible_for_campaign: boolean;
  exclusion_reason: string | null;
}
