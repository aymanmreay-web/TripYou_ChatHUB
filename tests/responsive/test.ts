/**
 * اختبارات تثبيت عقود التجاوب — المرحلة 12 (الخطة §11).
 * التجاوب في هذا المشروع CSS خالص (لا منطق JS لنقاط التحوّل)، فتُثبَّت
 * العقود على مستوى المصدر: كل اختبار يقرأ الملف المُسلَّم فعلياً ويثبّت
 * وجود الإصلاح وغياب النمط المكسور الذي حلّ محلّه. أي تراجع عن إصلاح
 * يُفشل الاختبار المقابل بدل أن يمر بصمت.
 * التشغيل من جذر المستودع: node tests/responsive/run.mjs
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
const inbox = read(`${SRC}/components/desktop/inbox/NativeChatInbox.tsx`);
const bubble = read(`${SRC}/components/desktop/inbox/MessageBubble.tsx`);
const audio = read(`${SRC}/components/desktop/inbox/AudioMessagePlayer.tsx`);
const composer = read(`${SRC}/components/desktop/inbox/Composer.tsx`);
const convHeader = read(`${SRC}/components/desktop/inbox/ConversationHeader.tsx`);
const infoPanel = read(`${SRC}/components/desktop/inbox/ConversationInfoPanel.tsx`);
const appShell = read(`${SRC}/components/layout/AppShell.tsx`);
const sidebar = read(`${SRC}/components/navigation/Sidebar.tsx`);
const login = read(`${SRC}/app/login/page.tsx`);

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

// ── ارتفاع صندوق المحادثات (الخطة §11، حُدّث في FIX-INBOX-2) ──
// كان: .inbox-root-h { height: calc(100dvh - 5rem) } — حساب ثابت مكدّس
// فوق حشوة main يترك شريطاً ميتاً أسفل البطاقة. صار: الجذر h-full من
// سلسلة التخطيط المرنة في AppShell (عمود مرن بملء الشاشة وmain مرن).
check('globals no longer defines the fixed-calc .inbox-root-h', () => {
  assert.ok(!globals.includes('.inbox-root-h {'), 'fixed height rule must stay deleted');
  assert.ok(!globals.includes('calc(100dvh - 5rem)'), 'the stacked calc must stay deleted');
});

check('inbox root fills the flex chain (h-full min-h-0), no fixed calc', () => {
  assert.ok(inbox.includes('flex flex-col h-full min-h-0 rounded-3xl'), 'root must take h-full from the AppShell flex chain');
  assert.ok(!inbox.includes('inbox-root-h'));
  assert.ok(!inbox.includes('h-[calc(100vh-5rem)]'));
});

check('login page uses h-dvh (not h-screen)', () => {
  assert.ok(login.includes('h-dvh'));
  assert.ok(!login.includes('h-screen'));
});

// ── خط الإدخال 16px ضد تكبير iOS (الخطة §11؛ وسّعته WP12 إلى
//    1023.5px = PHONE_QUERY حتى يشمل التابلت 768/820 ضمن سطح الجوال) ──
check('globals forces 16px input font on small screens, excluding check/radio/range/file', () => {
  const i = globals.indexOf('@media (max-width: 1023.5px)');
  assert.ok(i >= 0);
  const block = globals.slice(i, i + 400);
  assert.ok(block.includes('font-size: 16px !important'));
  for (const t of ['checkbox', 'radio', 'range', 'file']) {
    assert.ok(block.includes(`:not([type='${t}'])`), `exclusion for ${t} missing`);
  }
});

// ── إجراءات الرسالة قابلة للوصول على اللمس (الخطة §11: بلا اعتماد على التحويم) ──
check('message action toolbar carries the msg-actions hook class', () => {
  assert.ok(bubble.includes('msg-actions'));
  assert.ok(bubble.includes('group-hover/msg:flex'), 'desktop hover reveal must stay');
});

check('globals reveals msg-actions statically with 44px targets under (hover: none)', () => {
  const i = globals.indexOf('@media (hover: none)');
  assert.ok(i >= 0);
  const block = globals.slice(i, i + 500);
  assert.ok(block.includes('.msg-actions'));
  assert.ok(block.includes('position: static'));
  assert.ok(block.includes('min-width: 44px'));
  assert.ok(block.includes('min-height: 44px'));
});

// ── سقف عرض الوسائط والبطاقات داخل الفقاعة على الشاشات الضيقة ──
check('image/video media containers are capped at 68vw', () => {
  const n = (bubble.match(/w-72 max-w-\[68vw\]/g) || []).length;
  assert.equal(n, 2, `expected 2 capped media containers, got ${n}`);
});

check('poll card min-width shrinks below 361px viewports', () => {
  assert.ok(bubble.includes('min-w-[min(260px,68vw)]'));
  assert.ok(!bubble.includes('min-w-[260px]'));
});

check('audio player width shrinks on narrow viewports and never overflows its bubble', () => {
  // عرض محدّد يتقلّص مع الشاشة + سقف بعرض الفقاعة: min-width القديم كان
  // يفيض خارج فقاعات الجوال الضيقة (إصلاح حزمة أمانة التصميم PWA).
  assert.ok(audio.includes('w-[min(230px,68vw)]'));
  assert.ok(audio.includes('max-w-full'));
  assert.ok(!audio.includes('min-w-[230px]'));
});

// ── شريط فلاتر الخطوط لا يُقصّ على الشاشات الضيقة ──
check('line filter pills scroll horizontally instead of clipping', () => {
  // WP3: حبوب التصفية تعيش في ConversationList منذ استخراج المرحلة 6،
  // لا في NativeChatInbox — يُوجَّه الفحص إلى موطنها الفعلي (السلوك
  // نفسه قائم: تمرير أفقي بلا شريط + عدم التفاف/انكماش).
  // WP4: التبويبات صارت مكوّن FilterChip الموحّد (WP3) — خاصية عدم
  // الالتفاف/الانكماش انتقلت إلى المكوّن نفسه، فيُعاد توجيه الفحص
  // إليه (العقد نفسه، موطنه الجديد) مع تثبيت استخدام المكوّن.
  const list = read(`${SRC}/components/desktop/inbox/ConversationList.tsx`);
  assert.ok(list.includes('overflow-x-auto') && list.includes('scrollbar-none'));
  assert.ok(list.includes('FilterChip'), 'tabs render through the shared FilterChip component');
  const chip = read(`${SRC}/components/ui/FilterChip.tsx`);
  assert.ok(chip.includes('whitespace-nowrap shrink-0'));
});

// ── أهداف لمس 44px للعناصر الأساسية ──
check('composer primary buttons are 44px on mobile, 40px from md up', () => {
  const n = (composer.match(/h-11 w-11 md:h-10 md:w-10/g) || []).length;
  assert.ok(n >= 4, `expected >=4 composer icon buttons, got ${n}`);
  assert.ok(composer.includes('h-11 md:h-10 px-5'), 'send button must be 44px tall on mobile');
});

check('conversation header: back button and panel toggle reach 44px on mobile', () => {
  assert.ok(convHeader.includes('md:hidden p-1.5 min-h-[44px] min-w-[44px]'));
  // WP5: ارتفاع سطح المكتب لزر التحديد صار رمز التحكم الموحّد h-ctl
  // (36px — سطر control_height في لوحة القياس) والجوال يبقى h-11.
  assert.ok(convHeader.includes('h-11 md:h-ctl'), 'selection-mode toggle');
  assert.ok(convHeader.includes('min-h-[44px] md:min-h-0'), 'info panel toggle');
});

check('info panel close button has a 44px target', () => {
  assert.ok(infoPanel.includes('min-h-[44px] min-w-[44px]'));
});

// ── عقود WP2: الترويسة العريضة محذوفة ووظائفها في الشريط ──
// (أعيد تثبيت عقود «الترويسة» الثلاثة هنا على الشريط الجانبي حيث
// انتقلت الوظائف فعلياً — لا عقد يُحذف بصمت، بل يُنقل إلى موطنه.)
check('WP2: wide Header is gone and AppShell does not import it', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, `${SRC}/components/navigation/Header.tsx`)), 'Header.tsx must stay deleted');
  assert.ok(!appShell.includes('navigation/Header'), 'AppShell must not import the wide header');
  assert.ok(appShell.includes('lg:mr-rail'), 'content offset is the collapsed rail width token');
});

check('WP2: rail bottom controls (bell, mode, account) have 44px targets', () => {
  const n = (sidebar.match(/min-h-\[44px\] min-w-\[44px\]/g) || []).length;
  assert.ok(n >= 3, `expected >=3 rail bottom buttons at 44px, got ${n}`);
  assert.ok(sidebar.includes('data-rail-bell') && sidebar.includes('data-rail-mode') && sidebar.includes('data-rail-account'),
    'rail bottom elements carry the no-overlap measurement hooks');
});

check('WP2: rail uses width tokens and carries no pulsing status dots (G4)', () => {
  assert.ok(sidebar.includes('lg:w-rail') && sidebar.includes('lg:w-rail-open'));
  assert.ok(!sidebar.includes('animate-pulse'), 'no animate-pulse anywhere in the rail');
});

// ── النوافذ والدرج لا تتجاوز الشاشة على 280px ──
check('notifications popover width is capped by viewport', () => {
  assert.ok(sidebar.includes('w-[min(20rem,calc(100vw-2rem))]'));
});

check('sidebar drawer is capped at 86vw', () => {
  assert.ok(sidebar.includes('w-[min(264px,86vw)] max-w-[86vw]'));
});

check('WP2: inbox top row is one 44px row above the list column', () => {
  // WP10: الصف العلوي استُخرج إلى InboxTopRow.tsx — أُعيد توجيه فحصَي
  // الارتفاع/العلامة إلى موطنه الجديد بنفس الصياغة والقصد.
  const topRow = read(`${SRC}/components/desktop/inbox/InboxTopRow.tsx`);
  assert.ok(topRow.includes('data-inbox-top-row'));
  assert.ok(topRow.includes('h-[44px] shrink-0 flex items-center gap-1.5'), 'top row is exactly 44px (px, not rem — rem scales with the root font)');
  assert.ok(!inbox.includes('>الصندوق:<'), 'the old «الصندوق:» label row is gone');
});

// ── عقود FIX-INBOX-2 (تشخيص 2026-11-24 + قرارات المالك) ──
check('FIX-INBOX-2: info panel is a reserved column on lg (drawer only below lg)', () => {
  assert.ok(infoPanel.includes('lg:static'), 'panel root must be in-flow on desktop');
  assert.ok(infoPanel.includes('lg:shrink-0'), 'panel column must reserve its width');
  assert.ok(infoPanel.includes("mode === 'tasks'"), 'panel must carry the tasks mode');
  assert.ok(infoPanel.includes('modeTasks'), 'mode switch label comes from AR texts');
});

check('FIX-INBOX-2: conversation header carries no status chip', () => {
  assert.ok(!convHeader.includes('statusLabel'), 'status chip must stay out of the header');
  assert.ok(!convHeader.includes('statusBadge'), 'status badge helpers must stay out of the header');
});

check('FIX-INBOX-2: list rows show no group member count and no numeric unread badge', () => {
  const row = read(`${SRC}/components/desktop/inbox/ConversationRow.tsx`);
  assert.ok(!row.includes('participant_count'), 'member count must stay out of list rows');
  assert.ok(row.includes('overflow-hidden'), 'row must clip its content');
  assert.ok(!row.includes('min-w-[18px]'), 'the green numeric unread badge must stay deleted');
});

check('FIX-INBOX-2 item 13: unread 1:1 rows carry the animated Google ring on the avatar', () => {
  const row = read(`${SRC}/components/desktop/inbox/ConversationRow.tsx`);
  assert.ok(row.includes('unread && !conv.is_group'), 'ring condition: unread individual only, never groups');
  assert.ok(row.includes('avatar-ring inline-flex'), 'ring treatment mirrors the rail logo ring');
});

console.log(`tests/responsive: ${passed} passed`);
