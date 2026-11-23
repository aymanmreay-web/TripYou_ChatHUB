/**
 * اختبارات ATT-1: صيغة الخمول (إغلاق بأثر رجعي)، الورديات الحاكمة من
 * الإسنادات المتعددة (التخصيص يغلب القالب، العبور الليلي، الحر)،
 * أحكام التأخر/الغياب ضد سماح الوردية نفسها، كشف التعارض، وحدّ اليوم
 * بالمنطقة الفعّالة (دمشق مقابل تجاوز شخصي).
 * التشغيل من جذر المستودع: node tests/attendance/run.mjs
 */
import assert from 'node:assert/strict';
import {
  buildSegments,
  dailyTargetMinutes,
  findOverlaps,
  governingShifts,
  judgeFreeCompletion,
  judgeShift,
  localWeekday,
  mergeAssignment,
  netMinutesOf,
  presenceState,
  summarizeDay,
} from '../../apps/hub-web/src/lib/attendance/engine';
import {
  normalizeWorkTime,
  resolveEffectiveTimezone,
  validateWorkTimeInput,
} from '../../apps/hub-web/src/lib/attendance/settings';
import {
  DEFAULT_SHIFT_TEMPLATES,
  validateAssignmentInput,
  validateTemplateInput,
} from '../../apps/hub-web/src/lib/attendance/templates';
import type {
  ShiftAssignment,
  ShiftTemplate,
} from '../../apps/hub-web/src/lib/attendance/types';
import { addLocalDays, startOfDayInTz, zonedTimeToUtc } from '../../apps/hub-web/src/lib/tasks/dates';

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

const DAM = 'Asia/Damascus'; // UTC+3 في نوفمبر
const MIN = 60_000;
// ظهر الاثنين 2026-11-23 بتوقيت دمشق (أيّ يوم أسبوع كان — يُشتق ديناميكياً)
const NOON = zonedTimeToUtc(2026, 11, 23, 12, 0, DAM);
const WD = localWeekday(NOON, DAM);
const DAY_START = startOfDayInTz(NOON, DAM).getTime();
const DAY_END = DAY_START + 86_400_000;
const at = (h: number, m = 0) => DAY_START + (h * 60 + m) * MIN; // لحظة داخل اليوم المحلي

const tpl = (patch: Partial<ShiftTemplate>): ShiftTemplate => ({
  id: 't1',
  name: 'وردية',
  mode: 'fixed',
  start_time: '09:00',
  end_time: '17:00',
  target_net_minutes: null,
  window_start: null,
  window_end: null,
  peak_start: null,
  peak_end: null,
  breaks: [{ label: 'غداء', minutes: 60, paid: false }],
  late_grace_minutes: 10,
  ...patch,
});
const asg = (patch: Partial<ShiftAssignment>): ShiftAssignment => ({
  id: 'a1',
  staff_id: 's1',
  template_id: 't1',
  days: [WD],
  override: null,
  active_from: null,
  active_to: null,
  ...patch,
});

// ─── صيغة الخمول ────────────────────────────────────────────────────

check('الخمول: الفجوة تُستبعد كاملة والمقطع يُغلق عند آخر نشاط نفسه', () => {
  // عيّنات نشاط كل 4 دقائق (الإنتاج يعيّن كل ≤5 ثوانٍ) حتى 10:20، ثم صمت حتى 11:30
  const pts = [at(10, 0), at(10, 4), at(10, 8), at(10, 12), at(10, 16), at(10, 20), at(11, 30), at(11, 34), at(11, 38)];
  const spans = [{ startMs: at(10, 0), endMs: at(12, 0) }];
  const r = buildSegments(pts, spans, 5, DAY_START, DAY_END);
  assert.equal(r.segments.length, 2);
  assert.equal(r.segments[0].endMs, at(10, 20)); // لا عند لحظة اكتشاف الغياب
  assert.equal(r.activeMinutes, 28); // 20 + 8 فقط — لا ثانية من الفجوة
  assert.equal(r.connectedMinutes, 120);
  assert.equal(r.idleMinutes, 92);
});

