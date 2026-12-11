/**
 * اختبارات وحدة C-1: إيقاع الحملات، التدوير، القواطع، صحة الخط، الحماية،
 * منشئ الجمهور، القوالب، وبوابة الإطلاق + عقود مصدرية على المحرك والمسارات.
 * التشغيل من جذر المستودع: node tests/campaigns/run.mjs
 */
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PACING_PRESETS,
  normalizePacing,
  perLineRatePerMin,
  estimateDuration,
  planSchedule,
  seededRng,
  inSendWindow,
  windowHours,
} from '../../apps/hub-web/src/lib/campaigns/pacing';
import { assignLines, assignRoundRobin, distributionOf } from '../../apps/hub-web/src/lib/campaigns/rotation';
import {
  recordOutcome,
  campaignBreakerCheck,
  normalizeBreaker,
  FRESH_BREAKER,
} from '../../apps/hub-web/src/lib/campaigns/breaker';
import { computeLineHealth } from '../../apps/hub-web/src/lib/campaigns/health';
import {
  DEFAULT_PROTECTION,
  normalizeProtection,
  effectiveDailyCap,
  frequencyAllowed,
  requiresApproval,
  isColdAudience,
} from '../../apps/hub-web/src/lib/campaigns/protection';
import {
  buildFilterWhere,
  buildNetAudienceWhere,
  isEmptyFilter,
  stripUnavailableFilters,
  unavailableFilterNotes,
  validateAudienceFilter,
  SqlParams,
} from '../../apps/hub-web/src/lib/campaigns/audience';
import {
  expandTemplate,
  firstNameOf,
  buildVariants,
  pickVariant,
  appendOptOutLine,
  extractVariables,
} from '../../apps/hub-web/src/lib/campaigns/templates';
import { launchGate, normalizeApproval } from '../../apps/hub-web/src/lib/campaigns/guard';
import {
  buildAudienceFilter,
  EMPTY_AUDIENCE_FILTER_FORM,
  type AudienceFilterForm,
} from '../../apps/hub-web/src/lib/campaigns/filterForm';
import {
  groupTagsByCategory,
  filterTagsByScope,
  type CategorizedTag,
  type TagCategoryDef,
} from '../../apps/hub-web/src/lib/tags/grouping';
import {
  pendingApprovals,
  validateDailyCap,
  buildCapPatch,
  applyCapPatchToRow,
  filterSuppressions,
  type AdminCampaignRow,
  type SuppressionRow,
} from '../../apps/hub-web/src/lib/campaigns/admin';
import type { PacingConfig } from '../../apps/hub-web/src/lib/campaigns/types';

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
const approx = (a: number, b: number, tol = 0.05) => Math.abs(a - b) <= tol;

const BALANCED: PacingConfig = { preset: 'balanced', ...PACING_PRESETS.balanced, campaign_daily_cap: null };
const CAUTIOUS: PacingConfig = { preset: 'cautious', ...PACING_PRESETS.cautious, campaign_daily_cap: null };
const NOW = new Date('2026-11-23T09:00:00Z');

// ── الإيقاع ─────────────────────────────────────────────
check('باقات الدراسة: حذرة 45–90/15/10، متوازنة 20–45/30/5، سريعة 8–15/50/3', () => {
  assert.deepEqual(
    [PACING_PRESETS.cautious.delay_min_sec, PACING_PRESETS.cautious.delay_max_sec, PACING_PRESETS.cautious.batch_size, PACING_PRESETS.cautious.batch_pause_min],
    [45, 90, 15, 10]
  );
  assert.deepEqual(
    [PACING_PRESETS.balanced.delay_min_sec, PACING_PRESETS.balanced.delay_max_sec, PACING_PRESETS.balanced.batch_size, PACING_PRESETS.balanced.batch_pause_min],
    [20, 45, 30, 5]
  );
  assert.deepEqual(
    [PACING_PRESETS.fast.delay_min_sec, PACING_PRESETS.fast.delay_max_sec, PACING_PRESETS.fast.batch_size, PACING_PRESETS.fast.batch_pause_min],
    [8, 15, 50, 3]
  );
});
check('normalizePacing يبدّل min/max المعكوسين ويقيّد الحدود', () => {
  const p = normalizePacing({ preset: 'custom', delay_min_sec: 100, delay_max_sec: 10, batch_size: 0 });
  assert.equal(p.delay_min_sec, 10);
  assert.equal(p.delay_max_sec, 100);
  assert.equal(p.batch_size, 1);
});
check('معدل الخط المتوازن ≈ 1.41 رسالة/دقيقة (دورة الدفعة تقيّد)', () => {
  assert.ok(approx(perLineRatePerMin(BALANCED), 30 / (30 * 32.5 + 300) * 60, 0.02));
});
check('مثال الدراسة 2: 2000 مستلم/3 خطوط/سقف 400 ← يومان والقيد هو السقف اليومي', () => {
  const e = estimateDuration({ recipients: 2000, line_daily_caps: [400, 400, 400], pacing: BALANCED, window_hours_per_day: 8 });
  assert.equal(e.total_days, 2);
  assert.equal(e.binding, 'daily_cap');
});
check('مثال الدراسة 3: 10000/5 خطوط/سقف 500 ← 4 أيام كحد أدنى بالسقف', () => {
  const e = estimateDuration({ recipients: 10000, line_daily_caps: [500, 500, 500, 500, 500], pacing: BALANCED, window_hours_per_day: 8 });
  assert.equal(e.total_days, 4);
  assert.equal(e.binding, 'daily_cap');
});
check('مثال الدراسة 3 بالحذرة: النافذة تصبح هي القيد الرابط', () => {
  const e = estimateDuration({ recipients: 10000, line_daily_caps: [500, 500, 500, 500, 500], pacing: CAUTIOUS, window_hours_per_day: 8 });
  assert.equal(e.binding, 'window');
  assert.ok(e.total_days > 4);
});
check('حملة صغيرة تنتهي اليوم بلا قيد رابط', () => {
  const e = estimateDuration({ recipients: 300, line_daily_caps: [400], pacing: BALANCED, window_hours_per_day: 8 });
  assert.equal(e.total_days, 1);
  assert.equal(e.binding, 'none');
});
check('سقف الحملة الكلي يقيّد مجموع سقوف الخطوط', () => {
  const p = { ...BALANCED, campaign_daily_cap: 300 };
  const e = estimateDuration({ recipients: 900, line_daily_caps: [400, 400], pacing: p, window_hours_per_day: 8 });
  assert.equal(e.total_daily_cap, 300);
  assert.equal(e.days_by_daily_cap, 3);
});
check('planSchedule: فواصل داخل النطاق واستراحة دفعة عند الحد', () => {
  const offs = planSchedule(35, BALANCED, seededRng(42));
  assert.equal(offs.length, 35);
  for (let i = 1; i < offs.length; i++) assert.ok(offs[i] >= offs[i - 1]);
  const gap = offs[30] - offs[29]; // الرسالة 31 تبدأ دفعة جديدة: فاصل + استراحة 300ث
  assert.ok(gap >= 20 + 300 && gap <= 45 + 300, `gap=${gap}`);
  const inner = offs[5] - offs[4];
  assert.ok(inner >= 20 && inner <= 45, `inner=${inner}`);
});
check('نافذة الإرسال: داخل/خارج + عبور منتصف الليل', () => {
  const at = (h: number) => new Date(Date.UTC(2026, 10, 23, h, 0, 0));
  assert.equal(inSendWindow(at(12), 9, 17, 'UTC'), true);
  assert.equal(inSendWindow(at(20), 9, 17, 'UTC'), false);
  assert.equal(inSendWindow(at(23), 22, 8, 'UTC'), true);
  assert.equal(inSendWindow(at(12), 22, 8, 'UTC'), false);
  assert.equal(windowHours(9, 17), 8);
  assert.equal(windowHours(22, 8), 10);
});

