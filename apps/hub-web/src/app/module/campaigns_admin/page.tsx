'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ShieldCheck, ShieldX, ArrowRight, RefreshCw, Search, Ban, Undo2, UserPlus, Gauge, ClipboardCheck, Flame } from 'lucide-react';
import { AppShell } from '../../../components/layout/AppShell';
import { PhoneSwitch } from '../../../components/mobile/PhoneSwitch';
import { MobileCampaignsAdmin } from '../../../components/mobile/MobileCampaignsAdmin';
import { MobileScreen } from '../../../components/mobile/MobileScreen';
import { useApp } from '../../../context/AppContext';
import { useOverlay } from '../../../components/overlay/OverlayProvider';
import { notify } from '../../../components/overlay/notify';
import { CampaignProtectionSettings } from '../../../components/settings/CampaignProtectionSettings';
import {
  pendingApprovals,
  validateDailyCap,
  buildCapPatch,
  applyCapPatchToRow,
  filterSuppressions,
  type AdminCampaignRow,
  type SuppressionRow,
} from '../../../lib/campaigns/admin';

/**
 * قسم «إدارة الحملات» (campaigns_admin) — الصفحة الحقيقية بدل صفحة
 * «قيد التطوير»: سياسات الحماية (مكوّن C-1 نفسه، مصدر واحد مع إعدادات
 * الخطوط)، سقوف الخطوط اليومية وصحتها وقواطعها من بيانات التشخيص
 * الحقيقية، إدارة استثناءات العملاء من مخزن opt_out الفعلي، وطابور
 * موافقات الإطلاق المعلّقة يُحسم عبر مسار القرار القائم.
 * البوابة: campaigns.manage (واجهة) + كل API يفرض صلاحيته خادمياً.
 */

type LineRow = {
  id: string;
  instance_name: string;
  title_ar: string | null;
  phone_e164: string | null;
  kind: string | null;
  status: string;
  daily_cap: number | null;
  is_locked: boolean | null;
};

type Diag = {
  instance_name: string;
  health: { score: number; band_label: string; eligible_for_campaign: boolean; exclusion_reason: string | null };
  caps: { manual_daily_cap: number | null; warmup_stage_cap: number | null; effective_daily_cap: number | null; sent_today: number; remaining_today: number | null };
  warmup: { in_warmup: boolean; stage_label: string | null };
  rates: { failure_rate_7d: number; optout_rate_7d: number; reply_ratio_7d: number };
  breaker: { tripped: boolean; reason: string | null };
};

const BAND_STYLE: Record<string, string> = {
  'سليمة': 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  'جيدة': 'bg-teal-100 text-teal-700 dark:bg-teal-900/40 dark:text-teal-300',
  'هشّة': 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  'خطر': 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300',
};

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

