/**
 * اختبارات QUIET-HOURS (قرار المالك 2026-11-26): سياسة ساعات الهدوء
 * الموحّدة تُدار من قسم «ساعات الهدوء» بيد المدير الأعلى فقط، أوقاتها
 * قابلة للتعديل فعلياً: تعديل ← حفظ ← تغيّر القيمة المخزّنة ← المستهلك
 * (بوابة محرك الحملات) يقرأ القيمة الجديدة. التخزين داخل إعدادات
 * الحماية نفسها (hub.app_settings 'campaign_protection'.quiet_hours)،
 * والافتراضي عند الغياب 22:00–08:00 Asia/Damascus.
 * التشغيل من جذر المستودع: node tests/quiet-hours/run.mjs
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_QUIET_HOURS,
  DEFAULT_PROTECTION,
  normalizeQuietHours,
  normalizeProtection,
  validateQuietHoursInput,
} from '../../apps/hub-web/src/lib/campaigns/protection';
import { loadProtection, loadQuietHours, saveQuietHours } from '../../apps/hub-web/src/lib/campaigns/server';
import { inSendWindow } from '../../apps/hub-web/src/lib/campaigns/pacing';
import { isQuietHoursNow, setQuietHoursPolicy, getQuietHoursPolicy } from '../../apps/hub-web/src/lib/inbox/time';
import { quietHoursBlock, decideMembership, digitsOnly } from '../../apps/hub-web/src/lib/inbox/sendGuard';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'hub-web', 'src');
const read = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => { passed++; console.log(`  ✓ ${name}`); })
    .catch((e) => { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; });
}

/** مخزن app_settings ذاكري: ينفّذ شكلي SQL اللذين تستخدمهما دوال الخادم */
function makeFakeQ(seed?: unknown) {
  const store = new Map<string, unknown>();
  if (seed !== undefined) store.set('campaign_protection', seed);
  const q = async (sql: string, params?: unknown[]) => {
    if (sql.startsWith('select value from hub.app_settings')) {
      const v = store.get(params![0] as string);
      return v === undefined ? [] : [{ value: v }];
    }
    if (sql.startsWith('insert into hub.app_settings')) {
      store.set(params![0] as string, JSON.parse(params![1] as string));
      return [];
    }
    throw new Error('unexpected sql: ' + sql.slice(0, 60));
  };
  return { q: q as never, store };
}

/** بوابة محرك الحملات حرفياً كما في campaignRunner: هدوء مفعّل واللحظة داخل النافذة = لا إرسال */
function runnerBlocked(qh: { enabled: boolean; from_hour: number; to_hour: number; timezone: string }, now: Date): boolean {
  return qh.enabled && inSendWindow(now, qh.from_hour, qh.to_hour, qh.timezone || 'Asia/Damascus');
}