// ── التدوير ─────────────────────────────────────────────
check('تناوب دوري يوزع بالتساوي وبالترتيب', () => {
  const a = assignRoundRobin(7, [{ instance: 'a', weight: 1 }, { instance: 'b', weight: 1 }, { instance: 'c', weight: 1 }]);
  assert.deepEqual(a, ['a', 'b', 'c', 'a', 'b', 'c', 'a']);
  assert.deepEqual(distributionOf(a), { a: 3, b: 2, c: 2 });
});
check('مرجّح بالصحة: حصص متناسبة مع الأوزان (90/30 من 40 = 30/10)', () => {
  const a = assignLines(40, [{ instance: 'a', weight: 90 }, { instance: 'b', weight: 30 }], 'health_weighted');
  assert.deepEqual(distributionOf(a), { a: 30, b: 10 });
  assert.equal(a[0], 'a'); // الأقوى يبدأ
});
check('التوزيع الحتمي ثابت عند تكرار الحساب (أساس اللاصقية عند غياب العمود)', () => {
  const lines = [{ instance: 'a', weight: 80 }, { instance: 'b', weight: 40 }];
  assert.deepEqual(assignLines(25, lines, 'health_weighted'), assignLines(25, lines, 'health_weighted'));
  assert.deepEqual(assignLines(25, lines, 'round_robin'), assignLines(25, lines, 'round_robin'));
});
check('عشوائي مبذور: داخل المجموعة فقط وبطول صحيح وقابل لإعادة الإنتاج', () => {
  const lines = [{ instance: 'a', weight: 1 }, { instance: 'b', weight: 1 }];
  const a1 = assignLines(50, lines, 'random', seededRng(7));
  const a2 = assignLines(50, lines, 'random', seededRng(7));
  assert.deepEqual(a1, a2);
  assert.ok(a1.every((x) => x === 'a' || x === 'b'));
});

// ── قواطع الدائرة ───────────────────────────────────────
check('3 أخطاء متتالية تعثّر القاطع (وراثة حارس المخاطر البشري)', () => {
  let s = { ...FRESH_BREAKER };
  let r = recordOutcome(s, 'failed', DEFAULT_PROTECTION, NOW);
  assert.equal(r.just_tripped, false);
  r = recordOutcome(r.state, 'failed', DEFAULT_PROTECTION, NOW);
  assert.equal(r.just_tripped, false);
  r = recordOutcome(r.state, 'failed', DEFAULT_PROTECTION, NOW);
  assert.equal(r.just_tripped, true);
  assert.ok(r.state.tripped);
  assert.ok((r.trip_reason || '').includes('متتالية'));
});
check('نجاح واحد يصفّر سلسلة الأخطاء المتتالية', () => {
  let s = { ...FRESH_BREAKER };
  s = recordOutcome(s, 'failed', DEFAULT_PROTECTION, NOW).state;
  s = recordOutcome(s, 'failed', DEFAULT_PROTECTION, NOW).state;
  s = recordOutcome(s, 'sent', DEFAULT_PROTECTION, NOW).state;
  assert.equal(s.consecutive_failures, 0);
  s = recordOutcome(s, 'failed', DEFAULT_PROTECTION, NOW).state;
  s = recordOutcome(s, 'failed', DEFAULT_PROTECTION, NOW).state;
  assert.equal(s.tripped, false);
});
check('معدل فشل >10% في نافذة 100 يعثّر ولو بلا تتالٍ', () => {
  const settings = normalizeProtection({ breaker: { consecutive_failures: 999, failure_rate_window: 100, failure_rate_max: 0.1 } });
  let s = { ...FRESH_BREAKER };
  let tripped = false;
  // 90 نجاحاً و11 فشلاً متناثرة: عند المحاولة 101 تصبح النسبة 10.9%
  const outcomes: ('sent' | 'failed')[] = [];
  for (let i = 0; i < 90; i++) outcomes.push('sent');
  for (let i = 0; i < 11; i++) outcomes.push('failed');
  // تناثر: فشل كل 9 تقريباً
  const mixed: ('sent' | 'failed')[] = [];
  let fi = 0;
  for (let i = 0; i < outcomes.length; i++) {
    if (i % 9 === 4 && fi < 11) { mixed.push('failed'); fi++; } else mixed.push('sent');
  }
  while (fi < 11) { mixed.push('failed'); fi++; }
  for (const o of mixed) {
    const r = recordOutcome(s, o, settings, NOW);
    s = r.state;
    if (r.just_tripped) tripped = true;
  }
  assert.ok(tripped, 'يجب أن يعثّر القاطع عند تجاوز معدل الفشل');
});
check('الانسحاب يدخل نافذة المعدل ولا يُحسب فشلاً تقنياً', () => {
  let s = { ...FRESH_BREAKER };
  s = recordOutcome(s, 'failed', DEFAULT_PROTECTION, NOW).state;
  s = recordOutcome(s, 'optout', DEFAULT_PROTECTION, NOW).state;
  assert.equal(s.consecutive_failures, 0);
  assert.equal(s.window_optouts, 1);
  assert.equal(s.window_sent, 1);
});
check('قاطع الحملة: انسحاب 3% من 100 يعثّر، وعينة صغيرة لا تعثّر', () => {
  assert.equal(campaignBreakerCheck(100, 3, DEFAULT_PROTECTION).tripped, true);
  assert.equal(campaignBreakerCheck(40, 5, DEFAULT_PROTECTION).tripped, false); // دون حد العينة 50
  assert.equal(campaignBreakerCheck(100, 2, DEFAULT_PROTECTION).tripped, false); // 2% ليست > 2%
});
check('normalizeBreaker يرمي القيم الفاسدة لحالة نظيفة', () => {
  assert.deepEqual(normalizeBreaker(null), FRESH_BREAKER);
  assert.deepEqual(normalizeBreaker({ tripped: 'yes', window_sent: -3 }), FRESH_BREAKER);
});

