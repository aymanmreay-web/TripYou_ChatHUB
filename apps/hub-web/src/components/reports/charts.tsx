'use client';

import React from 'react';
import type { ReportHeatmap, ReportSeries } from '../../lib/reports/types';

const SERIES_CLASSES = ['bg-emerald-500', 'bg-sky-500', 'bg-amber-500', 'bg-rose-400'];
const SERIES_DOT = ['bg-emerald-500', 'bg-sky-500', 'bg-amber-500', 'bg-rose-400'];

/** رسم أعمدة مجمعة للسلاسل الزمنية — divs بمتغيرات الثيم، بلا مكتبة رسوم */
export function SeriesBars({ series }: { series: ReportSeries[] }) {
  const max = Math.max(1, ...series.flatMap((s) => s.points.map((pt) => pt.value)));
  const labels = series[0]?.points.map((pt) => pt.label) ?? [];
  const dense = labels.length > 14;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4">
        {series.map((s, i) => (
          <span key={s.name} className="flex items-center gap-1.5 text-xs text-n-300">
            <span className={`h-2.5 w-2.5 rounded-sm ${SERIES_DOT[i % SERIES_DOT.length]}`} />
            {s.name}
          </span>
        ))}
      </div>
      <div className="flex h-44 items-end gap-1 overflow-x-auto pb-1" dir="ltr">
        {labels.map((label, i) => (
          <div key={label} className="group flex min-w-3 flex-1 flex-col items-center gap-1">
            <div className="flex h-36 w-full items-end justify-center gap-0.5">
              {series.map((s, si) => {
                const v = s.points[i]?.value ?? 0;
                return (
                  <div
                    key={s.name}
                    title={`${s.name} — ${label}: ${v}`}
                    className={`w-full max-w-4 rounded-t ${SERIES_CLASSES[si % SERIES_CLASSES.length]} opacity-85 transition-opacity group-hover:opacity-100`}
                    style={{ height: `${Math.max(v > 0 ? 3 : 0, (v / max) * 100)}%` }}
                  />
                );
              })}
            </div>
            {!dense && <span className="whitespace-nowrap text-[9px] text-n-500 [writing-mode:vertical-rl]">{label}</span>}
          </div>
        ))}
      </div>
      {dense && (
        <p className="mt-1 text-left text-[10px] text-n-500" dir="ltr">
          {labels[0]} ← {labels[labels.length - 1]}
        </p>
      )}
    </div>
  );
}

/** خريطة حرارية ساعة × يوم */
export function HeatmapGrid({ heatmap }: { heatmap: ReportHeatmap }) {
  const max = Math.max(1, ...heatmap.cells.flat());
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate" style={{ borderSpacing: 2 }}>
        <thead>
          <tr>
            <th className="p-1 text-right text-[10px] font-medium text-n-400" />
            {heatmap.colLabels.map((c) => (
              <th key={c} className="p-1 text-center text-[10px] font-medium text-n-400">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {heatmap.rowLabels.map((label, ri) => (
            <tr key={label}>
              <th className="whitespace-nowrap p-1 text-right text-[11px] font-medium text-n-300">{label}</th>
              {heatmap.cells[ri].map((v, ci) => (
                <td
                  key={ci}
                  title={`${label} ${heatmap.colLabels[ci]}:00 — ${v}`}
                  className={`rounded p-1 text-center text-[10px] ${v / max > 0.55 ? 'text-white' : 'text-n-200'}`}
                  style={{
                    backgroundColor:
                      v === 0
                        ? 'var(--n-800, transparent)'
                        : `color-mix(in srgb, var(--primary) ${Math.round(18 + 82 * (v / max))}%, transparent)`,
                  }}
                >
                  {v > 0 ? v : ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
