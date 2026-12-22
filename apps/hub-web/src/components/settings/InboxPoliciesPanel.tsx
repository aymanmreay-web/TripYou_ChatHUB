'use client';

/**
 * شاشة «إدارة الصناديق والسياسات» في مركز الإعدادات (ASSIGN-C3، §12.7).
 *
 * بطاقة لكل صندوق يراه المتصل (الخادم يحجب غير صناديقه): عام/المشرف،
 * الإسناد التلقائي، قواعد الفتح (منشئ بمعاينة حية)، رؤية المحتوى
 * والتعلم، سجل الأحداث. الأقسام المقفلة بلا مفتاح عائلتها تعرض
 * «صلاحية غير ممنوحة». كل الحفظ عبر مسارات C1/C2 المفروضة خادمياً —
 * الواجهة لا تحسب صلاحية ولا سياسة.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Inbox, Lock, RefreshCw, Save, Trash2, Plus, Eye, Users, Bot, ScrollText, ShieldCheck, GraduationCap } from 'lucide-react';
import { notify } from '../overlay/notify';
import { useOverlay } from '../overlay/OverlayProvider';
import { TagPicker } from '../tags/TagPicker';
import type { CategorizedTag, TagCategoryDef } from '../../lib/tags/grouping';
import { tzDisplayName, FALLBACK_TIMEZONE } from '../../lib/attendance/settings';

async function api(path: string, method = 'GET', body?: any): Promise<any> {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || `خطأ ${res.status}`);
  return json;
}

const ACTION_LABELS: Record<string, string> = {
  auto_assign: 'إسناد تلقائي',
  auto_reassign: 'إعادة إسناد تلقائي',
  auto_open_grant: 'منح فتح تلقائي',
  grant_expire: 'انتهاء منح',
  first_responder_claim: 'اقتناص مستجيب أول',
  first_responder_release: 'تحرير اقتناص',
  policy_change: 'تغيير سياسة',
  supervisor_change: 'تغيير مشرف',
};

const MODE_LABELS: Record<string, string> = { read: 'قراءة', participate: 'مشاركة', participate_reply: 'مشاركة بالرد' };
const STRATEGY_LABELS: Record<string, string> = {
  rotation: 'دوران دائري',
  least_loaded: 'الأقل حملاً',
  longest_waiting: 'الأقدم انتظاراً',
  capacity_weighted: 'موزون بالسعة',
  tag_routed: 'توجيه بالوسوم',
};
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/**
 * اسم منطقة النظام الزمنية للعرض («بتوقيت …») — من إعداد زمن العمل العام
 * (GET /api/attendance/settings، نفس مسار WorkTimeSettings) لا من نص
 * ثابت؛ الملاذ الأخير دمشق كما في lib/attendance/settings.
 */
function useSystemTimezoneLabel(): string {
  const [label, setLabel] = useState(() => tzDisplayName(FALLBACK_TIMEZONE));
  useEffect(() => {
    (async () => {
      try {
        const j = await api('/api/attendance/settings');
        const tz = j?.data?.timezone;
        if (typeof tz === 'string' && tz) setLabel(tzDisplayName(tz));
      } catch { /* صامت — يبقى الملاذ الأخير */ }
    })();
  }, []);
  return label;
}

function LockNote() {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-muted)]">
      <Lock className="h-3.5 w-3.5" /> صلاحية غير ممنوحة — هذا القسم مقفل لدورك أو لست مشرف هذا الصندوق.
    </div>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: 'custom' | 'inherit' }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${tone === 'custom' ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'}`}>
      {children}
    </span>
  );
}

