'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Download, FileText, Info, Printer, Search, Settings2 } from 'lucide-react';
import { apiFetch } from '../../lib/apiFetch';
import { AR } from '../../lib/i18n/ar';
import { notify } from '../overlay/notify';
import { Button } from '../ui/Button';
import { SeriesBars, HeatmapGrid } from './charts';
import type { ReportResult } from '../../lib/reports/types';

const T = AR.reports;

interface CatalogReport {
  key: string;
  code: string;
  family: string;
  title: string;
  formula: string;
  kind: string;
  ranged: boolean;
  filters: string[];
  mine: boolean;
  gap: { title: string; detail: string } | null;
  defaultScope: string | null;
}
interface Catalog {
  max_scope: 'all' | 'team' | 'own';
  families: Array<{ key: string; code: string; title: string }>;
  reports: CatalogReport[];
  lines: Array<{ id: string; title: string }>;
  staff: Array<{ id: string; name: string }>;
}

const PRESETS = [
  { key: 'today', label: 'اليوم' },
  { key: 'yesterday', label: 'أمس' },
  { key: '7d', label: 'آخر 7 أيام' },
  { key: '30d', label: 'آخر 30 يوماً' },
  { key: 'week', label: 'هذا الأسبوع' },
  { key: 'month', label: 'هذا الشهر' },
  { key: 'last_month', label: 'الشهر الماضي' },
  { key: 'custom', label: 'مخصص' },
];

const selectCls =
  'h-9 rounded-lg border border-n-700 bg-n-900 px-2 text-[13px] text-[var(--text-main)] outline-none focus:border-emerald-500/60';
const labelCls = 'mb-1 block text-[11px] font-medium text-n-400';

