/**
 * اختبارات WP12 (التجاوب — G31 + بند السجل ب-8): فحوص مصدرية تثبّت
 * عقود التجاوب التي أصلحتها/أثبتتها الحزمة، فلا يتراجع أيٌّ منها بصمت:
 *  1) خط الإدخال 16px عبر كامل سطح الجوال: قاعدة globals تحت حدود
 *     1023.5px (PHONE_QUERY) لا 767.98px — التابلت 768/820 داخلها.
 *  2) visualViewport: هيكل الجوال ينشر --vvh من visualViewport،
 *     وجذر صندوق الجوال يستهلكه ارتفاعاً لطبقته الثابتة (للكيبورد).
 *  3) ب-8: صف تبويبات المرشحات (سطح المكتب) وصفوف رقائق الجوال وصف
 *     إجراءات التحديد الجماعي تحمل خطاف تمرير عجلة الفأرة
 *     useWheelScrollX فوق حاويات overflow-x-auto، ورقاقة المرشح
 *     تبقى shrink-0 + whitespace-nowrap (لا انضغاط ولا كسر نص).
 *  4) سكربت قياس WP12 يغطي المقاسات الثمانية + الأفقي وفحص
 *     scrollWidth <= innerWidth (قبول §WP12).
 * القياسات الحية نفسها في artifacts/visual/wp12-after/metrics.json
 * (scripts/visual/capture-wp12.mjs) — هذه الفحوص تثبّت العقود فقط.
 * التشغيل من جذر المستودع: node tests/wp12/run.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel: string): string => {
  const p = path.join(ROOT, rel);
  assert.ok(fs.existsSync(p), `missing file: ${rel} (run from repo root)`);
  return fs.readFileSync(p, 'utf8');
};

const SRC = 'apps/hub-web/src';
const globals = read(`${SRC}/app/globals.css`);
const shellCtx = read(`${SRC}/components/mobile/MobileShellContext.tsx`);
const mobileInbox = read(`${SRC}/components/mobile/MobileInbox.tsx`);
const mobileList = read(`${SRC}/components/mobile/MobileConversationList.tsx`);
const convList = read(`${SRC}/components/desktop/inbox/ConversationList.tsx`);
const bulkBar = read(`${SRC}/components/desktop/inbox/BulkActionBar.tsx`);
const filterChip = read(`${SRC}/components/ui/FilterChip.tsx`);
const wheelHook = read(`${SRC}/lib/pwa/useWheelScrollX.ts`);
const capture = read('scripts/visual/capture-wp12.mjs');

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e: any) {
    console.error(`✗ ${name}: ${e.message}`);
    process.exitCode = 1;
  }
}

// ── 1) خط الإدخال 16px عبر سطح الجوال كله (حتى 1023.5px) ──
check('globals 16px input rule spans the full phone surface (1023.5px)', () => {
  const i = globals.indexOf('@media (max-width: 1023.5px)');
  assert.ok(i >= 0, 'media query at PHONE_QUERY boundary missing');
  const block = globals.slice(i, i + 500);
  assert.ok(block.includes('font-size: 16px !important'), '16px !important rule missing');
  for (const t of ['checkbox', 'radio', 'range', 'file']) {
    assert.ok(block.includes(`:not([type='${t}'])`), `exclusion for ${t} missing`);
  }
  assert.ok(!globals.includes('@media (max-width: 767.98px)'),
    'the old 767.98px boundary must not return (tablets fell outside it)');
});

// ── 2) visualViewport: النشر والاستهلاك ──
check('mobile shell tracks visualViewport into --vvh', () => {
  assert.ok(shellCtx.includes('window.visualViewport'), 'visualViewport not read');
  assert.ok(shellCtx.includes("setProperty('--vvh'"), '--vvh not published');
  assert.ok(shellCtx.includes("addEventListener('resize', sync)"), 'resize listener missing');
  assert.ok(shellCtx.includes("removeProperty('--vvh')"), 'cleanup missing');
});

check('mobile inbox root consumes var(--vvh) as its fixed-layer height', () => {
  assert.ok(mobileInbox.includes("height: 'var(--vvh, 100dvh)'"),
    'root height must track the visual viewport with a 100dvh fallback');
});

// ── 3) ب-8: تمرير عجلة الفأرة على صفوف الرقائق ──
check('wheel hook is direction-aware and only prevents default when the row moves', () => {
  assert.ok(wheelHook.includes("{ passive: false }"), 'wheel listener must be non-passive');
  assert.ok(wheelHook.includes("getComputedStyle(el).direction === 'rtl'"), 'RTL direction handling missing');
  assert.ok(wheelHook.includes('e.preventDefault()'), 'conditional preventDefault missing');
});

check('desktop filter tab row: scroll container + wheel hook + uncompressed chips', () => {
  assert.ok(convList.includes("from '../../lib/pwa/useWheelScrollX'"), 'hook import missing');
  assert.ok(convList.includes('ref={tabRowRef}'), 'tab row ref missing');
  assert.ok(convList.includes('overflow-x-auto'), 'tab row must stay horizontally scrollable');
  assert.ok(filterChip.includes('shrink-0'), 'chips must not compress');
  assert.ok(filterChip.includes('whitespace-nowrap'), 'chip labels must not wrap');
});

check('mobile chip rows and bulk action row carry the wheel hook', () => {
  assert.ok(mobileList.includes('ref={inboxRowRef}'), 'mobile inbox-chips row ref missing');
  assert.ok(mobileList.includes('ref={chipRowRef}'), 'mobile filter-chips row ref missing');
  assert.ok(bulkBar.includes('ref={actionRowRef}'), 'bulk action row ref missing');
});

// ── 4) سكربت القياس يغطي مصفوفة §WP12 ──
check('capture-wp12 covers the 8 plan sizes + landscape and the overflow acceptance', () => {
  for (const w of ['280', '360', '375', '393', '412', '768', '820', '1024']) {
    assert.ok(capture.includes(`[${w},`), `primary width ${w} missing from the matrix`);
  }
  assert.ok(capture.includes('LANDSCAPE'), 'landscape set missing');
  assert.ok(capture.includes('docScrollWidth <= r.innerWidth + 1') || capture.includes('r.docScrollWidth <= r.innerWidth'),
    'scrollWidth <= innerWidth acceptance missing');
  assert.ok(capture.includes('lastChipReachable'), 'tab-row reachability measurement missing');
});

console.log(`wp12 tests: ${passed} passed${process.exitCode ? ' (with failures above)' : ''}`);
