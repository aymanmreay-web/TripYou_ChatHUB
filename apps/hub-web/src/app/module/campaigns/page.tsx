'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '../../../components/layout/AppShell';
import { useOverlay } from '../../../components/overlay/OverlayProvider';
import { notify } from '../../../components/overlay/notify';
import { useApp } from '../../../context/AppContext';
import {
  PACING_PRESETS,
  normalizePacing,
  estimateDuration,
  windowHours,
} from '../../../lib/campaigns/pacing';
import type { CampaignMode, PacingConfig, RotationStrategy } from '../../../lib/campaigns/types';

/**
 * قسم الحملات — C-1: محرك واحد بأربعة أنماط (الكلاسيكي يعمل الآن؛ التنقيط
 * والبوابة-بالرد والهجين في C-2 وتظهر «قريباً» بلا وعود كاذبة)، منشئ جمهور
 * v2 بمعاينة حية واستبعادات حماية قسرية، إيقاع عشوائي بباقات + مخصص مع
 * حساب «المدة المتوقعة والقيد الرابط» قبل الإطلاق، مجموعة خطوط بتدوير
 * (دوري/مرجّح بالصحة/عشوائي) ولاصقية لكل مستلم، وموافقة إطلاق مربوطة
 * بصلاحية campaigns.approve. كل الإرسال محكوم بإعدادات حماية الخطوط.
 */

