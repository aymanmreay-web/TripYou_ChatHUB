'use client';

/**
 * إسنادات الموظفين (ATT-1) — تعدد الإسنادات كما اعتمده المالك: الموظف
 * نفسه قد يحمل ورديتين أو أكثر أو أكثر من نوع دوام (أيام مختلفة، أو
 * ورديتان في اليوم، أو محدد + حر)، لكل إسناد أيامه ونطاق سريانه
 * وتخصيصه الفردي الذي يغلب القالب. التعارض في نفس اليوم والساعة
 * يكشفه الخادم قبل الحفظ (422) فتسأل الواجهة المدير بـ ask() قبل
 * الإصرار. بلا سقف لعدد الإسنادات.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, TriangleAlert } from 'lucide-react';
import { Badge, Button, Switch } from '../ui';
import { useOverlay } from '../overlay/OverlayProvider';
import { notify } from '../overlay/notify';
import type { AssignmentOverride } from '../../lib/attendance/types';
import { attendanceApi, WEEKDAY_LABELS, type ShiftAssignment as Assignment, type ShiftTemplate as Template } from './api';

const inputCls =
  'min-h-[44px] w-full rounded-xl border border-[var(--border)] bg-[var(--bg-main)] px-3 py-2 text-sm text-[var(--text-main)]';

interface Draft {
  id: string | null;
  template_id: string;
  days: number[];
  active_from: string;
  active_to: string;
  use_override: boolean;
  ov_start: string;
  ov_end: string;
  ov_target_hours: number;
  ov_peak_start: string;
  ov_peak_end: string;
  ov_grace: number;
}

const EMPTY: Draft = {
  id: null,
  template_id: '',
  days: [0, 1, 2, 3, 4],
  active_from: '',
  active_to: '',
  use_override: false,
  ov_start: '',
  ov_end: '',
  ov_target_hours: 8,
  ov_peak_start: '',
  ov_peak_end: '',
  ov_grace: 10,
};

export function AssignmentsPanel({
  staff,
  canManage,
}: {
  staff: Array<{ id: string; full_name: string }>;
  canManage: boolean;
}) {
  const { ask } = useOverlay();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [featureOff, setFeatureOff] = useState(false);
  const [staffId, setStaffId] = useState<string>('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const tplById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);

  const load = useCallback(async () => {
    try {
      const [t, a] = await Promise.all([attendanceApi.templates(), attendanceApi.assignments()]);
      setTemplates(t.data);
      setAssignments(a.data);
      setFeatureOff(!!t.feature_off || !!a.feature_off);
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذر تحميل الإسنادات' });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!staffId && staff.length) setStaffId(staff[0].id);
  }, [staff, staffId]);

  const mine = assignments.filter((a) => a.staff_id === staffId);

  const buildBody = (d: Draft, ack: boolean) => {
    const tpl = tplById.get(d.template_id);
    let override: AssignmentOverride | null = null;
    if (d.use_override && tpl) {
      override = {};
      if (tpl.mode === 'fixed') {
        if (d.ov_start) override.start_time = d.ov_start;
        if (d.ov_end) override.end_time = d.ov_end;
      } else {
        if (d.ov_target_hours > 0) override.target_net_minutes = Math.round(d.ov_target_hours * 60);
        // ذروة إلزامية خاصة بهذا الإسناد: الحقلان معاً أو لا شيء (الخادم يتحقق)
        if (d.ov_peak_start && d.ov_peak_end) {
          override.peak_start = d.ov_peak_start;
          override.peak_end = d.ov_peak_end;
        }
      }
      override.late_grace_minutes = d.ov_grace;
    }
    return {
      ...(d.id ? { id: d.id } : {}),
      staff_id: staffId,
      template_id: d.template_id,
      days: d.days,
      override,
      active_from: d.active_from || null,
      active_to: d.active_to || null,
      acknowledge_overlap: ack,
    };
  };

  const save = async (ack = false) => {
    if (!draft || !staffId) return;
    setSaving(true);
    try {
      const body = buildBody(draft, ack);
      if (draft.id) await attendanceApi.updateAssignment(body);
      else await attendanceApi.createAssignment(body);
      notify({ kind: 'success', title: 'تم حفظ الإسناد' });
      setDraft(null);
      await load();
    } catch (e: any) {
      if (e?.status === 422 && Array.isArray(e?.payload?.overlaps)) {
        const days = e.payload.overlaps.map((o: any) => WEEKDAY_LABELS[o.day] || '').filter(Boolean);
        const res = await ask({
          title: 'يوجد تعارض في الأيام والساعات',
          body: `هذا الإسناد يتداخل مع إسناد قائم لنفس الموظف (${Array.from(new Set(days)).join('، ')}). الحفظ رغم التعارض قد يجعل ورديتين حاكمتين في نفس الوقت.`,
          confirmLabel: 'الحفظ رغم التعارض',
          danger: true,
        });
        if (res.confirmed) {
          setSaving(false);
          await save(true);
          return;
        }
      } else {
        notify({ kind: 'error', title: e?.message || 'تعذر حفظ الإسناد' });
      }
    } finally {
      setSaving(false);
    }
  };

  const remove = async (a: Assignment) => {
    const tpl = tplById.get(a.template_id);
    const res = await ask({
      title: `حذف إسناد «${tpl?.name || 'وردية'}» عن هذا الموظف؟`,
      danger: true,
    });
    if (!res.confirmed) return;
    try {
      await attendanceApi.deleteAssignment(a.id);
      notify({ kind: 'success', title: 'تم حذف الإسناد' });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: e?.message || 'تعذر حذف الإسناد' });
    }
  };

  const editDraft = (a: Assignment): Draft => {
    const o = (a.override || {}) as AssignmentOverride;
    return {
      id: a.id,
      template_id: a.template_id,
      days: [...a.days],
      active_from: a.active_from || '',
      active_to: a.active_to || '',
      use_override: !!a.override,
      ov_start: o.start_time || '',
      ov_end: o.end_time || '',
      ov_target_hours: o.target_net_minutes ? o.target_net_minutes / 60 : 8,
      ov_peak_start: o.peak_start || '',
      ov_peak_end: o.peak_end || '',
      ov_grace: typeof o.late_grace_minutes === 'number' ? o.late_grace_minutes : (tplById.get(a.template_id)?.late_grace_minutes ?? 10),
    };
  };

  if (featureOff) return null; // حالة الإيقاف يعرضها قسم القوالب نفسه

  const draftTpl = draft ? tplById.get(draft.template_id) : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-bold text-[var(--text-main)]">إسنادات الموظفين</h3>
        <select className={`${inputCls} w-56`} value={staffId} onChange={(e) => setStaffId(e.target.value)} aria-label="اختيار الموظف">
          {staff.map((s) => (
            <option key={s.id} value={s.id}>{s.full_name}</option>
          ))}
        </select>
        {canManage && staffId && !draft && (
          <Button variant="primary" size="sm" onClick={() => setDraft({ ...EMPTY, template_id: templates[0]?.id || '' })}>
            <Plus className="h-4 w-4" aria-hidden /> إضافة إسناد
          </Button>
        )}
      </div>
      <p className="text-xs text-[var(--text-muted)]">
        بلا سقف لعدد الإسنادات: ورديات مختلفة لأيام مختلفة، أو ورديتان في اليوم، أو محدد + حر — ولكل إسناد تخصيصه الذي يغلب القالب.
      </p>

      {draft && (
        <div className="space-y-4 rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">القالب</span>
              <select className={inputCls} value={draft.template_id} onChange={(e) => setDraft({ ...draft, template_id: e.target.value })}>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.mode === 'free' ? 'حر' : 'محدد'})</option>
                ))}
              </select>
            </label>
            <div>
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">أيام الإسناد</span>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((label, d) => {
                  const on = draft.days.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setDraft({ ...draft, days: on ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort() })}
                      className={`min-h-[44px] rounded-full px-3 text-sm ${on ? 'bg-[var(--accent)] font-bold text-white' : 'bg-[var(--bg-main)] text-[var(--text-muted)] border border-[var(--border)]'}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">يسري من (اختياري)</span>
              <input className={inputCls} type="date" value={draft.active_from} onChange={(e) => setDraft({ ...draft, active_from: e.target.value })} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">حتى (اختياري)</span>
              <input className={inputCls} type="date" value={draft.active_to} onChange={(e) => setDraft({ ...draft, active_to: e.target.value })} />
            </label>
          </div>

          <div className="space-y-3 rounded-2xl border border-[var(--border)] p-3">
            <label className="flex items-center gap-2">
              <Switch checked={draft.use_override} onChange={(v) => setDraft({ ...draft, use_override: v })} />
              <span className="text-sm font-bold text-[var(--text-main)]">تخصيص فردي لهذا الإسناد (يغلب القالب)</span>
            </label>
            {draft.use_override && draftTpl && (
              <div className="grid gap-3 sm:grid-cols-3">
                {draftTpl.mode === 'fixed' ? (
                  <>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">من (بدل {draftTpl.start_time})</span>
                      <input className={inputCls} type="time" value={draft.ov_start} onChange={(e) => setDraft({ ...draft, ov_start: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">إلى (بدل {draftTpl.end_time})</span>
                      <input className={inputCls} type="time" value={draft.ov_end} onChange={(e) => setDraft({ ...draft, ov_end: e.target.value })} />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">هدف الصافي (ساعات)</span>
                      <input className={inputCls} type="number" min={0.5} max={20} step={0.5} value={draft.ov_target_hours} onChange={(e) => setDraft({ ...draft, ov_target_hours: Number(e.target.value) || 0 })} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">ذروة إلزامية من (بدل {draftTpl.peak_start || '—'})</span>
                      <input className={inputCls} type="time" value={draft.ov_peak_start} onChange={(e) => setDraft({ ...draft, ov_peak_start: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">ذروة إلزامية إلى (بدل {draftTpl.peak_end || '—'})</span>
                      <input className={inputCls} type="time" value={draft.ov_peak_end} onChange={(e) => setDraft({ ...draft, ov_peak_end: e.target.value })} />
                    </label>
                  </>
                )}
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">سماح التأخر (دقائق)</span>
                  <input className={inputCls} type="number" min={0} max={120} value={draft.ov_grace} onChange={(e) => setDraft({ ...draft, ov_grace: Number(e.target.value) || 0 })} />
                </label>
              </div>
            )}
          </div>

          <div className="flex gap-2">
            <span className="flex-1" />
            <Button variant="ghost" onClick={() => setDraft(null)}>إلغاء</Button>
            <Button variant="primary" onClick={() => save(false)} disabled={saving || !draft.template_id || draft.days.length === 0}>
              {saving ? 'جارٍ الحفظ…' : 'حفظ الإسناد'}
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {mine.map((a) => {
          const tpl = tplById.get(a.template_id);
          const hasOverride = !!a.override && Object.keys(a.override as object).length > 0;
          return (
            <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-3xl bg-[var(--card-bg)] p-3 shadow-sm">
              <b className="text-[var(--text-main)]">{tpl?.name || 'قالب محذوف'}</b>
              <Badge tone={tpl?.mode === 'free' ? 'brand' : 'neutral'}>{tpl?.mode === 'free' ? 'حر' : 'محدد'}</Badge>
              <span className="text-sm text-[var(--text-muted)]">
                {a.days.map((d) => WEEKDAY_LABELS[d]).join('، ')}
              </span>
              {(a.active_from || a.active_to) && (
                <small className="text-[var(--text-muted)]">
                  {a.active_from || '…'} ← {a.active_to || '…'}
                </small>
              )}
              {hasOverride && <Badge tone="warn">تخصيص فردي</Badge>}
              {canManage && (
                <>
                  <span className="flex-1" />
                  <Button variant="secondary" size="sm" onClick={() => setDraft(editDraft(a))}>تعديل</Button>
                  <Button variant="danger" size="sm" onClick={() => remove(a)}>حذف</Button>
                </>
              )}
            </div>
          );
        })}
        {staffId && mine.length === 0 && !draft && (
          <p className="flex items-center gap-1 text-sm text-[var(--text-muted)]">
            <TriangleAlert className="h-4 w-4" aria-hidden /> لا إسنادات لهذا الموظف بعد — أيامه بلا وردية حاكمة فلا حكم تأخر/غياب عليه.
          </p>
        )}
      </div>
    </div>
  );
}
