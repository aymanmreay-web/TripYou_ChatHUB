'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import { DirtyIndicator, useGuardedForm } from '../shell/ShellContext';
import { isSnapshotDirty, snapshotOf } from '../../lib/navigation/shell';

/**
 * إعدادات حماية الخطوط والحملات (C-1): كل ما يضبطه المدير لحماية الخطوط
 * من الحظر — سقوف يومية، سقف تكرار لكل جهة، عتبة الموافقة، منحنى
 * التسخين، وحساسية قواطع الدائرة. تُحفظ في hub.app_settings وتُفرض
 * خادمياً في محرك الحملات. ساعات الهدوء ليست هنا: تُدار من قسم
 * «ساعات الهدوء» بيد المدير الأعلى فقط (قرار المالك 2026-11-26)،
 * وتظهر هنا للعرض فقط.
 */
type WarmupStage = { max_age_days: number; daily_cap: number };
type Protection = {
  default_line_daily_cap: number;
  quiet_hours: { enabled: boolean; from_hour: number; to_hour: number; timezone: string };
  global_freq_per_day: number;
  global_freq_per_week: number;
  cooldown_days_after_campaign: number;
  approval_threshold: number;
  approval_for_cold: boolean;
  force_optout_line_for_cold: boolean;
  warmup_curve: WarmupStage[];
  breaker: { consecutive_failures: number; failure_rate_window: number; failure_rate_max: number; optout_rate_max: number; optout_min_sample: number };
  min_health_for_campaign: number;
};

