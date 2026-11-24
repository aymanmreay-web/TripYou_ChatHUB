/**
 * R-1 — أنواع نتائج محرك التقارير الموحدة: كل تقرير مهما اختلفت صيغته
 * يعود بهذا الشكل نفسه إلى الواجهة والتصدير (CSV/Excel/PDF/طباعة).
 */
import type { ReportScope } from './catalog';

export type Granularity = 'hour' | 'day' | 'week' | 'month';

export interface ReportKpi {
  key: string;
  label: string;
  value: string;
  sub?: string;
}

export interface ReportColumn {
  key: string;
  label: string;
  numeric?: boolean;
}

export interface ReportSeries {
  name: string;
  points: Array<{ label: string; value: number }>;
}

export interface ReportHeatmap {
  rowLabels: string[];
  colLabels: string[];
  /** cells[row][col] */
  cells: number[][];
}

export interface ReportResult {
  key: string;
  code: string;
  title: string;
  family: string;
  familyTitle: string;
  formula: string;
  kind: 'series' | 'table' | 'heatmap' | 'snapshot';
  generatedAt: string;
  timezone: string;
  rangeLabel: string;
  ranged: boolean;
  scope: ReportScope;
  scopeLabel: string;
  kpis: ReportKpi[];
  columns: ReportColumn[];
  rows: Array<Record<string, string | number | null>>;
  series?: ReportSeries[];
  heatmap?: ReportHeatmap;
  /** ملاحظة صدق ظاهرة مع التقرير (تقدير، لقطة لحظية، قيد تغطية...) */
  note?: string;
  /** عدد الصفوف الكلي قبل حدّ العرض إن قُصّت الصفوف */
  totalRows?: number;
}

export const SCOPE_LABELS: Record<ReportScope, string> = {
  all: 'كل النظام',
  team: 'فريقي (قسمي)',
  own: 'بياناتي فقط',
};