function CampaignsAdminContent() {
  const { user } = useApp();
  const { ask } = useOverlay();
  const canManage = user.permissions.includes('campaigns.manage');
  const canDecide = user.permissions.includes('campaigns.approve');

  const [lines, setLines] = useState<LineRow[]>([]);
  const [diags, setDiags] = useState<Record<string, Diag>>({});
  const [campaigns, setCampaigns] = useState<AdminCampaignRow[]>([]);
  const [suppressions, setSuppressions] = useState<SuppressionRow[]>([]);
  const [capDrafts, setCapDrafts] = useState<Record<string, string>>({});
  const [savingCap, setSavingCap] = useState<string | null>(null);
  const [suppQuery, setSuppQuery] = useState('');
  const [addQuery, setAddQuery] = useState('');
  const [addResults, setAddResults] = useState<SuppressionRow[]>([]);
  const [addSearched, setAddSearched] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const loadLines = useCallback(async () => {
    try {
      const [resLines, resDiag] = await Promise.allSettled([fetch('/api/lines'), fetch('/api/lines/diagnostics')]);
      if (resLines.status === 'fulfilled') {
        const j = await resLines.value.json();
        setLines(j.lines || []);
      }
      if (resDiag.status === 'fulfilled') {
        const j = await resDiag.value.json();
        const map: Record<string, Diag> = {};
        (j.data || []).forEach((d: Diag) => { map[d.instance_name] = d; });
        setDiags(map);
      }
    } catch { /* الأقسام الأخرى تعمل باستقلالية */ }
  }, []);

  const loadCampaigns = useCallback(async () => {
    try {
      const res = await fetch('/api/campaigns');
      const j = await res.json();
      setCampaigns(j.data || []);
    } catch { /* قسم الموافقات يعرض حالته الفارغة */ }
  }, []);

  const loadSuppressions = useCallback(async () => {
    try {
      const res = await fetch('/api/campaigns/suppressions');
      const j = await res.json();
      setSuppressions(j.data || []);
    } catch { /* القائمة تبقى فارغة مع ملاحظة التحميل */ }
  }, []);

  useEffect(() => {
    if (!canManage) return;
    loadLines();
    loadCampaigns();
    loadSuppressions();
  }, [canManage, loadLines, loadCampaigns, loadSuppressions]);

  const pending = useMemo(() => pendingApprovals(campaigns), [campaigns]);
  const visibleSuppressions = useMemo(() => filterSuppressions(suppressions, suppQuery), [suppressions, suppQuery]);

  if (!canManage) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-n-200 bg-[var(--card-bg)] p-8 shadow-sm dark:border-n-700">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
            <ShieldX className="h-8 w-8" />
          </div>
          <h1 className="mb-2 text-xl font-bold text-[var(--text-main)]">صلاحية غير متوفرة لهذا الحساب</h1>
          <p className="mb-6 text-sm leading-relaxed text-n-500">
            يتطلب قسم <strong className="text-[var(--text-main)]">إدارة الحملات</strong> الحصول على صلاحية:{' '}
            <code className="rounded bg-n-100 px-2 py-0.5 font-mono text-xs text-amber-600 dark:bg-n-800 dark:text-amber-300">campaigns.manage</code>
          </p>
          <Link href="/inbox" className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-fuchsia-600 px-5 text-sm font-bold text-white transition hover:bg-fuchsia-700">
            <ArrowRight className="h-4 w-4" />
            <span>العودة للمحادثات</span>
          </Link>
        </div>
      </div>
    );
  }

  async function saveCap(line: LineRow) {
    const v = validateDailyCap(capDrafts[line.instance_name] ?? line.daily_cap ?? '');
    if (!v.ok) {
      notify({ kind: 'error', title: 'سقف غير صالح', body: v.error });
      return;
    }
    setSavingCap(line.instance_name);
    try {
      const res = await fetch('/api/lines', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildCapPatch(line.instance_name, v.value)),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'فشل تحديث السقف');
      setLines((rows) => rows.map((r) => applyCapPatchToRow(r, buildCapPatch(line.instance_name, v.value))));
      notify({ kind: 'success', title: 'حُدّث السقف اليومي', body: `«${line.title_ar || line.instance_name}» — ${v.value} رسالة/يوم. يفرضه محرك الحملات عند كل إرسال.` });
      loadLines();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذّر تحديث السقف', body: e.message });
    } finally {
      setSavingCap(null);
    }
  }

  async function resetBreaker(d: Diag, title: string) {
    const ok = await ask({
      title: `إعادة ضبط قاطع حماية الخط «${title}»؟`,
      body: `القاطع متعثّر بسبب: ${d.breaker.reason || '—'}. إعادة الضبط تعيد الخط إلى التدوير فوراً؛ إن عاد الخطر سيتعثّر القاطع مجدداً. يُسجَّل هذا الإجراء في سجل التدقيق.`,
      confirmLabel: 'إعادة الضبط',
      danger: true,
    });
    if (!ok) return;
    try {
      const res = await fetch('/api/lines/diagnostics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instance: d.instance_name }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'فشلت إعادة الضبط');
      notify({ kind: 'success', title: 'أُعيد ضبط القاطع', body: 'عاد الخط إلى التدوير.' });
      loadLines();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذّرت إعادة الضبط', body: e.message });
    }
  }

  async function decide(c: AdminCampaignRow, action: 'approve' | 'reject') {
    const ok = await ask(
      action === 'approve'
        ? { title: 'اعتماد إطلاق هذه الحملة؟', body: 'الاعتماد يفتح بوابة الإطلاق للمحرك. يُسجَّل قرارك في سجل التدقيق.', confirmLabel: 'اعتماد الإطلاق' }
        : { title: 'رفض إطلاق هذه الحملة؟', body: 'ستبقى الحملة محظورة الإرسال حتى تُعدَّل وتُعاد تقديمها. يُسجَّل قرارك في سجل التدقيق.', confirmLabel: 'رفض', danger: true }
    );
    if (!ok) return;
    setBusy(c.id);
    try {
      const res = await fetch('/api/campaigns', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: c.id, action }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'فشل تسجيل القرار');
      notify({ kind: 'success', title: action === 'approve' ? 'اعتُمد الإطلاق' : 'رُفض الإطلاق', body: `«${c.title}»` });
      loadCampaigns();
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذّر تسجيل القرار', body: e.message });
    } finally {
      setBusy(null);
    }
  }

  async function setSuppression(row: SuppressionRow, suppressed: boolean) {
    const name = row.full_name || row.display_name || row.primary_phone_e164 || 'جهة الاتصال';
    const ok = await ask(
      suppressed
        ? {
            title: `استثناء «${name}» من كل الحملات؟`,
            body: 'سيُضبط علم الانسحاب (opt_out) على جهة الاتصال: يستبعدها منشئ الجمهور قسرياً من أي حملة قادمة ويتخطّاها المحرك عند الإرسال. يُسجَّل الإجراء في سجل التدقيق.',
            confirmLabel: 'استثناء من الحملات',
            danger: true,
          }
        : {
            title: `رفع الاستثناء عن «${name}»؟`,
            body: 'الانسحاب سجلّ رضا من العميل: رفعه يعيد إدراجه في جماهير الحملات القادمة. لا ترفعه إلا بطلب موثّق من العميل نفسه. يُسجَّل الرفع في سجل التدقيق باسمك.',
            confirmLabel: 'رفع الاستثناء',
            danger: true,
          }
    );
    if (!ok) return;
    setBusy(row.id);
    try {
      const res = await fetch('/api/campaigns/suppressions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contact_id: row.id, suppressed }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'فشل تحديث الاستثناء');
      notify({
        kind: 'success',
        title: suppressed ? 'أُضيف الاستثناء' : 'رُفع الاستثناء',
        body: suppressed ? 'لن تصل أي حملة قادمة إلى جهة الاتصال هذه.' : 'عادت جهة الاتصال إلى جماهير الحملات المحتملة.',
      });
      loadSuppressions();
      setAddResults((rs) => rs.map((r) => (r.id === row.id ? { ...r, opt_out: suppressed } : r)));
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذّر تحديث الاستثناء', body: e.message });
    } finally {
      setBusy(null);
    }
  }

  async function searchContacts() {
    if (addQuery.trim().length < 2) {
      notify({ kind: 'error', title: 'بحث قصير', body: 'اكتب حرفين على الأقل من الاسم أو الرقم.' });
      return;
    }
    try {
      const res = await fetch(`/api/campaigns/suppressions?scope=search&q=${encodeURIComponent(addQuery.trim())}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'فشل البحث');
      setAddResults(j.data || []);
      setAddSearched(true);
    } catch (e: any) {
      notify({ kind: 'error', title: 'تعذّر البحث', body: e.message });
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain" dir="rtl">
      <div className="mx-auto max-w-7xl w-full px-3 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
      {/* الترويسة */}
      <div className="mb-6 flex flex-wrap items-start gap-3">
        <span className="rounded-2xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-3 text-fuchsia-500">
          <ShieldCheck className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-main)]">إدارة الحملات</h1>
            <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">قسم فعّال</span>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-n-500">
            إدارة متقدمة لسياسات الحملات وقواعد منع الحظر والحدود القصوى — كل قيمة هنا يفرضها محرك الحملات خادمياً على كل إرسال.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { loadLines(); loadCampaigns(); loadSuppressions(); }}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-n-200 px-4 text-sm font-semibold text-n-600 transition hover:bg-n-50 dark:border-n-700 dark:text-n-300 dark:hover:bg-n-800"
        >
          <RefreshCw className="h-4 w-4" />
          تحديث الكل
        </button>
      </div>

      {/* طابور موافقات الإطلاق */}
      <section className="mb-6 rounded-2xl border border-n-200 bg-[var(--card-bg)] p-4 shadow-sm dark:border-n-700">
        <div className="mb-3 flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5 text-amber-500" />
          <h2 className="text-base font-bold text-n-800 dark:text-n-100">موافقات الإطلاق المعلّقة</h2>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">{pending.length}</span>
        </div>
        {pending.length === 0 ? (
          <p className="text-sm text-n-500">لا حملات بانتظار موافقة الإطلاق حالياً. الحملات التي تتجاوز عتبة المستلمين أو ذات الجمهور البارد تظهر هنا قبل أن يستطيع المحرك إرسالها.</p>
        ) : (
          <div className="space-y-3">
            {pending.map((c) => (
              <article key={c.id} className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-900/50 dark:bg-amber-950/20">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-n-800 dark:text-n-100">{c.title}</h3>
                  <span className="rounded-full bg-n-100 px-2 py-0.5 text-[11px] font-semibold text-n-600 dark:bg-n-800 dark:text-n-300">{c.recipients_count} مستلم</span>
                  <span className="text-[11px] text-n-400">{new Date(c.created_at).toLocaleString('ar-SY-u-nu-latn')}</span>
                </div>
                {(c.approval.reasons ?? []).length > 0 && (
                  <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">سبب طلب الموافقة: {(c.approval.reasons ?? []).join('؛ ')}</p>
                )}
                {canDecide ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={busy === c.id} onClick={() => decide(c, 'approve')} className="inline-flex min-h-[44px] items-center rounded-lg bg-teal-600 px-4 text-xs font-bold text-white transition hover:bg-teal-700 disabled:opacity-60">اعتماد الإطلاق</button>
                    <button type="button" disabled={busy === c.id} onClick={() => decide(c, 'reject')} className="inline-flex min-h-[44px] items-center rounded-lg bg-rose-600 px-4 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-60">رفض</button>
                  </div>
                ) : (
                  <p className="mt-2 text-[11px] text-n-400">القرار يتطلب صلاحية «اعتماد الحملات» (campaigns.approve) — تُفرض خادمياً عند أي محاولة.</p>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* سقوف الخطوط وصحتها */}
      <section className="mb-6 rounded-2xl border border-n-200 bg-[var(--card-bg)] p-4 shadow-sm dark:border-n-700">
        <div className="mb-1 flex items-center gap-2">
          <Gauge className="h-5 w-5 text-fuchsia-500" />
          <h2 className="text-base font-bold text-n-800 dark:text-n-100">الحدود القصوى للإرسال اليومي لكل خط</h2>
        </div>
        <p className="mb-4 text-xs leading-5 text-n-500">
          السقف اليدوي يُحفظ عبر مسار الخطوط نفسه الذي تستخدمه صفحة الخطوط (يتطلب lines.manage خادمياً)، والسقف الفعّال قد يكون أدنى أثناء تسخين الخط. درجة الصحة وحالة القاطع من بيانات التشخيص الحية.
        </p>
        {lines.length === 0 ? (
          <p className="text-sm text-n-500">لا خطوط مسجلة بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-n-200 text-right text-xs text-n-400 dark:border-n-700">
                  <th className="py-2 pe-2 font-semibold">الخط</th>
                  <th className="py-2 pe-2 font-semibold">الصحة</th>
                  <th className="py-2 pe-2 font-semibold">السقف اليومي (رسالة/يوم)</th>
                  <th className="py-2 pe-2 font-semibold">الفعّال اليوم</th>
                  <th className="py-2 pe-2 font-semibold">أُرسل / الباقي</th>
                  <th className="py-2 pe-2 font-semibold">التسخين والقاطع</th>
                  <th className="py-2 font-semibold">معدلات ٧ أيام</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  const d = diags[line.instance_name];
                  const title = line.title_ar || line.instance_name;
                  return (
                    <tr key={line.instance_name} className="border-b border-n-100 align-top dark:border-n-800">
                      <td className="py-3 pe-2">
                        <div className="font-bold text-n-800 dark:text-n-100">{title}</div>
                        <div className="text-[11px] text-n-400">
                          <span dir="ltr">{line.phone_e164 || line.instance_name}</span> · الحالة: {line.status}
                        </div>
                        {d && !d.health.eligible_for_campaign && d.health.exclusion_reason && (
                          <div className="mt-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">خارج الحملات: {d.health.exclusion_reason}</div>
                        )}
                      </td>
                      <td className="py-3 pe-2">
                        {d ? (
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${BAND_STYLE[d.health.band_label] || BAND_STYLE['خطر']}`}>
                            {d.health.score} — {d.health.band_label}
                          </span>
                        ) : (
                          <span className="text-xs text-n-400">—</span>
                        )}
                      </td>
                      <td className="py-3 pe-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0}
                            max={100000}
                            value={capDrafts[line.instance_name] ?? (line.daily_cap ?? '')}
                            onChange={(e) => setCapDrafts((s) => ({ ...s, [line.instance_name]: e.target.value }))}
                            className="w-24 rounded-lg border border-n-200 bg-n-50 px-2 py-2 text-sm text-n-800 outline-none focus:border-fuchsia-400 dark:border-n-700 dark:bg-n-800 dark:text-n-100"
                            aria-label={`السقف اليومي لخط ${title}`}
                          />
                          <button
                            type="button"
                            disabled={savingCap === line.instance_name}
                            onClick={() => saveCap(line)}
                            className="inline-flex min-h-[44px] items-center rounded-lg bg-fuchsia-600 px-3 text-xs font-bold text-white transition hover:bg-fuchsia-700 disabled:opacity-60"
                          >
                            {savingCap === line.instance_name ? 'جارٍ الحفظ…' : 'حفظ'}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 pe-2 text-n-700 dark:text-n-200">{d ? (d.caps.effective_daily_cap ?? '∞') : '—'}</td>
                      <td className="py-3 pe-2 text-n-700 dark:text-n-200">
                        {d ? `${d.caps.sent_today} / ${d.caps.remaining_today ?? '∞'}` : '—'}
                      </td>
                      <td className="py-3 pe-2">
                        <div className="flex flex-col items-start gap-1">
                          {d?.warmup.in_warmup && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-700 dark:bg-sky-900/40 dark:text-sky-300">
                              <Flame className="h-3 w-3" />
                              تسخين{d.warmup.stage_label ? `: ${d.warmup.stage_label}` : ''}
                            </span>
                          )}
                          {d?.breaker.tripped ? (
                            <span className="inline-flex flex-wrap items-center gap-1">
                              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">القاطع متعثّر</span>
                              <button type="button" onClick={() => resetBreaker(d, title)} className="text-[11px] font-bold text-rose-600 underline dark:text-rose-400">إعادة ضبط</button>
                            </span>
                          ) : (
                            <span className="text-[11px] text-n-400">القاطع سليم</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-n-700 dark:text-n-200">
                        {d ? (
                          <span className="text-xs">فشل {pct(d.rates.failure_rate_7d)} · انسحاب {pct(d.rates.optout_rate_7d)} · ردود {pct(d.rates.reply_ratio_7d)}</span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* سياسات الحماية العامة — مكوّن C-1 نفسه */}
      <section className="mb-6">
        <CampaignProtectionSettings />
      </section>

      {/* استثناءات العملاء */}
      <section className="rounded-2xl border border-n-200 bg-[var(--card-bg)] p-4 shadow-sm dark:border-n-700">
        <div className="mb-1 flex items-center gap-2">
          <Ban className="h-5 w-5 text-rose-500" />
          <h2 className="text-base font-bold text-n-800 dark:text-n-100">القوائم السوداء واستثناءات العملاء</h2>
          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">{suppressions.length}</span>
        </div>
        <p className="mb-4 text-xs leading-5 text-n-500">
          المخزن الحقيقي هو علم الانسحاب (opt_out) على جهة الاتصال: يستبعده منشئ الجمهور قسرياً من كل حملة ويتخطّاه المحرك عند الإرسال.
          المخطط الحالي لا يخزّن تاريخ الانسحاب ولا سببه ولا حملته المصدر — لذا لا تعرض القائمة إلا ما هو مخزّن فعلاً.
        </p>

        <div className="relative mb-3 max-w-md">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-n-400" />
          <input
            type="search"
            value={suppQuery}
            onChange={(e) => setSuppQuery(e.target.value)}
            placeholder="تصفية القائمة بالاسم أو الرقم…"
            className="min-h-[44px] w-full rounded-xl border border-n-200 bg-n-50 py-2 pe-10 ps-3 text-sm text-n-800 outline-none focus:border-fuchsia-400 dark:border-n-700 dark:bg-n-800 dark:text-n-100"
          />
        </div>

        {visibleSuppressions.length === 0 ? (
          <p className="text-sm text-n-500">{suppressions.length === 0 ? 'لا عملاء مستثنَين حالياً.' : 'لا نتائج مطابقة للتصفية.'}</p>
        ) : (
          <ul className="divide-y divide-n-100 dark:divide-n-800">
            {visibleSuppressions.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-n-800 dark:text-n-100">{row.full_name || row.display_name || '—'}</div>
                  <div className="text-[11px] text-n-400" dir="ltr">{row.primary_phone_e164 || '—'}</div>
                </div>
                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">مستثنًى من الحملات</span>
                <button
                  type="button"
                  disabled={busy === row.id}
                  onClick={() => setSuppression(row, false)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-n-200 px-3 text-xs font-bold text-n-600 transition hover:bg-n-50 disabled:opacity-60 dark:border-n-700 dark:text-n-300 dark:hover:bg-n-800"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  رفع الاستثناء
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 rounded-xl border border-n-200 bg-n-50/60 p-3 dark:border-n-700 dark:bg-n-900/40">
          <div className="mb-2 flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-fuchsia-500" />
            <span className="text-xs font-bold text-n-700 dark:text-n-200">إضافة استثناء يدوياً</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              value={addQuery}
              onChange={(e) => setAddQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') searchContacts(); }}
              placeholder="ابحث بالاسم أو رقم الهاتف…"
              className="min-h-[44px] min-w-[240px] flex-1 rounded-xl border border-n-200 bg-white px-3 text-sm text-n-800 outline-none focus:border-fuchsia-400 dark:border-n-700 dark:bg-n-800 dark:text-n-100"
            />
            <button type="button" onClick={searchContacts} className="inline-flex min-h-[44px] items-center rounded-xl bg-fuchsia-600 px-4 text-sm font-bold text-white transition hover:bg-fuchsia-700">
              بحث
            </button>
          </div>
          {addSearched && (
            <ul className="mt-3 divide-y divide-n-100 dark:divide-n-800">
              {addResults.length === 0 && <li className="py-2 text-sm text-n-500">لا جهات اتصال مطابقة.</li>}
              {addResults.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-n-800 dark:text-n-100">{row.full_name || row.display_name || '—'}</div>
                    <div className="text-[11px] text-n-400" dir="ltr">{row.primary_phone_e164 || '—'}</div>
                  </div>
                  {row.opt_out ? (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-900/40 dark:text-rose-300">مستثنًى أصلاً</span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy === row.id}
                      onClick={() => setSuppression(row, true)}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-xs font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      استثناء من الحملات
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      </div>
    </div>
  );
}

export default function CampaignsAdminPage() {
  return (
    <PhoneSwitch
      mobile={
        <AppShell>
          <MobileCampaignsAdmin />
        </AppShell>
      }
      desktop={
        <AppShell>
          <CampaignsAdminContent />
        </AppShell>
      }
    />
  );
}
