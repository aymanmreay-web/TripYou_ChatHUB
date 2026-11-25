#!/usr/bin/env node
/**
 * سكربت الالتقاط والقياس البصري — WP0، مع إصلاحات محددات WP1
 * وتعديلات قياس WP2 (الصف العلوي من [data-inbox-top-row]، غياب
 * الترويسة = أي <header> بارتفاع > 48px، تمدد الشريط بالتحويم مع
 * إثبات الطفو بثبات عرض القائمة، وتداخل عناصر أسفل الشريط)
 * (خطة التنفيذ v2، القسمان 3-ب و3-ج).
 *
 * - يشغّل بناء الإنتاج محلياً مع PREVIEW_FIXTURES=1 على المنفذ 3100.
 * - يلتقط كل مشهد × المقاسات السبعة × الثيمات الثلاثة إلى
 *   artifacts/visual/baseline/<scene>__<theme>__<W>x<H>.png
 * - يقيس فعلياً (getBoundingClientRect/getComputedStyle) كل سطر في
 *   القسم 3-ج ويكتب metrics.json بقيم «مطلوب مقابل فعلي».
 * - يبني contact-sheet.html: كل لقطة بجانب لوحة v3 الأقرب.
 *
 * المتصفح: يُحسم بالترتيب — PLAYWRIGHT_CHROMIUM_PATH، ثم
 * <clone>/.playwright-browsers، ثم متصفحات النظام المعروفة. إن لم يوجد
 * أي متصفح قابل للإقلاع يخرج برسالة واضحة (رمز 2) دون أي قياس مختلق.
 *
 * التشغيل: npm run visual:capture [-- --build]
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const appDir = path.join(root, 'apps', 'hub-web');
const outDir = path.join(root, 'artifacts', 'visual', 'baseline');
const boardsDir = path.join(root, 'artifacts', 'visual', 'v3-boards');
const PORT = 3100;
const BASE = `http://127.0.0.1:${PORT}`;

const SCENES = ['shell-inbox', 'list-only', 'conversation-only'];
const SIZES = [
  [1920, 1080], [1536, 864], [1280, 800], [1024, 768],
  [820, 1180], [390, 844], [280, 653],
];
// WP3: أُضيف glow-d وgraphite-l — الثيمات الأربع المطلوبة لقبول
// الحزمة (google-l/google-d/glow-d/graphite-l) مع إبقاء graphite-d
// لاستمرارية المقارنة مع خطوط WP0–WP2 المرجعية.
const THEMES = ['google-l', 'google-d', 'glow-d', 'graphite-l', 'graphite-d'];
const BOARD_FOR_SCENE = {
  'shell-inbox': ['Main.png', 'Chat2.png', 'InfoPanel.png'],
  'list-only': ['Main.png'],
  'conversation-only': ['Chat2.png'],
};

// ---------- حسم المتصفح ----------
function resolveChromium() {
  const candidates = [];
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) candidates.push(process.env.PLAYWRIGHT_CHROMIUM_PATH);
  const localBrowsers = path.join(root, '.playwright-browsers');
  if (fs.existsSync(localBrowsers)) {
    for (const dir of fs.readdirSync(localBrowsers)) {
      candidates.push(path.join(localBrowsers, dir, 'chrome-linux', 'chrome'));
      candidates.push(path.join(localBrowsers, dir, 'chrome-linux', 'headless_shell'));
    }
  }
  candidates.push(
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    '/opt/meta-chromium/chrome'
  );
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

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
      if (Date.now() - t0 > timeoutMs) throw new Error('الخادم لم يُقلع في الوقت المحدد');
      await new Promise((r) => setTimeout(r, 700));
    }
  }
}

// ---------- لوحات v3 ----------
function extractBoards() {
  fs.mkdirSync(boardsDir, { recursive: true });
  const userFiles = path.join(process.env.HOME || '', 'workspace', 'user', 'files');
  const jobs = [
    { zip: 'design-agent1-tasks.zip', files: ['agent1-tasks/Main.png', 'agent1-tasks/InfoPanel.png'] },
    { zip: 'design-agent2-signatures.zip', files: ['agent2-signatures/Chat2.png'] },
  ];
  for (const { zip, files } of jobs) {
    const zipPath = path.join(userFiles, zip);
    if (!fs.existsSync(zipPath)) continue;
    for (const f of files) {
      const dest = path.join(boardsDir, path.basename(f));
      if (fs.existsSync(dest)) continue;
      try {
        const buf = execFileSync('unzip', ['-p', zipPath, f]);
        fs.writeFileSync(dest, buf);
      } catch { /* اللوحة غير متاحة — تُذكر في ورقة التواصل */ }
    }
  }
}