export function ReportsExplorer({ mode }: { mode: 'admin' | 'mine' }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [preset, setPreset] = useState('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [granularity, setGranularity] = useState('auto');
  const [scope, setScope] = useState<string>('');
  const [lineId, setLineId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [group, setGroup] = useState('');
  const [q, setQ] = useState('');
  const [result, setResult] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showFormula, setShowFormula] = useState(false);
  const [frtMinutes, setFrtMinutes] = useState<number | null>(null);
  const [frtEditable, setFrtEditable] = useState(false);
  const abortRef = useRef(0);

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch('/api/reports/catalog');
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || T.loadFailed);
        setCatalog(json.data);
        const visible = (json.data.reports as CatalogReport[]).filter((r) => mode === 'admin' || r.mine);
        if (visible.length) setSelectedKey(visible[0].key);
      } catch (e: any) {
        setCatalogError(e.message || T.loadFailed);
      }
    })();
  }, [mode]);

  useEffect(() => {
    if (mode !== 'admin') return;
    (async () => {
      try {
        const res = await apiFetch('/api/reports/settings');
        const json = await res.json();
        if (res.ok) {
          setFrtMinutes(Math.round(json.data.first_response_target_sec / 60));
          setFrtEditable(!!json.data.editable);
        }
      } catch { /* الإعدادات إضافية — تجاهل */ }
    })();
  }, [mode]);

  const reports = useMemo(
    () => (catalog?.reports ?? []).filter((r) => mode === 'admin' || r.mine),
    [catalog, mode],
  );
  const selected = reports.find((r) => r.key === selectedKey) ?? null;

  const buildParams = useCallback(() => {
    const sp = new URLSearchParams();
    sp.set('preset', preset);
    if (preset === 'custom') {
      if (customFrom) sp.set('from', customFrom);
      if (customTo) sp.set('to', customTo);
    }
    if (granularity !== 'auto') sp.set('granularity', granularity);
    if (mode === 'mine') sp.set('scope', 'own');
    else if (scope) sp.set('scope', scope);
    if (selected?.filters.includes('line') && lineId) sp.set('line_id', lineId);
    if (selected?.filters.includes('staff') && staffId) sp.set('staff_id', staffId);
    if (selected?.filters.includes('group') && group) sp.set('group', group);
    if (selected?.key === 'audit_activity' && q.trim()) sp.set('q', q.trim());
    return sp;
  }, [preset, customFrom, customTo, granularity, mode, scope, selected, lineId, staffId, group, q]);

  const load = useCallback(async () => {
    if (!selected || selected.gap) return;
    const ticket = ++abortRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/reports/${selected.key}?${buildParams().toString()}`);
      const json = await res.json();
      if (ticket !== abortRef.current) return;
      if (!res.ok) throw new Error(json.error || T.loadFailed);
      setResult(json.data);
    } catch (e: any) {
      if (ticket === abortRef.current) {
        setError(e.message || T.loadFailed);
        setResult(null);
      }
    } finally {
      if (ticket === abortRef.current) setLoading(false);
    }
  }, [selected, buildParams]);

  useEffect(() => {
    setResult(null);
    setError(null);
    if (selected && !selected.gap) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey]);

  const download = async (format: 'csv' | 'xlsx' | 'pdf', openInTab = false) => {
    if (!selected) return;
    try {
      const res = await apiFetch(`/api/reports/${selected.key}/export?format=${format}&${buildParams().toString()}`);
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        throw new Error(json.error || T.loadFailed);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (openInTab) {
        window.open(url, '_blank');
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = `report-${selected.key}.${format === 'xlsx' ? 'xlsx' : format}`;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (e: any) {
      notify({ title: e.message || T.loadFailed, kind: 'error' });
    }
  };

  const saveSettings = async () => {
    if (frtMinutes === null) return;
    try {
      const res = await apiFetch('/api/reports/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ first_response_target_sec: Math.round(frtMinutes * 60) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || T.loadFailed);
      notify({ title: T.saved, kind: 'success' });
      void load();
    } catch (e: any) {
      notify({ title: e.message || T.loadFailed, kind: 'error' });
    }
  };

  if (catalogError) {
    return <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-300">{catalogError}</div>;
  }
  if (!catalog) {
    return <div className="p-8 text-center text-sm text-n-400">{T.loading}</div>;
  }

  const scopeOptions: Array<{ key: string; label: string }> = [
    { key: 'all', label: T.scopeAll },
    { key: 'team', label: T.scopeTeam },
    { key: 'own', label: T.scopeOwn },
  ].filter((o) => {
    const rank: Record<string, number> = { own: 0, team: 1, all: 2 };
    return rank[o.key] <= rank[catalog.max_scope];
  });

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      {/* قائمة التقارير */}
      <aside className="w-full shrink-0 lg:w-72">
        <div className="flex flex-col gap-4 lg:sticky lg:top-4">
          {catalog.families.map((fam) => {
            const famReports = reports.filter((r) => r.family === fam.key);
            if (!famReports.length) return null;
            return (
              <div key={fam.key}>
                <h3 className="mb-1.5 px-1 text-[11px] font-bold text-n-400">
                  {fam.code} — {fam.title}
                </h3>
                <div className="flex flex-col gap-1">
                  {famReports.map((r) => (
                    <button
                      key={r.key}
                      onClick={() => setSelectedKey(r.key)}
                      className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-right text-[13px] transition-colors ${
                        r.key === selectedKey
                          ? 'border-emerald-500/50 bg-emerald-500/10 text-[var(--text-main)]'
                          : 'border-n-800 bg-[var(--card-bg)] text-n-300 hover:border-n-600'
                      }`}
                    >
                      <BarChart3 className="h-4 w-4 shrink-0 text-emerald-400" />
                      <span className="flex-1">{r.code} · {r.title}</span>
                      {r.gap && <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">غير مفعّل</span>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}

          {mode === 'admin' && frtMinutes !== null && (
            <div className="rounded-2xl border border-n-800 bg-[var(--card-bg)] p-4">
              <h3 className="mb-2 flex items-center gap-2 text-[13px] font-bold text-[var(--text-main)]">
                <Settings2 className="h-4 w-4 text-emerald-400" /> {T.settingsTitle}
              </h3>
              <label className={labelCls}>{T.frtTarget}</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={60}
                  disabled={!frtEditable}
                  value={frtMinutes}
                  onChange={(e) => setFrtMinutes(Number(e.target.value))}
                  className={`${selectCls} w-20`}
                />
                {frtEditable && (
                  <Button variant="primary" size="sm" onClick={saveSettings}>{T.save}</Button>
                )}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-n-500">{T.frtTargetHint}</p>
            </div>
          )}
        </div>
      </aside>

      {/* منطقة التقرير */}
      <section className="min-w-0 flex-1">
        {!selected ? (
          <div className="rounded-2xl border border-n-800 bg-[var(--card-bg)] p-8 text-center text-sm text-n-400">{T.pickReport}</div>
        ) : selected.gap ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-6">
            <h2 className="mb-1 text-base font-bold text-[var(--text-main)]">{selected.code} · {selected.title}</h2>
            <p className="mb-2 text-sm font-semibold text-amber-300">{T.gapTitle} — {selected.gap.title}</p>
            <p className="text-sm leading-relaxed text-n-300">{selected.gap.detail}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* شريط الخيارات */}
            <div className="rounded-2xl border border-n-800 bg-[var(--card-bg)] p-4">
              <div className="flex flex-wrap items-end gap-3">
                {selected.ranged && (
                  <>
                    <div>
                      <label className={labelCls}>{T.range}</label>
                      <select className={selectCls} value={preset} onChange={(e) => setPreset(e.target.value)}>
                        {PRESETS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                      </select>
                    </div>
                    {preset === 'custom' && (
                      <>
                        <div>
                          <label className={labelCls}>{T.customFrom}</label>
                          <input type="date" className={selectCls} value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
                        </div>
                        <div>
                          <label className={labelCls}>{T.customTo}</label>
                          <input type="date" className={selectCls} value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
                        </div>
                      </>
                    )}
                    <div>
                      <label className={labelCls}>{T.granularity}</label>
                      <select className={selectCls} value={granularity} onChange={(e) => setGranularity(e.target.value)}>
                        <option value="auto">{T.granAuto}</option>
                        <option value="hour">بالساعة</option>
                        <option value="day">باليوم</option>
                        <option value="week">بالأسبوع</option>
                        <option value="month">بالشهر</option>
                      </select>
                    </div>
                  </>
                )}
                {mode === 'admin' && (
                  <div>
                    <label className={labelCls}>{T.scope}</label>
                    <select className={selectCls} value={scope || selected.defaultScope || 'own'} onChange={(e) => setScope(e.target.value)}>
                      {scopeOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                    </select>
                  </div>
                )}
                {selected.filters.includes('line') && (
                  <div>
                    <label className={labelCls}>{T.line}</label>
                    <select className={selectCls} value={lineId} onChange={(e) => setLineId(e.target.value)}>
                      <option value="">{T.allLines}</option>
                      {catalog.lines.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}
                    </select>
                  </div>
                )}
                {selected.filters.includes('staff') && (
                  <div>
                    <label className={labelCls}>{T.staff}</label>
                    <select className={selectCls} value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                      <option value="">{T.allStaff}</option>
                      {catalog.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                )}
                {selected.filters.includes('group') && (
                  <div>
                    <label className={labelCls}>{T.group}</label>
                    <select className={selectCls} value={group} onChange={(e) => setGroup(e.target.value)}>
                      <option value="">{T.allKinds}</option>
                      <option value="true">{T.groupsOnly}</option>
                      <option value="false">{T.singlesOnly}</option>
                    </select>
                  </div>
                )}
                {selected.key === 'audit_activity' && (
                  <div className="min-w-44 flex-1">
                    <label className={labelCls}>بحث</label>
                    <div className="relative">
                      <Search className="pointer-events-none absolute right-2 top-2.5 h-4 w-4 text-n-500" />
                      <input
                        className={`${selectCls} w-full pr-8`}
                        placeholder={T.searchAudit}
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                      />
                    </div>
                  </div>
                )}
                <Button variant="primary" size="md" onClick={() => void load()} disabled={loading}>
                  {T.apply}
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-n-800 pt-3">
                <span className="text-[11px] text-n-500">تصدير:</span>
                <Button variant="secondary" size="sm" onClick={() => void download('csv')}>
                  <Download className="h-3.5 w-3.5" /> {T.exportCsv}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void download('xlsx')}>
                  <Download className="h-3.5 w-3.5" /> {T.exportExcel}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void download('pdf')}>
                  <FileText className="h-3.5 w-3.5" /> {T.exportPdf}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => void download('pdf', true)}>
                  <Printer className="h-3.5 w-3.5" /> {T.print}
                </Button>
                <button
                  onClick={() => setShowFormula((v) => !v)}
                  className="mr-auto flex items-center gap-1 text-[11px] text-n-400 underline-offset-2 hover:underline"
                >
                  <Info className="h-3.5 w-3.5" /> {T.howComputed}
                </button>
              </div>
              {showFormula && (
                <p className="mt-2 rounded-xl bg-n-900 p-3 text-[12px] leading-relaxed text-n-300">{selected.formula}</p>
              )}
            </div>

            {/* النتيجة */}
            {loading && <div className="p-8 text-center text-sm text-n-400">{T.loading}</div>}
            {error && !loading && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-300">{error}</div>
            )}
            {result && !loading && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-n-500">
                  <span>{result.code} · {result.title} — {result.familyTitle}</span>
                  <span>{result.rangeLabel}</span>
                  <span>{T.generatedAt}: {new Date(result.generatedAt).toLocaleString('ar-SY-u-nu-latn', { timeZone: result.timezone })}</span>
                  <span>{T.timezoneNote}</span>
                </div>
                {result.kpis.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    {result.kpis.map((k) => (
                      <div key={k.key} className="rounded-2xl border border-n-800 bg-[var(--card-bg)] p-4">
                        <p className="text-[11px] text-n-400">{k.label}</p>
                        <p className="mt-1 text-xl font-extrabold text-[var(--text-main)]">{k.value}</p>
                        {k.sub && <p className="mt-0.5 text-[11px] leading-relaxed text-n-500">{k.sub}</p>}
                      </div>
                    ))}
                  </div>
                )}
                {result.series && result.series.length > 0 && (
                  <div className="rounded-2xl border border-n-800 bg-[var(--card-bg)] p-4">
                    <SeriesBars series={result.series} />
                  </div>
                )}
                {result.heatmap && (
                  <div className="rounded-2xl border border-n-800 bg-[var(--card-bg)] p-4">
                    <HeatmapGrid heatmap={result.heatmap} />
                  </div>
                )}
                {result.columns.length > 0 && (
                  <div className="overflow-x-auto rounded-2xl border border-n-800 bg-[var(--card-bg)]">
                    {result.rows.length === 0 ? (
                      <p className="p-6 text-center text-sm text-n-400">{T.noRows}</p>
                    ) : (
                      <table className="w-full text-[13px]">
                        <thead>
                          <tr className="border-b border-n-800 bg-n-900/60">
                            {result.columns.map((c) => (
                              <th key={c.key} className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-n-300">{c.label}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {result.rows.map((row, i) => (
                            <tr key={i} className="border-b border-n-800/50 last:border-0 hover:bg-n-800/20">
                              {result.columns.map((c) => (
                                <td key={c.key} className="whitespace-nowrap px-3 py-2 text-n-200">
                                  {row[c.key] === null || row[c.key] === undefined || row[c.key] === '' ? '—' : String(row[c.key])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
                {result.note && (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[12px] leading-relaxed text-amber-200/90">
                    {result.note}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
