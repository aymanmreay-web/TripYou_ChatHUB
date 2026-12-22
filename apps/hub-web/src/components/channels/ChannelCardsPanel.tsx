/**
 * @task لوحة بطاقات حالة القنوات الموحّدة مع البحث والتصفية (الحزمة 6)
 */
'use client';

import React, { useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Search, XCircle } from 'lucide-react';

export interface ChannelSummaryCard {
  id: string;
  kindLabel: string;
  name: string;
  health: 'healthy' | 'degraded' | 'down' | 'reauth' | 'unconfigured';
  detail?: string;
}

const HEALTH_META: Record<ChannelSummaryCard['health'], { label: string; tone: string }> = {
  healthy: { label: 'تعمل', tone: 'text-[var(--ds-success)]' },
  degraded: { label: 'متدهورة', tone: 'text-[var(--ds-warning)]' },
  reauth: { label: 'تحتاج إعادة ربط', tone: 'text-[var(--ds-warning)]' },
  down: { label: 'متوقفة', tone: 'text-[var(--ds-danger)]' },
  unconfigured: { label: 'غير مهيأة', tone: 'text-[var(--text-muted)]' },
};

export function ChannelCardsPanel({ cards }: { cards: ChannelSummaryCard[] }) {
  const [query, setQuery] = useState('');
  const [healthFilter, setHealthFilter] = useState<string>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((c) => {
      if (healthFilter !== 'all' && c.health !== healthFilter) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.kindLabel.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cards, query, healthFilter]);

  return (
    <section dir="rtl" className="space-y-3 text-right">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[var(--text-muted)]" strokeWidth={1.75} />
          <input
            dir="rtl"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="بحث في القنوات..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] py-2 pr-9 pl-3 text-sm text-right"
          />
        </div>
        <select
          dir="rtl"
          value={healthFilter}
          onChange={(e) => setHealthFilter(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--card-bg)] px-3 py-2 text-sm text-right"
        >
          <option value="all">كل الحالات</option>
          <option value="healthy">تعمل</option>
          <option value="degraded">متدهورة</option>
          <option value="reauth">تحتاج إعادة ربط</option>
          <option value="down">متوقفة</option>
        </select>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((c) => {
          const m = HEALTH_META[c.health] || HEALTH_META.unconfigured;
          return (
            <div key={c.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--card-bg)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--text-muted)]">{c.kindLabel}</span>
                <span className={`flex items-center gap-1 text-xs font-semibold ${m.tone}`}>
                  {c.health === 'healthy' ? <CheckCircle2 className="h-3.5 w-3.5" /> : c.health === 'down' ? <XCircle className="h-3.5 w-3.5" /> : c.health === 'degraded' || c.health === 'reauth' ? <AlertTriangle className="h-3.5 w-3.5" /> : <Activity className="h-3.5 w-3.5" />}
                  {m.label}
                </span>
              </div>
              <div className="mt-1.5 font-bold text-sm">{c.name}</div>
              {c.detail && <div className="mt-1 text-xs text-[var(--text-muted)]">{c.detail}</div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
