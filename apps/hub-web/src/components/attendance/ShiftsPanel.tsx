'use client';

/**
 * قسم «الورديات والدوام» — إدارة القوالب (ATT-1) بسلوك صفحة المعاينة
 * المعتمدة: قوالب بأسماء جاهزة أو مخصصة، نمطان (محدد من–إلى يشمل
 * العابر لمنتصف الليل / حر بهدف صافي ونافذة تواجد اختيارية)، بانٍ
 * بريكات حتى 4 (مدة + مدفوع/غير مدفوع) مع حساب الصافي حياً، وسماح
 * تأخر (افتراضي 10 دقائق). التخزين hub.shift_templates (مقترح ATT-1)؛
 * قبل تطبيقه تظهر حالة «غير مفعّلة بعد» عربية بدل أي انهيار.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Moon, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Badge, Button, IconButton, Segmented, Switch } from '../ui';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import { netMinutesOf } from '../../lib/attendance/engine';
import { SUGGESTED_SHIFT_NAMES } from '../../lib/attendance/templates';
import type { ShiftBreak, ShiftTemplate } from '../../lib/attendance/types';
import { attendanceApi, fmtMinutes } from './api';

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)]';

interface Draft {
  id: string | null;
  name: string;
  mode: 'fixed' | 'free';
  start_time: string;
  end_time: string;
  target_hours: number;
  window_start: string;
  window_end: string;
  use_peak: boolean;
  peak_start: string;
  peak_end: string;
  breaks: ShiftBreak[];
  late_grace_minutes: number;
}

const EMPTY_DRAFT: Draft = {
  id: null,
  name: '',
  mode: 'fixed',
  start_time: '09:00',
  end_time: '17:00',
  target_hours: 8,
  window_start: '',
  window_end: '',
  use_peak: false,
  peak_start: '11:00',
  peak_end: '14:00',
  breaks: [{ label: 'استراحة', minutes: 60, paid: false }],
  late_grace_minutes: 10,
};

function draftFrom(t: ShiftTemplate): Draft {
  return {
    id: t.id,
    name: t.name,
    mode: t.mode,
    start_time: t.start_time || '09:00',
    end_time: t.end_time || '17:00',
    target_hours: Math.round(((t.target_net_minutes || 480) / 60) * 10) / 10,
    window_start: t.window_start || '',
    window_end: t.window_end || '',
    use_peak: !!(t.peak_start && t.peak_end),
    peak_start: t.peak_start || '11:00',
    peak_end: t.peak_end || '14:00',
    breaks: t.breaks.length ? t.breaks.map((b) => ({ ...b })) : [],
    late_grace_minutes: t.late_grace_minutes,
  };
}

function draftNet(d: Draft): number {
  return netMinutesOf({
    assignment_id: '',
    template_id: '',
    name: d.name,
    mode: d.mode,
    start_time: d.start_time,
    end_time: d.end_time,
    target_net_minutes: Math.round(d.target_hours * 60),
    window_start: d.window_start || null,
    window_end: d.window_end || null,
    peak_start: null,
    peak_end: null,
    breaks: d.breaks,
    late_grace_minutes: d.late_grace_minutes,
  });
}

export function BreaksEditor({
  breaks,
  onChange,
}: {
  breaks: ShiftBreak[];
  onChange: (next: ShiftBreak[]) => void;
}) {
  const set = (i: number, patch: Partial<ShiftBreak>) =>
    onChange(breaks.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-[var(--text-main)]">البريكات المسموحة</span>
        {breaks.length < 4 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange([...breaks, { label: 'استراحة', minutes: 30, paid: false }])}
          >
            <Plus className="h-4 w-4" aria-hidden /> إضافة بريك
          </Button>
        )}
      </div>
      {breaks.length === 0 && <p className="text-xs text-[var(--text-muted)]">بلا بريكات — الصافي يساوي مدة الوردية كاملة.</p>}
      {breaks.map((b, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <input
            className={`${inputCls} min-w-[120px] flex-1`}
            value={b.label}
            onChange={(e) => set(i, { label: e.target.value })}
            aria-label="اسم البريك"
          />
          <input
            className={`${inputCls} w-24`}
            type="number"
            min={1}
            max={240}
            value={b.minutes}
            onChange={(e) => set(i, { minutes: Number(e.target.value) || 0 })}
            aria-label="مدة البريك بالدقائق"
          />
          <span className="text-xs text-[var(--text-muted)]">دقيقة</span>
          <Segmented
            value={b.paid ? 'paid' : 'unpaid'}
            onChange={(v) => set(i, { paid: v === 'paid' })}
            options={[
              { value: 'unpaid', label: 'غير مدفوع' },
              { value: 'paid', label: 'مدفوع' },
            ]}
          />
          <IconButton
            aria-label="حذف البريك"
            onClick={() => onChange(breaks.filter((_, j) => j !== i))}
            icon={<Trash2 className="h-4 w-4" aria-hidden />}
          />
        </div>
      ))}
      <p className="text-xs text-[var(--text-muted)]">غير المدفوع يُخصم من صافي الوردية؛ المدفوع يبقى ضمن زمن العمل.</p>
    </div>
  );
}

export function ShiftsPanel({ canManage }: { canManage: boolean }) {
  const { ask } = useOverlay();
  const [templates, setTemplates] = useState<ShiftTemplate[]>([]);
  const [featureOff, setFeatureOff] = useState(false);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await attendanceApi.templates();
      setTemplates(res.data);
      setFeatureOff(!!res.feature_off);
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذر تحميل القوالب' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const body = {
        name: draft.name,
        mode: draft.mode,
        start_time: draft.mode === 'fixed' ? draft.start_time : null,
        end_time: draft.mode === 'fixed' ? draft.end_time : null,
        target_net_minutes: draft.mode === 'free' ? Math.round(draft.target_hours * 60) : null,
        window_start: draft.mode === 'free' && draft.window_start ? draft.window_start : null,
        window_end: draft.mode === 'free' && draft.window_end ? draft.window_end : null,
        peak_start: draft.mode === 'free' && draft.use_peak && draft.peak_start ? draft.peak_start : null,
        peak_end: draft.mode === 'free' && draft.use_peak && draft.peak_end ? draft.peak_end : null,
        breaks: draft.breaks,
        late_grace_minutes: draft.late_grace_minutes,
      };
      if (draft.id) await attendanceApi.updateTemplate(draft.id, body);
      else await attendanceApi.createTemplate(body);
      notify({ kind: 'success', title: 'تم حفظ القالب' });
      setDraft(null);
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذر حفظ القالب' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (t: ShiftTemplate) => {
    const res = await ask({
      title: `حذف قالب «${t.name}»؟`,
      body: 'الإسنادات المرتبطة بهذا القالب ستتوقف عن إنتاج ورديات حاكمة.',
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      await attendanceApi.deleteTemplate(t.id);
      notify({ kind: 'success', title: 'تم حذف القالب' });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذر حذف القالب' });
    }
  };

  if (loading) return <p className="p-4 text-[var(--text-muted)]">جارٍ تحميل قوالب الورديات…</p>;

  if (featureOff) {
    return (
      <div className="rounded-3xl bg-[var(--card-bg)] p-5 shadow-sm">
        <h3 className="text-base font-bold text-[var(--text-main)]">الورديات غير مفعّلة بعد</h3>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          قوالب الورديات وإسناداتها بانتظار تطبيق مقترح قاعدة البيانات ATT-1 من المنسق. كاتب الحضور
          والعدّادات ومراقبة اليوم تعمل الآن على جداول الحضور القائمة.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold text-[var(--text-main)]">قوالب الورديات</h3>
        {canManage && !draft && (
          <Button variant="primary" size="sm" onClick={() => setDraft({ ...EMPTY_DRAFT })}>
            <Plus className="h-4 w-4" aria-hidden /> قالب جديد
          </Button>
        )}
      </div>

      {draft && (
        <div className="space-y-4 rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">اسم الوردية</span>
              <input
                className={inputCls}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                list="shift-name-suggestions"
                placeholder="مثال: الصباحية"
              />
              <datalist id="shift-name-suggestions">
                {SUGGESTED_SHIFT_NAMES.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            </label>
            <div>
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">النمط</span>
              <Segmented
                value={draft.mode}
                onChange={(v) => setDraft({ ...draft, mode: v as Draft['mode'] })}
                options={[
                  { value: 'fixed', label: 'محدد بالساعات' },
                  { value: 'free', label: 'حر (هدف ساعات)' },
                ]}
              />
            </div>
          </div>

          {draft.mode === 'fixed' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">من</span>
                <input className={inputCls} type="time" value={draft.start_time} onChange={(e) => setDraft({ ...draft, start_time: e.target.value })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">إلى</span>
                <input className={inputCls} type="time" value={draft.end_time} onChange={(e) => setDraft({ ...draft, end_time: e.target.value })} />
              </label>
              {draft.end_time <= draft.start_time && (
                <p className="flex items-center gap-1 text-xs text-[var(--warn)] sm:col-span-2">
                  <Moon className="h-3.5 w-3.5" aria-hidden /> وردية عابرة لمنتصف الليل — تنتهي في اليوم التالي.
                </p>
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">هدف الصافي (ساعات)</span>
                <input className={inputCls} type="number" min={0.5} max={20} step={0.5} value={draft.target_hours} onChange={(e) => setDraft({ ...draft, target_hours: Number(e.target.value) || 0 })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">نافذة التواجد من (اختياري)</span>
                <input className={inputCls} type="time" value={draft.window_start} onChange={(e) => setDraft({ ...draft, window_start: e.target.value })} />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">إلى (اختياري)</span>
                <input className={inputCls} type="time" value={draft.window_end} onChange={(e) => setDraft({ ...draft, window_end: e.target.value })} />
              </label>
              <div className="sm:col-span-3">
                <label className="flex items-center gap-2">
                  <Switch checked={draft.use_peak} onChange={(v) => setDraft({ ...draft, use_peak: v })} />
                  <span className="text-sm font-bold text-[var(--text-main)]">ساعات ذروة إلزامية داخل النافذة</span>
                </label>
                {draft.use_peak && (
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">الذروة من</span>
                      <input className={inputCls} type="time" value={draft.peak_start} onChange={(e) => setDraft({ ...draft, peak_start: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">إلى</span>
                      <input className={inputCls} type="time" value={draft.peak_end} onChange={(e) => setDraft({ ...draft, peak_end: e.target.value })} />
                    </label>
                    <p className="text-xs text-[var(--text-muted)] sm:col-span-2">يجب أن يكون الموظف متاحاً (نشاط مسجل) داخل هذه الساعات؛ انتهاؤها بلا نشاط يظهر في مراقبة اليوم بعلامة «فاتته الذروة الإلزامية».</p>
                  </div>
                )}
              </div>
            </div>
          )}

          <BreaksEditor breaks={draft.breaks} onChange={(next) => setDraft({ ...draft, breaks: next })} />

          <div className="flex flex-wrap items-end gap-3">
            <label className="block w-44">
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">سماح التأخر (دقائق)</span>
              <input className={inputCls} type="number" min={0} max={120} value={draft.late_grace_minutes} onChange={(e) => setDraft({ ...draft, late_grace_minutes: Number(e.target.value) || 0 })} />
            </label>
            <p className="flex items-center gap-1 pb-3 text-sm text-[var(--text-muted)]">
              <Clock className="h-4 w-4" aria-hidden /> الصافي المحسوب: <b className="text-[var(--text-main)]">{fmtMinutes(draftNet(draft))}</b>
            </p>
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => setDraft(null)}>إلغاء</Button>
            <Button variant="primary" onClick={save} disabled={saving || !draft.name.trim()}>
              {saving ? 'جارٍ الحفظ…' : 'حفظ القالب'}
            </Button>
          </div>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {templates.map((t) => (
          <div key={t.id} className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
            <div className="flex items-start gap-2">
              <b className="flex-1 text-[var(--text-main)]">{t.name}</b>
              {t.is_system && (
                <Badge tone="neutral">
                  <Sparkles className="h-3 w-3" aria-hidden /> افتراضي
                </Badge>
              )}
              <Badge tone={t.mode === 'free' ? 'brand' : 'neutral'}>{t.mode === 'free' ? 'حر' : 'محدد'}</Badge>
            </div>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              {t.mode === 'fixed'
                ? `${t.start_time} – ${t.end_time}${(t.end_time || '') <= (t.start_time || '') ? ' (ليلي)' : ''}`
                : `هدف صافي ${fmtMinutes(t.target_net_minutes || 0)}${t.window_start ? ` • تواجد ${t.window_start} – ${t.window_end}` : ''}${t.peak_start ? ` • ذروة إلزامية ${t.peak_start} – ${t.peak_end}` : ''}`}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              الصافي {fmtMinutes(netMinutesOf({ assignment_id: '', template_id: t.id, name: t.name, mode: t.mode, start_time: t.start_time, end_time: t.end_time, target_net_minutes: t.target_net_minutes, window_start: t.window_start, window_end: t.window_end, peak_start: t.peak_start, peak_end: t.peak_end, breaks: t.breaks, late_grace_minutes: t.late_grace_minutes }))}
              {' • '}سماح {t.late_grace_minutes} د
              {t.breaks.length > 0 && ` • ${t.breaks.length} بريك`}
            </p>
            {canManage && (
              <div className="mt-3 flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setDraft(draftFrom(t))}>تعديل</Button>
                {!t.is_system && (
                  <Button variant="danger" size="sm" onClick={() => remove(t)}>حذف</Button>
                )}
              </div>
            )}
          </div>
        ))}
        {templates.length === 0 && (
          <p className="text-sm text-[var(--text-muted)]">لا قوالب بعد — أنشئ أول قالب من الزر أعلاه.</p>
        )}
      </div>
    </div>
  );
}