check('الخمول: العتبة من الإعدادات — نفس النقاط تندمج بعتبة أكبر', () => {
  const pts = [at(10, 0), at(10, 20), at(10, 40)];
  const spans = [{ startMs: at(10, 0), endMs: at(11, 0) }];
  const split = buildSegments(pts, spans, 5, DAY_START, DAY_END);
  assert.equal(split.segments.length, 3);
  assert.equal(split.activeMinutes, 0);
  const merged = buildSegments(pts, spans, 30, DAY_START, DAY_END);
  assert.equal(merged.segments.length, 1);
  assert.equal(merged.activeMinutes, 40);
});

check('الخمول: دمج تبويبين — لحظات متداخلة من مصدرين تُبنى كمقاطع واحدة', () => {
  const tabA = [at(9, 0), at(9, 4), at(9, 30)];
  const tabB = [at(9, 2), at(9, 8), at(9, 33)];
  const spans = [
    { startMs: at(9, 0), endMs: at(9, 20) },
    { startMs: at(9, 1), endMs: at(9, 40) }, // جلسة تبويب ثانٍ متداخلة
  ];
  const r = buildSegments([...tabA, ...tabB], spans, 5, DAY_START, DAY_END);
  assert.equal(r.connectedMinutes, 40); // اتحاد الجلستين لا مجموعهما
  assert.equal(r.segments.length, 2);
  assert.equal(r.activeMinutes, 11); // 9:00–9:08 + 9:30–9:33
});

check('الخمول: نشاط خارج الجلسات لا يُحتسب، والقصّ بحدود اليوم يمنع تسرّب أمس', () => {
  const pts = [at(8, 0), at(10, 0), at(10, 3)];
  const spans = [{ startMs: at(10, 0), endMs: at(10, 30) }];
  const r = buildSegments(pts, spans, 5, DAY_START, DAY_END);
  assert.equal(r.activeMinutes, 3);
  // جلسة عابرة لمنتصف الليل: تُشطر عند حدّ اليوم
  const cross = buildSegments(
    [DAY_START - 30 * MIN, DAY_START + 30 * MIN],
    [{ startMs: DAY_START - 60 * MIN, endMs: DAY_START + 60 * MIN }],
    90,
    DAY_START,
    DAY_END
  );
  assert.equal(cross.connectedMinutes, 60); // نصفها فقط داخل اليوم
});

check('الحضور اللحظي: نشط/خامل/غير متصل بالعتبة', () => {
  const now = at(12, 0);
  assert.equal(presenceState(true, now - 3 * MIN, 5, now), 'active');
  assert.equal(presenceState(true, now - 9 * MIN, 5, now), 'idle');
  assert.equal(presenceState(false, now, 5, now), 'offline');
});

// ─── الورديات الحاكمة ───────────────────────────────────────────────

check('الحاكمة: إسنادان لأيام مختلفة — يحكم إسناد اليوم فقط', () => {
  const other = (WD + 1) % 7;
  const gov = governingShifts(
    [tpl({})],
    [asg({ id: 'a1', days: [WD] }), asg({ id: 'a2', days: [other] })],
    's1',
    NOON,
    DAM
  );
  assert.equal(gov.length, 1);
  assert.equal(gov[0].shift.assignment_id, 'a1');
});

check('الحاكمة: ورديتان في اليوم نفسه — الهدف مجموع صافيهما', () => {
  const morning = tpl({ id: 'tm', name: 'صباحية', start_time: '09:00', end_time: '13:00', breaks: [] });
  const evening = tpl({ id: 'te', name: 'مسائية', start_time: '17:00', end_time: '21:00', breaks: [] });
  const gov = governingShifts(
    [morning, evening],
    [asg({ id: 'a1', template_id: 'tm' }), asg({ id: 'a2', template_id: 'te' })],
    's1',
    NOON,
    DAM
  );
  assert.equal(gov.length, 2);
  assert.equal(dailyTargetMinutes(gov), 480);
});

