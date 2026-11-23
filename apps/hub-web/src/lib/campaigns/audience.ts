/**
 * C-1 — منشئ الجمهور v2 (بناء SQL نقي مُعامَل بالكامل): مرشحات دراسة
 * الحملات §3 فوق المخطط الحقيقي، واستبعادات الحماية القسرية (§3-هـ/§4-أ)
 * تُلحق دائماً ولا يمكن تجاوزها من أي واجهة: المنسحب، الرقم غير الموجود
 * على واتساب، سقف التكرار العالمي، وتبريد الحملات.
 * قراءة الوسوم موحّدة على جدول العلاقة public.contact_tags مع إبقاء
 * مصفوفة contacts.tags مرآة مقروءة أيضاً (قرار الدراسة §1-ب) حتى لا
 * تنقسم الفلاتر بين تمثيلين أثناء الانتقال.
 */
import type { AudienceFilter, ProtectionSettings } from './types';

/** مجمّع معاملات مرقّمة ($1..$n) لبناء استعلامات آمنة من التفرعات */
export class SqlParams {
  list: any[] = [];
  add(v: any): string {
    this.list.push(v);
    return `$${this.list.length}`;
  }
}

function tagMatchFragment(p: SqlParams, tagId: string): string {
  const k = p.add(tagId);
  return `(
    exists (select 1 from public.contact_tags t where t.contact_id = ct.id and t.tag_id = ${k}::uuid)
    or ct.tags @> array[(select name_ar from public.hub_tags where id = ${k}::uuid)]
    or ct.tags @> array[(select name from public.hub_tags where id = ${k}::uuid)]
  )`;
}

function inboundExists(): string {
  return `exists (
    select 1 from hub.conversations cv
    join hub.messages m on m.conversation_id = cv.id
    where cv.contact_id = ct.id and m.direction = 'in'
  )`;
}

function primaryPhoneWa(status: string): string {
  return `exists (
    select 1 from hub.contact_phones ph
    where ph.contact_id = ct.id
      and (ph.is_primary or ph.phone_e164 = ct.primary_phone_e164)
      and ph.wa_status = '${status}'
  )`;
}

/**
 * قدرات المخطط التي تهم مرشحات الجمهور (تُمرَّر من probeCapabilities
 * في lib/campaigns/server.ts). مرشحان يتطلبان أعمدة/جداول قد لا تكون
 * مطبقة بعد: حداثة فحص واتساب (hub.contact_phones.wa_checked_at)
 * ودفعة الاستيراد (hub.import_rows). عند غياب القدرة لا يُبنى الجزء
 * أبداً — يُتجاهل المرشح مع إعلان صريح للمستخدم، ولا تنفجر الاستعلامات
 * بخطأ «العمود غير موجود». الافتراضي الآمن عند عدم تمرير القدرات:
 * كل شيء غائب.
 */
export interface AudienceCaps {
  wa_checked_at: boolean;
  import_rows: boolean;
}

/** ملاحظات صريحة بالعربية عن مرشحات مطلوبة غير متاحة في المخطط الحالي */
export function unavailableFilterNotes(f: AudienceFilter, caps?: AudienceCaps): string[] {
  const notes: string[] = [];
  if (f.wa_checked_within_days && f.wa_checked_within_days > 0 && caps?.wa_checked_at !== true) {
    notes.push('مرشح حداثة فحص واتساب غير متاح حالياً');
  }
  if (f.import_batch_id && caps?.import_rows !== true) {
    notes.push('مرشح دفعة الاستيراد غير متاح حالياً');
  }
  return notes;
}

/** نسخة من المرشح بلا الحقول غير المتاحة — لا تُعدّل الأصل أبداً */
export function stripUnavailableFilters(f: AudienceFilter, caps?: AudienceCaps): AudienceFilter {
  if (caps?.wa_checked_at === true && caps?.import_rows === true) return f;
  const out: AudienceFilter = { ...f };
  if (caps?.wa_checked_at !== true) delete out.wa_checked_within_days;
  if (caps?.import_rows !== true) delete out.import_batch_id;
  return out;
}

