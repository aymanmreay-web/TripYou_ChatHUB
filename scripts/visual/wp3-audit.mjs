#!/usr/bin/env node
/**
 * تدقيق WP3 التكميلي (تشغيل يدوي، ليس جزءاً من بوابة CI):
 * 1) لقطات مشهد ui-kit (مجموعة components/ui) في الثيمات الأربع
 *    المطلوبة × مقاسين (1920×1080 و390×844).
 * 2) تدقيق أنماط محسوبة: في مشهد shell-inbox لكل ثيم، تُقرأ ألوان
 *    عناصر تستخدم أصناف السلم n وتُقارن بقيم --n-*-rgb الفعلية على
 *    الجذر — إثبات أن السلم يعمل في كل ثيم لا في google فقط.
 * الخادم: next start على 3101 مع PREVIEW_FIXTURES=1.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const root = '/home/hatch/workspace/tripyou_chathub_wp3';
const appDir = path.join(root, 'apps', 'hub-web');
const outDir = path.join(root, 'artifacts', 'visual', 'ui-kit');
const PORT = 3101;
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const THEMES = ['google-l', 'google-d', 'glow-d', 'graphite-l'];

fs.mkdirSync(outDir, { recursive: true });

const waitUp = () =>
  new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      http.get(`${BASE}/dev/preview/ui-kit`, (res) => { res.resume(); resolve(); })
        .on('error', () => {
          if (Date.now() - t0 > 60000) reject(new Error('server timeout'));
          else setTimeout(tick, 500);
        });
    };
    tick();
  });

const server = spawn(path.join(root, 'node_modules', '.bin', 'next'), ['start', '-p', String(PORT)], {
  cwd: appDir,
  env: { ...process.env, PREVIEW_FIXTURES: '1' },
  stdio: 'ignore',
});
try {
  await waitUp();
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ executablePath: CHROME });

  const openScene = async (scene, themeKey, w, h) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    const [name, lm] = themeKey.split('-');
    await page.addInitScript(([t, m]) => {
      try {
        localStorage.setItem('tripyou_theme', `theme-${t}`);
        localStorage.setItem('tripyou_mode', m === 'l' ? 'light' : 'dark');
      } catch { /* ignore */ }
    }, [name, lm]);
    await page.goto(`${BASE}/dev/preview/${scene}?theme=${themeKey}&density=comfortable&w=${w}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-preview-ready="true"]', { timeout: 20000 });
    await page.waitForTimeout(350);
    return page;
  };

  // 1) ui-kit captures
  for (const themeKey of THEMES) {
    for (const [w, h] of [[1920, 1080], [390, 844]]) {
      const page = await openScene('ui-kit', themeKey, w, h);
      const file = `ui-kit__${themeKey}__${w}x${h}.png`;
      await page.screenshot({ path: path.join(outDir, file), fullPage: true });
      console.log('captured', file);
      await page.close();
    }
  }

  // 2) computed-style audit on shell-inbox per theme
  const audit = {};
  for (const themeKey of THEMES) {
    const page = await openScene('shell-inbox', themeKey, 1920, 1080);
    audit[themeKey] = await page.evaluate(() => {
      const rootCs = getComputedStyle(document.documentElement);
      const vars = {};
      for (const k of [100, 200, 300, 400, 500, 600, 700, 800, 900, 950]) {
        vars[k] = rootCs.getPropertyValue(`--n-${k}-rgb`).trim();
      }
      const samples = [];
      const seen = new Set();
      for (const el of document.querySelectorAll('*')) {
        const cls = typeof el.className === 'string' ? el.className : '';
        const m = cls.match(/\b(?:text|bg|border)-n-(\d{3})\b/);
        if (!m || seen.has(m[0])) continue;
        seen.add(m[0]);
        const cs = getComputedStyle(el);
        const prop = m[0].startsWith('text') ? 'color' : m[0].startsWith('bg') ? 'background-color' : 'border-color';
        samples.push({ cls: m[0], prop, computed: cs[prop] });
        if (samples.length >= 8) break;
      }
      return { vars, samples };
    });
    await page.close();
  }
  fs.writeFileSync(path.join(outDir, 'computed-style-audit.json'), JSON.stringify(audit, null, 2));
  console.log('audit written');
  await browser.close();
} finally {
  try { server.kill('SIGTERM'); } catch { /* ignore */ }
}
