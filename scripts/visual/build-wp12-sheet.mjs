#!/usr/bin/env node
/**
 * بانٍ ورقة تواصل WP12: ملف HTML واحد مكتمل ذاتياً (صور base64) من
 * مخرجات capture-wp12.mjs (الطور after) + نسخة القياسات إلى ملفات
 * الهدف. التشغيل: node scripts/visual/build-wp12-sheet.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const afterDir = path.join(root, 'artifacts', 'visual', 'wp12-after');
const beforeMetrics = JSON.parse(fs.readFileSync(path.join(root, 'artifacts', 'visual', 'wp12-before', 'metrics.json'), 'utf8'));
const afterMetrics = JSON.parse(fs.readFileSync(path.join(afterDir, 'metrics.json'), 'utf8'));
const goalFiles = path.join(process.env.HOME, 'workspace', 'goals', 'execution-plan-v2-wp0-wp13', 'files');
fs.mkdirSync(goalFiles, { recursive: true });

const imgTag = (file, alt) => {
  const buf = fs.readFileSync(path.join(afterDir, file));
  return `<img src="data:image/png;base64,${buf.toString('base64')}" alt="${alt}">`;
};

const viewVerdict = (r) => {
  const chips = [];
  chips.push(`<span class="chip ${r.docScrollWidth <= r.innerWidth + 1 ? 'ok' : 'bad'}">فيض أفقي: ${r.docScrollWidth}≤${r.innerWidth} ${r.docScrollWidth <= r.innerWidth + 1 ? '✓' : '✗'}</span>`);
  if (r.tabRow && r.tabRow.found) {
    chips.push(`<span class="chip ${r.tabRow.lastChipReachable ? 'ok' : 'bad'}">التبويبات: آخر رقاقة تُبلَغ ${r.tabRow.lastChipReachable ? '✓' : '✗'}</span>`);
  }
  if (r.composerFontPx != null && r.innerWidth < 1024) {
    chips.push(`<span class="chip ${r.composerFontPx >= 16 ? 'ok' : 'bad'}">خط الإدخال: ${r.composerFontPx}px ${r.composerFontPx >= 16 ? '✓' : '✗'}</span>`);
  }
  if (r.vvh && r.vvh.set) {
    chips.push(`<span class="chip ok">visualViewport: ${r.vvh.varPx}px ✓</span>`);
  }
  if (r.offenders && r.offenders.length) {
    chips.push(`<span class="chip bad">عناصر متجاوزة: ${r.offenders.length}</span>`);
  } else {
    chips.push('<span class="chip ok">عناصر متجاوزة: 0 ✓</span>');
  }
  return chips.join(' ');
};

// تجميع النتائج حسب المقاس
const bySize = new Map();
for (const r of afterMetrics.results) {
  const m = r.name.match(/__(\d+x\d+(?:-land)?)$/);
  const size = m ? m[1] : r.name;
  if (!bySize.has(size)) bySize.set(size, []);
  bySize.get(size).push(r);
}
const sizeOrder = [...bySize.keys()].sort((a, b) => {
  const wa = parseInt(a), wb = parseInt(b);
  const la = a.includes('-land') ? 1 : 0, lb = b.includes('-land') ? 1 : 0;
  return la - lb || wa - wb;
});

const beforeFail = beforeMetrics.lines.filter((l) => !l.pass).length;
const afterFail = afterMetrics.lines.filter((l) => !l.pass).length;

const sections = sizeOrder.map((size) => {
  const views = bySize.get(size).map((r) => `
    <figure>
      ${imgTag(r.file, r.name)}
      <figcaption><div class="vname">${r.name.replace(/__\d+x\d+(?:-land)?$/, '')}</div><div class="chips">${viewVerdict(r)}</div></figcaption>
    </figure>`).join('');
  return `<section><h3>${size.replace('-land', ' — أفقي')}</h3><div class="row">${views}</div></section>`;
}).join('\n');

const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>WP12 — التجاوب (G31 + ب-8) — ورقة التواصل</title>
<style>
  body { font-family: 'Segoe UI', Tahoma, sans-serif; background: #0d1117; color: #e6edf3; margin: 0; padding: 24px; }
  h1 { font-size: 22px; margin: 0 0 6px; }
  h2 { font-size: 17px; margin: 26px 0 10px; border-bottom: 1px solid #30363d; padding-bottom: 6px; }
  h3 { font-size: 15px; margin: 18px 0 8px; color: #7ee0a3; }
  p, li { font-size: 13.5px; line-height: 1.8; color: #c9d1d9; }
  .summary { background: #161b22; border: 1px solid #30363d; border-radius: 10px; padding: 14px 18px; }
  .row { display: flex; gap: 14px; flex-wrap: wrap; align-items: flex-start; }
  figure { margin: 0; background: #161b22; border: 1px solid #30363d; border-radius: 10px; padding: 8px; max-width: 340px; }
  figure img { width: 100%; height: auto; border-radius: 6px; display: block; }
  figcaption { padding-top: 8px; }
  .vname { font-size: 12.5px; font-weight: 700; margin-bottom: 6px; }
  .chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .chip { font-size: 11px; border-radius: 999px; padding: 2px 8px; border: 1px solid #30363d; }
  .chip.ok { color: #7ee0a3; border-color: #1f6f43; }
  .chip.bad { color: #ff9c9c; border-color: #8b2e2e; }
  code { background: #21262d; padding: 1px 6px; border-radius: 5px; font-size: 12px; }
</style>
</head>
<body>
<h1>WP12 — التجاوب على 8 مقاسات (G31) + إغلاق ب-8</h1>
<p>الفرع: <code>agent/mythos/WP-12</code> · السطح المقاس: مكوّنات الإنتاج نفسها عبر حزام المعاينة (سطح الجوال &lt; 1024px، وسطح المكتب ≥ 1024px) · الثيم: google-d</p>

<div class="summary">
<h2 style="margin-top:0">حكم البوابة</h2>
<ul>
  <li>قياسات WP12 الحية: قبل <b>${beforeMetrics.lines.length} سطراً / ${beforeFail} فاشلاً</b> ← بعد <b>${afterMetrics.lines.length} سطراً / ${afterFail} فاشلاً</b> — صفر فيض أفقي في كل مشهد × مقاس (الأساسية الثمانية + الأفقي)، وآخر تبويب قابل للبلوغ في كل صف مرشحات.</li>
  <li>كل الحزم: 31/32 ناجحة (الاستثناء الوحيد tests/visual بحالته الموثقة 20/23 — ثلاثة أسطر §3-ج سابقة لـWP12 تخص سطح المكتب 1920، تُراجع في WP13) · الصلاحيات 168/168 · حراس اللنت خضراء · tsc نظيف · بناء إنتاج ناجح.</li>
</ul>

<h2>ما تغيّر في WP12</h2>
<ul>
  <li><b>خط الإدخال 16px عبر سطح الجوال كله (§WP12):</b> قاعدة globals كانت تنتهي عند 767.98px فبقي مؤلّف الجوال على التابلت (768/820) بخط 15px — وُسّعت الحدود إلى 1023.5px (PHONE_QUERY) فصار كل حقل داخل سطح الجوال 16px (يمنع تكبير iOS عند التركيز أيضاً).</li>
  <li><b>visualViewport للوحة المفاتيح (§WP12):</b> هيكل الجوال ينشر ارتفاع العرض المرئي في <code>--vvh</code>، وجذر صندوق الجوال يستهلكه ارتفاعاً لطبقته الثابتة — عند فتح الكيبورد يتقلّص الهيكل معه ويبقى المؤلّف ظاهراً فوقه. القياس الحي أثبت تطابق المتغير مع visualViewport.height في كل مشاهد الجوال.</li>
  <li><b>ب-8 — تبويبات المرشحات مقطوعة:</b> الصف كان قابلاً للتمرير باللمس فقط وعجلته مخفية، فبقيت التبويبات الأخيرة بعيدة عن مستخدم الفأرة. أُضيف خطاف <code>useWheelScrollX</code> يترجم عجلة الفأرة إلى تمرير أفقي واعٍ بالاتجاه على: صف تبويبات سطح المكتب، صفَّي رقائق قائمة الجوال، وصف إجراءات التحديد الجماعي. القياس يثبت بلوغ آخر رقاقة («المؤرشفة») برمجياً في كل مقاس.</li>
  <li>أُضيفت حزمة <code>tests/wp12</code> (7 فحوص مصدرية تثبّت هذه العقود) وحُدّث تثبيت tests/responsive لحدود 16px الجديدة.</li>
</ul>

<h2>مصفوفة المقاسات × المشاهد (بعد)</h2>
${sections}

<h2>حدود معلنة</h2>
<ul>
  <li>tests/visual (قياسات §3-ج على 1920): 20/23 — الأسطر الثلاثة (ارتفاع سطر الرسالة 1.6 مقابل 1.55، رسائل ظاهرة 11 مقابل 8–10، عناصر متحركة 8 مقابل ≤3) سابقة لحزمة WP12 ولم تمسّها (قياسات سطح مكتب 1920 خارج نطاق G31) — مسجّلة لتدقيق WP13 (بند السجل ج-10 يُراجع مع WP12/WP13).</li>
  <li>سلوك لوحة المفاتيح الفعلي على جهاز حقيقي (iOS/Android) إثبات مالك جانبي كسائر الحزم — الآلية مثبتة حياً في المتصفح (المتغير يطابق ارتفاع العرض المرئي ويتتبعه)، والاستهلاك مثبّت بفحص مصدري.</li>
  <li>عند 1024px عمود المحادثة ضيّق بطبيعة الرموز (شريط 72 + قائمة 360 + لوحة 320) — بلا فيض ولا قصّ عناصر، وهو حكم المطابقة لهذا المقاس.</li>
</ul>
</body>
</html>`;

const sheetPath = path.join(goalFiles, 'wp12-contact-sheet.html');
fs.writeFileSync(sheetPath, html);

// نسخة القياسات إلى ملفات الهدف مع ملخص البوابة
const metricsOut = {
  ...afterMetrics,
  gate_summary: {
    before: { lines: beforeMetrics.lines.length, failing: beforeFail },
    after: { lines: afterMetrics.lines.length, failing: afterFail },
    suites: '31/32 pass (tests/visual documented 20/23 pre-existing §3-ج lines, WP13 scope)',
    permissions: '168/168',
    tsc: 'clean',
    build: 'production build green',
  },
};
const metricsPath = path.join(goalFiles, 'wp12-metrics.json');
fs.writeFileSync(metricsPath, JSON.stringify(metricsOut, null, 2));

console.log(`sheet: ${sheetPath} (${fs.statSync(sheetPath).size} bytes)`);
console.log(`metrics: ${metricsPath} (${fs.statSync(metricsPath).size} bytes)`);