// ── صحة الخط ────────────────────────────────────────────
const GOOD_LINE = { status: 'connected', in_warmup: false, failure_rate_7d: 0, optout_rate_7d: 0, reply_ratio_7d: 0, negative_events_7d: 0 };
check('خط مثالي: 100 سليمة ومؤهل للحملات', () => {
  const h = computeLineHealth(GOOD_LINE);
  assert.equal(h.score, 100);
  assert.equal(h.band, 'healthy');
  assert.equal(h.eligible_for_campaign, true);
});
check('خط محظور: 0 وخارج الحملات نهائياً', () => {
  const h = computeLineHealth({ ...GOOD_LINE, status: 'banned' });
  assert.equal(h.score, 0);
  assert.equal(h.eligible_for_campaign, false);
});
check('فشل 10% يخصم 40 وانسحاب 2% يخصم 25 وتسخين يخصم 10', () => {
  assert.equal(computeLineHealth({ ...GOOD_LINE, failure_rate_7d: 0.1 }).score, 60);
  assert.equal(computeLineHealth({ ...GOOD_LINE, optout_rate_7d: 0.02 }).score, 75);
  assert.equal(computeLineHealth({ ...GOOD_LINE, in_warmup: true }).score, 90);
});
check('خط هشّ مركّب (فشل+انسحاب+تسخين) يسقط دون حد الحملات', () => {
  const h = computeLineHealth({ ...GOOD_LINE, failure_rate_7d: 0.1, optout_rate_7d: 0.02, in_warmup: true });
  assert.equal(h.score, 25);
  assert.equal(h.eligible_for_campaign, false);
  assert.ok(h.components.length >= 3);
});
check('نسبة ردود 30% تمنح مكافأة تفاعل ولا تتجاوز 100', () => {
  const h = computeLineHealth({ ...GOOD_LINE, reply_ratio_7d: 0.3, failure_rate_7d: 0.05 });
  assert.equal(h.score, 90); // 100 − 20 (فشل) + 10 (ردود)
});

// ── الحماية والتسخين والتكرار والموافقة ─────────────────
check('افتراضيات الحماية = توصيات الدراسة المعتمدة', () => {
  assert.equal(DEFAULT_PROTECTION.approval_threshold, 500);
  assert.equal(DEFAULT_PROTECTION.global_freq_per_day, 1);
  assert.equal(DEFAULT_PROTECTION.global_freq_per_week, 3);
  assert.deepEqual(
    [DEFAULT_PROTECTION.quiet_hours.from_hour, DEFAULT_PROTECTION.quiet_hours.to_hour, DEFAULT_PROTECTION.quiet_hours.timezone],
    [22, 8, 'Asia/Damascus']
  );
});
check('normalizeProtection: فاسد كلياً ← افتراضيات؛ جزئي يحفظ الباقي', () => {
  assert.deepEqual(normalizeProtection('junk'), DEFAULT_PROTECTION);
  const p = normalizeProtection({ approval_threshold: 250 });
  assert.equal(p.approval_threshold, 250);
  assert.equal(p.global_freq_per_day, 1);
});
check('السقف الفعّال أثناء التسخين يتبع المنحنى (يوم 1 ← 50، يوم 10 ← 200)', () => {
  const created = new Date(NOW.getTime() - 1 * 86400000).toISOString();
  const until = new Date(NOW.getTime() + 5 * 86400000).toISOString();
  assert.equal(
    effectiveDailyCap({ daily_cap: 1000, warmup_until: until, created_at: created, settings: DEFAULT_PROTECTION, now: NOW }),
    50
  );
  const created10 = new Date(NOW.getTime() - 10 * 86400000).toISOString();
  assert.equal(
    effectiveDailyCap({ daily_cap: 1000, warmup_until: until, created_at: created10, settings: DEFAULT_PROTECTION, now: NOW }),
    200
  );
});
check('خارج التسخين يسري السقف اليدوي؛ وبلا سقف يدوي أثناء التسخين يسري سقف المرحلة', () => {
  const created = new Date(NOW.getTime() - 1 * 86400000).toISOString();
  const past = new Date(NOW.getTime() - 86400000).toISOString();
  assert.equal(
    effectiveDailyCap({ daily_cap: 300, warmup_until: past, created_at: created, settings: DEFAULT_PROTECTION, now: NOW }),
    300
  );
  const until = new Date(NOW.getTime() + 5 * 86400000).toISOString();
  assert.equal(
    effectiveDailyCap({ daily_cap: null, warmup_until: until, created_at: created, settings: DEFAULT_PROTECTION, now: NOW }),
    50
  );
});
check('سقف التكرار العالمي: 1/يوم و3/أسبوع', () => {
  assert.deepEqual(frequencyAllowed(1, 1, DEFAULT_PROTECTION), { allowed: false, reason: 'freq_day' });
  assert.deepEqual(frequencyAllowed(0, 3, DEFAULT_PROTECTION), { allowed: false, reason: 'freq_week' });
  assert.deepEqual(frequencyAllowed(0, 2, DEFAULT_PROTECTION), { allowed: true, reason: null });
});
check('قرار الموافقة: حجم >500 أو جمهور بارد', () => {
  assert.equal(requiresApproval(600, 0.9, DEFAULT_PROTECTION).required, true);
  assert.equal(requiresApproval(100, 0.9, DEFAULT_PROTECTION).required, false);
  assert.equal(requiresApproval(100, 0.2, DEFAULT_PROTECTION).required, true);
  const noCold = normalizeProtection({ approval_for_cold: false });
  assert.equal(requiresApproval(100, 0.2, noCold).required, false);
  assert.equal(isColdAudience(0.5), false);
  assert.equal(isColdAudience(0.49), true);
});