/** شروط المرشح وحده (بلا استبعادات الحماية) — أساس عدّ «المطابقون» */
export function buildFilterWhere(f: AudienceFilter, p: SqlParams, caps?: AudienceCaps): string[] {
  const w: string[] = [];
  if (f.contact_ids && f.contact_ids.length > 0) {
    w.push(`ct.id = any(${p.add(f.contact_ids)}::uuid[])`);
  }
  if (f.list_id) {
    w.push(`ct.id in (select contact_id from public.contact_list_members where list_id = ${p.add(f.list_id)}::uuid)`);
  }
  if (f.tag_ids_any && f.tag_ids_any.length > 0) {
    w.push(`(${f.tag_ids_any.map((t) => tagMatchFragment(p, t)).join(' or ')})`);
  }
  if (f.tag_ids_all && f.tag_ids_all.length > 0) {
    w.push(`(${f.tag_ids_all.map((t) => tagMatchFragment(p, t)).join(' and ')})`);
  }
  if (f.tag_ids_none && f.tag_ids_none.length > 0) {
    w.push(`not (${f.tag_ids_none.map((t) => tagMatchFragment(p, t)).join(' or ')})`);
  }
  if (f.entity_types?.length) w.push(`ct.entity_type = any(${p.add(f.entity_types)}::text[])`);
  if (f.commercial_roles?.length) w.push(`ct.commercial_role = any(${p.add(f.commercial_roles)}::text[])`);
  if (f.sources?.length) w.push(`ct.source = any(${p.add(f.sources)}::text[])`);
  if (f.source_detail) w.push(`ct.source_detail = ${p.add(f.source_detail)}`);
  if (f.country_codes?.length) w.push(`ct.country_code = any(${p.add(f.country_codes)}::text[])`);
  if (f.cities?.length) w.push(`ct.city = any(${p.add(f.cities)}::text[])`);
  if (f.districts?.length) w.push(`ct.district = any(${p.add(f.districts)}::text[])`);
  if (f.has_company === true) w.push(`ct.company is not null and ct.company <> ''`);
  if (f.has_company === false) w.push(`(ct.company is null or ct.company = '')`);
  if (f.is_favorite !== undefined) w.push(`ct.is_favorite = ${p.add(f.is_favorite)}`);
  if (f.has_email === true) w.push(`ct.email is not null and ct.email <> ''`);
  if (f.has_email === false) w.push(`(ct.email is null or ct.email = '')`);
  if (f.wa_confirmed) w.push(primaryPhoneWa('yes'));
  if (f.wa_checked_within_days && f.wa_checked_within_days > 0 && caps?.wa_checked_at === true) {
    w.push(`exists (
      select 1 from hub.contact_phones ph
      where ph.contact_id = ct.id
        and (ph.is_primary or ph.phone_e164 = ct.primary_phone_e164)
        and ph.wa_checked_at >= now() - make_interval(days => ${p.add(Math.round(f.wa_checked_within_days))})
    )`);
  }
  if (f.has_inbound === true) w.push(inboundExists());
  if (f.has_inbound === false) w.push(`not ${inboundExists()}`);
  if (f.conversation_status === 'none') {
    w.push(`not exists (select 1 from hub.conversations cv where cv.contact_id = ct.id)`);
  } else if (f.conversation_status) {
    w.push(`exists (select 1 from hub.conversations cv where cv.contact_id = ct.id and cv.status = ${p.add(f.conversation_status)})`);
  }
  if (f.last_activity_within_days && f.last_activity_within_days > 0) {
    w.push(`ct.last_activity_at >= now() - make_interval(days => ${p.add(Math.round(f.last_activity_within_days))})`);
  }
  if (f.last_activity_older_than_days && f.last_activity_older_than_days > 0) {
    w.push(`(ct.last_activity_at is null or ct.last_activity_at < now() - make_interval(days => ${p.add(Math.round(f.last_activity_older_than_days))}))`);
  }
  if (f.min_conversations && f.min_conversations > 0) {
    w.push(`(select count(*) from hub.conversations cv where cv.contact_id = ct.id) >= ${p.add(Math.round(f.min_conversations))}`);
  }
  if (f.min_inbound_messages && f.min_inbound_messages > 0) {
    w.push(`(select count(*) from hub.conversations cv join hub.messages m on m.conversation_id = cv.id
             where cv.contact_id = ct.id and m.direction = 'in') >= ${p.add(Math.round(f.min_inbound_messages))}`);
  }
  if (f.last_message_from) {
    const dir = f.last_message_from === 'customer' ? 'in' : 'out';
    w.push(`(select m.direction from hub.conversations cv join hub.messages m on m.conversation_id = cv.id
             where cv.contact_id = ct.id order by m.created_at desc limit 1) = ${p.add(dir)}`);
  }
  if (f.assigned_staff_id) {
    w.push(`exists (select 1 from hub.conversations cv where cv.contact_id = ct.id and cv.assigned_staff_id = ${p.add(f.assigned_staff_id)}::uuid)`);
  }
  if (f.received_campaign_id) {
    w.push(`exists (select 1 from public.campaign_recipients r where r.contact_id = ct.id and r.campaign_id = ${p.add(f.received_campaign_id)}::uuid and r.status = 'sent')`);
  }
  if (f.not_received_campaign_id) {
    w.push(`not exists (select 1 from public.campaign_recipients r where r.contact_id = ct.id and r.campaign_id = ${p.add(f.not_received_campaign_id)}::uuid and r.status in ('sent','pending','sending'))`);
  }
  if (f.no_campaign_within_days && f.no_campaign_within_days > 0) {
    w.push(`not exists (select 1 from public.campaign_recipients r where r.contact_id = ct.id and r.status = 'sent'
             and r.sent_at >= now() - make_interval(days => ${p.add(Math.round(f.no_campaign_within_days))}))`);
  }
  if (f.import_batch_id && caps?.import_rows === true) {
    w.push(`exists (select 1 from hub.import_rows ir where ir.batch_id = ${p.add(f.import_batch_id)}::uuid
             and ir.phone_e164 = ct.primary_phone_e164 and ir.outcome in ('create','merge'))`);
  }
  return w;
}

