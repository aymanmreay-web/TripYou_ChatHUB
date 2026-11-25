#!/usr/bin/env node
/**
 * سكربت قياس التجاوب — WP12 (خطة التنفيذ v2، §WP12/G31 + بند السجل ب-8).
 *
 * يقيس السطح الذي يعرضه الإنتاج فعلياً عند كل عرض:
 * - العروض < 1024px: سطح الجوال الإنتاجي (مشهد mobile-inbox: قائمة ←
 *   محادثة مجموعة ← محادثة فردية بالنقر كما في الإنتاج).
 * - العروض ≥ 1024px: تركيبة سطح المكتب (shell-inbox / list-only /
 *   conversation-only).
 * المقاسات الأساسية الثمانية: 280/360/375/393/412/768/820/1024
 * + الأفقي: 740×360 و667×375 و852×393 و915×412 و1180×820.
 *
 * لكل مشهد × مقاس: لقطة + قياسات حقيقية داخل الصفحة:
 * - فيض أفقي للصفحة: documentElement.scrollWidth <= innerWidth (قبول §WP12).
 * - عناصر ظاهرة تتجاوز الحافة بلا جدّ يقصّ/يمرّر (مسيّات تشخيصية).
 * - صف تبويبات المرشحات: وجود حاوية تمرير أفقي + بلوغ آخر رقاقة بالنقر
 *   البرمجي على التمرير (بند ب-8: التبويبات الأخيرة لا تُقطع).
 * - خط مدخل المؤلّف في عروض الهاتف: >= 16px (§WP12).
 * - ارتفاع الصفحة لا يتجاوز ارتفاع النافذة (100dvh: لا تمرير صفحة عمودي).
 *
 * التشغيل: node scripts/visual/capture-wp12.mjs --phase=before|after
 * المخرجات: artifacts/visual/wp12-<phase>/ (لقطات) + metrics.json + results.json
 * الخادم: بناء إنتاج قائم في apps/hub-web/.next مع PREVIEW_FIXTURES=1.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const appDir = path.join(root, 'apps', 'hub-web');
const PORT = 3101;
const BASE = `http://127.0.0.1:${PORT}`;

const phase = (process.argv.find((a) => a.startsWith('--phase=')) || '--phase=after').split('=')[1];
const outDir = path.join(root, 'artifacts', 'visual', `wp12-${phase}`);
fs.mkdirSync(outDir, { recursive: true });

const PRIMARY = [
  [280, 653], [360, 740], [375, 667], [393, 852],
  [412, 915], [768, 1024], [820, 1180], [1024, 768],
];
const LANDSCAPE = [
  [740, 360], [667, 375], [852, 393], [915, 412], [1180, 820],
];
const THEME = 'google-d';

// ---------- خادم ----------
function httpGet(p) {
  return new Promise((resolve, reject) => {
    const req = http.get(`${BASE}${p}`, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
    req.on('error', reject);
  });
}
async function waitUp(timeoutMs = 90000) {
  const t0 = Date.now();
  for (;;) {
    try { await httpGet('/login'); return; } catch {
      if (Date.now() - t0 > timeoutMs) throw new Error('server did not come up');
      await new Promise((r) => setTimeout(r, 700));
    }
  }
}

// ---------- القياس داخل الصفحة ----------
const MEASURE_FN = () => {
  const iw = window.innerWidth;
  const ih = window.innerHeight;
  const de = document.documentElement;
  const num = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const out = {
    innerWidth: iw,
    innerHeight: ih,
    docScrollWidth: de.scrollWidth,
    docScrollHeight: de.scrollHeight,
    bodyScrollWidth: document.body ? document.body.scrollWidth : null,
  };

  // عناصر ظاهرة تتجاوز حافة النافذة أفقياً بلا جدّ يقصّها أو يمرّرها
  const hasClipAncestor = (el) => {
    let p = el.parentElement;
    while (p && p !== de) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true;
      p = p.parentElement;
    }
    return false;
  };
  const offenders = [];
  for (const el of document.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.position === 'fixed') continue;
    if (r.right <= iw + 1 && r.left >= -1) continue;
    if (hasClipAncestor(el)) continue;
    offenders.push({
      tag: el.tagName.toLowerCase(),
      cls: (el.className && typeof el.className === 'string' ? el.className : '').slice(0, 90),
      text: (el.textContent || '').trim().slice(0, 40),
      left: num(r.left),
      right: num(r.right),
      width: num(r.width),
    });
    if (offenders.length >= 12) break;
  }
  out.offenders = offenders;

  // صف تبويبات المرشحات: رقاقة «الكل» وحاويتها
  const chipAll = [...document.querySelectorAll('button')].find(
    (b) => (b.textContent || '').trim().startsWith('الكل')
  );
  if (chipAll) {
    let cont = chipAll.parentElement;
    while (cont && !['auto', 'scroll'].includes(getComputedStyle(cont).overflowX)) {
      cont = cont.parentElement;
    }
    const t = { found: true, hasScrollContainer: !!cont };
    if (cont) {
      const cr = cont.getBoundingClientRect();
      t.containerOverflowX = getComputedStyle(cont).overflowX;
      t.scrollWidth = cont.scrollWidth;
      t.clientWidth = cont.clientWidth;
      t.scrollable = cont.scrollWidth > cont.clientWidth + 1;
      const chips = [...cont.querySelectorAll('button')];
      const lastChip = chips[chips.length - 1];
      t.chipCount = chips.length;
      t.lastChipText = (lastChip.textContent || '').trim().slice(0, 30);
      const firstVisible = () => {
        const r = chipAll.getBoundingClientRect();
        return r.left >= cr.left - 2 && r.right <= cr.right + 2;
      };
      t.firstChipVisibleAtStart = firstVisible();
      // بلوغ آخر رقاقة: مرّر الحاوية إلى النهاية (RTL: قيم سالبة أو موجبة حسب المحرك)
      let reachable = false;
      for (const target of [-cont.scrollWidth, cont.scrollWidth, 0]) {
        cont.scrollLeft = target;
        const r = lastChip.getBoundingClientRect();
        if (r.left >= cr.left - 2 && r.right <= cr.right + 2 && r.width > 0) { reachable = true; break; }
      }
      t.lastChipReachable = reachable;
      cont.scrollLeft = 0;
    }
    out.tabRow = t;
  } else {
    out.tabRow = { found: false };
  }

  // خط مدخل المؤلّف (أي textarea/حقل بعنصر نائب للرسالة)
  const composer = document.querySelector('textarea[placeholder*="رسالة"], textarea[placeholder*="اكتب"], input[placeholder*="اكتب رسالتك"]');
  out.composerFontPx = composer ? num(parseFloat(getComputedStyle(composer).fontSize)) : null;

  // شريط تبويبات الجوال السفلي
  const nav = [...document.querySelectorAll('nav, [role="navigation"]')].find((n) => {
    const r = n.getBoundingClientRect();
    return r.bottom >= ih - 2 && r.height > 0 && r.height < 120;
  });
  out.bottomBar = nav ? { height: num(nav.getBoundingClientRect().height) } : null;

  // WP12: متغير visualViewport — يجب أن يكون مضبوطاً ومساوياً لارتفاع
  // نافذة العرض المرئية الفعلي (يثبت أن متتبّع الهيكل يعمل حياً)
  const vvhRaw = getComputedStyle(de).getPropertyValue('--vvh').trim();
  out.vvh = {
    set: !!vvhRaw,
    varPx: vvhRaw ? parseFloat(vvhRaw) : null,
    vvHeight: window.visualViewport ? Math.round(window.visualViewport.height) : null,
  };

  return out;
};

async function measureAndShoot(page, name) {
  await page.waitForTimeout(500);
  const m = await page.evaluate(MEASURE_FN);
  const file = `${name}.png`;
  await page.screenshot({ path: path.join(outDir, file) });
  return { name, file, ...m };
}

async function openScene(context, scene, w, h) {
  const page = await context.newPage();
  await page.goto(`${BASE}/dev/preview/${scene}?theme=${THEME}&density=comfortable&w=${w}`, {
    waitUntil: 'networkidle',
  });
  await page.waitForTimeout(800);
  return page;
}

async function run() {
  const server = spawn(path.join(root, 'node_modules', '.bin', 'next'), ['start', '-p', String(PORT)], {
    cwd: appDir,
    env: { ...process.env, PREVIEW_FIXTURES: '1' },
    stdio: 'pipe',
  });
  const results = [];
  try {
    await waitUp();
    const browser = await chromium.launch();
    try {
      const allSizes = [
        ...PRIMARY.map(([w, h]) => ({ w, h, orient: 'portrait' })),
        ...LANDSCAPE.map(([w, h]) => ({ w, h, orient: 'landscape' })),
      ];
      for (const { w, h, orient } of allSizes) {
        const isPhoneClass = w < 1024;
        const context = await browser.newContext({
          viewport: { width: w, height: h },
          hasTouch: isPhoneClass,
          isMobile: isPhoneClass,
          deviceScaleFactor: isPhoneClass ? 2 : 1,
        });
        const tag = `${w}x${h}${orient === 'landscape' ? '-land' : ''}`;
        if (isPhoneClass) {
          // سطح الجوال الإنتاجي: قائمة ← محادثة مجموعة ← محادثة فردية
          const page = await openScene(context, 'mobile-inbox', w, h);
          results.push(await measureAndShoot(page, `mobile-list__${tag}`));
          // افتح محادثة المجموعة
          let opened = false;
          try {
            await page.getByText('رحلة أنطاليا', { exact: false }).first().click({ timeout: 4000 });
            await page.waitForTimeout(900);
            opened = true;
          } catch { /* تُسجَّل كملاحظة تشخيصية */ }
          const chatGroup = await measureAndShoot(page, `mobile-chat-group__${tag}`);
          chatGroup.opened = opened;
          results.push(chatGroup);
          // عودة ثم المحادثة الفردية
          let openedDirect = false;
          try {
            await page.goBack({ timeout: 3000 }).catch(() => {});
            await page.keyboard.press('Escape').catch(() => {});
            // زر الرجوع داخل المحادثة (سهم) — نعيد تحميل المشهد إن لزم
            const backBtn = page.locator('button[aria-label*="رجوع"], button[aria-label*="عودة"]').first();
            if (await backBtn.count()) await backBtn.click({ timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(600);
            if (!(await page.getByText('سارة العمري', { exact: false }).first().isVisible().catch(() => false))) {
              await page.goto(`${BASE}/dev/preview/mobile-inbox?theme=${THEME}&density=comfortable&w=${w}`, { waitUntil: 'networkidle' });
              await page.waitForTimeout(800);
            }
            await page.getByText('سارة العمري', { exact: false }).first().click({ timeout: 4000 });
            await page.waitForTimeout(900);
            openedDirect = true;
          } catch { /* تشخيصي */ }
          const chatDirect = await measureAndShoot(page, `mobile-chat-direct__${tag}`);
          chatDirect.opened = openedDirect;
          results.push(chatDirect);
          await page.close();
        } else {
          for (const scene of ['shell-inbox', 'list-only', 'conversation-only']) {
            const page = await openScene(context, scene, w, h);
            results.push(await measureAndShoot(page, `${scene}__${tag}`));
            await page.close();
          }
        }
        await context.close();
        console.log(`done ${tag}`);
      }
    } finally {
      await browser.close();
    }
  } finally {
    server.kill('SIGTERM');
  }

  // خطوط القياس (قبول §WP12): لكل مشهد — لا فيض أفقي للصفحة
  const lines = [];
  for (const r of results) {
    const noOverflow = r.docScrollWidth <= r.innerWidth + 1;
    lines.push({
      key: `overflow:${r.name}`,
      label: `بلا فيض أفقي — ${r.name}`,
      required: `scrollWidth <= ${r.innerWidth}`,
      actual: r.docScrollWidth,
      pass: noOverflow,
      unit: 'px',
      note: r.offenders && r.offenders.length
        ? `عناصر متجاوزة: ${r.offenders.map((o) => `${o.tag}(${o.text || o.cls})`).join('؛ ')}`
        : undefined,
    });
    if (r.tabRow && r.tabRow.found) {
      lines.push({
        key: `tabrow:${r.name}`,
        label: `صف التبويبات قابل للتمرير وآخر رقاقة قابلة للبلوغ — ${r.name}`,
        required: 'scrollable + last chip reachable',
        actual: `scrollable=${r.tabRow.scrollable} reachable=${r.tabRow.lastChipReachable} chips=${r.tabRow.chipCount}`,
        pass: r.tabRow.hasScrollContainer && r.tabRow.lastChipReachable === true,
        unit: '',
      });
    }
    if (r.composerFontPx != null && r.innerWidth < 1024) {
      lines.push({
        key: `composer-font:${r.name}`,
        label: `خط إدخال المؤلّف ≥ 16px — ${r.name}`,
        required: 16,
        actual: r.composerFontPx,
        pass: r.composerFontPx >= 16,
        unit: 'px',
      });
    }
    if (r.name.startsWith('mobile-') && r.vvh) {
      lines.push({
        key: `vvh:${r.name}`,
        label: `متغير visualViewport مضبوط ويساوي ارتفاع العرض المرئي — ${r.name}`,
        required: 'var(--vvh) == visualViewport.height',
        actual: `var=${r.vvh.varPx} vv=${r.vvh.vvHeight}`,
        pass: r.vvh.set && r.vvh.vvHeight != null && Math.abs(r.vvh.varPx - r.vvh.vvHeight) <= 2,
        unit: 'px',
      });
    }
  }
  const metrics = {
    package: 'WP12',
    phase,
    generated_at: new Date().toISOString(),
    measure_context: { theme: THEME, density: 'comfortable', surface: 'production components via preview harness' },
    lines,
    results,
  };
  fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2));
  const failed = lines.filter((l) => !l.pass);
  console.log(`\nWP12 capture (${phase}): ${lines.length} lines, ${failed.length} failing`);
  for (const f of failed) console.log(`  ✗ ${f.label} — actual: ${JSON.stringify(f.actual)}`);
  process.exit(failed.length ? 1 : 0);
}

run().catch((e) => { console.error(e); process.exit(2); });