async function main() {
  console.log('QUIET-HOURS — تطبيع السياسة والتحقق');
  await check('الافتراضي المعتمد: 22:00–08:00 Asia/Damascus مفعّل', () => {
    assert.deepEqual(DEFAULT_QUIET_HOURS, { enabled: true, from_hour: 22, to_hour: 8, timezone: 'Asia/Damascus' });
    assert.deepEqual(normalizeProtection(null).quiet_hours, DEFAULT_QUIET_HOURS);
    assert.deepEqual(DEFAULT_PROTECTION.quiet_hours, DEFAULT_QUIET_HOURS);
  });
  await check('تطبيع قيمة فاسدة/ناقصة يعود بالافتراضيات حقلًا حقلًا', () => {
    assert.deepEqual(normalizeQuietHours(null), DEFAULT_QUIET_HOURS);
    assert.deepEqual(normalizeQuietHours('x'), DEFAULT_QUIET_HOURS);
    assert.deepEqual(normalizeQuietHours({ from_hour: 23 }), { enabled: true, from_hour: 23, to_hour: 8, timezone: 'Asia/Damascus' });
    assert.equal(normalizeQuietHours({ from_hour: 99 }).from_hour, 23);
    assert.equal(normalizeQuietHours({ to_hour: -3 }).to_hour, 0);
    assert.equal(normalizeQuietHours({ enabled: false }).enabled, false);
  });
  await check('التحقق يرفض جسمًا غير صالح وبدءًا يساوي الانتهاء', () => {
    assert.equal(validateQuietHoursInput(null).ok, false);
    assert.equal(validateQuietHoursInput([1]).ok, false);
    assert.equal(validateQuietHoursInput({ from_hour: 'x' }).ok, false);
    assert.equal(validateQuietHoursInput({ from_hour: 5, to_hour: 5 }).ok, false);
    const ok = validateQuietHoursInput({ enabled: true, from_hour: 21, to_hour: 7, timezone: 'Asia/Damascus' });
    assert.equal(ok.ok, true);
    if (ok.ok) assert.deepEqual(ok.value, { enabled: true, from_hour: 21, to_hour: 7, timezone: 'Asia/Damascus' });
  });

  console.log('QUIET-HOURS — تعديل ← حفظ ← مخزّن ← مستهلك');
  await check('مخزن فارغ: القراءة تعيد الافتراضي (fallback)', async () => {
    const { q } = makeFakeQ();
    assert.deepEqual(await loadQuietHours(q), DEFAULT_QUIET_HOURS);
  });
  await check('قاعدة متعذّرة: القراءة تتدهور للافتراضي ولا ترمي', async () => {
    const boom = (async () => { throw new Error('db down'); }) as never;
    assert.deepEqual(await loadQuietHours(boom), DEFAULT_QUIET_HOURS);
  });
  await check('الحفظ يغيّر القيمة المخزّنة ويحفظ بقية حقول الحماية', async () => {
    const { q, store } = makeFakeQ({ approval_threshold: 777, quiet_hours: { enabled: true, from_hour: 22, to_hour: 8, timezone: 'Asia/Damascus' } });
    const edited = { enabled: true, from_hour: 10, to_hour: 12, timezone: 'Asia/Damascus' };
    await saveQuietHours(q, edited);
    const stored = store.get('campaign_protection') as { approval_threshold: number; quiet_hours: unknown };
    assert.deepEqual(stored.quiet_hours, edited);
    assert.equal(stored.approval_threshold, 777);
    // والمستهلك (loadProtection الذي يقرأه محرك الحملات) يرى القيمة الجديدة
    assert.deepEqual((await loadProtection(q)).quiet_hours, edited);
  });
  await check('قرار المحرك ينقلب بالقيمة المعدّلة (إثبات الاستهلاك)', async () => {
    const { q } = makeFakeQ();
    // 08:00 UTC = 11:00 بتوقيت دمشق (+03): خارج نافذة الافتراضي 22–08، داخل نافذة 10–12
    const now = new Date('2026-11-26T08:00:00Z');
    assert.equal(runnerBlocked(await loadQuietHours(q), now), false);
    await saveQuietHours(q, { enabled: true, from_hour: 10, to_hour: 12, timezone: 'Asia/Damascus' });
    assert.equal(runnerBlocked(await loadQuietHours(q), now), true);
    // والتعطيل يرفع الحظر حتى داخل النافذة
    await saveQuietHours(q, { enabled: false, from_hour: 10, to_hour: 12, timezone: 'Asia/Damascus' });
    assert.equal(runnerBlocked(await loadQuietHours(q), now), false);
  });

  console.log('QUIET-HOURS — عقود مصدرية (بوابة المدير الأعلى + الأسطح)');
  await check('مسار API: قراءة وكتابة ببوابة isSuper ورفض 403', () => {
    const route = read('app/api/settings/quiet-hours/route.ts');
    assert.match(route, /auth\.isSuper \? auth : SUPER_ONLY\(\)/);
    assert.match(route, /status: 403/);
    assert.equal((route.match(/requireSuper\(req\)/g) || []).length, 2); // GET + POST
    assert.match(route, /settings\.quiet_hours\.update/);
  });
  await check('قسم الإعدادات superOnly في التعريف ومحكوم بـ isSuper في الصفحة والجوال', () => {
    const centre = read('lib/settings/centre.ts');
    assert.match(centre, /key: 'quiet-hours', label: 'ساعات الهدوء', superOnly: true/);
    const page = read('app/settings/page.tsx');
    assert.match(page, /section === 'quiet-hours' && isSuper && <QuietHoursSettings \/>/);
    const mobile = read('components/mobile/MobileSettings.tsx');
    assert.match(mobile, /key: 'quiet-hours', label: 'ساعات الهدوء', icon: MoonStar, superOnly: true/);
    assert.match(mobile, /section === 'quiet-hours' && isSuper && <QuietHoursSettings \/>/);
  });
  await check('مسار حماية الحملات يثبّت ساعات الهدوء المخزّنة (لا تعديل من هناك)', () => {
    const route = read('app/api/settings/campaign-protection/route.ts');
    assert.match(route, /valid\.value\.quiet_hours = \(await loadProtection\(q\)\)\.quiet_hours/);
    const panel = read('components/settings/CampaignProtectionSettings.tsx');
    assert.ok(!panel.includes('set({ quiet_hours'), 'محرّر الهدوء أُزيل من شاشة الحماية');
    assert.ok(panel.includes('للعرض فقط'), 'الهدوء يظهر للعرض فقط في شاشة الحماية');
  });
  await check('المستهلك الحقيقي: campaignRunner يقرأ settings.quiet_hours', () => {
    const runner = read('lib/campaignRunner.ts');
    assert.match(runner, /const qh = settings\.quiet_hours/);
    assert.match(runner, /qh\?\.enabled && pure\.pacing\.inSendWindow\(now, qh\.from_hour, qh\.to_hour/);
  });
  await check('مكوّن القسم: حقول قابلة للتعديل وحفظ عبر ask/notify', () => {
    const comp = read('components/settings/QuietHoursSettings.tsx');
    assert.match(comp, /from_hour: Number\(e\.target\.value\)/);
    assert.match(comp, /to_hour: Number\(e\.target\.value\)/);
    assert.match(comp, /enabled: e\.target\.checked/);
    assert.match(comp, /fetch\('\/api\/settings\/quiet-hours'/);
    assert.ok(!/window\.(confirm|alert|prompt)/.test(comp), 'لا حوارات متصفح أصلية');
  });

  /* ── P8: العميل والحارس الخادمي على السياسة الموحّدة نفسها ── */
  await check('P8: نافذة العميل هي الموحّدة (22–08 دمشق) لا المثبّتة على مكة', () => {
    setQuietHoursPolicy(null); // الافتراضي الآمن
    assert.deepEqual(getQuietHoursPolicy(), DEFAULT_QUIET_HOURS);
    // 20:30Z = 23:30 دمشق: داخل الموحّدة، خارج نافذة مكة القديمة (01–07)
    assert.equal(isQuietHoursNow(new Date('2026-12-01T20:30:00Z')), true);
    // 10:00Z = 13:00 دمشق: خارج النافذتين
    assert.equal(isQuietHoursNow(new Date('2026-12-01T10:00:00Z')), false);
    // سياسة معدّلة من الإعدادات تُحترم حرفياً
    assert.equal(isQuietHoursNow(new Date('2026-12-01T20:30:00Z'), { enabled: true, from_hour: 1, to_hour: 7, timezone: 'Asia/Damascus' }), false);
    assert.equal(isQuietHoursNow(new Date('2026-12-01T20:30:00Z'), { enabled: false, from_hour: 22, to_hour: 8, timezone: 'Asia/Damascus' }), false);
  });
  await check('P8: قرار الحارس — الرفض داخل الهدوء والتجاوز الصريح وحده يمرّر', () => {
    const inside = new Date('2026-12-01T20:30:00Z');
    assert.equal(quietHoursBlock(DEFAULT_QUIET_HOURS, inside, false), true);
    assert.equal(quietHoursBlock(DEFAULT_QUIET_HOURS, inside, true), false);
    assert.equal(quietHoursBlock(DEFAULT_QUIET_HOURS, new Date('2026-12-01T10:00:00Z'), false), false);
    assert.equal(quietHoursBlock({ ...DEFAULT_QUIET_HOURS, enabled: false }, inside, false), false);
  });
  await check('P8: حكم العضوية — ثبوت الغياب رفض، وتعذّر التحقق سماح', () => {
    assert.equal(decideMembership({ rosterRowCount: 5, linePhoneDigits: '963111', memberPhoneDigits: ['963111', '963222'] }), 'member');
    assert.equal(decideMembership({ rosterRowCount: 5, linePhoneDigits: '963999', memberPhoneDigits: ['963111'] }), 'not_member');
    assert.equal(decideMembership({ rosterRowCount: 0, linePhoneDigits: '963999', memberPhoneDigits: [] }), 'unknown');
    assert.equal(decideMembership({ rosterRowCount: 5, linePhoneDigits: null, memberPhoneDigits: [] }), 'unknown');
    assert.equal(digitsOnly('+963 111-222'), '963111222');
  });
  await check('P8: مسار الإرسال يفرض الحارس خادمياً (مصدر)', () => {
    const route = read('app/api/evolution/instances/[name]/messages/route.ts');
    assert.match(route, /quietHoursBlock\(policy, new Date\(\), body\.override_quiet === true\)/);
    assert.match(route, /code: 'quiet_hours'/);
    assert.match(route, /code: 'not_group_member'/);
    assert.match(route, /decideMembership/);
    const time = read('lib/inbox/time.ts');
    assert.ok(!/h >= 1 && h < 7/.test(time), 'النافذة المثبّتة أُزيلت من time.ts');
    const readRoute = read('app/api/inbox/quiet-hours/route.ts');
    assert.match(readRoute, /loadQuietHours/);
  });

  console.log(`\nQUIET-HOURS: ${passed} فحصاً ناجحاً${process.exitCode ? ' (مع إخفاقات أعلاه)' : ''}`);
  if (!process.exitCode && passed < 12) { console.error('عدد الفحوص أقل من المتوقع'); process.exitCode = 1; }
}

void main();