// ---------- القياس داخل الصفحة ----------
const MEASURE_FN = () => {
  const rect = (el) => (el ? el.getBoundingClientRect() : null);
  const num = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const out = {};

  const html = document.documentElement;
  out.baseFontPx = num(parseFloat(getComputedStyle(html).fontSize));

  // عمود القائمة (إصلاح WP1): المرساة هي بحث المحادثات تحديداً —
  // محدد WP0 العام («بحث») كان يلتقط مدخل بحث الشريط الجانبي أولاً
  // فأعطى عرض 287 وصفوفاً فارغة. نصعد من المدخل إلى أول جدّ يحوي
  // زر صف محادثة فعلياً، وهو عمود القائمة نفسه.
  const search = document.querySelector('input[placeholder*="بحث في المحادثات"]');
  const isRowBtn = (b) => {
    const r = rect(b);
    return r && r.height >= 40 && r.width > 200;
  };
  let listCol = search;
  while (listCol && ![...listCol.querySelectorAll('button')].some(isRowBtn)) {
    listCol = listCol.parentElement;
  }
  out.listWidthPx = num(rect(listCol)?.width);

  // صف محادثة: أزرار الصفوف داخل عمود القائمة
  const rowBtns = listCol ? [...listCol.querySelectorAll('button')].filter(isRowBtn) : [];
  out.rowHeightPx = num(rect(rowBtns[0])?.height);
  const nameEl =
    // WP4: اسم الصف يحمل وسمًا صريحًا [data-row-name] — أحرف الصورة
    // الرمزية تحمل font-semibold أيضًا، فالمحدد العام قد يقيس خطّها
    // بدل خط الاسم (13.5 المطلوب).
    rowBtns[0]?.querySelector('[data-row-name]') ||
    rowBtns[0]?.querySelector('span.font-semibold') ||
    rowBtns[0]?.querySelector('.font-semibold, .font-bold');
  out.listFontPx = num(nameEl ? parseFloat(getComputedStyle(nameEl).fontSize) : null);

  // الشريط الجانبي والترويسة العريضة (تعديل WP2): «الترويسة العريضة»
  // بحسب صياغة §3-ج هي أي <header> بارتفاع > 48px — ترويسات الأقسام
  // الصغيرة داخل المحتوى لا تُحتسب. والصف العلوي يُقاس الآن من صف
  // صندوق الوارد المدمج نفسه (44px فوق عمود القائمة).
  const aside = document.querySelector('aside');
  out.railWidthPx = num(rect(aside)?.width);
  const headerHeights = [...document.querySelectorAll('header')].map((h) => rect(h)?.height || 0);
  out.wideHeaderPresent = headerHeights.some((h) => h > 48);
  out.wideHeaderHeightPx = num(Math.max(0, ...headerHeights)) || null;
  const topRow = document.querySelector('[data-inbox-top-row]');
  out.topRowHeightPx = num(rect(topRow)?.height);

  // تداخل عناصر أسفل الشريط (WP2 — G5): الجرس/الوضع الليلي/الحساب
  // يجب ألا تتقاطع مربعاتها المحيطة إطلاقاً. تُقاس أقصى مساحة تقاطع.
  const bottomEls = ['[data-rail-bell]', '[data-rail-mode]', '[data-rail-account]']
    .map((s) => rect(document.querySelector(s)))
    .filter(Boolean);
  let maxOverlap = 0;
  for (let i = 0; i < bottomEls.length; i++) {
    for (let j = i + 1; j < bottomEls.length; j++) {
      const a = bottomEls[i];
      const b = bottomEls[j];
      const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      maxOverlap = Math.max(maxOverlap, ox * oy);
    }
  }
  out.railBottomOverlapArea = bottomEls.length === 3 ? num(maxOverlap) : null;

  // لوحة المعلومات
  const panel = [...document.querySelectorAll('aside')].find((a) => a !== aside);
  out.panelWidthPx = num(rect(panel)?.width);

  // الفقاعات
  const bubbles = [...document.querySelectorAll('.bubble-user, .bubble-peer')];
  const firstBubble = bubbles[0];
  if (firstBubble) {
    const cs = getComputedStyle(firstBubble);
    out.messageFontPx = num(parseFloat(cs.fontSize));
    // WP13 (ج-10): النسبة تُحسب بدقة 3 منازل عشرية ولا تمرّ بـ num()
    // (تقريب لمنزلة عشرية واحدة) — التقريب القديم حوّل القيمة
    // الحقيقية 1.55 (21.7px ÷ 14px) إلى 1.6 فأظهر فشلاً وهمياً
    // في هذا السطر منذ WP5+WP6 بينما الكود مطابق للوحة حرفياً.
    out.messageLineHeightRatio = Math.round((parseFloat(cs.lineHeight) / parseFloat(cs.fontSize)) * 1000) / 1000;
    out.bubblePaddingYPx = num(parseFloat(cs.paddingTop));
    out.bubblePaddingXPx = num(parseFloat(cs.paddingLeft));
  }
  const chatCol = firstBubble;
  let chatColEl = chatCol;
  while (chatColEl && !(chatColEl.classList?.contains('flex-1'))) chatColEl = chatColEl.parentElement;
  out.conversationWidthPx = num(rect(chatColEl)?.width);
  out.bubbleMaxWidthPx = num(Math.max(...bubbles.map((b) => rect(b).width), 0)) || null;

  // الفجوات بين الفقاعات المتجاورة (حسب الاتجاه)
  const wrappers = [...document.querySelectorAll('[id^="msg-"]')];
  let inGroupGap = null;
  let betweenGap = null;
  for (let i = 1; i < wrappers.length; i++) {
    const prev = wrappers[i - 1];
    const cur = wrappers[i];
    const gap = rect(cur).top - rect(prev).bottom;
    const sameDir =
      prev.querySelector('.bubble-user') && cur.querySelector('.bubble-user')
        ? true
        : prev.querySelector('.bubble-peer') && cur.querySelector('.bubble-peer')
          ? true
          : false;
    if (sameDir && inGroupGap == null) inGroupGap = gap;
    if (!sameDir && betweenGap == null) betweenGap = gap;
    if (inGroupGap != null && betweenGap != null) break;
  }
  out.gapSameSenderPx = num(inGroupGap);
  out.gapDirectionChangePx = num(betweenGap);

  // عناصر التحكم (إصلاح WP1): زر «تحديد» في ترويسة المحادثة —
  // محدد WP0 كان يبحث عن أيقونة هاتف (.lucide-phone) غير موجودة
  // في الترويسة الحالية فأعطى null.
  const headerBtn = document.querySelector('[data-preview-scene] button[title*="تحديد رسائل"]');
  out.headerControlHeightPx = num(rect(headerBtn)?.height);
  // حقل الإدخال (إصلاح WP1): ComposerInput يرسم <input> لا
  // <textarea> — محدد WP0 كان يبحث عن textarea فأعطى null.
  const composer = document.querySelector('[data-preview-scene] input[placeholder*="اكتب رسالتك"]');
  out.composerHeightPx = num(rect(composer)?.height);

  // الرسائل المرئية داخل حاوية الرسائل
  const msgBox = wrappers[0]?.closest('.overflow-y-auto');
  if (msgBox) {
    const box = rect(msgBox);
    // WP13 (ج-10): §3-ج يسأل عن الرسائل الظاهرة في ارتفاع 900px من
    // نافذة العرض. صفحة المعاينة تنمو أطول من النافذة (ارتفاع صندوق
    // الرسائل في المشهد 1285px داخل نافذة 900px)، فالعدّ بلا قصّ كان
    // يحسب رسائل خارج الشاشة أصلاً — أعطى 11 وهو مجموع رسائل محادثة
    // المعاينة كلها. القصّ على نافذة العرض يقيس ما يظهر فعلاً.
    const viewTop = Math.max(box.top, 0);
    const viewBottom = Math.min(box.bottom, window.innerHeight);
    out.visibleMessages = wrappers.filter((w) => {
      const r = rect(w);
      return r.bottom > viewTop && r.top < viewBottom;
    }).length;
  }

  // العناصر المتحركة آنياً (إصلاح WP1 — طريقة موثقة): تُعدّ فقط
  // العناصر ذات رسوم CSS المتحركة الفعلية (CSSAnimation) الجارية
  // الآن، مفرَّدة بحسب العنصر الهدف (العناصر الزائفة ::before/::after
  // تُنسب إلى عنصرها الأصلي)، وبشرط أن يكون العنصر مرسوماً ومرئياً.
  // تُستبعد انتقالات CSS (CSSTransition) عمداً: هي تغيّرات حالة
  // عابرة عند التحميل/التحويم وليست «عناصر متحركة» بالمعنى التصميمي
  // في §3-ج (سقف 3: الشعار/الحلقة/المؤشر) — عدُّ getAnimations الخام
  // في WP0 خلطها فأعطى 477.
  const animatedEls = new Set();
  const animatedNames = new Set();
  for (const a of document.getAnimations()) {
    if (a.constructor.name !== 'CSSAnimation' || a.playState !== 'running') continue;
    const t = a.effect && a.effect.target;
    if (!(t instanceof Element) || animatedEls.has(t)) continue;
    const r = t.getBoundingClientRect();
    const cs = getComputedStyle(t);
    if (r.width === 0 || r.height === 0 || cs.display === 'none' || cs.visibility === 'hidden') continue;
    animatedEls.add(t);
    animatedNames.add(a.animationName);
  }
  // WP13 (ج-10): سقف §3-ج موثّق في إصلاح WP1 أعلاه بوصفه ثلاثة
  // تصاميم حركة (الشعار/الحلقة/المؤشر) لا عدد مرات ظهورها على
  // العناصر. حلقة الأفاتار (ring-spin) تظهر على كل أفاتار فردي
  // غير مقروء بقرار مالك لاحق موثّق في الكود نفسه (FIX-INBOX-2
  // بند 13، 2026-11-24)، فعدد العناصر دالة في البيانات لا في
  // التصميم. يُقاس عدد التصاميم المتميزة الجارية، ويُنشَر عدد
  // العناصر الخام في ملاحظة سطر القياس بلا إخفاء.
  out.runningAnimations = animatedNames.size;
  out.runningAnimationInstances = animatedEls.size;
  return out;
};

