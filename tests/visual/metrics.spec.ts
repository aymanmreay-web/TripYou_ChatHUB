/**
 * مواصفة القياسات البصرية — WP0 (خطة التنفيذ v2، القسم 3-ج).
 *
 * تقرأ artifacts/visual/baseline/metrics.json الذي ينتجه
 * scripts/visual/capture.mjs من قياسات حقيقية في المتصفح، وتطبع لكل
 * سطر «المطلوب مقابل الفعلي» ثم تؤكد القيم المطلوبة.
 *
 * متوقع أن تفشل على الكود الحالي — هذا هو الخط المرجعي للفجوات؛
 * تُغلق الأسطر تباعاً في الحزم WP1–WP12. غياب metrics.json يعني أن
 * الالتقاط لم يحدث (لا متصفح) — فشل صريح، لا أرقام مختلقة.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

interface MetricLine {
  key: string;
  label: string;
  required: unknown;
  actual: unknown;
  pass: boolean;
  unit: string;
  note?: string;
}

// يُشغَّل من جذر المستودع (كما في npm scripts) — المسار نسبةً إلى CWD.
const metricsPath = path.resolve(process.cwd(), 'artifacts/visual/baseline/metrics.json');

let failed = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) {
    console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

console.log('WP0 — مواصفة القياسات البصرية (القسم 3-ج): مطلوب مقابل فعلي');

if (!fs.existsSync(metricsPath)) {
  check('metrics.json موجود (التقاط حقيقي بالمتصفح)', false,
    'شغّل npm run visual:capture — يحتاج متصفح Chromium قابلاً للإقلاع');
  console.log(`\nvisual metrics spec: ${failed} failing`);
  process.exit(1);
}

const metrics = JSON.parse(fs.readFileSync(metricsPath, 'utf8')) as {
  generated_at: string;
  lines: MetricLine[];
};

console.log(`  (قياسات من ${metrics.generated_at})`);
for (const line of metrics.lines) {
  check(
    `${line.label}: مطلوب ${JSON.stringify(line.required)} — فعلي ${JSON.stringify(line.actual)}`,
    line.pass === true,
    line.note
  );
}

console.log(
  failed === 0
    ? '\nvisual metrics spec: all passed'
    : `\nvisual metrics spec: ${failed} failing (خط الفجوات المرجعي — يُغلق في WP1–WP12)`
);
process.exit(failed === 0 ? 0 : 1);
