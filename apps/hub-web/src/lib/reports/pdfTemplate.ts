/**
 * R-1 — قالب PDF الاحترافي (HTML يُطبع بخادم Chromium): هوية الشركة،
 * عنوان التقرير وفترته وتوقيت توليده، بطاقات مؤشرات، رسم أعمدة للسلسلة،
 * وجدول نظيف. النص العربي يتشكّل بمتصفح حقيقي وخط التطبيق نفسه مضمّناً —
 * لا مكتبات PDF لا تعرف العربية.
 */
import { READEX_PRO_ARABIC_WOFF2_BASE64, READEX_PRO_LATIN_WOFF2_BASE64 } from './fontData';
import type { ReportResult } from './types';

export interface PdfBranding {
  companyName: string;
  tagline?: string | null;
  logoDataUri?: string | null;
  primaryColor?: string | null;
}

const esc = (s: unknown): string =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const MAX_SERIES_POINTS = 60;
const MAX_TABLE_ROWS = 300;

function seriesBars(result: ReportResult): string {
  if (!result.series?.length) return '';
  const blocks = result.series.slice(0, 3).map((s) => {
    const points = s.points.slice(0, MAX_SERIES_POINTS);
    const max = Math.max(1, ...points.map((pt) => pt.value));
    const rowsHtml = points
      .map(
        (pt) => `<div class="bar-row">
          <span class="bar-label">${esc(pt.label)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${Math.round((pt.value / max) * 100)}%"></span></span>
          <span class="bar-value">${esc(pt.value)}</span>
        </div>`,
      )
      .join('');
    return `<div class="series-block"><h3>${esc(s.name)}</h3>${rowsHtml}</div>`;
  });
  return `<section class="card"><h2>السلسلة الزمنية</h2>${blocks.join('')}</section>`;
}

function dataTable(result: ReportResult): string {
  if (!result.columns.length || !result.rows.length) return '';
  const rows = result.rows.slice(0, MAX_TABLE_ROWS);
  const head = result.columns.map((c) => `<th>${esc(c.label)}</th>`).join('');
  const body = rows
    .map(
      (r) =>
        `<tr>${result.columns
          .map((c) => `<td class="${c.numeric ? 'num' : ''}">${esc(r[c.key] ?? '—')}</td>`)
          .join('')}</tr>`,
    )
    .join('');
  const more =
    result.totalRows && result.totalRows > rows.length
      ? `<p class="more">يُعرض ${rows.length} من ${result.totalRows} صفاً — التصدير الرقمي (Excel/CSV) يحمل النطاق نفسه المعروض في الواجهة.</p>`
      : '';
  return `<section class="card breakable"><h2>التفاصيل</h2><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${more}</section>`;
}

function heatmapTable(result: ReportResult): string {
  if (!result.heatmap) return '';
  const { rowLabels, colLabels, cells } = result.heatmap;
  const max = Math.max(1, ...cells.flat());
  const head = `<tr><th></th>${colLabels.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>`;
  const body = rowLabels
    .map((label, i) => {
      const tds = cells[i]
        .map((v) => {
          const intensity = v === 0 ? 0 : 0.12 + 0.88 * (v / max);
          return `<td class="heat" style="background:rgba(13,110,95,${intensity.toFixed(2)})">${v || ''}</td>`;
        })
        .join('');
      return `<tr><th>${esc(label)}</th>${tds}</tr>`;
    })
    .join('');
  return `<section class="card"><h2>الخريطة الحرارية (ساعة × يوم)</h2><table class="heat-table"><thead>${head}</thead><tbody>${body}</tbody></table></section>`;
}