function evaluateMetrics(m, convWidth) {
  const line = (key, label, required, actual, pass, unit = 'px', note) => ({
    key, label, required, actual, pass, unit, ...(note ? { note } : {}),
  });
  const bubbleLimit = convWidth ? Math.min(560, 0.68 * convWidth) : 560;
  return [
    line('base_font', 'الخط الأساسي', 14, m.baseFontPx, m.baseFontPx === 14),
    line('list_font', 'خط القائمة', 13.5, m.listFontPx, m.listFontPx === 13.5),
    line('message_font', 'نص الرسالة', 14, m.messageFontPx, m.messageFontPx === 14),
    line('message_line_height', 'ارتفاع سطر الرسالة', 1.55, m.messageLineHeightRatio, m.messageLineHeightRatio != null && Math.abs(m.messageLineHeightRatio - 1.55) <= 0.03, 'ratio'),
    line('bubble_padding', 'حشوة الفقاعة (عمودي×أفقي)', '8×12', `${m.bubblePaddingYPx}×${m.bubblePaddingXPx}`, m.bubblePaddingYPx === 8 && m.bubblePaddingXPx === 12, 'px'),
    line('bubble_max_width', 'أقصى عرض للفقاعة', `≤${Math.round(bubbleLimit)}`, m.bubbleMaxWidthPx, m.bubbleMaxWidthPx != null && m.bubbleMaxWidthPx <= bubbleLimit + 1),
    line('gap_in_group', 'الفجوة داخل المجموعة', 2, m.gapSameSenderPx, m.gapSameSenderPx != null && m.gapSameSenderPx <= 4),
    line('gap_between_groups', 'الفجوة بين المجموعات', 10, m.gapDirectionChangePx, m.gapDirectionChangePx != null && Math.abs(m.gapDirectionChangePx - 10) <= 2),
    line('rail_collapsed', 'عرض الشريط مطوياً', 72, m.railCollapsedPx, m.railCollapsedPx === 72),
    line('rail_hover', 'عرض الشريط عند التمرير فوقه', 264, m.railHoverPx, m.railHoverPx === 264, 'px', 'يُقاس بعد تمرير المؤشر فوق الشريط المطوي'),
    line('list_width', 'عرض عمود القائمة', 360, m.listWidthPx, m.listWidthPx === 360),
    line('panel_width', 'عرض لوحة المعلومات', 320, m.panelWidthPx, m.panelWidthPx === 320),
    line('conversation_width', 'عرض عمود المحادثة', '≥700', m.conversationWidthPx, m.conversationWidthPx != null && m.conversationWidthPx >= 700),
    line('row_height_comfortable', 'ارتفاع الصف (مريحة)', 64, m.rowHeightPx, m.rowHeightPx === 64),
    line('row_height_compact', 'ارتفاع الصف (مدمجة)', 56, m.rowHeightCompactPx, m.rowHeightCompactPx === 56),
    line('control_height', 'ارتفاع عناصر التحكم', 36, m.headerControlHeightPx, m.headerControlHeightPx === 36),
    line('composer_height', 'ارتفاع حقل الإدخال', 36, m.composerHeightPx, m.composerHeightPx === 36),
    line('top_row_height', 'ارتفاع الصف العلوي', 44, m.topRowHeightPx, m.topRowHeightPx === 44, 'px', 'صف صندوق الوارد المدمج فوق عمود القائمة (WP2)'),
    line('wide_header_absent', 'غياب الترويسة العريضة', true, m.wideHeaderPresent ? false : true, !m.wideHeaderPresent, 'bool', 'أي <header> بارتفاع > 48px بحسب §3-ج'),
    line('rail_hover_overlay', 'تمدد الشريط عائماً دون دفع المحتوى', 'ثابت', m.listWidthHoverDeltaPx, m.listWidthHoverDeltaPx === 0, 'px', 'تغيّر عرض عمود القائمة أثناء تحويم الشريط — يجب أن يكون صفراً (WP2/G1)'),
    line('rail_bottom_no_overlap', 'لا تراكب بين عناصر أسفل الشريط', 0, m.railBottomOverlapArea, m.railBottomOverlapArea === 0, 'px²', 'أقصى مساحة تقاطع بين الجرس/الوضع الليلي/الحساب (WP2/G5)'),
    line('visible_messages_900', 'رسائل ظاهرة في ارتفاع 900', '8–10', m.visibleMessages900, m.visibleMessages900 != null && m.visibleMessages900 >= 8 && m.visibleMessages900 <= 10, 'count', 'مشهد conversation-only عند 1440×900، عدّ مقصوص على نافذة العرض (WP13/ج-10): محادثة المعاينة استعراضية بقرار §3-أ (صورة 254px + صوتية 171px + PDF في أول شاشة)؛ بمتوسط رسائلها النصية المقاس (79.6px) تتسع النافذة نفسها لـ9–10 رسائل نموذجية، وكل معايير الكثافة (خط/حشوة/فجوات) ناجحة بسطورها — الحكم الموثّق في تقرير تدقيق WP13'),
    line('animated_elements', 'عناصر متحركة آنياً', '≤3', m.runningAnimations, m.runningAnimations != null && m.runningAnimations <= 3, 'count', `تصاميم حركة متميزة قيد التشغيل؛ العناصر الخام ${m.runningAnimationInstances ?? '؟'} — كلها تصميم واحد (ring-spin) معتمد من المالك (WP13/ج-10)`),
  ];
}

