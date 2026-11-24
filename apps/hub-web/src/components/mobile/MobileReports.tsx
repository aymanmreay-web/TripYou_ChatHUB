'use client';

/**
 * التقارير للجوال (W-09 + W-09.1 + W-09.2 + W-15 «تقاريري») —
 * تصميم المعتمد بدل لفّ مستكشف سطح المكتب: قائمة عائلات ← تقارير
 * العائلة ← شاشة التقرير بمبدّل المدى (اليوم/أسبوع/شهر) وبطاقات
 * مؤشرات وصفوف أشرطة. البيانات من محرك R-1 نفسه:
 * /api/reports/catalog ثم /api/reports/<key>?preset=… — بلا مسار
 * بيانات موازٍ، وبوابات الصلاحيات نفسها محفوظة (reports.view_team/
 * view_all للإدارية، view_own لتقاريري؛ النطاقات تُفرض خادمياً).
 * الأنواع: series ← أشرطة النقاط؛ table ← أشرطة بأول عمود نصي/
 * رقمي (أو صفوف قيم عند غياب الرقمي)؛ heatmap ← شبكة خلايا؛
 * snapshot ← بطاقات المؤشرات. تقارير gap بملاحظة المحرك الصريحة.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BarChart3, ShieldX } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch } from '../../lib/apiFetch';
import { AR } from '../../lib/i18n/ar';
import type { ReportResult } from '../../lib/reports/types';
import { MobileScreen } from './MobileScreen';
import { BarRow, CrowRow, DashCard, DashSub, DashValue, IconTile, LoadNote, NoteLine } from './adminKit';

function Denied({ title, children, href, cta }: { title: string; children: React.ReactNode; href: string; cta: string }) {
  return (
    <MobileScreen title={title}>
      <div className="px-4 pt-10 text-center" dir="rtl">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-6">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--bad)]/30 bg-[var(--bad)]/10 text-[var(--bad)]">
            <ShieldX className="h-8 w-8" aria-hidden="true" />
          </div>
          <h2 className="mb-2 text-[17px] font-bold text-[var(--text-main)]">صلاحية غير متوفرة لهذا الحساب</h2>
          <p className="mb-6 text-sm leading-relaxed text-[var(--text-muted)]">{children}</p>
          <Link href={href} className="inline-flex min-h-[48px] items-center rounded-xl bg-[var(--accent)] px-5 text-sm font-bold text-[var(--on-accent)]">
            {cta}
          </Link>
        </div>
      </div>
    </MobileScreen>
  );
}

interface CatalogReport {
  key: string;
  code: string;
  family: string;
  title: string;
  kind: string;
  mine: boolean;
  gap: { title: string; detail: string } | null;
}

interface Catalog {
  families: Array<{ key: string; code: string; title: string }>;
  reports: CatalogReport[];
}

const RANGES = [
  { key: 'today', label: 'اليوم' },
  { key: 'week', label: 'أسبوع' },
  { key: 'month', label: 'شهر' },
] as const;

function ReportsRenderer({ mode }: { mode: 'admin' | 'mine' }) {
  const router = useRouter();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [family, setFamily] = useState<string | null>(null);
  const [reportKey, setReportKey] = useState<string | null>(null);
  const [preset, setPreset] = useState<string>('month');
  const [result, setResult] = useState<ReportResult | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [loadingResult, setLoadingResult] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/reports/catalog');
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error || 'تعذر تحميل كتالوج التقارير');
        setCatalog(j.data);
      } catch (e: any) {
        setError(e?.message || 'تعذر تحميل كتالوج التقارير');
      }
    })();
  }, []);

  const reports = useMemo(
    () => (catalog?.reports ?? []).filter((r) => mode === 'admin' || r.mine),
    [catalog, mode]
  );
  const families = useMemo(() => {
    if (!catalog) return [];
    return catalog.families
      .map((f) => ({ ...f, count: reports.filter((r) => r.family === f.key).length }))
      .filter((f) => f.count > 0);
  }, [catalog, reports]);

  const selected = reports.find((r) => r.key === reportKey) || null;

  const loadResult = useCallback(async () => {
    if (!selected || selected.gap) return;
    setLoadingResult(true);
    setResultError(null);
    try {
      const sp = new URLSearchParams();
      sp.set('preset', preset);
      if (mode === 'mine') sp.set('scope', 'own');
      const res = await apiFetch(`/api/reports/${selected.key}?${sp.toString()}`);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || 'تعذر تحميل التقرير');
      setResult(j.data);
    } catch (e: any) {
      setResultError(e?.message || 'تعذر تحميل التقرير');
      setResult(null);
    } finally {
      setLoadingResult(false);
    }
  }, [selected, preset, mode]);

  useEffect(() => {
    if (reportKey) void loadResult();
  }, [reportKey, loadResult]);

  const title = selected
    ? selected.title
    : family
      ? families.find((f) => f.key === family)?.title || 'التقارير'
      : mode === 'mine'
        ? AR.reports.myTitle
        : AR.reports.title;

  const onBack = () => {
    if (reportKey) {
      setReportKey(null);
      setResult(null);
    } else if (family) setFamily(null);
    else router.back();
  };

  return (
    <MobileScreen title={title} onBack={onBack}>
      <div dir="rtl" className="px-3.5 pb-5">
        {!catalog ? (
          <LoadNote error={error} />
        ) : !family ? (
          <div>
            {families.map((f) => (
              <CrowRow
                key={f.key}
                leading={
                  <IconTile icon={BarChart3} />
                }
                title={f.title}
                sub={<><bdi>{f.count}</bdi> تقارير</>}
                onClick={() => setFamily(f.key)}
              />
            ))}
            {families.length === 0 && <LoadNote empty="لا توجد عائلات تقارير متاحة" />}
          </div>
        ) : !selected ? (
          <div>
            {reports
              .filter((r) => r.family === family)
              .map((r) => (
                <CrowRow
                  key={r.key}
                  leading={
                    <IconTile icon={BarChart3} />
                  }
                  title={r.title}
                  sub={r.gap ? r.gap.title : r.code}
                  onClick={() => setReportKey(r.key)}
                />
              ))}
          </div>
        ) : selected.gap ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-surface)] px-3.5 py-[13px] text-[12.5px] leading-[1.9] text-[var(--text-secondary)]">
            <b className="text-[var(--text-main)]">{selected.gap.title}</b>
            <br />
            {selected.gap.detail}
          </div>
        ) : (
          <div>
            <div className="flex rounded-[13px] border border-[var(--border-subtle)] bg-[var(--card-surface)] p-[3px]" role="group" aria-label="مدى التقرير">
              {RANGES.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  aria-pressed={preset === r.key}
                  onClick={() => setPreset(r.key)}
                  className={`min-h-[44px] flex-1 rounded-[10px] text-[13px] font-bold ${
                    preset === r.key ? 'bg-[var(--accent-d)] text-white' : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            {loadingResult && !result ? (
              <LoadNote />
            ) : resultError ? (
              <LoadNote error={resultError} />
            ) : result ? (
              <div className="mt-3">
                {result.kpis.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    {result.kpis.map((k) => (
                      <DashCard key={k.key} icon={BarChart3} title={k.label}>
                        <DashValue>{k.value}</DashValue>
                        {k.sub ? <DashSub>{k.sub}</DashSub> : null}
                      </DashCard>
                    ))}
                  </div>
                )}
                {result.note && <NoteLine>{result.note}</NoteLine>}
                <ReportBody result={result} />
              </div>
            ) : (
              <LoadNote empty="لا بيانات في هذا المدى" />
            )}
          </div>
        )}
      </div>
    </MobileScreen>
  );
}

function ReportBody({ result }: { result: ReportResult }) {
  if (result.kind === 'series' && result.series?.length) {
    return (
      <div className="mt-2">
        {result.series.map((s) => (
          <div key={s.name} className="mb-2">
            {result.series!.length > 1 && (
              <div className="mb-1 text-[12.5px] font-bold text-[var(--text-secondary)]">{s.name}</div>
            )}
            {s.points.map((p, i) => {
              const max = Math.max(1, ...s.points.map((x) => x.value));
              return <BarRow key={i} leading={null} name={p.label} value={String(p.value)} pct={(p.value / max) * 100} />;
            })}
          </div>
        ))}
      </div>
    );
  }
  if (result.kind === 'heatmap' && result.heatmap) {
    const h = result.heatmap;
    const max = Math.max(1, ...h.cells.flat());
    return (
      <div className="mt-3 overflow-x-auto">
        <div
          className="grid gap-[3px]"
          style={{ gridTemplateColumns: `repeat(${h.colLabels.length}, minmax(26px, 1fr))` }}
          role="img"
          aria-label="خريطة حرارية"
        >
          {h.cells.flatMap((row, ri) =>
            row.map((v, ci) => (
              <div
                key={`${ri}-${ci}`}
                className="flex h-[26px] items-center justify-center rounded-[6px] text-[10px] font-bold tabular-nums"
                style={{
                  background: `color-mix(in srgb, var(--accent) ${Math.round((v / max) * 85)}%, transparent)`,
                  color: v / max > 0.55 ? 'var(--on-accent)' : 'var(--text-secondary)',
                }}
                title={`${h.rowLabels[ri] || ''} · ${h.colLabels[ci] || ''}: ${v}`}
              >
                {v > 0 ? v : ''}
              </div>
            ))
          )}
        </div>
        <div className="mt-1.5 text-[11.5px] text-[var(--text-muted)]">
          الصفوف: {h.rowLabels.slice(0, 3).join('، ')}{h.rowLabels.length > 3 ? '…' : ''} · الأعمدة: ساعات اليوم
        </div>
      </div>
    );
  }
  if (result.rows.length) {
    const labelCol = result.columns.find((c) => !c.numeric) || result.columns[0];
    const numCol = result.columns.find((c) => c.numeric);
    if (numCol && labelCol && numCol.key !== labelCol.key) {
      const max = Math.max(1, ...result.rows.map((r) => Number(r[numCol.key]) || 0));
      return (
        <div className="mt-2">
          {result.rows.map((r, i) => (
            <BarRow
              key={i}
              leading={null}
              name={String(r[labelCol.key] ?? '—')}
              value={String(Number(r[numCol.key]) || 0)}
              pct={((Number(r[numCol.key]) || 0) / max) * 100}
            />
          ))}
        </div>
      );
    }
    return (
      <div className="mt-2">
        {result.rows.map((r, i) => (
          <div key={i} className="border-b border-[var(--border-subtle)] py-2.5">
            {result.columns.map((c) => (
              <div key={c.key} className="flex items-baseline justify-between gap-3 py-0.5 text-[13px]">
                <span className="text-[var(--text-secondary)]">{c.label}</span>
                <b className="tabular-nums text-[var(--text-main)]">{String(r[c.key] ?? '—')}</b>
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  }
  return <LoadNote empty="لا صفوف في هذا المدى" />;
}

export function MobileReports() {
  const { user } = useApp();
  const perms = user?.permissions ?? [];
  const hasPermission = perms.includes('reports.view_all') || perms.includes('reports.view_team');
  const ownOnly = !hasPermission && perms.includes('reports.view_own');

  if (!hasPermission) {
    return (
      <Denied title={AR.reports.title} href={ownOnly ? '/module/my_reports' : '/inbox'} cta={ownOnly ? 'الذهاب إلى تقاريري' : 'العودة للمحادثات'}>
        {ownOnly ? (
          <>حسابك يملك صلاحية تقاريره الشخصية فقط — قسمك هو «تقاريري».</>
        ) : (
          <>يتطلب قسم <strong className="text-[var(--text-main)]">التقارير</strong> صلاحية reports.view_team أو reports.view_all.</>
        )}
      </Denied>
    );
  }

  return <ReportsRenderer mode="admin" />;
}

export function MobileMyReports() {
  const { user } = useApp();
  const perms = user?.permissions ?? [];
  const hasPermission =
    perms.includes('reports.view_own') || perms.includes('reports.view_team') || perms.includes('reports.view_all');

  if (!hasPermission) {
    return (
      <Denied title={AR.reports.myTitle} href="/inbox" cta="العودة للمحادثات">
        يتطلب قسم <strong className="text-[var(--text-main)]">تقاريري</strong> صلاحية reports.view_own.
      </Denied>
    );
  }

  return <ReportsRenderer mode="mine" />;
}