check('الحاكمة: التخصيص الفردي يغلب القالب (بدء وسماح وصافي)', () => {
  const gov = governingShifts(
    [tpl({})],
    [asg({ override: { start_time: '10:00', late_grace_minutes: 30 } })],
    's1',
    NOON,
    DAM
  );
  assert.equal(gov.length, 1);
  assert.equal(gov[0].startMs, at(10, 0));
  assert.equal(gov[0].shift.late_grace_minutes, 30);
  assert.equal(gov[0].netMinutes, 7 * 60 - 60); // 10:00–17:00 ناقص غداء غير مدفوع
});

check('الحاكمة: مزيج محدد + حر لنفس الموظف في اليوم نفسه', () => {
  const fixed = tpl({ id: 'tf', start_time: '09:00', end_time: '13:00', breaks: [] });
  const free = tpl({ id: 'tr', mode: 'free', start_time: null, end_time: null, target_net_minutes: 240, window_start: '15:00', window_end: '20:00', breaks: [] });
  const gov = governingShifts(
    [fixed, free],
    [asg({ id: 'a1', template_id: 'tf' }), asg({ id: 'a2', template_id: 'tr' })],
    's1',
    NOON,
    DAM
  );
  assert.equal(gov.length, 2);
  assert.equal(dailyTargetMinutes(gov), 240 + 240);
});

check('الحاكمة: الليلية العابرة — نسخة أمس تحكم فجر اليوم ولا تدخل هدفه', () => {
  const night = tpl({ id: 'tn', name: 'ليلية', start_time: '22:00', end_time: '06:00', breaks: [] });
  const yesterday = addLocalDays(NOON, -1, DAM);
  const yWd = localWeekday(yesterday, DAM);
  const gov = governingShifts([night], [asg({ id: 'a1', template_id: 'tn', days: [yWd] })], 's1', NOON, DAM);
  const spill = gov.find((g) => g.spillsFromYesterday);
  assert.ok(spill, 'نسخة ممتدة من أمس موجودة');
  assert.equal(spill!.endMs, at(6, 0));
  assert.equal(dailyTargetMinutes(gov), 0); // صافيها يُحسب ليوم بدئها
  // وإسناد اليوم نفسه يبدأ 22:00 الليلة
  const gov2 = governingShifts([night], [asg({ id: 'a2', template_id: 'tn', days: [WD] })], 's1', NOON, DAM);
  assert.equal(gov2.length, 1);
  assert.equal(gov2[0].startMs, at(22, 0));
  assert.equal(gov2[0].endMs, at(22, 0) + 8 * 60 * MIN);
});

check('الحاكمة: نطاق سريان الإسناد يُحترم', () => {
  const key = '2026-11-23';
  const before = governingShifts([tpl({})], [asg({ active_from: '2026-11-24' })], 's1', NOON, DAM);
  assert.equal(before.length, 0);
  const inside = governingShifts([tpl({})], [asg({ active_from: key, active_to: key })], 's1', NOON, DAM);
  assert.equal(inside.length, 1);
});

check('الصافي: البريك المدفوع لا يُخصم وغير المدفوع يُخصم', () => {
  const merged = mergeAssignment(
    tpl({ breaks: [{ label: 'أ', minutes: 30, paid: true }, { label: 'ب', minutes: 45, paid: false }] }),
    asg({})
  );
  assert.equal(netMinutesOf(merged), 480 - 45);
});

// ─── التأخر والغياب ────────────────────────────────────────────────

const govOne = () => governingShifts([tpl({})], [asg({})], 's1', NOON, DAM)[0];

check('التأخر: حضور ضمن السماح = في الوقت', () => {
  const v = judgeShift(govOne(), [at(9, 7)], at(12, 0));
  assert.equal(v.kind, 'on_time');
  assert.equal(v.lateMinutes, 0);
});