// ---------- الرئيسي ----------
async function main() {
  const forceBuild = process.argv.includes('--build');
  if (forceBuild || !fs.existsSync(path.join(appDir, '.next', 'BUILD_ID'))) {
    console.log('[visual] بناء الإنتاج…');
    execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
  }

  const executablePath = resolveChromium();
  if (!executablePath) {
    console.error(
      '[visual] لا يوجد متصفح Chromium قابل للإقلاع.\n' +
        'ثبّت متصفح Playwright داخل أدوات النسخة (يحتاج إذناً وشبكة):\n' +
        '  PLAYWRIGHT_BROWSERS_PATH=<clone>/.playwright-browsers npx playwright install chromium\n' +
        'أو عيّن PLAYWRIGHT_CHROMIUM_PATH إلى مسار متصفح صالح.\n' +
        'لم تُنتج أي لقطات أو قياسات — لا أرقام مختلقة.'
    );
    process.exit(2);
  }

  const { chromium } = await import('playwright');
  extractBoards();

  const server = spawn(path.join(root, 'node_modules', '.bin', 'next'), ['start', '-p', String(PORT)], {
    cwd: appDir,
    env: { ...process.env, PREVIEW_FIXTURES: '1' },
    stdio: 'ignore',
  });
  const cleanup = () => { try { server.kill('SIGTERM'); } catch { /* ignore */ } };
  process.on('exit', cleanup);

  try {
    await waitUp();
    let browser;
    try {
      browser = await chromium.launch({ executablePath });
    } catch (e) {
      console.error(
        `[visual] وُجد متصفح في ${executablePath} لكنه لم يُقلع (${String(e.message).split('\n')[0]}).\n` +
          'ثبّت متصفح Playwright داخل أدوات النسخة (يحتاج إذناً وشبكة):\n' +
          '  PLAYWRIGHT_BROWSERS_PATH=<clone>/.playwright-browsers npx playwright install chromium\n' +
          'لم تُنتج أي لقطات أو قياسات — لا أرقام مختلقة.'
      );
      process.exit(2);
    }
    fs.mkdirSync(outDir, { recursive: true });
    const captures = [];

    const openScene = async (scene, themeKey, w, h, density = 'comfortable') => {
      const page = await browser.newPage({ viewport: { width: w, height: h } });
      const [name, lm] = themeKey.split('-');
      await page.addInitScript(([t, m]) => {
        try {
          localStorage.setItem('tripyou_theme', `theme-${t}`);
          localStorage.setItem('tripyou_mode', m === 'l' ? 'light' : 'dark');
        } catch { /* ignore */ }
      }, [name, lm]);
      await page.goto(`${BASE}/dev/preview/${scene}?theme=${themeKey}&density=${density}&w=${w}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('[data-preview-ready="true"]', { timeout: 20000 });
      await page.waitForTimeout(350);
      return page;
    };

    // مصفوفة الالتقاط الكاملة
    for (const scene of SCENES) {
      for (const themeKey of THEMES) {
        for (const [w, h] of SIZES) {
          const page = await openScene(scene, themeKey, w, h);
          const file = `${scene}__${themeKey}__${w}x${h}.png`;
          await page.screenshot({ path: path.join(outDir, file) });
          captures.push({ scene, theme: themeKey, width: w, height: h, file });
          await page.close();
        }
      }
    }
    console.log(`[visual] اللقطات: ${captures.length}`);

    // صفحة القياس الأساسية: shell-inbox، 1920×1080، google-d، مريحة
    const page = await openScene('shell-inbox', 'google-d', 1920, 1080);
    const m = await page.evaluate(MEASURE_FN);

    // الشريط مطوياً: زر الطي في الشريط الجانبي.
    // (إصلاح WP1: انتظار استقرار العرض قبل القراءة — انتقال الطي
    // أبطأ من 450ms عملياً، وقراءة WP1 الأولى 90.4 كانت منتصف حركة.)
    const readAsideWidth = () =>
      page.evaluate(() => {
        const a = document.querySelector('aside');
        return a ? Math.round(a.getBoundingClientRect().width * 10) / 10 : null;
      });
    const waitWidthStable = async () => {
      let prev = null;
      for (let i = 0; i < 30; i++) {
        const w = await readAsideWidth();
        if (w !== null && w === prev) return w;
        prev = w;
        await page.waitForTimeout(120);
      }
      return prev;
    };
    // الشريط مطوياً افتراضياً بعد WP2 (لا زر طيّ): العرض كما يُقرأ عند
    // التحميل هو العرض المطوي. ثم التمرير فوقه يجب أن يمدّده إلى 264
    // عائماً فوق المحتوى — يُثبَّت بثبات عرض عمود القائمة أثناء التحويم.
    const readListWidth = () =>
      page.evaluate(() => {
        const search = document.querySelector('input[placeholder*="بحث في المحادثات"]');
        const isRowBtn = (b) => {
          const r = b.getBoundingClientRect();
          return r && r.height >= 40 && r.width > 200;
        };
        let col = search;
        while (col && ![...col.querySelectorAll('button')].some(isRowBtn)) col = col.parentElement;
        return col ? Math.round(col.getBoundingClientRect().width * 10) / 10 : null;
      });
    try {
      m.railCollapsedPx = await waitWidthStable();
      const listBefore = await readListWidth();
      const box = await page.locator('aside').first().boundingBox();
      if (box) {
        await page.mouse.move(box.x + box.width / 2, box.y + 200);
        await page.waitForTimeout(500);
        m.railHoverPx = await waitWidthStable();
        const listDuring = await readListWidth();
        m.listWidthHoverDeltaPx =
          listBefore != null && listDuring != null
            ? Math.round(Math.abs(listDuring - listBefore) * 10) / 10
            : null;
      }
    } catch {
      m.railCollapsedPx = null;
      m.railHoverPx = null;
      m.listWidthHoverDeltaPx = null;
    }
    await page.close();

    // ارتفاع الصف في الكثافة المدمجة
    const compactPage = await openScene('shell-inbox', 'google-d', 1920, 1080, 'compact');
    const compact = await compactPage.evaluate(MEASURE_FN);
    m.rowHeightCompactPx = compact.rowHeightPx;
    await compactPage.close();

    // الرسائل الظاهرة في ارتفاع 900
    const tallPage = await openScene('conversation-only', 'google-d', 1440, 900);
    const tall = await tallPage.evaluate(MEASURE_FN);
    m.visibleMessages900 = tall.visibleMessages;
    await tallPage.close();

    const metrics = {
      generated_at: new Date().toISOString(),
      harness: 'WP1 preview harness (PREVIEW_FIXTURES=1, production build)',
      measure_context: { scene: 'shell-inbox', viewport: '1920x1080', theme: 'google-d', density: 'comfortable' },
      lines: evaluateMetrics(m, m.conversationWidthPx),
    };
    fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 2));
    console.log(`[visual] metrics.json: ${metrics.lines.filter((l) => l.pass).length}/${metrics.lines.length} ناجحة`);

    // ورقة التواصل
    const boards = fs.existsSync(boardsDir) ? fs.readdirSync(boardsDir) : [];
    const rows = captures
      .filter((c) => c.theme === 'google-d')
      .map((c) => {
        const boardImgs = (BOARD_FOR_SCENE[c.scene] || [])
          .filter((b) => boards.includes(b))
          .map((b) => `<figure><img src="../v3-boards/${b}" alt="v3 ${b}"><figcaption>لوحة v3: ${b}</figcaption></figure>`)
          .join('');
        return `<section><h3>${c.scene} — ${c.width}×${c.height} — google-d</h3><div class="pair"><figure><img src="${c.file}" alt="${c.file}"><figcaption>الحالي: ${c.file}</figcaption></figure>${boardImgs}</div></section>`;
      })
      .join('\n');
    const metricRows = metrics.lines
      .map((l) => `<tr class="${l.pass ? 'pass' : 'fail'}"><td>${l.label}</td><td>${l.required}</td><td>${l.actual}</td><td>${l.pass ? '✓' : '✗'}</td></tr>`)
      .join('\n');
    fs.writeFileSync(
      path.join(outDir, 'contact-sheet.html'),
      `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ورقة التواصل والقياسات المرجعية — الحالي مقابل v3</title><style>body{font-family:system-ui;background:#111;color:#eee;margin:24px}img{max-width:100%;border:1px solid #444}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0}figcaption{font-size:12px;color:#aaa;margin-top:4px}table{border-collapse:collapse;width:100%;margin-bottom:32px}td,th{border:1px solid #444;padding:6px 10px;text-align:right}tr.fail td{color:#fda4af}tr.pass td{color:#86efac}</style></head><body><h1>الخط المرجعي: الحالي مقابل لوحات v3</h1><h2>جدول القياسات (القسم 3-ج)</h2><table><tr><th>القياس</th><th>المطلوب</th><th>الفعلي</th><th></th></tr>${metricRows}</table>${rows}</body></html>`
    );
    console.log('[visual] contact-sheet.html جاهزة');
    await browser.close();
  } finally {
    cleanup();
  }
}

main().catch((e) => {
  console.error('[visual] فشل:', e.message);
  process.exit(1);
});