type Campaign = {
  id: string;
  title: string;
  status: string;
  line_instance: string | null;
  text: string;
  throttle: any;
  total_recipients: number;
  sent_count: number;
  failed_count: number;
  skipped_count: number;
  scheduled_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_by: string | null;
  created_at: string;
};
type LineMeta = {
  instance_name: string;
  title_ar: string | null;
  status: string;
  daily_cap: number | null;
  effective_daily_cap: number | null;
  remaining_today: number | null;
  health_score: number;
  health_label: string;
  eligible: boolean;
  exclusion_reason: string | null;
  in_warmup: boolean;
  breaker_tripped: boolean;
};
type Tag = { id: string; name_ar: string; color: string | null; contact_count: number };
type Preview = {
  matched: number;
  excluded: { optout: number; no_wa: number; freq_cooldown: number };
  net: number;
  inbound_share: number;
  cold: boolean;
  estimate: { total_days: number; binding_label: string; per_day_capacity: number } | null;
  unavailable_filters?: string[];
};

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  draft: { label: 'مسودة', cls: 'bg-n-200 text-n-700 dark:bg-n-700 dark:text-n-200' },
  scheduled: { label: 'مجدولة', cls: 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300' },
  running: { label: 'قيد الإرسال', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300' },
  paused: { label: 'متوقفة مؤقتاً', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300' },
  done: { label: 'منتهية', cls: 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300' },
  failed: { label: 'فاشلة', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300' },
  cancelled: { label: 'ملغاة', cls: 'bg-n-300 text-n-600 dark:bg-n-600 dark:text-n-300' },
};
const MODES: { key: CampaignMode; label: string; desc: string; ready: boolean }[] = [
  { key: 'classic', label: 'بثّ كلاسيكي', desc: 'رسالة واحدة لكل الجمهور دفعة واحدة مضبوطة الإيقاع', ready: true },
  { key: 'drip', label: 'تنقيط زمني', desc: 'خطوات متتابعة بفواصل زمنية بينها', ready: false },
  { key: 'reply_gated', label: 'بوابة بالرد', desc: 'الخطوة التالية لا تُفتح إلا بردّ العميل', ready: false },
  { key: 'hybrid', label: 'هجين', desc: 'تنقيط وبوابات ردّ في تسلسل واحد', ready: false },
];
const BAND_DOT: Record<string, string> = { 'سليمة': 'bg-emerald-500', 'جيدة': 'bg-teal-500', 'هشّة': 'bg-amber-500', 'خطر': 'bg-rose-500' };

const inputCls = 'w-full rounded-xl border border-n-200 bg-n-50 px-3 py-2 text-sm text-n-800 outline-none focus:border-fuchsia-400 dark:border-n-700 dark:bg-n-800 dark:text-n-100';
const labelCls = 'mb-1 block text-xs font-semibold text-n-500';

type Flt = {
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
const EMPTY_FLT: Flt = {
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

function buildFilter(f: Flt): Record<string, unknown> {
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

function CampaignsPageContent() {
  const { ask } = useOverlay();
  const { user } = useApp();
  const staffName = (user as any)?.display_name || (user as any)?.name || undefined;

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [detail, setDetail] = useState<{ campaign: Campaign; recipients: any[]; counts: Record<string, number>; byVariant: Record<string, Record<string, number>> | null } | null>(null);

  // ── بيانات مساعدة ──
  const [tags, setTags] = useState<Tag[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [lists, setLists] = useState<any[]>([]);
  const [lineMetas, setLineMetas] = useState<LineMeta[]>([]);
  const [savedAudiences, setSavedAudiences] = useState<any[]>([]);
  const [savedAvailable, setSavedAvailable] = useState(false);
  const [schedulingFull, setSchedulingFull] = useState<boolean | null>(null);
  const [waCheckedFull, setWaCheckedFull] = useState<boolean | null>(null);
  const [approvalThreshold, setApprovalThreshold] = useState(500);

  // ── حالة المعالج ──
  const [mode, setMode] = useState<CampaignMode>('classic');
  const [title, setTitle] = useState('');
  const [source, setSource] = useState<'filter' | 'list' | 'saved' | 'contacts'>('filter');
  const [flt, setFlt] = useState<Flt>(EMPTY_FLT);
  const [listId, setListId] = useState('');
  const [savedId, setSavedId] = useState('');
  const [contactsText, setContactsText] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [text, setText] = useState('');
  const [extraTexts, setExtraTexts] = useState<string[]>(['', '', '']);
  const [mediaType, setMediaType] = useState<'none' | 'image' | 'video' | 'document'>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [selectedLines, setSelectedLines] = useState<string[]>([]);
  const [strategy, setStrategy] = useState<RotationStrategy>('health_weighted');
  const [preset, setPreset] = useState<'cautious' | 'balanced' | 'fast' | 'custom'>('balanced');
  const [delayMin, setDelayMin] = useState(20);
  const [delayMax, setDelayMax] = useState(45);
  const [batchSize, setBatchSize] = useState(30);
  const [batchPause, setBatchPause] = useState(5);
  const [campaignCap, setCampaignCap] = useState('');
  const [winFrom, setWinFrom] = useState(8);
  const [winTo, setWinTo] = useState(22);
  const [scheduledAt, setScheduledAt] = useState('');
  const [autoTag, setAutoTag] = useState(true);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/campaigns');
      const json = await res.json();
      setCampaigns(json.data || []);
    } catch { /* القائمة تبقى كما هي */ }
    setLoading(false);
  }, []);

  const loadMeta = useCallback(async () => {
    try {
      const [tRes, tplRes, listRes, lineRes, capsRes, audRes, protRes] = await Promise.all([
        fetch('/api/tags'),
        fetch('/api/campaigns/meta?kind=templates'),
        fetch('/api/campaigns/meta?kind=lists'),
        fetch('/api/campaigns/meta?kind=lines'),
        fetch('/api/campaigns/meta?kind=caps'),
        fetch('/api/campaigns/audiences'),
        fetch('/api/settings/campaign-protection'),
      ]);
      const tJson = await tRes.json(); setTags(tJson.tags || []);
      const tplJson = await tplRes.json(); setTemplates(tplJson.data || []);
      const listJson = await listRes.json(); setLists(listJson.data || []);
      const lineJson = await lineRes.json(); setLineMetas(lineJson.data || []);
      const capsJson = await capsRes.json();
      setSchedulingFull(!!capsJson.data?.recipient_schedule);
      setWaCheckedFull(!!capsJson.data?.wa_checked_at);
      const audJson = await audRes.json();
      setSavedAudiences(audJson.data || []);
      setSavedAvailable(!!audJson.available);
      const protJson = await protRes.json();
      if (protJson.data) {
        setApprovalThreshold(protJson.data.approval_threshold ?? 500);
        setWinFrom(protJson.data.quiet_hours?.to_hour ?? 8);
        setWinTo(protJson.data.quiet_hours?.from_hour ?? 22);
      }
    } catch { /* المعالج يعمل بالافتراضيات */ }
  }, []);

  useEffect(() => { load(); loadMeta(); }, [load, loadMeta]);

  const pacing: PacingConfig = useMemo(() => normalizePacing({
    preset,
    delay_min_sec: delayMin,
    delay_max_sec: delayMax,
    batch_size: batchSize,
    batch_pause_min: batchPause,
    campaign_daily_cap: campaignCap === '' ? null : Number(campaignCap),
  }), [preset, delayMin, delayMax, batchSize, batchPause, campaignCap]);

  const applyPreset = (p: typeof preset) => {
    setPreset(p);
    if (p !== 'custom') {
      setDelayMin(PACING_PRESETS[p].delay_min_sec);
      setDelayMax(PACING_PRESETS[p].delay_max_sec);
      setBatchSize(PACING_PRESETS[p].batch_size);
      setBatchPause(PACING_PRESETS[p].batch_pause_min);
    }
  };

  const selectedCaps = useMemo(
    () => lineMetas.filter((l) => selectedLines.includes(l.instance_name)).map((l) => l.effective_daily_cap ?? 100000),
    [lineMetas, selectedLines]
  );

  // ── المعاينة الحية (مصدر «مرشح» فقط؛ القوائم تُقدَّر من عدد أعضائها) ──
  const filterJson = useMemo(() => JSON.stringify(buildFilter(flt)), [flt]);
  const selectedLinesKey = selectedLines.join(',');
  useEffect(() => {
    if (!showForm) return;
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(async () => {
      if (source !== 'filter') { setPreview(null); return; }
      setPreviewBusy(true);
      try {
        const res = await fetch('/api/campaigns/audience', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filter: JSON.parse(filterJson),
            line_instances: selectedLinesKey ? selectedLinesKey.split(',') : [],
            pacing,
            send_window: { from: winFrom, to: winTo },
          }),
        });
        const json = await res.json();
        if (res.ok) setPreview(json.data);
      } catch { /* المعاينة إرشادية */ }
      setPreviewBusy(false);
    }, 500);
  }, [showForm, source, filterJson, selectedLinesKey, pacing, winFrom, winTo]);

  const listEstimate = useMemo(() => {
    if (source !== 'list' || !listId || selectedCaps.length === 0) return null;
    const members = lists.find((l) => l.id === listId)?.members_count ?? 0;
    return estimateDuration({ recipients: members, line_daily_caps: selectedCaps, pacing, window_hours_per_day: windowHours(winFrom, winTo) });
  }, [source, listId, lists, selectedCaps, pacing, winFrom, winTo]);

  const toggleIn = (arr: string[], v: string, set: (a: string[]) => void) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  async function create() {
    if (!title.trim()) { notify({ kind: 'error', title: 'اسم الحملة مطلوب' }); return; }
    if (!text.trim() && mediaType === 'none' && !templateId) { notify({ kind: 'error', title: 'نص الرسالة مطلوب', body: 'اكتب النص أو اختر قالباً أو أرفق وسائط.' }); return; }
    if (selectedLines.length === 0) { notify({ kind: 'error', title: 'اختر خطاً واحداً على الأقل للإرسال' }); return; }
    setCreating(true);
    try {
      const res = await fetch('/api/campaigns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          mode,
          source,
          filter: source === 'filter' ? buildFilter(flt) : undefined,
          list_id: source === 'list' ? listId : undefined,
          saved_id: source === 'saved' ? savedId : undefined,
          contact_ids: source === 'contacts' ? contactsText.split(/[\s,،]+/).filter(Boolean) : undefined,
          template_id: templateId || undefined,
          text: text.trim() || undefined,
          extra_texts: extraTexts.map((t) => t.trim()).filter(Boolean),
          media: mediaType === 'none' ? undefined : { type: mediaType, url: mediaUrl.trim() },
          line_instances: selectedLines,
          strategy,
          pacing,
          send_window: { from: winFrom, to: winTo },
          scheduled_at: scheduledAt || undefined,
          auto_tag: autoTag,
          staff_name: staffName,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'فشل إنشاء الحملة');
      if (json.requires_approval) {
        notify({ kind: 'info', title: 'أُنشئت الحملة وبانتظار الموافقة', body: `سبب طلب الموافقة: ${json.approval_reasons?.join('؛ ') || 'تجاوز العتبة'} — لن يبدأ الإرسال قبل اعتماد حامل صلاحية «اعتماد الحملات».` });
      } else {
        notify({ kind: 'success', title: 'أُنشئت الحملة', body: `${json.recipients_count} مستلماً بعد استبعادات الحماية. شغّلها من بطاقتها عندما تكون جاهزاً.` });
      }
      setShowForm(false);
      setTitle(''); setText(''); setExtraTexts(['', '', '']); setTemplateId('');
      load(); loadMeta();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر إنشاء الحملة', body: e.message });
    } finally {
      setCreating(false);
    }
  }

  async function act(c: Campaign, action: string) {
    const labels: Record<string, { title: string; body: string; confirm: string; danger?: boolean }> = {
      send_now: { title: 'تشغيل الحملة الآن؟', body: 'سيبدأ المحرك الإرسال فوراً ضمن إعدادات الحماية (سقوف، صمت، قواطع).', confirm: 'تشغيل' },
      resume: { title: 'استئناف الحملة؟', body: 'سيكمل المحرك من حيث توقف، مع إعادة تخطيط فواصل المستلمين المتبقين.', confirm: 'استئناف' },
      pause: { title: 'إيقاف الحملة مؤقتاً؟', body: 'سيتوقف الإرسال عند نهاية الرسالة الحالية ويمكن الاستئناف لاحقاً.', confirm: 'إيقاف مؤقت' },
      cancel: { title: 'إلغاء الحملة نهائياً؟', body: 'سيُحذف المستلمون المنتظرون ولن يمكن التراجع. المُرسل يبقى في سجل الحملة.', confirm: 'إلغاء نهائي', danger: true },
      submit: { title: 'إعادة تقديم الحملة للموافقة؟', body: 'ستعود إلى حالة «بانتظار الموافقة» ولن تُرسل قبل الاعتماد.', confirm: 'تقديم' },
      approve: { title: 'اعتماد إطلاق هذه الحملة؟', body: 'الاعتماد يفتح بوابة الإطلاق للمحرك. يُسجَّل قرارك في سجل التدقيق.', confirm: 'اعتماد الإطلاق' },
      reject: { title: 'رفض إطلاق هذه الحملة؟', body: 'ستبقى الحملة محظورة الإرسال حتى تُعدَّل وتُعاد تقديمها. يُسجَّل قرارك في سجل التدقيق.', confirm: 'رفض', danger: true },
    };
    const meta = labels[action];
    if (meta) {
      const ok = await ask({ title: meta.title, body: meta.body, confirmLabel: meta.confirm, danger: meta.danger });
      if (!ok) return;
    }
    try {
      const res = await fetch('/api/campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: c.id, action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'فشل الإجراء');
      notify({ kind: 'success', title: 'تم تنفيذ الإجراء' });
      load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تنفيذ الإجراء', body: e.message });
    }
  }

  async function openDetail(c: Campaign) {
    try {
      const res = await fetch(`/api/campaigns/${c.id}?limit=200`);
      const json = await res.json();
      setDetail({ campaign: json.campaign, recipients: json.recipients || [], counts: json.counts || {}, byVariant: json.byVariant ?? null });
    } catch { notify({ kind: 'error', title: 'تعذر تحميل تفاصيل الحملة' }); }
  }

  async function saveAudience() {
    const audienceTitle = title.trim();
    if (!audienceTitle) { notify({ kind: 'error', title: 'اكتب اسماً للحملة أولاً', body: 'سيُستخدم الاسم نفسه اسماً للجمهور المحفوظ.' }); return; }
    try {
      const res = await fetch('/api/campaigns/audiences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: audienceTitle, filter: buildFilter(flt) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'فشل حفظ الجمهور');
      notify({ kind: 'success', title: 'حُفظ الجمهور', body: 'الجمهور حيّ: يُعاد حساب أعضائه عند كل استعمال.' });
      loadMeta();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر حفظ الجمهور', body: e.message });
    }
  }

  const tagChips = (selected: string[], onToggle: (id: string) => void) => (
    <div className="flex flex-wrap gap-1.5">
      {tags.length === 0 && <span className="text-xs text-n-400">لا وسوم بعد</span>}
      {tags.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onToggle(t.id)}
          className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${selected.includes(t.id) ? 'border-fuchsia-500 bg-fuchsia-600 text-white' : 'border-n-200 bg-white text-n-600 hover:border-fuchsia-300 dark:border-n-700 dark:bg-n-800 dark:text-n-300'}`}
        >
          {t.name_ar} <span className="opacity-70">({t.contact_count})</span>
        </button>
      ))}
    </div>
  );

  const setF = (patch: Partial<Flt>) => setFlt((f) => ({ ...f, ...patch }));
  const triSelect = (value: '' | 'yes' | 'no', onChange: (v: '' | 'yes' | 'no') => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value as '' | 'yes' | 'no')} className={inputCls}>
      <option value="">الكل</option>
      <option value="yes">نعم</option>
      <option value="no">لا</option>
    </select>
  );
  const multiToggle = (options: { v: string; label: string }[], selected: string[], onToggle: (v: string) => void) => (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.v} type="button" onClick={() => onToggle(o.v)} className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${selected.includes(o.v) ? 'border-fuchsia-500 bg-fuchsia-600 text-white' : 'border-n-200 bg-white text-n-600 hover:border-fuchsia-300 dark:border-n-700 dark:bg-n-800 dark:text-n-300'}`}>{o.label}</button>
      ))}
    </div>
  );

  const approvalChip = (c: Campaign) => {
    const a = c.throttle?.approval;
    if (!a || a.status === 'not_required') return null;
    if (a.status === 'pending') return <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">بانتظار موافقة الإطلاق</span>;
    if (a.status === 'approved') return <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">معتمدة للإطلاق</span>;
    if (a.status === 'rejected') return <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">مرفوضة الإطلاق{a.note ? `: ${a.note}` : ''}</span>;
    return null;
  };
  const gateBlocked = (c: Campaign) => {
    const m = c.throttle?.mode || 'classic';
    if (m !== 'classic') return 'نمط قادم في C-2';
    const a = c.throttle?.approval?.status;
    if (a === 'pending') return 'بانتظار الموافقة';
    if (a === 'rejected') return 'مرفوضة — أعد التقديم';
    return null;
  };

  return (
      <div dir="rtl" className="mx-auto max-w-6xl space-y-5 p-4 text-right sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-xl font-black text-n-900 dark:text-n-50">الحملات</h1>
            <p className="text-xs text-n-500">إرسال جماعي محكوم بحارس مخاطر الخطوط: سقوف يومية، ساعات صمت، قواطع دائرة، وموافقة إطلاق للحملات الكبيرة والباردة.</p>
          </div>
          <button type="button" onClick={() => setShowForm(!showForm)} className="ms-auto rounded-xl bg-fuchsia-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-fuchsia-700">
            {showForm ? 'إغلاق المعالج' : '+ حملة جديدة'}
          </button>
        </div>

        {schedulingFull === false && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
            وضع التوافق: جدولة المستلمين الدقيقة (خط ثابت لكل مستلم + توقيت فردي) تُفعَّل بعد تطبيق مقترح قاعدة البيانات C-1 على الخادم. حتى ذلك الحين يعمل الإيقاع بمنسّق داخل الخادم ويُشتق توزيع الخطوط حتمياً — الحماية والسقوف والقواطع فعّالة بالكامل في الوضعين.
          </div>
        )}

        {showForm && (
          <section className="space-y-5 rounded-2xl border border-n-200 bg-[var(--card-bg)] p-5 shadow-sm dark:border-n-700">
            {/* النمط والاسم */}
            <div>
              <label className={labelCls}>اسم الحملة</label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: عرض نهاية العام لعملاء دمشق" className={inputCls} />
            </div>
            <div>
              <span className={labelCls}>نمط الحملة</span>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {MODES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    disabled={!m.ready}
                    onClick={() => setMode(m.key)}
                    className={`rounded-xl border p-3 text-right transition ${mode === m.key ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-950/30' : 'border-n-200 dark:border-n-700'} ${!m.ready ? 'cursor-not-allowed opacity-60' : 'hover:border-fuchsia-300'}`}
                  >
                    <span className="flex items-center gap-2 text-sm font-bold text-n-800 dark:text-n-100">
                      {m.label}
                      {!m.ready && <span className="rounded-full bg-n-200 px-2 py-0.5 text-[10px] font-bold text-n-600 dark:bg-n-700 dark:text-n-300">قريباً — C-2</span>}
                    </span>
                    <span className="mt-1 block text-[11px] leading-4 text-n-500">{m.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* الجمهور */}
            <div className="rounded-xl border border-n-200 p-4 dark:border-n-700">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-n-800 dark:text-n-100">الجمهور</span>
                <div className="flex gap-1">
                  {([['filter', 'منشئ الجمهور'], ['list', 'قائمة جاهزة'], ['saved', 'جمهور محفوظ'], ['contacts', 'أرقام يدوية']] as const).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setSource(k)} className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${source === k ? 'bg-fuchsia-600 text-white' : 'bg-n-100 text-n-600 hover:bg-n-200 dark:bg-n-800 dark:text-n-300'}`}>{l}</button>
                  ))}
                </div>
                {source === 'filter' && savedAvailable && (
                  <button type="button" onClick={saveAudience} className="ms-auto text-xs font-bold text-fuchsia-700 hover:underline dark:text-fuchsia-300">حفظ هذا الجمهور للاستعمال لاحقاً</button>
                )}
              </div>

              {source === 'filter' && (
                <div className="space-y-4">
                  <div>
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className={labelCls}>الوسوم — لديه</span>
                      <select value={flt.tagMode} onChange={(e) => setF({ tagMode: e.target.value as 'any' | 'all' })} className="rounded-lg border border-n-200 bg-n-50 px-2 py-1 text-xs dark:border-n-700 dark:bg-n-800">
                        <option value="any">أي وسم منها</option>
                        <option value="all">كل الوسوم معاً</option>
                      </select>
                    </div>
                    {tagChips(flt.tagSel, (id) => toggleIn(flt.tagSel, id, (a) => setF({ tagSel: a })))}
                  </div>
                  <div>
                    <span className={labelCls}>الوسوم — ليس لديه أي منها (استبعاد)</span>
                    {tagChips(flt.tagNone, (id) => toggleIn(flt.tagNone, id, (a) => setF({ tagNone: a })))}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><span className={labelCls}>نوع الكيان</span>{multiToggle([{ v: 'individual', label: 'فرد' }, { v: 'organization', label: 'منظمة' }, { v: 'group', label: 'مجموعة' }], flt.entity_types, (v) => toggleIn(flt.entity_types, v, (a) => setF({ entity_types: a })))}</div>
                    <div><span className={labelCls}>الدور التجاري</span>{multiToggle([{ v: 'b2c', label: 'عميل فردي B2C' }, { v: 'b2b', label: 'شركة B2B' }, { v: 'vendor', label: 'مورّد' }, { v: 'partner', label: 'شريك' }, { v: 'staff', label: 'موظف' }], flt.commercial_roles, (v) => toggleIn(flt.commercial_roles, v, (a) => setF({ commercial_roles: a })))}</div>
                    <div><label className={labelCls}>المصادر (افصل بفاصلة)</label><input value={flt.sourcesText} onChange={(e) => setF({ sourcesText: e.target.value })} className={inputCls} placeholder="walk_in, referral…" /></div>
                    <div><label className={labelCls}>الدول (رموز، بفاصلة)</label><input value={flt.countriesText} onChange={(e) => setF({ countriesText: e.target.value })} className={inputCls} placeholder="SY, LB" /></div>
                    <div><label className={labelCls}>المدن (بفاصلة)</label><input value={flt.citiesText} onChange={(e) => setF({ citiesText: e.target.value })} className={inputCls} /></div>
                    <div><label className={labelCls}>الأحياء (بفاصلة)</label><input value={flt.districtsText} onChange={(e) => setF({ districtsText: e.target.value })} className={inputCls} /></div>
                    <div><label className={labelCls}>لديه شركة</label>{triSelect(flt.has_company, (v) => setF({ has_company: v }))}</div>
                    <div><label className={labelCls}>لديه بريد إلكتروني</label>{triSelect(flt.has_email, (v) => setF({ has_email: v }))}</div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="flex items-center gap-2 text-sm text-n-700 dark:text-n-200"><input type="checkbox" checked={flt.is_favorite} onChange={(e) => setF({ is_favorite: e.target.checked })} className="h-4 w-4 accent-fuchsia-600" /> المفضّلة فقط</label>
                    <label className="flex items-center gap-2 text-sm text-n-700 dark:text-n-200"><input type="checkbox" checked={flt.wa_confirmed} onChange={(e) => setF({ wa_confirmed: e.target.checked })} className="h-4 w-4 accent-fuchsia-600" /> رقم مؤكد على واتساب فقط (الأكثر أماناً)</label>
                    <div><label className={labelCls}>فُحص واتساب خلال (يوم)</label><input type="number" value={flt.wa_checked_within_days} onChange={(e) => setF({ wa_checked_within_days: e.target.value })} disabled={waCheckedFull === false} className={inputCls} />{waCheckedFull === false && <p className="mt-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">مرشح حداثة فحص واتساب غير متاح حالياً</p>}</div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div><label className={labelCls}>راسلنا أولاً من قبل</label>{triSelect(flt.has_inbound, (v) => setF({ has_inbound: v }))}</div>
                    <div><label className={labelCls}>حالة محادثته الحالية</label>
                      <select value={flt.conversation_status} onChange={(e) => setF({ conversation_status: e.target.value })} className={inputCls}>
                        <option value="">الكل</option><option value="open">مفتوحة</option><option value="pending">قيد الانتظار</option><option value="resolved">محلولة</option>
                      </select>
                    </div>
                    <div><label className={labelCls}>آخر رسالة منه</label>
                      <select value={flt.last_message_from} onChange={(e) => setF({ last_message_from: e.target.value as Flt['last_message_from'] })} className={inputCls}>
                        <option value="">الكل</option><option value="contact">العميل</option><option value="staff">نحن</option>
                      </select>
                    </div>
                    <div><label className={labelCls}>محادثات سابقة على الأقل</label><input type="number" value={flt.min_conversations} onChange={(e) => setF({ min_conversations: e.target.value })} className={inputCls} /></div>
                    <div><label className={labelCls}>رسائل واردة سابقة على الأقل</label><input type="number" value={flt.min_inbound_messages} onChange={(e) => setF({ min_inbound_messages: e.target.value })} className={inputCls} /></div>
                    <div><label className={labelCls}>نشط خلال (يوم)</label><input type="number" value={flt.last_activity_within_days} onChange={(e) => setF({ last_activity_within_days: e.target.value })} className={inputCls} /></div>
                    <div><label className={labelCls}>خامل منذ أكثر من (يوم)</label><input type="number" value={flt.last_activity_older_days} onChange={(e) => setF({ last_activity_older_days: e.target.value })} className={inputCls} /></div>
                    <div><label className={labelCls}>لم تصله حملة منذ (يوم)</label><input type="number" value={flt.no_campaign_within_days} onChange={(e) => setF({ no_campaign_within_days: e.target.value })} className={inputCls} /></div>
                  </div>
                </div>
              )}

              {source === 'list' && (
                <select value={listId} onChange={(e) => setListId(e.target.value)} className={inputCls}>
                  <option value="">— اختر قائمة —</option>
                  {lists.map((l) => <option key={l.id} value={l.id}>{l.title} ({l.members_count} عضواً)</option>)}
                </select>
              )}
              {source === 'saved' && (
                savedAvailable ? (
                  <select value={savedId} onChange={(e) => setSavedId(e.target.value)} className={inputCls}>
                    <option value="">— اختر جمهوراً محفوظاً —</option>
                    {savedAudiences.map((a) => <option key={a.id} value={a.id}>{a.title}</option>)}
                  </select>
                ) : (
                  <p className="text-xs font-medium text-amber-700 dark:text-amber-300">الجماهير المحفوظة تُفعَّل بعد تطبيق مقترح قاعدة البيانات C-1 على الخادم.</p>
                )
              )}
              {source === 'contacts' && (
                <textarea value={contactsText} onChange={(e) => setContactsText(e.target.value)} rows={3} className={inputCls} placeholder="معرّفات جهات الاتصال مفصولة بفواصل أو أسطر" />
              )}

              {/* لوحة المعاينة */}
              <div className="mt-4 rounded-xl bg-n-50 p-3 dark:bg-n-800/60">
                {source === 'filter' && (
                  preview ? (
                    <div className="space-y-1 text-sm">
                      <div className="flex flex-wrap gap-x-5 gap-y-1">
                        <span>المطابق للمرشح: <b>{preview.matched}</b></span>
                        <span className="text-rose-600">مستبعد حمايةً: منسحب {preview.excluded.optout} · بلا واتساب/هاتف {preview.excluded.no_wa} · تكرار/تهدئة {preview.excluded.freq_cooldown}</span>
                        <span>الصافي القابل للإرسال: <b className="text-fuchsia-700 dark:text-fuchsia-300">{preview.net}</b></span>
                      </div>
                      {preview.unavailable_filters && preview.unavailable_filters.length > 0 && (
                        <p className="text-xs font-bold text-amber-700 dark:text-amber-300">{preview.unavailable_filters.join('؛ ')}</p>
                      )}
                      <p className="text-xs text-n-500">
                        نسبة من راسلونا أولاً: {Math.round(preview.inbound_share * 100)}%
                        {preview.cold
                          ? <span className="font-bold text-rose-600"> — جمهور بارد: سيُفرض سطر الانسحاب وستحتاج الحملة موافقة إطلاق.</span>
                          : ' — جمهور دافئ.'}
                        {' '}استبعادات الحماية (المنسحبون، الأرقام الميتة، سقف التكرار والتهدئة) مطبقة دائماً ولا يمكن إيقافها.
                      </p>
                      {preview.estimate && (
                        <p className="text-xs font-semibold text-n-700 dark:text-n-200">
                          المدة المتوقعة: {preview.estimate.total_days} {preview.estimate.total_days === 1 ? 'يوم' : 'أيام'} · القيد الرابط: {preview.estimate.binding_label} · طاقة يومية {preview.estimate.per_day_capacity} رسالة
                        </p>
                      )}
                      {!preview.estimate && selectedLines.length === 0 && <p className="text-xs text-n-400">اختر خطوط الإرسال بالأسفل لحساب المدة المتوقعة.</p>}
                    </div>
                  ) : <p className="text-xs text-n-400">{previewBusy ? 'جارٍ حساب الجمهور…' : 'عدّل المرشحات وستظهر المعاينة الحية هنا.'}</p>
                )}
                {source === 'list' && listEstimate && (
                  <p className="text-sm text-n-700 dark:text-n-200">تقدير أولي قبل استبعادات الحماية: {listEstimate.total_days} {listEstimate.total_days === 1 ? 'يوم' : 'أيام'} · القيد الرابط: {listEstimate.binding_label}</p>
                )}
                {source === 'list' && !listEstimate && <p className="text-xs text-n-400">اختر قائمة وخطوط إرسال لتقدير المدة. العدد النهائي بعد استبعادات الحماية يظهر عند الإنشاء.</p>}
                {(preview?.net ?? 0) > approvalThreshold && source === 'filter' && (
                  <p className="mt-1 text-xs font-bold text-amber-700 dark:text-amber-300">تنبيه: الجمهور الصافي أكبر من عتبة الموافقة ({approvalThreshold}) — ستتطلب الحملة اعتماداً قبل الإطلاق.</p>
                )}
              </div>
            </div>

            {/* الرسالة */}
            <div className="rounded-xl border border-n-200 p-4 dark:border-n-700">
              <span className="mb-3 block text-sm font-bold text-n-800 dark:text-n-100">الرسالة</span>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>قالب جاهز (يملأ النص والوسائط)</label>
                  <select
                    value={templateId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setTemplateId(id);
                      const t = templates.find((x) => x.id === id);
                      if (t) {
                        setText(t.body || '');
                        if (t.media?.type && t.media?.url) { setMediaType(t.media.type); setMediaUrl(t.media.url); }
                      }
                    }}
                    className={inputCls}
                  >
                    <option value="">— بلا قالب —</option>
                    {templates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>وسائط مرفقة</label>
                  <div className="flex gap-2">
                    <select value={mediaType} onChange={(e) => setMediaType(e.target.value as typeof mediaType)} className="w-32 rounded-xl border border-n-200 bg-n-50 px-2 py-2 text-sm dark:border-n-700 dark:bg-n-800">
                      <option value="none">بدون</option><option value="image">صورة</option><option value="video">فيديو</option><option value="document">مستند</option>
                    </select>
                    {mediaType !== 'none' && <input value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="رابط الوسائط" className={inputCls} />}
                  </div>
                </div>
              </div>
              <label className={`${labelCls} mt-3`}>نص الرسالة — المتغيرات: {'{name}'} الاسم، {'{first_name}'} الاسم الأول، {'{city}'} المدينة، {'{company}'} الشركة، {'{staff}'} اسمك</label>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className={inputCls} placeholder="مرحباً {first_name}، …" />
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {extraTexts.map((t, i) => (
                  <div key={i}>
                    <label className={labelCls}>صياغة بديلة {['B', 'C', 'D'][i]} (اختياري — تنويع تلقائي بين المستلمين)</label>
                    <textarea value={t} onChange={(e) => { const a = [...extraTexts]; a[i] = e.target.value; setExtraTexts(a); }} rows={2} className={inputCls} />
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-n-400">التنويع يوزّع الصياغات على المستلمين لتخفيف بصمة التكرار؛ لا توجد صيغ «دوران» مخفية أخرى — ما تراه هنا هو كل ما يدعمه النظام.</p>
            </div>

            {/* الخطوط والتدوير */}
            <div className="rounded-xl border border-n-200 p-4 dark:border-n-700">
              <div className="mb-3 flex flex-wrap items-center gap-3">
                <span className="text-sm font-bold text-n-800 dark:text-n-100">خطوط الإرسال والتدوير</span>
                <select value={strategy} onChange={(e) => setStrategy(e.target.value as RotationStrategy)} className="rounded-lg border border-n-200 bg-n-50 px-2 py-1.5 text-xs font-semibold dark:border-n-700 dark:bg-n-800">
                  <option value="health_weighted">مرجّح بصحة الخط (موصى به)</option>
                  <option value="round_robin">تناوب دوري متساوٍ</option>
                  <option value="random">قفز عشوائي بين الخطوط</option>
                </select>
                <span className="text-[11px] text-n-400">كل مستلم يرتبط بخط واحد ثابت طوال الحملة (وأي تسلسل لاحق) — الرد يصل حتماً على خط الإرسال نفسه.</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {lineMetas.length === 0 && <p className="text-xs text-n-400">لا خطوط متصلة متاحة.</p>}
                {lineMetas.map((l) => (
                  <label key={l.instance_name} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-3 transition ${selectedLines.includes(l.instance_name) ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-950/30' : 'border-n-200 dark:border-n-700'} ${!l.eligible ? 'opacity-70' : ''}`}>
                    <input type="checkbox" checked={selectedLines.includes(l.instance_name)} onChange={() => toggleIn(selectedLines, l.instance_name, setSelectedLines)} className="mt-1 h-4 w-4 accent-fuchsia-600" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-bold text-n-800 dark:text-n-100">
                        <span className={`h-2 w-2 rounded-full ${BAND_DOT[l.health_label] || 'bg-rose-500'}`} />
                        {l.title_ar || l.instance_name}
                        <span className="text-xs font-semibold text-n-500">الصحة {l.health_score} ({l.health_label})</span>
                        {l.in_warmup && <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">تسخين</span>}
                      </span>
                      <span className="block text-[11px] text-n-500">
                        السقف الفعّال اليوم: {l.effective_daily_cap ?? '—'} · المتبقي: {l.remaining_today ?? '—'}
                        {l.breaker_tripped && <span className="font-bold text-rose-600"> · قاطع الحماية متعثّر — سيُستبعد تلقائياً</span>}
                        {!l.eligible && l.exclusion_reason && <span className="font-bold text-rose-600"> · {l.exclusion_reason}</span>}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {/* الإيقاع */}
            <div className="rounded-xl border border-n-200 p-4 dark:border-n-700">
              <span className="mb-3 block text-sm font-bold text-n-800 dark:text-n-100">إيقاع الإرسال ونافذته</span>
              <div className="mb-3 flex flex-wrap gap-2">
                {([['cautious', 'حذرة (تسخين/خطوط جديدة)'], ['balanced', 'متوازنة'], ['fast', 'سريعة (جمهور دافئ)'], ['custom', 'مخصص']] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => applyPreset(k)} className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${preset === k ? 'border-fuchsia-500 bg-fuchsia-600 text-white' : 'border-n-200 text-n-600 hover:border-fuchsia-300 dark:border-n-700 dark:text-n-300'}`}>{l}</button>
                ))}
                <span className="text-[11px] leading-5 text-n-400">فواصل عشوائية بين الرسائل ضمن النطاق — لا إيقاع آلي ثابت أبداً.</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-5">
                <div><label className={labelCls}>فاصل أدنى (ث)</label><input type="number" value={delayMin} onChange={(e) => { setDelayMin(Number(e.target.value)); setPreset('custom'); }} className={inputCls} /></div>
                <div><label className={labelCls}>فاصل أقصى (ث)</label><input type="number" value={delayMax} onChange={(e) => { setDelayMax(Number(e.target.value)); setPreset('custom'); }} className={inputCls} /></div>
                <div><label className={labelCls}>حجم الدفعة</label><input type="number" value={batchSize} onChange={(e) => { setBatchSize(Number(e.target.value)); setPreset('custom'); }} className={inputCls} /></div>
                <div><label className={labelCls}>استراحة بين الدفعات (د)</label><input type="number" value={batchPause} onChange={(e) => { setBatchPause(Number(e.target.value)); setPreset('custom'); }} className={inputCls} /></div>
                <div><label className={labelCls}>سقف الحملة اليومي الكلي</label><input type="number" value={campaignCap} onChange={(e) => setCampaignCap(e.target.value)} placeholder="اختياري" className={inputCls} /></div>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div><label className={labelCls}>نافذة الإرسال من (ساعة)</label><input type="number" min={0} max={23} value={winFrom} onChange={(e) => setWinFrom(Number(e.target.value))} className={inputCls} /></div>
                <div><label className={labelCls}>إلى (ساعة)</label><input type="number" min={0} max={23} value={winTo} onChange={(e) => setWinTo(Number(e.target.value))} className={inputCls} /></div>
                <div><label className={labelCls}>جدولة البدء (اختياري)</label><input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} className={inputCls} /></div>
              </div>
              <label className="mt-3 flex items-center gap-2 text-sm text-n-700 dark:text-n-200">
                <input type="checkbox" checked={autoTag} onChange={(e) => setAutoTag(e.target.checked)} className="h-4 w-4 accent-fuchsia-600" />
                وسم محادثات الحملة تلقائياً باسمها
              </label>
              <p className="mt-2 text-[11px] text-n-400">ساعات الصمت القسرية من إعدادات الحماية تتفوق على نافذة الحملة دائماً. الحملات فوق {approvalThreshold} مستلماً أو ذات الجمهور البارد تحتاج موافقة إطلاق قبل أي إرسال.</p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={create} disabled={creating} className="rounded-xl bg-fuchsia-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-fuchsia-700 disabled:opacity-60">
                {creating ? 'جارٍ الإنشاء…' : 'إنشاء الحملة'}
              </button>
              <button type="button" onClick={() => setShowForm(false)} className="rounded-xl border border-n-200 px-5 py-2.5 text-sm font-semibold text-n-600 transition hover:bg-n-50 dark:border-n-700 dark:text-n-300 dark:hover:bg-n-800">إلغاء</button>
            </div>
          </section>
        )}

        {/* القائمة */}
        {loading ? (
          <p className="py-10 text-center text-sm text-n-400">جارٍ التحميل…</p>
        ) : campaigns.length === 0 ? (
          <p className="py-10 text-center text-sm text-n-400">لا حملات بعد — أنشئ أول حملة من الزر بالأعلى.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {campaigns.map((c) => {
              const st = STATUS_STYLE[c.status] || STATUS_STYLE.draft;
              const blocked = gateBlocked(c);
              const modeLabel = MODES.find((m) => m.key === (c.throttle?.mode || 'classic'))?.label || 'بثّ كلاسيكي';
              const lineSet: string[] = c.throttle?.line_set?.instances || (c.line_instance ? [c.line_instance] : []);
              const total = c.total_recipients || 0;
              const pctDone = total > 0 ? Math.round(((c.sent_count + c.failed_count + c.skipped_count) / total) * 100) : 0;
              return (
                <article key={c.id} className="rounded-2xl border border-n-200 bg-[var(--card-bg)] p-4 shadow-sm dark:border-n-700">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-n-900 dark:text-n-50">{c.title}</h3>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${st.cls}`}>{st.label}</span>
                    <span className="rounded-full bg-fuchsia-100 px-2 py-0.5 text-[11px] font-bold text-fuchsia-700 dark:bg-fuchsia-900/40 dark:text-fuchsia-300">{modeLabel}</span>
                    {approvalChip(c)}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-n-500">{c.text}</p>
                  <p className="mt-1 text-[11px] text-n-400">
                    الخطوط: {lineSet.join('، ') || '—'} · أُنشئت {new Date(c.created_at).toLocaleString('ar')}
                    {c.scheduled_at && <> · مجدولة {new Date(c.scheduled_at).toLocaleString('ar')}</>}
                  </p>
                  <div className="mt-3">
                    <div className="mb-1 flex justify-between text-[11px] text-n-500">
                      <span>أُرسل {c.sent_count} · فشل {c.failed_count} · تُخطّي {c.skipped_count} · من {total}</span>
                      <span>{pctDone}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-n-100 dark:bg-n-800">
                      <div className="h-full rounded-full bg-fuchsia-500 transition-all" style={{ width: `${pctDone}%` }} />
                    </div>
                  </div>
                  {blocked && (c.status === 'draft' || c.status === 'paused' || c.status === 'scheduled') && (
                    <p className="mt-2 text-[11px] font-bold text-amber-700 dark:text-amber-300">الإطلاق محظور: {blocked}</p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(c.status === 'draft' || c.status === 'scheduled') && !blocked && (
                      <button type="button" onClick={() => act(c, 'send_now')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">تشغيل الآن</button>
                    )}
                    {c.status === 'paused' && !blocked && (
                      <button type="button" onClick={() => act(c, 'resume')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">استئناف</button>
                    )}
                    {c.status === 'running' && (
                      <button type="button" onClick={() => act(c, 'pause')} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600">إيقاف مؤقت</button>
                    )}
                    {c.throttle?.approval?.status === 'pending' && (
                      <>
                        <button type="button" onClick={() => act(c, 'approve')} className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700">اعتماد الإطلاق</button>
                        <button type="button" onClick={() => act(c, 'reject')} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700">رفض</button>
                      </>
                    )}
                    {c.throttle?.approval?.status === 'rejected' && c.status === 'draft' && (
                      <button type="button" onClick={() => act(c, 'submit')} className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700">إعادة تقديم للموافقة</button>
                    )}
                    {c.status !== 'done' && c.status !== 'cancelled' && (
                      <button type="button" onClick={() => act(c, 'cancel')} className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-800 dark:hover:bg-rose-950/30">إلغاء</button>
                    )}
                    <button type="button" onClick={() => openDetail(c)} className="rounded-lg border border-n-200 px-3 py-1.5 text-xs font-bold text-n-600 hover:bg-n-50 dark:border-n-700 dark:text-n-300 dark:hover:bg-n-800">المستلمون</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* التفاصيل */}
        {detail && (
          <section className="rounded-2xl border border-n-200 bg-[var(--card-bg)] p-5 shadow-sm dark:border-n-700">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-n-900 dark:text-n-50">مستلمو «{detail.campaign.title}»</h2>
              <span className="text-xs text-n-500">
                {Object.entries(detail.counts).map(([k, v]) => `${k}: ${v}`).join(' · ')}
              </span>
              {detail.byVariant && (
                <span className="text-xs text-n-500">
                  الصياغات: {Object.entries(detail.byVariant).map(([v, counts]) => `${v}: أُرسل ${counts.sent || 0}/فشل ${counts.failed || 0}`).join(' · ')}
                </span>
              )}
              <button type="button" onClick={() => setDetail(null)} className="ms-auto rounded-lg border border-n-200 px-3 py-1.5 text-xs font-semibold text-n-600 hover:bg-n-50 dark:border-n-700 dark:text-n-300">إغلاق</button>
            </div>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-right text-xs">
                <thead>
                  <tr className="border-b border-n-200 text-n-500 dark:border-n-700">
                    <th className="py-2 pe-2 font-semibold">الاسم</th>
                    <th className="py-2 pe-2 font-semibold">الهاتف</th>
                    <th className="py-2 pe-2 font-semibold">الحالة</th>
                    <th className="py-2 pe-2 font-semibold">الخط</th>
                    <th className="py-2 pe-2 font-semibold">الصياغة</th>
                    <th className="py-2 font-semibold">ملاحظة</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.recipients.map((r) => (
                    <tr key={r.id} className="border-b border-n-100 dark:border-n-800">
                      <td className="py-1.5 pe-2">{r.display_name || '—'}</td>
                      <td className="py-1.5 pe-2" dir="ltr">{r.phone_e164}</td>
                      <td className="py-1.5 pe-2">{r.status}</td>
                      <td className="py-1.5 pe-2">{r.line_instance || '—'}</td>
                      <td className="py-1.5 pe-2">{r.variant || '—'}</td>
                      <td className="py-1.5 text-n-500">{r.skip_reason || r.error || (r.sent_at ? new Date(r.sent_at).toLocaleString('ar') : '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
  );
}

export default function CampaignsPage() {
  return (
    <AppShell>
      <CampaignsPageContent />
    </AppShell>
  );
}