check('التأخر: يُقاس من بداية وردية اليوم + سماحها هي', () => {
  const v = judgeShift(govOne(), [at(9, 25)], at(12, 0));
  assert.equal(v.kind, 'late');
  assert.equal(v.lateMinutes, 15); // 9:25 − (9:00 + 10)
});

check('الغياب: لا نشاط داخل النافذة وانتهت — ونشاط قبلها لا يُنقذ', () => {
  const v = judgeShift(govOne(), [at(8, 30)], at(18, 0));
  assert.equal(v.kind, 'absent');
  const pending = judgeShift(govOne(), [], at(12, 0));
  assert.equal(pending.kind, 'pending');
  const upcoming = judgeShift(govOne(), [], at(8, 0));
  assert.equal(upcoming.kind, 'upcoming');
});

check('الحر: لا حكم تأخر — حضور فقط، واكتمال الهدف بحكم منفصل', () => {
  const free = tpl({ id: 'tr', mode: 'free', start_time: null, end_time: null, target_net_minutes: 240, window_start: '08:00', window_end: '22:00', breaks: [] });
  const gov = governingShifts([free], [asg({ template_id: 'tr' })], 's1', NOON, DAM)[0];
  const v = judgeShift(gov, [at(15, 0)], at(16, 0));
  assert.equal(v.kind, 'present_free');
  assert.equal(judgeFreeCompletion(gov, v, 300).kind, 'met_free');
  assert.equal(judgeFreeCompletion(gov, v, 100).kind, 'present_free');
  const absent = judgeShift(gov, [], at(23, 0));
  assert.equal(absent.kind, 'absent');
});

// ─── التعارض ────────────────────────────────────────────────────────

check('التعارض: تداخل جزئي في يوم مشترك يُكشف بمدته', () => {
  const a = tpl({ id: 'ta', start_time: '09:00', end_time: '13:00', breaks: [] });
  const b = tpl({ id: 'tb', start_time: '12:00', end_time: '15:00', breaks: [] });
  const w = findOverlaps([a, b], [asg({ id: 'a1', template_id: 'ta' }), asg({ id: 'a2', template_id: 'tb' })]);
  assert.equal(w.length, 1);
  assert.equal(w[0].overlap_minutes, 60);
});

check('التعارض: تلامس بلا تداخل وأيام مختلفة = لا تحذير', () => {
  const a = tpl({ id: 'ta', start_time: '09:00', end_time: '13:00', breaks: [] });
  const b = tpl({ id: 'tb', start_time: '13:00', end_time: '17:00', breaks: [] });
  assert.equal(findOverlaps([a, b], [asg({ id: 'a1', template_id: 'ta' }), asg({ id: 'a2', template_id: 'tb' })]).length, 0);
  const otherDay = findOverlaps(
    [a, b],
    [asg({ id: 'a1', template_id: 'ta', days: [WD] }), asg({ id: 'a2', template_id: 'tb', days: [(WD + 2) % 7] })]
  );
  assert.equal(otherDay.length, 0);
});

check('التعارض: ليلية عابرة تصطدم بوردية فجر اليوم التالي', () => {
  const night = tpl({ id: 'tn', start_time: '22:00', end_time: '06:00', breaks: [] });
  const dawn = tpl({ id: 'td', start_time: '05:00', end_time: '09:00', breaks: [] });
  const w = findOverlaps(
    [night, dawn],
    [asg({ id: 'a1', template_id: 'tn', days: [WD] }), asg({ id: 'a2', template_id: 'td', days: [(WD + 1) % 7] })]
  );
  assert.equal(w.length, 1);
  assert.equal(w[0].overlap_minutes, 60); // 05:00–06:00
});