function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <label className={`flex min-h-[36px] items-center gap-2 text-sm ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
      {label}
    </label>
  );
}

const inputCls = 'h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text-main)]';
const btnCls = 'inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-bold text-white disabled:opacity-50';
const ghostBtnCls = 'inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-bold text-[var(--text-main)] disabled:opacity-50';

/* ═══════════════ بطاقة صندوق واحد ═══════════════ */

function InboxPolicyCard({ inbox, staffList, isSuper }: { inbox: any; staffList: any[]; isSuper: boolean }) {
  const { ask } = useOverlay();
  const [policyData, setPolicyData] = useState<any>(null);
  const [rules, setRules] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [tags, setTags] = useState<CategorizedTag[]>([]);
  const [categories, setCategories] = useState<TagCategoryDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');

  // نماذج الأقسام
  const [aa, setAa] = useState<any>({});
  const [vis, setVis] = useState<any>({ mode: 'hidden', keep_request_options: true, learning: {} });
  const [fr, setFr] = useState<any>({});
  const [supervisorId, setSupervisorId] = useState<string>('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pol, rl, ev] = await Promise.all([
        api(`/api/inboxes/${inbox.id}/policy`),
        api(`/api/inboxes/${inbox.id}/auto-open-rules`),
        api(`/api/inboxes/${inbox.id}/policy-events?limit=50`),
      ]);
      setPolicyData(pol);
      setRules(rl.rules || []);
      setEvents(ev.events || []);
      setAa(pol.policy?.auto_assign || {});
      setVis({
        mode: pol.policy?.visibility?.mode || 'hidden',
        keep_request_options: pol.policy?.visibility?.keep_request_options ?? true,
        learning: pol.policy?.visibility?.learning || {},
      });
      setFr(pol.policy?.first_responder || {});
      setSupervisorId(pol.supervisor_id || '');
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تحميل سياسات الصندوق', body: e.message });
    } finally {
      setLoading(false);
    }
  }, [inbox.id]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const [t, c] = await Promise.all([api('/api/tags'), api('/api/tags/categories')]);
        setTags((t.tags || []).map((x: any) => ({ id: x.id, name: x.name_ar, color: x.color, scope: x.scope, category_key: x.category_key, sort_order: x.sort_order })));
        setCategories(c.categories || []);
      } catch { /* بلا وسوم: يبقى مرشح الوسوم فارغاً */ }
    })();
  }, []);

  const canWrite = policyData?.can_write || {};
  const members = policyData?.members || [];
  const memberName = (id: string) => members.find((m: any) => m.id === id)?.full_name || staffList.find((s: any) => s.id === id)?.full_name || id.slice(0, 8);

  async function saveSection(section: string, value: any, label: string) {
    setSaving(section);
    try {
      await api(`/api/inboxes/${inbox.id}/policy`, 'PUT', { section, value });
      notify({ kind: 'success', title: `حُفظ ${label}` });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: `تعذر حفظ ${label}`, body: e.message });
    } finally {
      setSaving('');
    }
  }

  async function resetSection(section: string, label: string) {
    const r = await ask({ title: `إعادة تعيين ${label}؟`, body: 'سيعود القسم إلى الافتراضي العام ويفقد تخصيص هذا الصندوق.', confirmLabel: 'إعادة تعيين', cancelLabel: 'إلغاء' });
    if (!r.confirmed) return;
    await saveSection(section, null, label);
  }

  async function saveSupervisor() {
    setSaving('supervisor');
    try {
      await api('/api/inboxes', 'PATCH', { id: inbox.id, supervisor_id: supervisorId || null });
      notify({ kind: 'success', title: 'حُفظ مشرف الصندوق' });
      await load();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر حفظ المشرف', body: e.message });
    } finally {
      setSaving('');
    }
  }

  const sectionCustom = (v: any) => v && typeof v === 'object' && Object.keys(v).length > 0;

  return (
    <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-6">
      <header className="flex flex-wrap items-center gap-3">
        <Inbox className="h-5 w-5 text-[var(--accent)]" />
        <h3 className="text-base font-black text-[var(--text-main)]">{inbox.name_ar}</h3>
        <span className="text-xs text-[var(--text-muted)]">{(inbox.line_instances || []).join(' · ') || 'بلا خطوط'}</span>
        <button type="button" onClick={() => void load()} className={ghostBtnCls}><RefreshCw className="h-3.5 w-3.5" /> تحديث</button>
      </header>

      {loading && <p className="text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>}

      {!loading && (
        <>
          {/* ── عام / المشرف ── */}
          <div className="space-y-3">
            <h4 className="flex items-center gap-2 text-sm font-black text-[var(--text-main)]"><ShieldCheck className="h-4 w-4" /> المشرف</h4>
            <div className="flex flex-wrap items-center gap-2">
              <select value={supervisorId} onChange={(e) => setSupervisorId(e.target.value)} disabled={!isSuper} className={inputCls}>
                <option value="">— بلا مشرف مسجل —</option>
                {staffList.map((s: any) => (<option key={s.id} value={s.id}>{s.full_name} ({s.role_name || s.role_key})</option>))}
              </select>
              {isSuper ? (
                <button type="button" onClick={() => void saveSupervisor()} disabled={saving === 'supervisor'} className={btnCls}><Save className="h-4 w-4" /> حفظ المشرف</button>
              ) : (
                <span className="text-xs text-[var(--text-muted)]">التعيين بيد المدير الأعلى (inbox.manage_supervisors) — المشرف الحالي: {policyData?.supervisor_id ? memberName(policyData.supervisor_id) : 'غير مسجل'}</span>
              )}
            </div>
          </div>

          {/* ── الإسناد التلقائي ── */}
          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <h4 className="flex items-center gap-2 text-sm font-black text-[var(--text-main)]">
              <Bot className="h-4 w-4" /> الإسناد التلقائي
              {sectionCustom(policyData?.policy?.auto_assign) ? <Badge tone="custom">مخصص لهذا الصندوق</Badge> : <Badge>افتراضي عام</Badge>}
            </h4>
            {!canWrite.auto_assign ? <LockNote /> : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  <Toggle checked={aa.enabled === true} onChange={(v) => setAa({ ...aa, enabled: v })} label="مفعّل لهذا الصندوق" />
                  <Toggle checked={aa.include_groups === true} onChange={(v) => setAa({ ...aa, include_groups: v })} label="يشمل المجموعات" />
                  <Toggle checked={aa.bind_shifts !== false} onChange={(v) => setAa({ ...aa, bind_shifts: v })} label="ربط بالوردية والحضور (ATT-1)" />
                  <Toggle checked={aa.ignore_shift === true} onChange={(v) => setAa({ ...aa, ignore_shift: v })} label="تجاهل الوردية صراحة (يُسجَّل)" />
                </div>
                <div className="flex flex-wrap gap-3">
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">الاستراتيجية
                    <select value={aa.strategy || 'rotation'} onChange={(e) => setAa({ ...aa, strategy: e.target.value })} className={`${inputCls} block`}>
                      {Object.entries(STRATEGY_LABELS).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">النطاق
                    <select value={aa.scope || 'new'} onChange={(e) => setAa({ ...aa, scope: e.target.value })} className={`${inputCls} block`}>
                      <option value="new">محادثات جديدة فقط</option>
                      <option value="backlog">الرصيد غير المسند فقط</option>
                      <option value="both">الجديد + الرصيد</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">سقف المحادثات المفتوحة/موظف (0 = بلا سقف صراحة)
                    <input type="number" min={0} value={aa.max_open_per_staff ?? 10} onChange={(e) => setAa({ ...aa, max_open_per_staff: Number(e.target.value) })} className={`${inputCls} block w-28`} />
                  </label>
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">إعادة إسناد بعد خمول (دقائق)
                    <input type="number" min={1} value={aa.reassign?.minutes ?? 15} onChange={(e) => setAa({ ...aa, reassign: { ...(aa.reassign || {}), minutes: Number(e.target.value), enabled: aa.reassign?.enabled === true } })} className={`${inputCls} block w-28`} />
                  </label>
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  <Toggle checked={aa.reassign?.enabled === true} onChange={(v) => setAa({ ...aa, reassign: { minutes: 15, ...(aa.reassign || {}), enabled: v } })} label="إعادة الإسناد الآلي مفعّلة" />
                  <Toggle checked={aa.fallback?.widen_off_shift === true} onChange={(v) => setAa({ ...aa, fallback: { ...(aa.fallback || {}), widen_off_shift: v } })} label="احتياط: توسيع خارج الوردية" />
                  <Toggle checked={aa.fallback?.assign_supervisor === true} onChange={(v) => setAa({ ...aa, fallback: { ...(aa.fallback || {}), assign_supervisor: v } })} label="احتياط: إسناد للمشرف" />
                  <Toggle checked={aa.fallback?.escalate_super === true} onChange={(v) => setAa({ ...aa, fallback: { ...(aa.fallback || {}), escalate_super: v } })} label="احتياط: تصعيد للمدير الأعلى" />
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => void saveSection('auto_assign', aa, 'الإسناد التلقائي')} disabled={saving === 'auto_assign'} className={btnCls}><Save className="h-4 w-4" /> حفظ الإسناد التلقائي</button>
                  <button type="button" onClick={() => void resetSection('auto_assign', 'الإسناد التلقائي')} className={ghostBtnCls}>إعادة تعيين للافتراضي</button>
                </div>
              </div>
            )}
          </div>

          {/* ── قواعد الفتح ── */}
          <RulesSection inboxId={inbox.id} rules={rules} reload={load} canWrite={!!canWrite.auto_open} members={members} tags={tags} categories={categories} memberName={memberName} />

          {/* ── رؤية المحتوى والتعلم ── */}
          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <h4 className="flex items-center gap-2 text-sm font-black text-[var(--text-main)]">
              <Eye className="h-4 w-4" /> رؤية المحتوى والتعلم
              {sectionCustom(policyData?.policy?.visibility) ? <Badge tone="custom">مخصص لهذا الصندوق</Badge> : <Badge>افتراضي عام</Badge>}
            </h4>
            {!canWrite.visibility ? <LockNote /> : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-3">
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">وضع رؤية محادثات الزملاء
                    <select value={vis.mode} onChange={(e) => setVis({ ...vis, mode: e.target.value })} className={`${inputCls} block`}>
                      <option value="hidden">مخفي (هيكل + طلبات)</option>
                      <option value="visible_readonly">ظاهر — قراءة فقط</option>
                    </select>
                  </label>
                </div>
                <div className="flex flex-wrap gap-x-6 gap-y-1">
                  <Toggle checked={vis.keep_request_options !== false} onChange={(v) => setVis({ ...vis, keep_request_options: v })} label="إبقاء خيارات الطلبات عند الظهور" />
                  <Toggle checked={vis.learning?.enabled === true} onChange={(v) => setVis({ ...vis, learning: { ...(vis.learning || {}), enabled: v } })} label="وضع التعلم مفعّل في هذا الصندوق" />
                </div>
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-muted)]"><GraduationCap className="h-3.5 w-3.5" /> متعلمون بأسمائهم (إضافة لدور المتدرب)</p>
                  <div className="flex flex-wrap gap-2">
                    {members.map((m: any) => {
                      const active = (vis.learning?.staff_ids || []).includes(m.id);
                      return (
                        <button key={m.id} type="button" onClick={() => {
                          const cur = new Set(vis.learning?.staff_ids || []);
                          if (active) cur.delete(m.id); else cur.add(m.id);
                          setVis({ ...vis, learning: { ...(vis.learning || {}), staff_ids: Array.from(cur) } });
                        }} className={`rounded-full px-3 py-1.5 text-xs font-bold ${active ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface-muted)] text-[var(--text-muted)]'}`}>
                          {m.full_name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => void saveSection('visibility', vis, 'سياسة الرؤية')} disabled={saving === 'visibility'} className={btnCls}><Save className="h-4 w-4" /> حفظ الرؤية والتعلم</button>
                  <button type="button" onClick={() => void resetSection('visibility', 'سياسة الرؤية')} className={ghostBtnCls}>إعادة تعيين للافتراضي</button>
                </div>

                {/* المستجيب الأول على مستوى الصندوق */}
                <div className="space-y-2 rounded-2xl border border-[var(--border)] p-3">
                  <p className="text-xs font-black text-[var(--text-main)]">المستجيب الأول (مستوى الصندوق — بلا قاعدة)</p>
                  <div className="flex flex-wrap gap-x-6 gap-y-1">
                    <Toggle checked={fr.enabled === true} onChange={(v) => setFr({ ...fr, enabled: v })} label="مفعّل لكل فرديات الصندوق غير المسندة" />
                    <Toggle checked={fr.exclude_oversight !== false} onChange={(v) => setFr({ ...fr, exclude_oversight: v })} label="ردود الرقابة لا تقتنص" />
                  </div>
                  <label className="block space-y-1 text-xs text-[var(--text-muted)]">مهلة صمت المقتنِص (ساعات)
                    <input type="number" min={1} value={fr.silence_hours ?? 24} onChange={(e) => setFr({ ...fr, silence_hours: Number(e.target.value) })} className={`${inputCls} block w-28`} />
                  </label>
                  <button type="button" onClick={() => void saveSection('first_responder', fr, 'المستجيب الأول')} disabled={saving === 'first_responder'} className={ghostBtnCls}><Save className="h-3.5 w-3.5" /> حفظ المستجيب الأول</button>
                </div>
              </div>
            )}
          </div>

          {/* ── سجل الأحداث ── */}
          <div className="space-y-2 border-t border-[var(--border)] pt-4">
            <h4 className="flex items-center gap-2 text-sm font-black text-[var(--text-main)]"><ScrollText className="h-4 w-4" /> سجل الأحداث</h4>
            {events.length === 0 && <p className="text-xs text-[var(--text-muted)]">لا أحداث بعد — كل فعل آلي أو تغيير سياسة سيظهر هنا.</p>}
            <ul className="space-y-1.5">
              {events.map((e: any) => (
                <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-muted)]">
                  <span className="font-bold text-[var(--text-main)]">{ACTION_LABELS[e.action] || e.action}</span>
                  <span>{new Date(e.created_at).toLocaleString('ar-SY-u-nu-latn')}</span>
                  {e.chat_jid && <span dir="ltr">{e.chat_jid}</span>}
                  {e.actor && <span>بواسطة: {e.actor === 'system' ? 'النظام' : memberName(e.actor)}</span>}
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  );
}