/**
 * استبعادات الحماية القسرية — تُبنى دائماً وتُلحق بأي جمهور، مرتبة كما
 * تُنسب في تفكيك المعاينة: منسحب ← رقم ميت ← تكرار/تبريد.
 */
export function buildMandatoryExclusions(
  settings: ProtectionSettings,
  p: SqlParams
): { optout: string; phone: string; noWa: string; freq: string[] } {
  const freq: string[] = [];
  if (settings.global_freq_per_day > 0) {
    freq.push(`(select count(*) from public.campaign_recipients r where r.contact_id = ct.id and r.status = 'sent'
                and r.sent_at >= now() - interval '24 hours') < ${p.add(settings.global_freq_per_day)}`);
  }
  if (settings.global_freq_per_week > 0) {
    freq.push(`(select count(*) from public.campaign_recipients r where r.contact_id = ct.id and r.status = 'sent'
                and r.sent_at >= now() - interval '7 days') < ${p.add(settings.global_freq_per_week)}`);
  }
  if (settings.cooldown_days > 0) {
    freq.push(`not exists (select 1 from public.campaign_recipients r where r.contact_id = ct.id and r.status = 'sent'
                and r.sent_at >= now() - make_interval(days => ${p.add(settings.cooldown_days)}))`);
  }
  return {
    optout: `(ct.opt_out is null or ct.opt_out = false)`,
    phone: `ct.primary_phone_e164 is not null`,
    noWa: `not ${primaryPhoneWa('no')}`,
    freq,
  };
}

/** استعلام الجمهور الصافي الكامل (مرشح + كل الاستبعادات) لبناء المستلمين */
export function buildNetAudienceWhere(f: AudienceFilter, settings: ProtectionSettings, p: SqlParams, caps?: AudienceCaps): string {
  const parts = buildFilterWhere(f, p, caps);
  const ex = buildMandatoryExclusions(settings, p);
  parts.push(ex.optout, ex.phone, ex.noWa, ...ex.freq);
  return parts.length > 0 ? parts.join(' and ') : 'true';
}

/** هل المرشح فارغ تماماً (لا قيد واحد)؟ — الواجهة تمنع الإطلاق بلا قيد */
export function isEmptyFilter(f: AudienceFilter): boolean {
  const p = new SqlParams();
  return buildFilterWhere(f, p).length === 0;
}

/** التحقق من شكل المرشح القادم من الواجهة قبل بناء الاستعلام */
export function validateAudienceFilter(raw: unknown): { ok: true; value: AudienceFilter } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'مرشح الجمهور غير صالح' };
  const r = raw as Record<string, any>;
  const strArr = (v: any): string[] | undefined =>
    Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, 100) : undefined;
  const posNum = (v: any): number | undefined => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const value: AudienceFilter = {
    tag_ids_any: strArr(r.tag_ids_any),
    tag_ids_all: strArr(r.tag_ids_all),
    tag_ids_none: strArr(r.tag_ids_none),
    entity_types: strArr(r.entity_types),
    commercial_roles: strArr(r.commercial_roles),
    sources: strArr(r.sources),
    source_detail: typeof r.source_detail === 'string' ? r.source_detail : undefined,
    country_codes: strArr(r.country_codes),
    cities: strArr(r.cities),
    districts: strArr(r.districts),
    has_company: typeof r.has_company === 'boolean' ? r.has_company : undefined,
    is_favorite: typeof r.is_favorite === 'boolean' ? r.is_favorite : undefined,
    has_email: typeof r.has_email === 'boolean' ? r.has_email : undefined,
    wa_confirmed: r.wa_confirmed === true ? true : undefined,
    wa_checked_within_days: posNum(r.wa_checked_within_days),
    has_inbound: typeof r.has_inbound === 'boolean' ? r.has_inbound : undefined,
    conversation_status: ['open', 'pending', 'resolved', 'none'].includes(r.conversation_status)
      ? r.conversation_status
      : undefined,
    last_activity_within_days: posNum(r.last_activity_within_days),
    last_activity_older_than_days: posNum(r.last_activity_older_than_days),
    min_conversations: posNum(r.min_conversations),
    min_inbound_messages: posNum(r.min_inbound_messages),
    last_message_from: r.last_message_from === 'customer' || r.last_message_from === 'us' ? r.last_message_from : undefined,
    assigned_staff_id: typeof r.assigned_staff_id === 'string' ? r.assigned_staff_id : undefined,
    received_campaign_id: typeof r.received_campaign_id === 'string' ? r.received_campaign_id : undefined,
    not_received_campaign_id: typeof r.not_received_campaign_id === 'string' ? r.not_received_campaign_id : undefined,
    no_campaign_within_days: posNum(r.no_campaign_within_days),
    list_id: typeof r.list_id === 'string' ? r.list_id : undefined,
    import_batch_id: typeof r.import_batch_id === 'string' ? r.import_batch_id : undefined,
    contact_ids: strArr(r.contact_ids),
    limit: posNum(r.limit),
  };
  return { ok: true, value };
}