export function buildReportPdfHtml(result: ReportResult, branding: PdfBranding): string {
  const primary = branding.primaryColor && HEX_RE.test(branding.primaryColor) ? branding.primaryColor : '#0d6e5f';
  const generatedLocal = new Intl.DateTimeFormat('ar-SY', {
    timeZone: result.timezone,
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(new Date(result.generatedAt));
  const kpis = result.kpis.length
    ? `<section class="kpis">${result.kpis
        .map(
          (k) => `<div class="kpi"><span class="kpi-label">${esc(k.label)}</span><span class="kpi-value">${esc(k.value)}</span>${
            k.sub ? `<span class="kpi-sub">${esc(k.sub)}</span>` : ''
          }</div>`,
        )
        .join('')}</section>`
    : '';
  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="utf-8" />
<style>
  @font-face {
    font-family: 'Readex Pro';
    src: url(data:font/woff2;base64,${READEX_PRO_ARABIC_WOFF2_BASE64}) format('woff2');
    font-weight: 100 900;
  }
  @font-face {
    font-family: 'Readex Pro';
    src: url(data:font/woff2;base64,${READEX_PRO_LATIN_WOFF2_BASE64}) format('woff2');
    font-weight: 100 900;
  }
  @page { size: A4; margin: 18mm 14mm 16mm 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: 'Readex Pro', sans-serif; color: #1a2b27; margin: 0; font-size: 12px; line-height: 1.7; }
  header.brand { display: flex; align-items: center; gap: 12px; border-bottom: 3px solid ${primary}; padding-bottom: 10px; }
  header.brand img { max-height: 44px; max-width: 120px; object-fit: contain; }
  .brand-name { font-size: 19px; font-weight: 800; color: ${primary}; }
  .brand-tag { font-size: 10px; color: #66756f; }
  .title-block { margin: 14px 0 4px; }
  .title-block h1 { font-size: 20px; margin: 0; }
  .title-block .code { color: ${primary}; font-weight: 700; }
  .meta { color: #52645d; font-size: 11px; display: flex; flex-wrap: wrap; gap: 4px 16px; margin-bottom: 12px; }
  .formula { background: #f2f7f5; border: 1px solid #dbe7e2; border-radius: 10px; padding: 8px 12px; font-size: 11px; color: #33473f; margin-bottom: 12px; }
  .formula b { color: ${primary}; }
  .kpis { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
  .kpi { flex: 1 1 22%; border: 1px solid #dbe7e2; border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; }
  .kpi-label { font-size: 10px; color: #66756f; }
  .kpi-value { font-size: 17px; font-weight: 800; color: #123c33; }
  .kpi-sub { font-size: 9.5px; color: #7a8a85; }
  .card { border: 1px solid #e2eae7; border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; page-break-inside: avoid; }
  .card.breakable { page-break-inside: auto; }
  thead { display: table-header-group; }
  tbody tr { page-break-inside: avoid; }
  .doc-end { margin-top: 10px; text-align: center; color: #7a8a85; font-size: 9px; }
  .card h2 { font-size: 14px; margin: 0 0 8px; color: ${primary}; }
  .series-block h3 { font-size: 12px; margin: 8px 0 4px; }
  .bar-row { display: flex; align-items: center; gap: 8px; font-size: 10px; margin: 2px 0; }
  .bar-label { width: 92px; color: #52645d; text-align: left; direction: ltr; }
  .bar-track { flex: 1; background: #eef3f1; border-radius: 6px; height: 9px; overflow: hidden; }
  .bar-fill { display: block; height: 100%; background: ${primary}; border-radius: 6px; }
  .bar-value { width: 44px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: ${primary}; color: #fff; text-align: right; padding: 6px 8px; font-weight: 700; }
  td { padding: 5px 8px; border-bottom: 1px solid #e7eeeb; }
  td.num { font-variant-numeric: tabular-nums; }
  tr:nth-child(even) td { background: #f7faf9; }
  .heat-table th, .heat-table td { text-align: center; padding: 3px 2px; font-size: 9.5px; }
  .heat-table td.heat { color: #0c2e28; border: 1px solid #fff; }
  .note { background: #fff8e6; border: 1px solid #f0dfae; border-radius: 10px; padding: 8px 12px; font-size: 11px; color: #6b5510; }
  .more { color: #7a8a85; font-size: 10px; }
</style>
</head>
<body>
  <header class="brand">
    ${branding.logoDataUri ? `<img src="${branding.logoDataUri}" alt="" />` : ''}
    <div>
      <div class="brand-name">${esc(branding.companyName)}</div>
      ${branding.tagline ? `<div class="brand-tag">${esc(branding.tagline)}</div>` : ''}
    </div>
  </header>

  <div class="title-block">
    <h1><span class="code">${esc(result.code)}</span> · ${esc(result.title)}</h1>
  </div>
  <div class="meta">
    <span>العائلة: ${esc(result.familyTitle)}</span>
    <span>النطاق: ${esc(result.rangeLabel)}</span>
    <span>الرؤية: ${esc(result.scopeLabel)}</span>
    <span>وُلّد: ${esc(generatedLocal)} (${esc(result.timezone)})</span>
  </div>

  <div class="formula"><b>كيف يُحسب؟</b> ${esc(result.formula)}</div>

  ${kpis}
  ${seriesBars(result)}
  ${heatmapTable(result)}
  ${dataTable(result)}
  ${result.note ? `<div class="note">${esc(result.note)}</div>` : ''}
  <div class="doc-end">— نهاية التقرير · ${esc(branding.companyName)} · وُلّد ${esc(generatedLocal)} —</div>
</body>
</html>`;
}
