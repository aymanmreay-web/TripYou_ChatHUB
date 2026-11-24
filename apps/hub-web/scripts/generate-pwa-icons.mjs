#!/usr/bin/env node
/**
 * توليد أيقونات PWA من شعار الشركة الحقيقي (hub.company_settings.logo_url).
 *
 * لماذا سكربت؟ قناة النشر إلى GitHub نصّية فقط (لا ملفات ثنائية)، فتُحفَظ
 * في المستودع مصادر الأيقونة (public/icons/icon.svg) وهذا المولّد، وتُرَسَّم
 * ملفات PNG وقت بناء صورة النشر على الخادم قبل `docker build`:
 *
 *   PWA_LOGO_URL="https://…/branding/logo.jpg" \
 *   CHROMIUM_PATH=/usr/bin/chromium-browser \
 *   node apps/hub-web/scripts/generate-pwa-icons.mjs
 *
 * المعالجة (FOUNDATIONS): سكويركل + حلقة غوغل الثابتة حول الشعار،
 * والنسخة maskable تُبقي الشعار والحلقة داخل منطقة الأمان المركزية ~80%.
 * الخلفية #07040E هي --bg-main للثيم البنفسجي الداكن الافتراضي.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(HERE, '../public/icons');
const BG = '#07040E';
const RING = 'conic-gradient(from 40deg, #4285F4, #EA4335, #FBBC04, #34A853, #4285F4)';

const logoUrl = process.env.PWA_LOGO_URL || process.argv[2];
if (!logoUrl) {
  console.error('الاستخدام: PWA_LOGO_URL=<رابط شعار الشركة> node generate-pwa-icons.mjs');
  process.exit(1);
}

const chromiumPath =
  process.env.CHROMIUM_PATH ||
  ['/usr/bin/chromium-browser', '/usr/bin/chromium', '/usr/bin/google-chrome'].find((p) =>
    fs.existsSync(p)
  );
if (!chromiumPath) {
  console.error('لم يُعثر على Chromium — مرّر CHROMIUM_PATH صراحةً.');
  process.exit(1);
}

const { default: puppeteer } = await import('puppeteer-core');

const logoRes = await fetch(logoUrl);
if (!logoRes.ok) {
  console.error(`تعذّر تنزيل الشعار: HTTP ${logoRes.status}`);
  process.exit(1);
}
const logoType = logoRes.headers.get('content-type') || 'image/jpeg';
const logoB64 = Buffer.from(await logoRes.arrayBuffer()).toString('base64');
const logoUri = `data:${logoType};base64,${logoB64}`;

/** صفحة أيقونة واحدة بحجم دقيق: نمط "any" (سكويركل كامل) أو "maskable" (منطقة أمان) أو "apple" (ملء كامل) */
function iconHtml(size, variant) {
  const ringPad = variant === 'maskable' ? Math.round(size * 0.1) : Math.round(size * 0.035);
  const radius = variant === 'apple' ? 0 : Math.round(size * 0.225);
  const imgRadius = Math.max(0, radius - Math.round(size * 0.028));
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { width: ${size}px; height: ${size}px; background: ${variant === 'any' ? 'transparent' : BG}; overflow: hidden; }
    .ring { width: 100%; height: 100%; padding: ${ringPad}px; background: ${RING}; border-radius: ${radius}px; }
    .inner { width: 100%; height: 100%; border-radius: ${imgRadius}px; overflow: hidden; background: ${BG}; }
    img { width: 100%; height: 100%; object-fit: cover; display: block; }
  </style></head><body>
    <div class="ring"><div class="inner"><img src="${logoUri}" alt=""></div></div>
  </body></html>`;
}

const TARGETS = [
  { file: 'icon-192.png', size: 192, variant: 'any' },
  { file: 'icon-512.png', size: 512, variant: 'any' },
  { file: 'icon-maskable-512.png', size: 512, variant: 'maskable' },
  { file: 'apple-touch-icon-180.png', size: 180, variant: 'apple' },
];

fs.mkdirSync(OUT_DIR, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: chromiumPath,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1'],
});
try {
  for (const t of TARGETS) {
    const page = await browser.newPage();
    await page.setViewport({ width: t.size, height: t.size });
    await page.setContent(iconHtml(t.size, t.variant), { waitUntil: 'networkidle0' });
    const out = path.join(OUT_DIR, t.file);
    await page.screenshot({ path: out, omitBackground: t.variant === 'any' });
    await page.close();
    // صلاحية قراءة عامة إلزامية: صورة الإنتاج تعمل كمستخدم nextjs
    // (uid 1001) — ملف 640 يملكه root يُخدَم 400 (درس نشر PWA-1).
    fs.chmodSync(out, 0o644);
    const bytes = fs.statSync(out).size;
    console.log(`✓ ${t.file} (${t.size}×${t.size}, ${t.variant}) — ${bytes} bytes`);
    if (bytes === 0) throw new Error(`أيقونة فارغة: ${t.file}`);
  }
} finally {
  await browser.close();
}
console.log('اكتمل توليد أيقونات PWA في', OUT_DIR);