check('التعارض: حر بلا نافذة لا يُفحص زمنياً، وحر بنافذة يُفحص', () => {
  const fixed = tpl({ id: 'tf', start_time: '09:00', end_time: '17:00', breaks: [] });
  const freeNoWin = tpl({ id: 'tr', mode: 'free', start_time: null, end_time: null, target_net_minutes: 240, window_start: null, window_end: null, breaks: [] });
  assert.equal(
    findOverlaps([fixed, freeNoWin], [asg({ id: 'a1', template_id: 'tf' }), asg({ id: 'a2', template_id: 'tr' })]).length,
    0
  );
  const freeWin = tpl({ ...freeNoWin, window_start: '16:00', window_end: '20:00' });
  const w = findOverlaps([fixed, freeWin], [asg({ id: 'a1', template_id: 'tf' }), asg({ id: 'a2', template_id: 'tr' })]);
  assert.equal(w.length, 1);
  assert.equal(w[0].overlap_minutes, 60);
});

// ─── المنطقة الزمنية وحدّ اليوم ────────────────────────────────────

check('المنطقة: التجاوز الشخصي يغلب العام، والفاسد يسقط للملاذ', () => {
  assert.equal(resolveEffectiveTimezone('America/New_York', 'Asia/Damascus'), 'America/New_York');
  assert.equal(resolveEffectiveTimezone(null, 'Asia/Riyadh'), 'Asia/Riyadh');
  assert.equal(resolveEffectiveTimezone('Bogus/Zone', null), 'Asia/Damascus');
  assert.equal(resolveEffectiveTimezone(null, null), 'Asia/Damascus');
});

check('حدّ اليوم: نفس الجلسة تُنسب ليومين مختلفين بدمشق مقابل نيويورك', () => {
  // جلسة 20:30Z–22:30Z في 2026-11-23
  const span = { startMs: Date.parse('2026-11-23T20:30:00Z'), endMs: Date.parse('2026-11-23T22:30:00Z') };
  const pts = [span.startMs, span.endMs - 1];
  const damDay = startOfDayInTz(new Date('2026-11-24T10:00:00Z'), DAM); // يوم 24 بدمشق يبدأ 23rd 21:00Z
  const rDam = summarizeDay([], pts, [span], 5, damDay.getTime(), damDay.getTime() + 86_400_000);
  assert.equal(rDam.connectedMinutes, 90); // 21:00Z–22:30Z فقط داخل يوم دمشق
  const nyDay = startOfDayInTz(new Date('2026-11-23T15:00:00Z'), 'America/New_York');
  const rNy = summarizeDay([], pts, [span], 5, nyDay.getTime(), nyDay.getTime() + 86_400_000);
  assert.equal(rNy.connectedMinutes, 120); // الجلسة كاملة داخل يوم نيويورك
});

check('إعدادات زمن العمل: تطبيع العتبة والمنطقة والتحقق', () => {
  assert.equal(normalizeWorkTime({ idle_pause_minutes: 99 }).idle_pause_minutes, 30);
  assert.equal(normalizeWorkTime({ idle_pause_minutes: 1 }).idle_pause_minutes, 2);
  assert.equal(normalizeWorkTime({ timezone: 'Bogus/Zone' }).timezone, 'Asia/Damascus');
  assert.equal(normalizeWorkTime(null).idle_pause_minutes, 5);
  assert.equal(validateWorkTimeInput({ idle_pause_minutes: 45 }).ok, false);
  assert.equal(validateWorkTimeInput({ timezone: 'Asia/Dubai', idle_pause_minutes: 7 }).ok, true);
});

// ─── التحقق من المدخلات والقوالب الافتراضية ────────────────────────

check('القوالب الافتراضية السبعة المعتمدة بأسمائها وصافي الصباحية', () => {
  assert.equal(DEFAULT_SHIFT_TEMPLATES.length, 7);
  assert.deepEqual(
    DEFAULT_SHIFT_TEMPLATES.map((t) => t.name),
    ['الصباحية', 'المبكرة', 'المسائية', 'الليلية', 'النهارية الكاملة', 'المرن', 'جزئي']
  );
  const morning = DEFAULT_SHIFT_TEMPLATES[0];
  assert.equal(netMinutesOf(mergeAssignment(morning, asg({ template_id: morning.id }))), 420);
  const night = DEFAULT_SHIFT_TEMPLATES[3];
  assert.equal(netMinutesOf(mergeAssignment(night, asg({ template_id: night.id }))), 420); // 8h − 60
});

