import { chromium } from 'playwright';
import fs from 'node:fs';
const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? { executablePath: exe } : {});
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
await page.goto('file:///home/hatch/workspace/goals/execution-plan-v2-wp0-wp13/files/WP3/WP3-gate-sheet.html');
await page.waitForTimeout(1200);
const res = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('img')];
  return { total: imgs.length, loaded: imgs.filter((i) => i.naturalWidth > 0).length };
});
console.log('gate-sheet imgs:', JSON.stringify(res));
await page.screenshot({ path: '/tmp/gate-sheet-top.png' });
await browser.close();
