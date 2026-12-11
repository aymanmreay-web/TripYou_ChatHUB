'use client';

/**
 * مكتبة قوالب رضا العملاء (CSAT-1) — قسم «رضا العملاء» في مركز
 * الإعدادات: المدير يفعّل قالباً واحداً من الخمسة المعتمدة، يعاينه
 * كما يراه العميل داخل واتساب، ويعدّل نص الرسالة وتسميات الأزرار/
 * الخيارات لأي قالب مع «استعادة الافتراضي». الدرجات الموحّدة مرتبطة
 * بالحالات في الخادم — التعديل هنا نصّي فقط ولا يكسر التقارير.
 * الحفظ عبر PUT /api/settings/csat-templates (csat.manage_templates).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Pencil, RotateCcw, Save, Star } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Button } from '../ui';
import { toast } from '../common/Toaster';
import { DirtyIndicator, useGuardedForm } from '../shell/ShellContext';
import { isSnapshotDirty, snapshotOf } from '../../lib/navigation/shell';
import {
  CSAT_REASONS,
  CSAT_TEMPLATE_DEFS,
  type CsatTemplateOverride,
  type CsatTemplatesConfig,
  type ResolvedCsatTemplate,
} from '../../lib/csat/templates';

const fieldCls =
  'min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 text-sm text-[var(--text-main)]';

export function CsatTemplates() {
  const { user } = useApp();
  const canManage =
    user?.role === 'super_admin' ||
    ((user as any)?.permissions || []).includes('csat.manage_templates');
  const [config, setConfig] = useState<CsatTemplatesConfig | null>(null);
  const [templates, setTemplates] = useState<ResolvedCsatTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<CsatTemplateOverride>({});
  // حارس التغييرات (الهيكلية 1.3): لقطة المسودة عند بدء التحرير —
  // التجاهل يسترجعها كاملة (النص والتسميات واختيار القالب النشط).
  const [draftInitial, setDraftInitial] = useState<CsatTemplateOverride>({});
  const guardRef = useRef<{ dirty: boolean; save: () => Promise<boolean>; discard: () => void }>({
    dirty: false, save: async () => true, discard: () => {},
  });
  useGuardedForm({
    id: 'csat-templates',
    isDirty: () => guardRef.current.dirty,
    save: () => guardRef.current.save(),
    discard: () => guardRef.current.discard(),
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/settings/csat-templates', { cache: 'no-store' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذر تحميل قوالب الرضا');
      setConfig(json.data);
      setTemplates(Array.isArray(json.templates) ? json.templates : []);
    } catch (e: any) {
      setError(e?.message || 'تعذر تحميل قوالب الرضا');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (next: CsatTemplatesConfig): Promise<boolean> => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/settings/csat-templates', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'تعذر حفظ قوالب الرضا');
      setConfig(json.data);
      toast({ title: 'تم حفظ قوالب الرضا', kind: 'success' });
      await load();
      return true;
    } catch (e: any) {
      setError(e?.message || 'تعذر حفظ قوالب الرضا');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (tpl: ResolvedCsatTemplate) => {
    const ov = config?.overrides[tpl.key] || {};
    const initialDraft: CsatTemplateOverride = {
      title: tpl.title,
      message: tpl.message,
      labels: Object.fromEntries(tpl.options.map((o) => [o.state, o.label])),
      reasonMessage: tpl.reasonMessage,
      reasonLabels: Object.fromEntries(tpl.reasons.map((r) => [r.key, r.label])),
    };
    setDraft(initialDraft);
    setDraftInitial(snapshotOf(initialDraft));
    setEditingKey(tpl.key);
  };

  const saveEdit = async (key: string): Promise<boolean> => {
    if (!config) return false;
    // نحفظ فقط ما اختلف عن الافتراضي فعلياً — الباقي يبقى «افتراضياً» نظيفاً
    const def = CSAT_TEMPLATE_DEFS.find((d) => d.key === key)!;
    const ov: CsatTemplateOverride = {};
    if (draft.title && draft.title !== def.defaultTitle) ov.title = draft.title;
    if (draft.message && draft.message !== def.defaultMessage) ov.message = draft.message;
    const labels: Record<string, string> = {};
    for (const o of def.options) {
      const v = draft.labels?.[o.state];
      if (v && v !== o.defaultLabel) labels[o.state] = v;
    }
    if (Object.keys(labels).length) ov.labels = labels;
    if (def.hasReasonFollowup) {
      if (draft.reasonMessage && draft.reasonMessage !== def.defaultReasonMessage) {
        ov.reasonMessage = draft.reasonMessage;
      }
      const rl: Record<string, string> = {};
      for (const r of CSAT_REASONS) {
        const v = draft.reasonLabels?.[r.key];
        if (v && v !== r.defaultLabel) rl[r.key] = v;
      }
      if (Object.keys(rl).length) ov.reasonLabels = rl;
    }
    const overrides = { ...config.overrides };
    if (Object.keys(ov).length) overrides[def.key] = ov; else delete overrides[def.key];
    setEditingKey(null);
    return save({ active: config.active, overrides });
  };

  const csatDirty = editingKey !== null && isSnapshotDirty(draftInitial, draft);
  guardRef.current = {
    dirty: csatDirty,
    save: async () => (editingKey ? saveEdit(editingKey) : true),
    discard: () => setDraft(snapshotOf(draftInitial)),
  };

  const restoreDefault = async (key: string) => {
    if (!config) return;
    const overrides = { ...config.overrides };
    delete overrides[key as keyof typeof overrides];
    setEditingKey(null);
    await save({ active: config.active, overrides });
  };

  return (
    <section aria-label="رضا العملاء" className="rounded-3xl bg-[var(--card-bg)] p-4 shadow-sm">
      <h2 className="flex items-center gap-2 font-bold">
        <Star className="h-5 w-5 text-[var(--accent)]" aria-hidden /> قوالب تقييم رضا العملاء
      </h2>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        يُرسل القالب المفعّل إلى العميل داخل محادثة واتساب نفسها بعد اعتماد المشرف حلّ المحادثة فقط —
        بحد أقصى مرة كل ٧ أيام للعميل، ولا يُرسل للمحادثات القصيرة جداً أو الموسومة سبام/محظورة.
        تعديل النصوص والتسميات لا يغيّر الدرجات الموحّدة المرتبطة بالحالات، فتبقى التقارير قابلة للمقارنة
        {canManage ? '' : ' — التعديل والتفعيل للمدير ومالكي صلاحية إدارة القوالب'}.
      </p>

      {error && <p role="alert" className="mt-3 text-sm text-[var(--bad)]">{error}</p>}
      {loading ? (
        <p className="mt-3 text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>
      ) : (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          {templates.map((tpl) => {
            const isActive = config?.active === tpl.key;
            const isEditing = editingKey === tpl.key;
            const hasOverride = !!config?.overrides[tpl.key];
            return (
              <article
                key={tpl.key}
                className={`rounded-2xl border p-3 ${
                  isActive ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border-subtle)] bg-[var(--card-elevated)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <b className="text-sm text-[var(--text-main)]">{tpl.nameAr}</b>
                  <span className="flex items-center gap-2">
                    {hasOverride && (
                      <span className="rounded-full bg-[var(--card-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                        معدّل
                      </span>
                    )}
                    {isActive ? (
                      <span className="flex items-center gap-1 rounded-full bg-[var(--accent)] px-2 py-0.5 text-[11px] font-bold text-[var(--bubble-user-text)]">
                        <CheckCircle2 className="h-3 w-3" aria-hidden /> المفعّل
                      </span>
                    ) : canManage ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={saving}
                        onClick={() => config && save({ ...config, active: tpl.key })}
                      >
                        تفعيل
                      </Button>
                    ) : null}
                  </span>
                </div>

                {/* معاينة كما يراها العميل */}
                <div className="mt-3 rounded-2xl bg-[var(--card-bg)] p-3" dir="rtl">
                  <p className="text-xs font-bold text-[var(--text-main)]">{tpl.title}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--text-main)]">{tpl.message}</p>
                  {tpl.kind === 'buttons' ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {tpl.options.map((o) => (
                        <span key={o.state} className="rounded-full border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]">
                          {o.label}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1">
                      <span className="inline-block rounded-full bg-[var(--card-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--accent)]">
                        ☰ {tpl.listButtonLabel}
                      </span>
                      {tpl.options.map((o) => (
                        <p key={o.state} className="rounded-lg bg-[var(--card-surface)] px-2 py-1 text-xs text-[var(--text-main)]">
                          {o.label}
                        </p>
                      ))}
                    </div>
                  )}
                  {tpl.hasReasonFollowup && (
                    <p className="mt-2 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-muted)]">
                      عند «سيئة» فقط تتبعها رسالة أسباب: {tpl.reasons.map((r) => r.label).join(' · ')}
                    </p>
                  )}
                  {tpl.key === 'nps' && (
                    <p className="mt-2 border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-muted)]">
                      مقياس ولاء — يُقرأ منفصلاً عن درجات الرضا في التقارير.
                    </p>
                  )}
                </div>

                {canManage && !isEditing && (
                  <div className="mt-2 flex gap-2">
                    <Button size="sm" variant="ghost" onClick={() => startEdit(tpl)}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden /> تعديل النصوص والتسميات
                    </Button>
                    {hasOverride && (
                      <Button size="sm" variant="ghost" disabled={saving} onClick={() => restoreDefault(tpl.key)}>
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden /> استعادة الافتراضي
                      </Button>
                    )}
                  </div>
                )}

                {canManage && isEditing && (
                  <div className="mt-3 space-y-2">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[var(--text-muted)]">عنوان الرسالة</span>
                      <input
                        className={fieldCls}
                        value={draft.title || ''}
                        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[var(--text-muted)]">نص الرسالة</span>
                      <textarea
                        className={`${fieldCls} min-h-[88px] py-2`}
                        value={draft.message || ''}
                        onChange={(e) => setDraft({ ...draft, message: e.target.value })}
                      />
                    </label>
                    {tpl.options.map((o) => (
                      <label key={o.state} className="block space-y-1">
                        <span className="text-xs font-semibold text-[var(--text-muted)]">
                          تسمية «{o.state}»{o.score !== null ? ` (الدرجة الموحّدة ${o.score})` : ' (NPS)'}
                        </span>
                        <input
                          className={fieldCls}
                          value={draft.labels?.[o.state] || ''}
                          onChange={(e) =>
                            setDraft({ ...draft, labels: { ...(draft.labels || {}), [o.state]: e.target.value } })
                          }
                        />
                      </label>
                    ))}
                    {tpl.hasReasonFollowup && (
                      <>
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-[var(--text-muted)]">نص رسالة الأسباب</span>
                          <textarea
                            className={`${fieldCls} min-h-[64px] py-2`}
                            value={draft.reasonMessage || ''}
                            onChange={(e) => setDraft({ ...draft, reasonMessage: e.target.value })}
                          />
                        </label>
                        {tpl.reasons.map((r) => (
                          <label key={r.key} className="block space-y-1">
                            <span className="text-xs font-semibold text-[var(--text-muted)]">تسمية سبب «{r.key}»</span>
                            <input
                              className={fieldCls}
                              value={draft.reasonLabels?.[r.key] || ''}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  reasonLabels: { ...(draft.reasonLabels || {}), [r.key]: e.target.value },
                                })
                              }
                            />
                          </label>
                        ))}
                      </>
                    )}
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="primary" disabled={saving} onClick={() => void saveEdit(tpl.key)}>
                        <Save className="h-3.5 w-3.5" aria-hidden /> حفظ التعديل
                      </Button>
                      <DirtyIndicator dirty={csatDirty} />
                      <Button size="sm" variant="ghost" onClick={() => setEditingKey(null)}>
                        إلغاء
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