// ── منشئ الجمهور ────────────────────────────────────────
check('مرشح فارغ = بلا شروط، وisEmptyFilter يصدق', () => {
  const p = new SqlParams();
  assert.deepEqual(buildFilterWhere({}, p), []);
  assert.equal(isEmptyFilter({}), true);
  assert.equal(isEmptyFilter({ cities: ['دمشق'] }), false);
});
check('وسم «أي من» يقرأ جدول العلاقة ومصفوفة المرآة معاً', () => {
  const p = new SqlParams();
  const w = buildFilterWhere({ tag_ids_any: ['11111111-1111-1111-1111-111111111111'] }, p);
  assert.equal(w.length, 1);
  assert.ok(w[0].includes('public.contact_tags'));
  assert.ok(w[0].includes('ct.tags @>'));
  assert.ok(p.list.includes('11111111-1111-1111-1111-111111111111'));
});
check('استبعادات الحماية قسرية في أي جمهور صافي ولو بلا مرشح', () => {
  const p = new SqlParams();
  const sql = buildNetAudienceWhere({}, DEFAULT_PROTECTION, p);
  assert.ok(sql.includes('opt_out'), 'استبعاد المنسحبين');
  assert.ok(sql.includes('primary_phone_e164 is not null'), 'شرط الهاتف');
  assert.ok(sql.includes("wa_status = 'no'"), 'استبعاد الرقم الميت');
  assert.ok(sql.includes("interval '24 hours'"), 'سقف التكرار اليومي');
  assert.ok(sql.includes("interval '7 days'"), 'سقف التكرار الأسبوعي');
});
check('كل معامل $n في SQL المبني له قيمة مقابلة (لا ثقوب ترقيم)', () => {
  const p = new SqlParams();
  const sql = buildNetAudienceWhere(
    {
      tag_ids_any: ['11111111-1111-1111-1111-111111111111'],
      tag_ids_none: ['22222222-2222-2222-2222-222222222222'],
      cities: ['دمشق', 'حلب'],
      has_inbound: true,
      min_conversations: 2,
      last_activity_within_days: 30,
    },
    DEFAULT_PROTECTION,
    p
  );
  const refs = new Set([...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  assert.equal(Math.max(...refs), p.list.length);
  assert.equal(refs.size, p.list.length);
});
check('validateAudienceFilter يسقط الأنواع الفاسدة ويبقي الصالحة', () => {
  const v = validateAudienceFilter({ cities: ['دمشق', 5, ''], min_conversations: '3', has_inbound: 'yes' });
  assert.ok(v.ok);
  if (v.ok) {
    assert.deepEqual(v.value.cities, ['دمشق']);
    assert.equal(v.value.min_conversations, 3);
    assert.equal(v.value.has_inbound, undefined);
  }
});

// ── تدهور مرشحات المخطط الغائب (خيار B: كشف قدرات لا SQL جديد) ──
const CAPS_ABSENT = { wa_checked_at: false, import_rows: false };
const CAPS_PRESENT = { wa_checked_at: true, import_rows: true };
const SCHEMA_FILTER = { wa_checked_within_days: 7, import_batch_id: '33333333-3333-3333-3333-333333333333' };
check('قدرات غائبة: جزآ حداثة واتساب ودفعة الاستيراد لا يُبنيان أبداً', () => {
  const p = new SqlParams();
  const w = buildFilterWhere(SCHEMA_FILTER, p, CAPS_ABSENT);
  const sql = w.join(' ');
  assert.ok(!sql.includes('wa_checked_at'), 'لا جزء wa_checked_at بلا العمود');
  assert.ok(!sql.includes('import_rows'), 'لا جزء import_rows بلا الجدول');
  const pn = new SqlParams();
  const net = buildNetAudienceWhere(SCHEMA_FILTER, DEFAULT_PROTECTION, pn, CAPS_ABSENT);
  assert.ok(!net.includes('wa_checked_at') && !net.includes('import_rows'), 'الصافي نظيف أيضاً');
});
check('بلا تمرير قدرات: الافتراضي الآمن يجرّد الجزأين كذلك', () => {
  const p = new SqlParams();
  const sql = buildFilterWhere(SCHEMA_FILTER, p).join(' ');
  assert.ok(!sql.includes('wa_checked_at') && !sql.includes('import_rows'));
});
check('قدرات حاضرة: الجزآن يُبنيان كما في الأصل وبترقيم معاملات سليم', () => {
  const p = new SqlParams();
  const w = buildFilterWhere(SCHEMA_FILTER, p, CAPS_PRESENT);
  const sql = w.join(' ');
  assert.ok(sql.includes('wa_checked_at'), 'جزء حداثة الفحص حاضر');
  assert.ok(sql.includes('hub.import_rows'), 'جزء دفعة الاستيراد حاضر');
  assert.ok(p.list.includes(7) && p.list.includes('33333333-3333-3333-3333-333333333333'));
  const refs = new Set([...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  assert.equal(Math.max(...refs), p.list.length);
  assert.equal(refs.size, p.list.length);
});
check('ملاحظات عدم التوفر: صريحة عند الطلب والغياب، فارغة عند الحضور أو عدم الطلب', () => {
  assert.deepEqual(unavailableFilterNotes(SCHEMA_FILTER, CAPS_ABSENT), [
    'مرشح حداثة فحص واتساب غير متاح حالياً',
    'مرشح دفعة الاستيراد غير متاح حالياً',
  ]);
  assert.deepEqual(unavailableFilterNotes(SCHEMA_FILTER, CAPS_PRESENT), []);
  assert.deepEqual(unavailableFilterNotes({}, CAPS_ABSENT), []);
  assert.deepEqual(unavailableFilterNotes(SCHEMA_FILTER), [
    'مرشح حداثة فحص واتساب غير متاح حالياً',
    'مرشح دفعة الاستيراد غير متاح حالياً',
  ]);
});
check('stripUnavailableFilters يزيل غير المتاح فقط ولا يمسّ الأصل', () => {
  const orig = { ...SCHEMA_FILTER, cities: ['دمشق'] };
  const stripped = stripUnavailableFilters(orig, CAPS_ABSENT);
  assert.equal(stripped.wa_checked_within_days, undefined);
  assert.equal(stripped.import_batch_id, undefined);
  assert.deepEqual(stripped.cities, ['دمشق']);
  assert.equal(orig.wa_checked_within_days, 7, 'الأصل لم يُعدَّل');
  assert.equal(stripUnavailableFilters(orig, CAPS_PRESENT), orig, 'كل شيء متاح = المرجع نفسه');
  const partial = stripUnavailableFilters(orig, { wa_checked_at: true, import_rows: false });
  assert.equal(partial.wa_checked_within_days, 7);
  assert.equal(partial.import_batch_id, undefined);
});

// ── القوالب ─────────────────────────────────────────────
check('توسيع المتغيرات: اسم واحتياطي واسم أول', () => {
  assert.equal(expandTemplate('مرحباً {name}', { name: 'أحمد محمد' }), 'مرحباً أحمد محمد');
  assert.equal(expandTemplate('مرحباً {name}', { name: null }), 'مرحباً عميلنا العزيز');
  assert.equal(firstNameOf('أحمد محمد'), 'أحمد');
  assert.equal(expandTemplate('أهلاً {first_name} من {city}', { name: 'سارة خالد', city: 'دمشق' }), 'أهلاً سارة من دمشق');
});
check('متغير فارغ يطوي الفراغات ولا يكسر النص', () => {
  assert.equal(expandTemplate('عرض {company} خاص', { name: 'x', company: null }), 'عرض خاص');
  assert.equal(expandTemplate('من {staff}', {}), 'من فريق TripYou');
});
check('الصياغات: سقف 4 واختيار مبذور داخل النطاق بأحرف A-D', () => {
  const vs = buildVariants('أساسي', ['ب', 'ج', 'د', 'هـ']);
  assert.equal(vs.length, 4);
  const pick = pickVariant(vs, seededRng(3));
  assert.ok(pick.index >= 0 && pick.index < 4);
  assert.ok(['A', 'B', 'C', 'D'].includes(pick.label));
});
check('سطر الانسحاب يُفرض للبارد فقط ولا يتكرر', () => {
  const t = appendOptOutLine('عرضنا الجديد', { cold: true, forced: true });
  assert.ok(t.includes('للإيقاف ردّ بكلمة: إيقاف'));
  assert.equal(appendOptOutLine('عرضنا الجديد', { cold: false, forced: true }), 'عرضنا الجديد');
  assert.equal(appendOptOutLine(t, { cold: true, forced: true }), t);
});
check('extractVariables يستخرج المعلن فقط', () => {
  assert.deepEqual(extractVariables('أهلاً {name} في {city}'), ['name', 'city']);
});

// ── بوابة الإطلاق ───────────────────────────────────────
check('بوابة الإطلاق: معتمدة/غير لازمة تمر، معلّقة/مرفوضة/نمط قادم تُحظر', () => {
  assert.equal(launchGate({ mode: 'classic', approval: { status: 'not_required' } }).allowed, true);
  assert.equal(launchGate({ mode: 'classic', approval: { status: 'approved' } }).allowed, true);
  const pend = launchGate({ mode: 'classic', approval: { status: 'pending' } });
  assert.equal(pend.allowed, false);
  assert.equal(pend.kind, 'approval_pending');
  assert.equal(launchGate({ mode: 'classic', approval: { status: 'rejected' } }).kind, 'approval_rejected');
  assert.equal(launchGate({ mode: 'reply_gated', approval: { status: 'approved' } }).kind, 'mode_not_supported');
  assert.deepEqual(normalizeApproval('junk'), { status: 'not_required' });
});

// ── عقود مصدرية: المحرك والمسارات تحمل الحماية فعلاً ────
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'hub-web', 'src');
const readSrc = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8');

check('المحرك يراجع بوابة الإطلاق ويسجّل تعثّر القاطع في line_events ويشعر المديرين', () => {
  const runner = readSrc('lib/campaignRunner.ts');
  assert.ok(runner.includes('launchGate'), 'بوابة الإطلاق في المحرك');
  assert.ok(runner.includes('campaign_breaker_trip'), 'تسجيل تعثّر القاطع');
  assert.ok(runner.includes('recordOutcome'), 'تغذية نتائج الإرسال للقواطع');
  assert.ok(runner.includes('frequencyAllowed'), 'سقف التكرار عند كل إرسال');
  assert.ok(!/setTimeout\(res,\s*350\)/.test(runner), 'لا فاصل آلي ثابت 350ms بعد اليوم');
});
check('مسار الحملات يربط الموافقة بصلاحية campaigns.approve ويدقّق الأحداث', () => {
  const route = readSrc('app/api/campaigns/route.ts');
  assert.ok(route.includes("denyUnless(caller, 'campaigns.approve')"));
  assert.ok(route.includes("action === 'approve'") && route.includes("action === 'reject'"));
  assert.ok(route.includes('campaign.submit'));
  assert.ok(route.includes('writeAudit'));
  assert.ok(route.includes('requiresApproval'));
});
check('إعدادات الحماية في hub.app_settings وتشخيص الخطوط يعيد ضبط القاطع بتدقيق', () => {
  const prot = readSrc('app/api/settings/campaign-protection/route.ts');
  assert.ok(prot.includes('hub.app_settings') || prot.includes('PROTECTION_KEY'));
  const diag = readSrc('app/api/lines/diagnostics/route.ts');
  assert.ok(diag.includes('resetBreaker'));
  assert.ok(diag.includes('campaign.breaker.reset'));
});
check('كشف القدرات يفحص wa_checked_at وimport_rows، ومعاينة الجمهور لا تسرّب خطأ قاعدة البيانات الخام', () => {
  const server = readSrc('lib/campaigns/server.ts');
  assert.ok(server.includes('wa_checked_at'), 'فحص عمود حداثة الفحص في كشف القدرات');
  assert.ok(server.includes('import_rows'), 'فحص جدول دفعات الاستيراد في كشف القدرات');
  const aud = readSrc('app/api/campaigns/audience/route.ts');
  assert.ok(aud.includes('تعذّرت معاينة الجمهور'), 'رسالة عربية نظيفة عند فشل المعاينة');
  assert.ok(!aud.includes('error: err.message'), 'لا رسالة خطأ خام إلى الواجهة');
  assert.ok(aud.includes('unavailable_filters'), 'المعاينة تعلن المرشحات غير المتاحة');
  const create = readSrc('app/api/campaigns/route.ts');
  assert.ok(create.includes('audience_notes'), 'الإنشاء يعلن ملاحظات الجمهور');
});
check('صفحة الحملات تعطل حقل حداثة فحص واتساب مع ملاحظة صريحة عند غياب العمود', () => {
  const page = readSrc('app/module/campaigns/page.tsx');
  assert.ok(page.includes('مرشح حداثة فحص واتساب غير متاح حالياً'));
  assert.ok(page.includes('disabled={waCheckedFull === false}'));
  assert.ok(page.includes('unavailable_filters'), 'الصفحة تعرض ملاحظات المعاينة');
});

// ── TAGPICKER-EVERYWHERE: منتقي الوسوم المصنّف الموحّد في منشئ الجمهور ──
// محاكاة نقرة المنتقي: معالج onToggle في الصفحة يكتب toggleIn(selectedIds, tag.id, apply)
const toggleId = (arr: string[], id: string) =>
  arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id];
const pick = (f: AudienceFilterForm, field: 'tagSel' | 'tagNone', id: string): AudienceFilterForm => ({
  ...f,
  [field]: toggleId(f[field], id),
});

check('منتقي الوسوم: نقرات المنتقي (أي وسم) تنتج حمولة مطابقة لواجهة الشرائح القديمة', () => {
  let f: AudienceFilterForm = { ...EMPTY_AUDIENCE_FILTER_FORM };
  f = pick(f, 'tagSel', 'tag-a');
  f = pick(f, 'tagSel', 'tag-b');
  assert.deepEqual(buildAudienceFilter(f), { tag_ids_any: ['tag-a', 'tag-b'] });
});
check('منتقي الوسوم: وضع «كل الوسوم» والاستبعاد — tag_ids_all/tag_ids_none كما كانت حرفياً', () => {
  let f: AudienceFilterForm = { ...EMPTY_AUDIENCE_FILTER_FORM, tagMode: 'all' };
  f = pick(f, 'tagSel', 'tag-a');
  f = pick(f, 'tagNone', 'tag-x');
  f = pick(f, 'tagNone', 'tag-y');
  assert.deepEqual(buildAudienceFilter(f), {
    tag_ids_all: ['tag-a'],
    tag_ids_none: ['tag-x', 'tag-y'],
  });
});
check('منتقي الوسوم: إلغاء الاختيار من المنتقي يعيد الحمولة فارغة بلا بقايا', () => {
  let f: AudienceFilterForm = { ...EMPTY_AUDIENCE_FILTER_FORM };
  f = pick(f, 'tagSel', 'tag-a');
  f = pick(f, 'tagSel', 'tag-a');
  f = pick(f, 'tagNone', 'tag-x');
  f = pick(f, 'tagNone', 'tag-x');
  assert.deepEqual(buildAudienceFilter(f), {});
});
check('رحلة كاملة: حمولة المنتقي عبر التحقق الخادمي تنتج SQL مطابقاً لحمولة قديمة بنفس الاختيار', () => {
  const A = '11111111-1111-1111-1111-111111111111';
  const X = '22222222-2222-2222-2222-222222222222';
  let f: AudienceFilterForm = { ...EMPTY_AUDIENCE_FILTER_FORM, tagMode: 'all' };
  f = pick(f, 'tagSel', A);
  f = pick(f, 'tagNone', X);
  const pickerPayload = JSON.parse(JSON.stringify(buildAudienceFilter(f)));
  // الحمولة كما كانت تنتجها واجهة الشرائح المسطّحة القديمة لنفس الاختيار حرفياً
  const legacyPayload = { tag_ids_all: [A], tag_ids_none: [X] };
  assert.deepEqual(pickerPayload, legacyPayload);
  const vPicker = validateAudienceFilter(pickerPayload);
  const vLegacy = validateAudienceFilter(legacyPayload);
  assert.ok(vPicker.ok && vLegacy.ok);
  if (vPicker.ok && vLegacy.ok) {
    const p1 = new SqlParams();
    const w1 = buildFilterWhere(vPicker.value, p1);
    const p2 = new SqlParams();
    const w2 = buildFilterWhere(vLegacy.value, p2);
    assert.deepEqual(w1, w2, 'أجزاء SQL للمطابقين متطابقة');
    assert.deepEqual(p1.list, p2.list, 'معاملات المطابقين متطابقة');
    const n1 = new SqlParams();
    const net1 = buildNetAudienceWhere(vPicker.value, DEFAULT_PROTECTION, n1);
    const n2 = new SqlParams();
    const net2 = buildNetAudienceWhere(vLegacy.value, DEFAULT_PROTECTION, n2);
    assert.equal(net1, net2, 'SQL الصافي (أساس عدّ المعاينة) متطابق');
    assert.deepEqual(n1.list, n2.list, 'معاملات الصافي متطابقة — عدّ المعاينة واحد');
    assert.ok(w1.join(' ').includes('public.contact_tags'), 'مطابقة الوسوم على روابط جهات الاتصال');
    assert.ok(p1.list.includes(A) && p1.list.includes(X), 'معرّفات الوسوم المختارة في المعاملات');
  }
});
check('منتقي الجمهور: scope=all يعرض كل النطاقات مجمّعة بتصنيفاتها، والمجهول في «عام»', () => {
  const cats: TagCategoryDef[] = [
    { key: 'marketing', name_ar: 'تسويق وحملات', sort_order: 9 },
    { key: 'req_type', name_ar: 'نوع الطلب', sort_order: 1 },
  ];
  const tags: CategorizedTag[] = [
    { id: '1', name: 'مهتم', scope: 'both', category_key: 'marketing' },
    { id: '2', name: 'حجز مؤكد', scope: 'conversation', category_key: 'req_type' },
    { id: '3', name: 'عميل مهم', scope: 'contact', category_key: null },
    { id: '4', name: 'وسم تجريبي', scope: 'contact', category_key: 'تصنيف-غير-موجود' },
  ];
  assert.equal(filterTagsByScope(tags, 'all').length, 4, 'لا وسم يُخفى في منشئ الجمهور');
  const groups = groupTagsByCategory(filterTagsByScope(tags, 'all'), cats);
  const byKey = new Map(groups.map((g) => [g.category.key, g.tags.map((t) => t.id)]));
  assert.deepEqual(byKey.get('marketing'), ['1']);
  assert.deepEqual(byKey.get('req_type'), ['2']);
  assert.deepEqual((byKey.get('general') || []).sort(), ['3', '4'], 'بلا تصنيف أو مجهول التصنيف ⇒ «عام»');
});
check('صفحة الحملات تستخدم منتقي الوسوم الموحّد للإدراج والاستبعاد — لا شرائح مسطّحة', () => {
  const page = readSrc('app/module/campaigns/page.tsx');
  assert.ok(page.includes("from '../../../components/tags/TagPicker'"), 'استيراد المنتقي الموحّد');
  assert.ok(page.includes('tagPicker(flt.tagSel'), 'منتقي الإدراج مربوط بـ tagSel');
  assert.ok(page.includes('tagPicker(flt.tagNone'), 'منتقي الاستبعاد مربوط بـ tagNone');
  assert.ok(page.includes('scope="all"'), 'المنتقي بنطاق «الكل» في منشئ الجمهور');
  assert.ok(!page.includes('tagChips'), 'حُذفت شرائح الوسوم المسطّحة نهائياً');
  assert.ok(page.includes("fetch('/api/tags/categories')"), 'التصنيفات من مصدرها الموحّد');
  assert.ok(page.includes('buildAudienceFilter'), 'بناء الحمولة من المكتبة النقية المختبرة');
  const picker = readSrc('components/tags/TagPicker.tsx');
  assert.ok(picker.includes("'all'"), 'المنتقي الموحّد يدعم نطاق «الكل»');
});

// ── إدارة الحملات (campaigns_admin): دوال نقية ──────────
const campRow = (id: string, approval: unknown, created_at: string): AdminCampaignRow => ({
  id,
  title: `حملة ${id}`,
  status: 'draft',
  throttle: { approval },
  recipients_count: 900,
  created_by: 'staff-1',
  created_at,
});
check('طابور الموافقات: المعلّقة فقط، الأقدم أولاً، والأسباب محفوظة', () => {
  const rows = [
    campRow('b', { status: 'pending', reasons: ['تجاوز العتبة'] }, '2026-11-24T10:00:00Z'),
    campRow('a', { status: 'pending', reasons: ['جمهور بارد'] }, '2026-11-24T08:00:00Z'),
    campRow('c', { status: 'approved' }, '2026-11-24T07:00:00Z'),
    campRow('d', null, '2026-11-24T06:00:00Z'),
    campRow('e', { status: 'rejected', note: 'x' }, '2026-11-24T05:00:00Z'),
  ];
  const pend = pendingApprovals(rows);
  assert.deepEqual(pend.map((r) => r.id), ['a', 'b']);
  assert.deepEqual(pend[0].approval.reasons, ['جمهور بارد']);
  assert.equal(pendingApprovals([]).length, 0);
});
check('التحقق من السقف اليومي يطابق حدود مسار الخطوط (0..100000 صحيح)', () => {
  assert.deepEqual(validateDailyCap('400'), { ok: true, value: 400 });
  assert.deepEqual(validateDailyCap(0), { ok: true, value: 0 });
  assert.deepEqual(validateDailyCap('100000'), { ok: true, value: 100000 });
  assert.equal(validateDailyCap('100001').ok, false);
  assert.equal(validateDailyCap('-5').ok, false);
  assert.equal(validateDailyCap('').ok, false);
  assert.equal(validateDailyCap('abc').ok, false);
  assert.deepEqual(validateDailyCap('250.6'), { ok: true, value: 251 });
});
check('رحلة السقف عبر مسار الخطوط القائم (وهمي): الحمولة تُبنى وتُطبَّق على الصف الصحيح فقط', () => {
  // محاكاة لعقد PATCH /api/lines: الحمولة {instance_name, daily_cap}
  const payload = buildCapPatch('sales-2', 450);
  assert.deepEqual(payload, { instance_name: 'sales-2', daily_cap: 450 });
  const fakeLines = [
    { instance_name: 'sales-1', daily_cap: 200, title_ar: 'المبيعات 1' },
    { instance_name: 'sales-2', daily_cap: 200, title_ar: 'المبيعات 2' },
  ];
  const after = fakeLines.map((r) => applyCapPatchToRow(r, payload));
  assert.equal(after[1].daily_cap, 450);
  assert.equal(after[0].daily_cap, 200);
  assert.equal(after[1].title_ar, 'المبيعات 2');
});
const suppRow = (id: string, name: string, phone: string): SuppressionRow => ({
  id,
  full_name: name,
  display_name: null,
  primary_phone_e164: phone,
  opt_out: true,
  created_at: '2026-11-20T00:00:00Z',
});
check('تصفية الاستثناءات بالاسم وبالرقم (تجاهل + والمسافات)', () => {
  const rows = [suppRow('1', 'أحمد الشامي', '+963 944 111 222'), suppRow('2', 'Sara Khoury', '+963955333444')];
  assert.equal(filterSuppressions(rows, '').length, 2);
  assert.deepEqual(filterSuppressions(rows, 'أحمد').map((r) => r.id), ['1']);
  assert.deepEqual(filterSuppressions(rows, '944111').map((r) => r.id), ['1']);
  assert.deepEqual(filterSuppressions(rows, 'sara').map((r) => r.id), ['2']);
  assert.equal(filterSuppressions(rows, 'غير موجود').length, 0);
});

// ── إدارة الحملات: عقود مصدرية ──────────────────────────
check('صفحة إدارة الحملات حقيقية: لا صفحة «قيد التطوير» وتحمل الأقسام الأربعة من مصادرها الحقيقية', () => {
  const page = readSrc('app/module/campaigns_admin/page.tsx');
  assert.ok(!page.includes('ComingSoonView'), 'لا مكوّن قيد التطوير');
  assert.ok(!page.includes('قيد التطوير والتجهيز'), 'لا شارة قيد التطوير');
  assert.ok(page.includes("user.permissions.includes('campaigns.manage')"), 'بوابة campaigns.manage في الواجهة');
  assert.ok(page.includes("from '../../../components/settings/CampaignProtectionSettings'"), 'سياسات الحماية من مصدرها الواحد');
  assert.ok(page.includes("fetch('/api/lines/diagnostics')"), 'صحة الخطوط من بيانات التشخيص');
  assert.ok(page.includes("method: 'PATCH'") && page.includes("fetch('/api/lines'"), 'تعديل السقف عبر مسار الخطوط القائم');
  assert.ok(page.includes("fetch('/api/campaigns/suppressions')"), 'الاستثناءات من مسارها');
  assert.ok(page.includes("decide(c, 'approve')") && page.includes("decide(c, 'reject')"), 'قرارات الموافقة عبر مسار الحملات');
  assert.ok(page.includes("JSON.stringify({ id: c.id, action })"), 'القرار يُرسل لمسار PATCH القائم');
  assert.ok(!/window\.(confirm|alert|prompt)/.test(page), 'لا حوارات متصفح أصلية');
});
check('مكوّن الحماية مصدر واحد: فرع الحماية في القنوات وصفحة الإدارة يستوردانه نفسه', () => {
  // الهيكلية 1.3/1.4: مركز الإعدادات القديم زال؛ بيت الحماية فرع
  // «حماية الحملات عند الإرسال» في /admin/channels، وصفحة إدارة
  // الحملات تستورد المكوّن نفسه بلا نسخ (ازدواج الاستضافة نفسه
  // مُبلَّغ للمنسق — حسم البيت الواحد قرار لوحة لا حارس).
  const channels = readSrc('app/admin/channels/page.tsx');
  assert.ok(channels.includes('<CampaignProtectionSettings />'), 'في فرع الحماية بقنوات التواصل');
  const settings = readSrc('app/settings/page.tsx');
  assert.ok(!settings.includes('CampaignProtectionSettings'), 'لا أثر له في بيت الموظف الشخصي');
  const page = readSrc('app/module/campaigns_admin/page.tsx');
  assert.ok(page.includes('<CampaignProtectionSettings />'), 'ومستورَد في صفحة الإدارة بلا نسخ');
});
check('مسار الاستثناءات يفرض campaigns.manage ويقرأ/يكتب opt_out الحقيقي ويدقّق الرفع والضبط', () => {
  const route = readSrc('app/api/campaigns/suppressions/route.ts');
  assert.ok(route.includes("requirePermission(req, 'campaigns.manage')"));
  assert.ok(route.includes('opt_out is true'), 'القائمة من العلم الحقيقي');
  assert.ok(route.includes('set opt_out = $2'), 'الكتابة على العلم نفسه');
  assert.ok(route.includes('campaign.suppression.add'));
  assert.ok(route.includes('campaign.suppression.release'));
  assert.ok(route.includes('writeAudit'));
});
check('الكتالوج يعكس الواقع: campaigns_admin صار live في RAW_MODULES ومرآة العقود', () => {
  const mock = readSrc('lib/mock-data.ts');
  const line = mock.split('\n').find((l) => l.includes("key: 'campaigns_admin'")) || '';
  assert.ok(line.includes("status: 'live'"), 'RAW_MODULES live');
  const contracts = fs.readFileSync(path.join(SRC, '..', '..', '..', 'packages', 'contracts', 'modules.json'), 'utf8');
  const entry = contracts.split('\n').find((l) => l.includes('"campaigns_admin"')) || '';
  assert.ok(entry.includes('"status":"live"'), 'contracts mirror live');
});

console.log(`\n✔ الحملات C-1 + TAGPICKER + إدارة الحملات: ${passed} فحصاً ناجحاً`);