check('تحقق القالب: محدد بلا أوقات يفشل، وبريكات فوق 4 تفشل، وحر بهدف ينجح', () => {
  assert.equal(validateTemplateInput({ name: 'س', mode: 'fixed' }).ok, false);
  assert.equal(
    validateTemplateInput({
      name: 'س', mode: 'fixed', start_time: '09:00', end_time: '17:00',
      breaks: [1, 2, 3, 4, 5].map((i) => ({ label: 'ب', minutes: 10, paid: false })),
    }).ok,
    false
  );
  const free = validateTemplateInput({ name: 'مرن', mode: 'free', target_net_minutes: 300 });
  assert.equal(free.ok, true);
});

check('الذروة الإلزامية: نشاط داخلها يُسقط العلامة وغيابه بعد انتهائها يرفعها', () => {
  const free = tpl({ id: 'tp', mode: 'free', start_time: null, end_time: null, target_net_minutes: 240, window_start: '08:00', window_end: '22:00', peak_start: '11:00', peak_end: '14:00', breaks: [] });
  const gov = governingShifts([free], [asg({ template_id: 'tp' })], 's1', NOON, DAM)[0];
  assert.equal(gov.peakStartMs, at(11, 0));
  assert.equal(gov.peakEndMs, at(14, 0));
  // نشاط في النافذة لكن خارج الذروة، والحكم بعد انتهاء الذروة
  const missed = judgeShift(gov, [at(9, 0), at(16, 0)], at(18, 0));
  assert.equal(missed.kind, 'present_free');
  assert.equal(missed.peakMissed, true);
  // نشاط داخل الذروة
  const hit = judgeShift(gov, [at(12, 30)], at(18, 0));
  assert.equal(hit.peakMissed, false);
  // الذروة لم تنتهِ بعد: لا علامة مهما كان
  const early = judgeShift(gov, [at(9, 0)], at(12, 0));
  assert.equal(early.peakMissed, false);
});

check('الذروة الإلزامية: تخصيص الإسناد يغلب ذروة القالب', () => {
  const free = tpl({ id: 'tp', mode: 'free', start_time: null, end_time: null, target_net_minutes: 240, window_start: '08:00', window_end: '22:00', peak_start: '11:00', peak_end: '14:00', breaks: [] });
  const gov = governingShifts([free], [asg({ template_id: 'tp', override: { peak_start: '18:00', peak_end: '20:00' } })], 's1', NOON, DAM)[0];
  assert.equal(gov.peakStartMs, at(18, 0));
  assert.equal(gov.peakEndMs, at(20, 0));
});

check('تحقق القالب: ذروة ناقصة أو خارج النافذة تفشل، وداخلها تنجح', () => {
  const base = { name: 'مرن', mode: 'free', target_net_minutes: 300, window_start: '08:00', window_end: '22:00' };
  assert.equal(validateTemplateInput({ ...base, peak_start: '11:00' }).ok, false);
  assert.equal(validateTemplateInput({ ...base, peak_start: '06:00', peak_end: '09:00' }).ok, false);
  const ok = validateTemplateInput({ ...base, peak_start: '11:00', peak_end: '14:00' });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.peak_start, '11:00');
    assert.equal(ok.value.peak_end, '14:00');
  }
});

check('تحقق الإسناد: أيام فارغة تفشل والتكرار يُزال', () => {
  assert.equal(validateAssignmentInput({ staff_id: 's', template_id: 't', days: [] }).ok, false);
  const ok = validateAssignmentInput({ staff_id: 's', template_id: 't', days: [1, 1, 3] });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.value.days, [1, 3]);
});

console.log(`attendance: ${passed} checks passed`);
