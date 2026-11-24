/**
 * R-1 — تصدير التقارير: CSV (UTF-8 مع BOM لسلامة العربية في Excel)
 * وExcel (xlsx) بأوراق «ملخص + تفاصيل». يُبنى من ReportResult نفسه
 * المعروض في الواجهة — لا صيغة ثانية للأرقام.
 * كل تصدير يُكتب في audit_log من مسار التصدير (قرار الدراسة).
 */
import * as XLSX from 'xlsx';
import type { ReportResult } from './types';

function csvEscape(v: string | number | null): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function resultToCsv(result: ReportResult): string {
  const lines: string[] = [];
  lines.push(csvEscape(`تقرير: ${result.title} (${result.code}) — ${result.familyTitle}`));
  lines.push(csvEscape(`النطاق: ${result.rangeLabel} — الرؤية: ${result.scopeLabel} — وُلّد: ${result.generatedAt} (${result.timezone})`));
  if (result.kpis.length) {
    lines.push('');
    for (const k of result.kpis) lines.push([csvEscape(k.label), csvEscape(k.value), csvEscape(k.sub || '')].join(','));
  }
  if (result.series?.length) {
    lines.push('');
    lines.push(['الفترة', ...result.series.map((s) => csvEscape(s.name))].join(','));
    const labels = result.series[0].points.map((pt) => pt.label);
    labels.forEach((label, i) => {
      lines.push([csvEscape(label), ...result.series!.map((s) => csvEscape(s.points[i]?.value ?? 0))].join(','));
    });
  }
  if (result.columns.length && result.rows.length) {
    lines.push('');
    lines.push(result.columns.map((c) => csvEscape(c.label)).join(','));
    for (const row of result.rows) {
      lines.push(result.columns.map((c) => csvEscape(row[c.key] ?? null)).join(','));
    }
  }
  if (result.note) {
    lines.push('');
    lines.push(csvEscape(`ملاحظة: ${result.note}`));
  }
  return '﻿' + lines.join('\r\n');
}

export function resultToXlsx(result: ReportResult): Buffer {
  const wb = XLSX.utils.book_new();
  const summary: any[][] = [
    ['التقرير', `${result.title} (${result.code})`],
    ['العائلة', result.familyTitle],
    ['النطاق الزمني', result.rangeLabel],
    ['نطاق الرؤية', result.scopeLabel],
    ['وُلّد في', result.generatedAt],
    ['المنطقة الزمنية', result.timezone],
    ['كيف يُحسب؟', result.formula],
  ];
  if (result.note) summary.push(['ملاحظة', result.note]);
  summary.push([]);
  for (const k of result.kpis) summary.push([k.label, k.value, k.sub || '']);
  const wsSummary = XLSX.utils.aoa_to_sheet(summary);
  wsSummary['!cols'] = [{ wch: 26 }, { wch: 60 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'ملخص');

  if (result.columns.length && result.rows.length) {
    const aoa: any[][] = [
      result.columns.map((c) => c.label),
      ...result.rows.map((r) => result.columns.map((c) => r[c.key] ?? '')),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = result.columns.map(() => ({ wch: 22 }));
    XLSX.utils.book_append_sheet(wb, ws, 'تفاصيل');
  }
  if (result.series?.length) {
    const aoa: any[][] = [
      ['الفترة', ...result.series.map((s) => s.name)],
      ...result.series[0].points.map((pt, i) => [pt.label, ...result.series!.map((s) => s.points[i]?.value ?? 0)]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(wb, ws, 'سلسلة زمنية');
  }
  const out = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  return Buffer.from(out);
}

export function exportFilename(result: ReportResult, ext: string): string {
  const day = result.generatedAt.slice(0, 10);
  return `report-${result.key}-${day}.${ext}`;
}
