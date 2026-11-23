/**
 * حالة نموذج منشئ الجمهور وبناء حمولة المرشح (C-1) — نُقلت من صفحة الحملات
 * إلى مكتبة نقية (TAGPICKER-EVERYWHERE) حتى تُختبَر رحلة «اختيار الوسوم من
 * المنتقي المصنّف ← حمولة المرشح» آلياً وتثبت تطابقها مع حمولة الواجهة
 * القديمة. الدوال هنا حرفية كما كانت في الصفحة — لا تغيير سلوك إطلاقاً.
 * اختيار الوسوم في الواجهة يتم عبر components/tags/TagPicker الموحّد،
 * ومعالجه يكتب في tagSel/tagNone هنا بنفس دلالات أزرار الشرائح القديمة.
 */

export type AudienceFilterForm = {
  tagMode: 'any' | 'all'; tagSel: string[]; tagNone: string[];
  entity_types: string[]; commercial_roles: string[];
  sourcesText: string; countriesText: string; citiesText: string; districtsText: string;
  has_company: '' | 'yes' | 'no'; has_email: '' | 'yes' | 'no'; is_favorite: boolean;
  wa_confirmed: boolean; wa_checked_within_days: string;
  has_inbound: '' | 'yes' | 'no'; conversation_status: string; last_message_from: '' | 'contact' | 'staff';
  min_conversations: string; min_inbound_messages: string;
  last_activity_within_days: string; last_activity_older_days: string;
  no_campaign_within_days: string;
};

export const EMPTY_AUDIENCE_FILTER_FORM: AudienceFilterForm = {
  tagMode: 'any', tagSel: [], tagNone: [],
  entity_types: [], commercial_roles: [],
  sourcesText: '', countriesText: '', citiesText: '', districtsText: '',
  has_company: '', has_email: '', is_favorite: false,
  wa_confirmed: false, wa_checked_within_days: '',
  has_inbound: '', conversation_status: '', last_message_from: '',
  min_conversations: '', min_inbound_messages: '',
  last_activity_within_days: '', last_activity_older_days: '',
  no_campaign_within_days: '',
};

const csv = (s: string) => s.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
const numOrUndef = (s: string) => (s === '' ? undefined : Number(s));
const triOrUndef = (s: '' | 'yes' | 'no') => (s === '' ? undefined : s === 'yes');

/** بناء حمولة مرشح الجمهور كما تُرسَل إلى /api/campaigns/audience و/api/campaigns */
export function buildAudienceFilter(f: AudienceFilterForm): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.tagSel.length) out[f.tagMode === 'all' ? 'tag_ids_all' : 'tag_ids_any'] = f.tagSel;
  if (f.tagNone.length) out.tag_ids_none = f.tagNone;
  if (f.entity_types.length) out.entity_types = f.entity_types;
  if (f.commercial_roles.length) out.commercial_roles = f.commercial_roles;
  const sources = csv(f.sourcesText); if (sources.length) out.sources = sources;
  const countries = csv(f.countriesText); if (countries.length) out.country_codes = countries;
  const cities = csv(f.citiesText); if (cities.length) out.cities = cities;
  const districts = csv(f.districtsText); if (districts.length) out.districts = districts;
  const hc = triOrUndef(f.has_company); if (hc !== undefined) out.has_company = hc;
  const he = triOrUndef(f.has_email); if (he !== undefined) out.has_email = he;
  if (f.is_favorite) out.is_favorite = true;
  if (f.wa_confirmed) out.wa_confirmed = true;
  const wcd = numOrUndef(f.wa_checked_within_days); if (wcd !== undefined) out.wa_checked_within_days = wcd;
  const hi = triOrUndef(f.has_inbound); if (hi !== undefined) out.has_inbound = hi;
  if (f.conversation_status) out.conversation_status = f.conversation_status;
  if (f.last_message_from) out.last_message_from = f.last_message_from;
  const mc = numOrUndef(f.min_conversations); if (mc !== undefined) out.min_conversations = mc;
  const mim = numOrUndef(f.min_inbound_messages); if (mim !== undefined) out.min_inbound_messages = mim;
  const law = numOrUndef(f.last_activity_within_days); if (law !== undefined) out.last_activity_within_days = law;
  const lao = numOrUndef(f.last_activity_older_days); if (lao !== undefined) out.last_activity_older_days = lao;
  const ncw = numOrUndef(f.no_campaign_within_days); if (ncw !== undefined) out.no_campaign_within_days = ncw;
  return out;
}