export function CampaignProtectionSettings() {
  const { ask } = useOverlay();
  const [data, setData] = useState<Protection | null>(null);
  const [initial, setInitial] = useState<Protection | null>(null);
  const guardRef = useRef<{ dirty: boolean; save: () => Promise<boolean>; discard: () => void }>({
    dirty: false, save: async () => true, discard: () => {},
  });
  useGuardedForm({
    id: 'campaign-protection',
    isDirty: () => guardRef.current.dirty,
    save: () => guardRef.current.save(),
    discard: () => guardRef.current.discard(),
  });
  const [canEdit, setCanEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/settings/campaign-protection');
      const json = await res.json();
      if (json.data) { setData(json.data); setInitial(snapshotOf(json.data)); setCanEdit(!!json.can_edit); }
    } catch { /* تُعرض الافتراضيات عند أول نجاح */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (!data) return null;

  const num = (label: string, value: number, onChange: (n: number) => void, hint?: string, step?: string) => (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-n-500">{label}</span>
      <input
        type="number"
        value={value}
        step={step}
        disabled={!canEdit}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-xl border border-n-200 bg-n-50 px-3 py-2 text-sm text-n-800 outline-none focus:border-fuchsia-400 disabled:opacity-60 dark:border-n-700 dark:bg-n-800"
      />
      {hint && <span className="mt-1 block text-[11px] text-n-400">{hint}</span>}
    </label>
  );

  const toggle = (label: string, value: boolean, onChange: (b: boolean) => void, hint?: string) => (
    <label className="flex cursor-pointer items-start gap-2">
      <input
        type="checkbox"
        checked={value}
        disabled={!canEdit}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-fuchsia-600 disabled:opacity-60"
      />
      <span>
        <span className="block text-sm font-medium text-n-700 dark:text-n-200">{label}</span>
        {hint && <span className="block text-[11px] text-n-400">{hint}</span>}
      </span>
    </label>
  );

  async function save(skipConfirm = false): Promise<boolean> {
    if (!data) return false;
    const ok = skipConfirm || await ask({
      title: 'حفظ إعدادات الحماية؟',
      body: 'تُطبَّق الإعدادات الجديدة على كل الحملات الجارية والقادمة فوراً، ويُسجَّل التغيير في سجل التدقيق.',
      confirmLabel: 'حفظ الإعدادات',
    });
    if (!ok) return false;
    setSaving(true);
    setErr('');
    try {
      const res = await fetch('/api/settings/campaign-protection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'فشل الحفظ');
      setData(json.data);
      setInitial(snapshotOf(json.data));
      notify({ kind: 'success', title: 'حُفظت إعدادات الحماية', body: 'المحرك يفرضها الآن على كل إرسال.' });
      return true;
    } catch (e: any) {
      setErr(e.message);
      notify({ kind: 'error', title: 'تعذر الحفظ', body: e.message });
      return false;
    } finally {
      setSaving(false);
    }
  }

  // حارس التغييرات (الهيكلية 1.3): اللقطة تشمل منحنى التسخين وقواطع الدائرة.
  const dirty = !!initial && isSnapshotDirty(initial, data);
  guardRef.current = {
    dirty,
    save: () => save(true),
    discard: () => { if (initial) setData(snapshotOf(initial)); },
  };

  const set = (patch: Partial<Protection>) => setData((d) => (d ? { ...d, ...patch } : d));
  const setBreaker = (patch: Partial<Protection['breaker']>) => setData((d) => (d ? { ...d, breaker: { ...d.breaker, ...patch } } : d));

  return (
    <div className="mt-4 rounded-2xl border border-fuchsia-200 bg-fuchsia-50/50 p-4 dark:border-fuchsia-900/50 dark:bg-fuchsia-950/20">
      <div className="mb-1 flex items-center gap-2">
        <h3 className="text-sm font-bold text-n-800 dark:text-n-100">حماية الخطوط والحملات</h3>
      </div>
      <p className="mb-4 text-xs leading-5 text-n-500">
        هذه القيم هي حارس المخاطر لمحرك الحملات: يفرضها الخادم على كل إرسال، ولا تستطيع أي حملة تجاوزها.
        درجة صحة كل خط وتشخيصه التفصيلي في صفحة «الخطوط».
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {num('السقف اليومي الافتراضي لكل خط', data.default_line_daily_cap, (n) => set({ default_line_daily_cap: n }), 'يُستخدم عندما لا يملك الخط سقفاً خاصاً في صفحة الخطوط')}
        {num('الحد الأدنى لصحة خط يدخل حملة (0–100)', data.min_health_for_campaign, (n) => set({ min_health_for_campaign: n }), 'الخطوط دون هذا الحد تُستبعد تلقائياً من التدوير')}
        {num('سقف التكرار اليومي لكل جهة اتصال', data.global_freq_per_day, (n) => set({ global_freq_per_day: n }), 'رسائل حملات كحد أقصى في 24 ساعة — عبر كل الحملات')}
        {num('سقف التكرار الأسبوعي لكل جهة اتصال', data.global_freq_per_week, (n) => set({ global_freq_per_week: n }), 'رسائل حملات كحد أقصى في 7 أيام')}
        {num('أيام التهدئة بعد أي حملة', data.cooldown_days_after_campaign, (n) => set({ cooldown_days_after_campaign: n }), '0 = بلا تهدئة إضافية فوق سقوف التكرار')}
        {num('عتبة موافقة الإطلاق (عدد المستلمين)', data.approval_threshold, (n) => set({ approval_threshold: n }), 'الحملات الأكبر تحتاج موافقة حامل صلاحية «اعتماد الحملات»')}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {toggle('أي جمهور بارد يحتاج موافقة دائماً', data.approval_for_cold, (b) => set({ approval_for_cold: b }), 'بارد = أغلب جمهوره لم يراسلنا أولاً — الخطر الأعلى على الخطوط')}
        {toggle('فرض سطر الانسحاب في الحملات الباردة', data.force_optout_line_for_cold, (b) => set({ force_optout_line_for_cold: b }), 'يُضاف «للإيقاف ردّ بكلمة: إيقاف» تلقائياً لرسائل الجمهور البارد')}
      </div>

      <div className="mt-5 rounded-xl border border-n-200 bg-white/60 p-3 dark:border-n-700 dark:bg-n-900/40">
        <span className="mb-1 block text-xs font-bold text-n-700 dark:text-n-200">ساعات الهدوء (للعرض فقط هنا)</span>
        <p className="text-sm text-n-600 dark:text-n-300">
          {data.quiet_hours.enabled
            ? `مفعّلة: لا إرسال حملات من ${String(data.quiet_hours.from_hour).padStart(2, '0')}:00 إلى ${String(data.quiet_hours.to_hour).padStart(2, '0')}:00 (${data.quiet_hours.timezone}) — حتى لو نافذة الحملة مفتوحة.`
            : 'معطّلة حالياً — الحملات ترسل في أي ساعة ضمن نوافذها الخاصة.'}
        </p>
        <p className="mt-1 text-[11px] text-n-400">
          تُدار ساعات الهدوء من قسم «ساعات الهدوء» في الإعدادات بيد المدير الأعلى فقط (قرار المالك 2026-11-26)،
          ولا تُعدَّل من شاشة الحماية هذه.
        </p>
      </div>

      <div className="mt-4 rounded-xl border border-n-200 bg-white/60 p-3 dark:border-n-700 dark:bg-n-900/40">
        <span className="mb-2 block text-xs font-bold text-n-700 dark:text-n-200">منحنى تسخين الخطوط الجديدة (سقف يومي حسب عمر الخط أثناء فترة التسخين)</span>
        <div className="space-y-2">
          {data.warmup_curve.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-sm text-n-600 dark:text-n-300">
              <span>حتى عمر</span>
              <input type="number" value={s.max_age_days} disabled={!canEdit} onChange={(e) => { const c = [...data.warmup_curve]; c[i] = { ...c[i], max_age_days: Number(e.target.value) }; set({ warmup_curve: c }); }} className="w-20 rounded-lg border border-n-200 bg-n-50 px-2 py-1.5 text-sm disabled:opacity-60 dark:border-n-700 dark:bg-n-800" />
              <span>يوم ← سقف</span>
              <input type="number" value={s.daily_cap} disabled={!canEdit} onChange={(e) => { const c = [...data.warmup_curve]; c[i] = { ...c[i], daily_cap: Number(e.target.value) }; set({ warmup_curve: c }); }} className="w-24 rounded-lg border border-n-200 bg-n-50 px-2 py-1.5 text-sm disabled:opacity-60 dark:border-n-700 dark:bg-n-800" />
              <span>رسالة/يوم</span>
              {canEdit && data.warmup_curve.length > 1 && (
                <button type="button" onClick={() => set({ warmup_curve: data.warmup_curve.filter((_, j) => j !== i) })} className="text-xs font-semibold text-rose-600 hover:underline">حذف المرحلة</button>
              )}
            </div>
          ))}
        </div>
        {canEdit && (
          <button type="button" onClick={() => set({ warmup_curve: [...data.warmup_curve, { max_age_days: 30, daily_cap: 500 }] })} className="mt-2 text-xs font-semibold text-fuchsia-700 hover:underline dark:text-fuchsia-300">+ إضافة مرحلة</button>
        )}
        <p className="mt-2 text-[11px] text-n-400">بعد آخر مرحلة يسري سقف الخط اليدوي. التسخين التلقائي الكامل قادم في C-3؛ هنا القيم بإشرافك اليدوي.</p>
      </div>

      <div className="mt-4 rounded-xl border border-n-200 bg-white/60 p-3 dark:border-n-700 dark:bg-n-900/40">
        <span className="mb-2 block text-xs font-bold text-n-700 dark:text-n-200">حساسية قواطع الدائرة (توقف تلقائي عند الخطر)</span>
        <div className="grid gap-4 sm:grid-cols-2">
          {num('أخطاء إرسال متتالية توقف الخط', data.breaker.consecutive_failures, (n) => setBreaker({ consecutive_failures: n }), 'نفس مفهوم حارس المخاطر في صندوق الوارد')}
          {num('معدل فشل أقصى في النافذة', data.breaker.failure_rate_max, (n) => setBreaker({ failure_rate_max: n }), '0.10 = 10%', '0.01')}
          {num('حجم نافذة معدل الفشل (محاولة)', data.breaker.failure_rate_window, (n) => setBreaker({ failure_rate_window: n }))}
          {num('معدل انسحاب يوقف الحملة كلها', data.breaker.optout_rate_max, (n) => setBreaker({ optout_rate_max: n }), '0.02 = 2% — إشارة الخطر الأقوى', '0.005')}
          {num('حد أدنى لعينة الانسحاب', data.breaker.optout_min_sample, (n) => setBreaker({ optout_min_sample: n }), 'لا يُقيَّم معدل الانسحاب قبل هذا العدد من الإرسالات')}
        </div>
      </div>

      {err && <p className="mt-3 text-xs font-semibold text-rose-600">{err}</p>}
      {canEdit ? (
        <span className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="rounded-xl bg-fuchsia-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-fuchsia-700 disabled:opacity-60"
        >
          {saving ? 'جارٍ الحفظ…' : 'حفظ إعدادات الحماية'}
        </button>
        <DirtyIndicator dirty={dirty} />
        </span>
      ) : (
        <p className="mt-4 text-xs text-n-400">العرض فقط — الحفظ يتطلب صلاحية «إدارة الحملات».</p>
      )}
    </div>
  );
}