/* ═══════════════ قواعد الفتح التلقائي ═══════════════ */

function emptyRule() {
  return {
    name: '', mode: 'read', enabled: false, priority: 0,
    audience: { type: 'all' },
    filters: {},
    schedule: {},
    grant_ttl_hours: null as number | null,
    first_responder: false,
    first_responder_opts: { silence_hours: 24 },
  };
}

function RulesSection({ inboxId, rules, reload, canWrite, members, tags, categories, memberName }: {
  inboxId: string; rules: any[]; reload: () => Promise<void>; canWrite: boolean;
  members: any[]; tags: CategorizedTag[]; categories: TagCategoryDef[]; memberName: (id: string) => string;
}) {
  const { ask } = useOverlay();
  const tzLabel = useSystemTimezoneLabel();
  const [editing, setEditing] = useState<any>(null); // null = مغلق؛ {} = جديد؛ {id} = تعديل
  const [form, setForm] = useState<any>(emptyRule());
  const [preview, setPreview] = useState<{ count: number; schedule_active_now: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  function openNew() { setForm(emptyRule()); setEditing({}); setPreview(null); }
  function openEdit(r: any) {
    setForm({
      name: r.name, mode: r.mode, enabled: r.enabled, priority: r.priority ?? 0,
      audience: r.audience || { type: 'all' }, filters: r.filters || {}, schedule: r.schedule || {},
      grant_ttl_hours: r.grant_ttl_hours ?? null, first_responder: !!r.first_responder,
      first_responder_opts: r.first_responder_opts || { silence_hours: 24 },
    });
    setEditing(r);
    setPreview(null);
  }

  async function runPreview() {
    try {
      const res = await api(`/api/inboxes/${inboxId}/auto-open-rules/preview`, 'POST', { filters: form.filters, schedule: form.schedule });
      setPreview({ count: res.count, schedule_active_now: res.schedule_active_now });
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذرت المعاينة', body: e.message });
    }
  }

  async function saveRule() {
    setBusy(true);
    try {
      if (editing?.id) await api(`/api/inboxes/${inboxId}/auto-open-rules/${editing.id}`, 'PUT', form);
      else await api(`/api/inboxes/${inboxId}/auto-open-rules`, 'POST', form);
      notify({ kind: 'success', title: 'حُفظت القاعدة' });
      setEditing(null);
      await reload();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر حفظ القاعدة', body: e.message });
    } finally { setBusy(false); }
  }

  async function toggleRule(r: any, enabled: boolean) {
    try {
      const body: any = { enabled };
      if (!enabled) {
        const res = await ask({ title: 'تعطيل القاعدة؟', body: 'هل تُنهى أيضاً المنح النشطة الممنوحة بهذه القاعدة الآن؟', confirmLabel: 'تعطيل + إنهاء المنح', cancelLabel: 'تعطيل فقط' });
        body.terminate_grants = !!res.confirmed;
      }
      await api(`/api/inboxes/${inboxId}/auto-open-rules/${r.id}`, 'PUT', body);
      await reload();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر تغيير حالة القاعدة', body: e.message });
    }
  }

  async function deleteRule(r: any) {
    const res = await ask({ title: `حذف قاعدة «${r.name}»؟`, body: 'الحذف نهائي ولا يمس المنح القائمة. إن سبق أن منحت القاعدة وصولاً فسيُرفض الحذف حفاظاً على سلسلة التدقيق — عطّلها بدلاً من ذلك.', confirmLabel: 'حذف', cancelLabel: 'إلغاء' });
    if (!res.confirmed) return;
    try {
      await api(`/api/inboxes/${inboxId}/auto-open-rules/${r.id}`, 'DELETE');
      await reload();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر حذف القاعدة', body: e.message });
    }
  }

  const f = form.filters || {};
  const s = form.schedule || {};
  const setF = (patch: any) => setForm({ ...form, filters: { ...f, ...patch } });
  const setS = (patch: any) => setForm({ ...form, schedule: { ...s, ...patch } });

  return (
    <div className="space-y-3 border-t border-[var(--border)] pt-4">
      <h4 className="flex items-center gap-2 text-sm font-black text-[var(--text-main)]">
        <Users className="h-4 w-4" /> قواعد الفتح التلقائي والمستجيب الأول
        {canWrite && <button type="button" onClick={openNew} className={ghostBtnCls}><Plus className="h-3.5 w-3.5" /> قاعدة جديدة</button>}
      </h4>
      {!canWrite ? <LockNote /> : (
        <>
          {rules.length === 0 && <p className="text-xs text-[var(--text-muted)]">لا قواعد بعد — الفتح التلقائي متوقف لهذا الصندوق.</p>}
          <ul className="space-y-2">
            {rules.map((r: any) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] px-3 py-2">
                <span className="text-sm font-bold text-[var(--text-main)]">{r.name}</span>
                <Badge>{MODE_LABELS[r.mode] || r.mode}</Badge>
                {r.first_responder && <Badge tone="custom">مستجيب أول</Badge>}
                <span className={`text-xs font-bold ${r.enabled ? 'text-emerald-500' : 'text-[var(--text-muted)]'}`}>{r.enabled ? 'مفعّلة' : 'معطّلة'}</span>
                <span className="text-xs text-[var(--text-muted)]">أولوية {r.priority ?? 0}</span>
                <span className="ms-auto flex gap-1.5">
                  <button type="button" onClick={() => void toggleRule(r, !r.enabled)} className={ghostBtnCls}>{r.enabled ? 'تعطيل' : 'تفعيل'}</button>
                  <button type="button" onClick={() => openEdit(r)} className={ghostBtnCls}>تعديل</button>
                  <button type="button" onClick={() => void deleteRule(r)} className={ghostBtnCls}><Trash2 className="h-3.5 w-3.5" /></button>
                </span>
              </li>
            ))}
          </ul>

          {editing && (
            <div className="space-y-3 rounded-2xl border border-[var(--accent)] bg-[var(--surface-muted)] p-4">
              <p className="text-sm font-black text-[var(--text-main)]">{editing.id ? `تعديل قاعدة` : 'قاعدة جديدة'}</p>
              <div className="flex flex-wrap gap-3">
                <label className="space-y-1 text-xs text-[var(--text-muted)]">الاسم
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${inputCls} block w-56`} placeholder="اسم القاعدة" />
                </label>
                <label className="space-y-1 text-xs text-[var(--text-muted)]">الأثر
                  <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className={`${inputCls} block`}>
                    {Object.entries(MODE_LABELS).map(([k, v]) => (<option key={k} value={k}>{v}</option>))}
                  </select>
                </label>
                <label className="space-y-1 text-xs text-[var(--text-muted)]">الجمهور
                  <select value={form.audience?.type || 'all'} onChange={(e) => setForm({ ...form, audience: { ...form.audience, type: e.target.value } })} className={`${inputCls} block`}>
                    <option value="all">كل أعضاء الصندوق</option>
                    <option value="roles">أدوار محددة</option>
                    <option value="staff">موظفون بأسمائهم</option>
                    <option value="trainees">المتدربون</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs text-[var(--text-muted)]">الأولوية
                  <input type="number" value={form.priority} onChange={(e) => setForm({ ...form, priority: Number(e.target.value) })} className={`${inputCls} block w-20`} />
                </label>
                <label className="space-y-1 text-xs text-[var(--text-muted)]">مدة المنح (ساعات — فارغ = حتى الحل)
                  <input type="number" min={1} value={form.grant_ttl_hours ?? ''} onChange={(e) => setForm({ ...form, grant_ttl_hours: e.target.value === '' ? null : Number(e.target.value) })} className={`${inputCls} block w-32`} />
                </label>
              </div>

              {form.audience?.type === 'staff' && (
                <div className="flex flex-wrap gap-2">
                  {members.map((m: any) => {
                    const active = (form.audience.staff_ids || []).includes(m.id);
                    return (
                      <button key={m.id} type="button" onClick={() => {
                        const cur = new Set(form.audience.staff_ids || []);
                        if (active) cur.delete(m.id); else cur.add(m.id);
                        setForm({ ...form, audience: { ...form.audience, staff_ids: Array.from(cur) } });
                      }} className={`rounded-full px-3 py-1.5 text-xs font-bold ${active ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface)] text-[var(--text-muted)]'}`}>{m.full_name}</button>
                    );
                  })}
                </div>
              )}
              {form.audience?.type === 'roles' && (
                <input value={(form.audience.role_keys || []).join(', ')} onChange={(e) => setForm({ ...form, audience: { ...form.audience, role_keys: e.target.value.split(',').map((x: string) => x.trim()).filter(Boolean) } })} className={`${inputCls} w-full`} placeholder="مفاتيح الأدوار مفصولة بفواصل (مثال: sales_lead, sales_agent)" />
              )}

              <div className="flex flex-wrap gap-3">
                <label className="space-y-1 text-xs text-[var(--text-muted)]">نوع المحادثة
                  <select value={f.is_group === undefined ? '' : f.is_group ? 'group' : 'dm'} onChange={(e) => setF({ is_group: e.target.value === '' ? undefined : e.target.value === 'group' })} className={`${inputCls} block`}>
                    <option value="">الكل</option><option value="dm">فردية</option><option value="group">مجموعات</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs text-[var(--text-muted)]">الإسناد
                  <select value={f.assignment || 'any'} onChange={(e) => setF({ assignment: e.target.value })} className={`${inputCls} block`}>
                    <option value="any">الكل</option><option value="unassigned">غير مسندة</option><option value="assigned">مسندة</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs text-[var(--text-muted)]">تطابق الوسوم
                  <select value={f.tag_match || 'any'} onChange={(e) => setF({ tag_match: e.target.value })} className={`${inputCls} block`}>
                    <option value="any">أي وسم</option><option value="all">كل الوسوم</option>
                  </select>
                </label>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[var(--text-muted)]">مرشح الوسوم (محادثة أو جهة اتصال)</p>
                <TagPicker tags={tags} categories={categories} scope="all" selectedIds={f.tag_ids || []}
                  onToggle={(t) => {
                    const cur = new Set(f.tag_ids || []);
                    if (cur.has(t.id)) cur.delete(t.id); else cur.add(t.id);
                    setF({ tag_ids: Array.from(cur) });
                  }} />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-[var(--text-muted)]">الجدول (بتوقيت {tzLabel} — فارغ = دائماً)</p>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((d, i) => {
                    const active = (s.weekdays || []).includes(i);
                    return (
                      <button key={d} type="button" onClick={() => {
                        const cur = new Set(s.weekdays || []);
                        if (active) cur.delete(i); else cur.add(i);
                        setS({ weekdays: Array.from(cur) });
                      }} className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${active ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface)] text-[var(--text-muted)]'}`}>{d}</button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-3">
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">من ساعة<input type="time" value={s.daily_start || ''} onChange={(e) => setS({ daily_start: e.target.value || undefined })} className={`${inputCls} block`} /></label>
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">إلى ساعة<input type="time" value={s.daily_end || ''} onChange={(e) => setS({ daily_end: e.target.value || undefined })} className={`${inputCls} block`} /></label>
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">من تاريخ<input type="date" value={s.date_from || ''} onChange={(e) => setS({ date_from: e.target.value || undefined })} className={`${inputCls} block`} /></label>
                  <label className="space-y-1 text-xs text-[var(--text-muted)]">إلى تاريخ<input type="date" value={s.date_to || ''} onChange={(e) => setS({ date_to: e.target.value || undefined })} className={`${inputCls} block`} /></label>
                </div>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-1">
                <Toggle checked={form.first_responder === true} onChange={(v) => setForm({ ...form, first_responder: v })} label="هذه القاعدة تُفعّل المستجيب الأول" />
                <Toggle checked={form.enabled === true} onChange={(v) => setForm({ ...form, enabled: v })} label="مفعّلة" />
              </div>
              {form.first_responder && (
                <label className="block space-y-1 text-xs text-[var(--text-muted)]">مهلة صمت المقتنِص (ساعات)
                  <input type="number" min={1} value={form.first_responder_opts?.silence_hours ?? 24} onChange={(e) => setForm({ ...form, first_responder_opts: { ...(form.first_responder_opts || {}), silence_hours: Number(e.target.value) } })} className={`${inputCls} block w-28`} />
                </label>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => void runPreview()} className={ghostBtnCls}><Eye className="h-3.5 w-3.5" /> معاينة حية</button>
                {preview && <span className="text-xs font-bold text-[var(--text-main)]">تطابق الآن: {preview.count} محادثة — الجدول {preview.schedule_active_now ? 'نشط الآن' : 'غير نشط الآن'}</span>}
                <span className="ms-auto flex gap-2">
                  <button type="button" onClick={() => setEditing(null)} className={ghostBtnCls}>إلغاء</button>
                  <button type="button" onClick={() => void saveRule()} disabled={busy || !form.name.trim()} className={btnCls}><Save className="h-4 w-4" /> حفظ القاعدة</button>
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ═══════════════ اللوحة الرئيسية ═══════════════ */

export function InboxPoliciesPanel({ isSuper }: { isSuper: boolean }) {
  const [inboxes, setInboxes] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [global, setGlobal] = useState<any>(null);
  const [defaults, setDefaults] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadGlobal = useCallback(async () => {
    try {
      const [g, d] = await Promise.all([api('/api/inboxes/auto-assign-global'), api('/api/inboxes/policy-defaults')]);
      setGlobal(g.global);
      setDefaults(d.defaults);
    } catch { /* البطاقة العامة اختيارية العرض عند الفشل */ }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [ib, st] = await Promise.all([api('/api/inboxes'), api('/api/staff').catch(() => ({ data: [] }))]);
        setInboxes(ib.inboxes || []);
        // /api/staff يعيد { data: [...] } — القراءة القديمة (st.staff) كانت
        // تُبقي القائمة فارغة دائماً (إصلاح دفاعي؛ اللوحة تُستبدل في المرحلة 3)
        setStaffList(Array.isArray(st?.data) ? st.data : []);
      } catch (e: any) {
        notify({ kind: 'error', title: 'تعذر تحميل الصناديق', body: e.message });
      } finally {
        setLoading(false);
      }
      await loadGlobal();
    })();
  }, [loadGlobal]);

  async function saveGlobal(patch: any) {
    try {
      const res = await api('/api/inboxes/auto-assign-global', 'PUT', patch);
      setGlobal(res.global);
      notify({ kind: 'success', title: 'حُفظ الافتراضي العام' });
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر الحفظ', body: e.message });
    }
  }

  async function saveDefaults(patch: any) {
    try {
      const res = await api('/api/inboxes/policy-defaults', 'PUT', patch);
      setDefaults(res.defaults);
      notify({ kind: 'success', title: 'حُفظت افتراضيات السياسات' });
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذر الحفظ', body: e.message });
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-lg font-black text-[var(--text-main)]">إدارة الصناديق والسياسات</h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          سياسات كل صندوق من جداولها الحقيقية: الإسناد التلقائي، قواعد الفتح، المستجيب الأول، رؤية المحتوى ووضع التعلم — كل شيء متوقف افتراضياً ولا يعمل إلا بتفعيل صريح، وكل فعل يُسجَّل في سجل أحداث الصندوق.
        </p>
      </div>

      {isSuper && global && (
        <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
          <h3 className="text-sm font-black text-[var(--text-main)]">الافتراضي العام (مدير أعلى)</h3>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <Toggle checked={global.enabled === true} onChange={(v) => void saveGlobal({ enabled: v })} label="الإسناد التلقائي العام مفعّل (للصناديق بلا سياسة)" />
            <Toggle checked={global.kill_switch === true} onChange={(v) => void saveGlobal({ kill_switch: v })} label="مفتاح الإيقاف العام — يجمّد كل الإسناد التلقائي" />
            <Toggle checked={global.skip_groups !== false} onChange={(v) => void saveGlobal({ skip_groups: !v })} label="العام يشمل المجموعات" />
          </div>
          {defaults && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-[var(--border)] pt-3">
              <Toggle checked={defaults.learning_enabled === true} onChange={(v) => void saveDefaults({ learning_enabled: v })} label="الافتراضي العام لوضع التعلم (لا يفرض التفعيل على أي صندوق)" />
            </div>
          )}
        </section>
      )}

      {loading && <p className="text-sm text-[var(--text-muted)]">جارٍ التحميل…</p>}
      {!loading && inboxes.length === 0 && <p className="text-sm text-[var(--text-muted)]">لا صناديق ضمن نطاق وصولك.</p>}
      {inboxes.map((ib) => (
        <InboxPolicyCard key={ib.id} inbox={ib} staffList={Array.isArray(staffList) ? staffList : []} isSuper={isSuper} />
      ))}
    </div>
  );
}
