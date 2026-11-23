/**
 * اختبارات وحدة CSAT-1: آلة حالات اعتماد الحلّ (طلب ← اعتماد ⇒ محلولة
 * + إرسال؛ طلب ← رفض ⇒ عودة للعمل؛ اعتماد مزدوج مستحيل)، قواعد منع
 * الإزعاج (٧ أيام/قصيرة جداً/سبام/مجموعات)، الدرجة الموحّدة عبر
 * القوالب الخمسة وبقاءها عند تعديل التسميات، ومطابقة ردود الويب هوك.
 * التشغيل من جذر المستودع: node tests/csat/run.mjs
 */
import assert from 'node:assert/strict';
import {
  canDecide,
  canRequestResolution,
  conversationStatusAfterDecision,
  nextStatusAfterDecision,
} from '../../apps/hub-web/src/lib/csat/stateMachine';
import {
  CSAT_COOLDOWN_DAYS,
  CSAT_MIN_CLIENT_MESSAGES,
  evaluateCsatEligibility,
} from '../../apps/hub-web/src/lib/csat/eligibility';
import {
  CSAT_TEMPLATE_DEFS,
  normalizeCsatConfig,
  normalizedScoreFor,
  resolveTemplate,
  validateCsatConfigInput,
} from '../../apps/hub-web/src/lib/csat/templates';
import {
  extractInteractiveDisplayText,
  extractInteractiveReplyId,
  parseCsatReplyId,
  ratingReplyId,
  reasonReplyId,
} from '../../apps/hub-web/src/lib/csat/responseMatch';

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

// ─── آلة حالات طلب الحلّ ───
check('request allowed on an open conversation without a pending request', () => {
  assert.deepEqual(canRequestResolution({ conversationStatus: 'open', hasPendingRequest: false }), { ok: true });
  assert.deepEqual(canRequestResolution({ conversationStatus: 'in_progress', hasPendingRequest: false }), { ok: true });
});
check('request blocked when already resolved', () => {
  const r = canRequestResolution({ conversationStatus: 'resolved', hasPendingRequest: false });
  assert.equal(r.ok, false);
});
check('second request blocked while one is pending (no duplicates)', () => {
  const r = canRequestResolution({ conversationStatus: 'in_progress', hasPendingRequest: true });
  assert.equal(r.ok, false);
});
check('approve from pending → approved; reject from pending → rejected', () => {
  assert.equal(nextStatusAfterDecision('pending', 'approve'), 'approved');
  assert.equal(nextStatusAfterDecision('pending', 'reject'), 'rejected');
});
check('double-approve is impossible: decided requests accept no further decision', () => {
  assert.equal(nextStatusAfterDecision('approved', 'approve'), null);
  assert.equal(nextStatusAfterDecision('approved', 'reject'), null);
  assert.equal(nextStatusAfterDecision('rejected', 'approve'), null);
  assert.equal(nextStatusAfterDecision('rejected', 'reject'), null);
  assert.equal(canDecide('approved'), false);
  assert.equal(canDecide('rejected'), false);
  assert.equal(canDecide('pending'), true);
});
check('conversation outcome: approve ⇒ resolved, reject ⇒ back to in_progress', () => {
  assert.equal(conversationStatusAfterDecision('approve'), 'resolved');
  assert.equal(conversationStatusAfterDecision('reject'), 'in_progress');
});

// ─── قواعد منع الإزعاج ───
const NOW = new Date('2026-11-23T12:00:00Z');
const base = { isGroup: false, clientMessageCount: 5, tagKeys: [] as string[], lastSentAt: null, now: NOW };
check('eligible conversation sends', () => {
  assert.deepEqual(evaluateCsatEligibility(base), { send: true });
});
check('groups never receive a CSAT form', () => {
  assert.deepEqual(evaluateCsatEligibility({ ...base, isGroup: true }), { send: false, reason: 'group' });
});
check('very short conversations are skipped (threshold = 2 client messages)', () => {
  assert.equal(CSAT_MIN_CLIENT_MESSAGES, 2);
  assert.deepEqual(evaluateCsatEligibility({ ...base, clientMessageCount: 1 }), { send: false, reason: 'too_short' });
  assert.deepEqual(evaluateCsatEligibility({ ...base, clientMessageCount: 0 }), { send: false, reason: 'too_short' });
  assert.deepEqual(evaluateCsatEligibility({ ...base, clientMessageCount: 2 }), { send: true });
});
check('spam/blocked-flagged conversations are skipped (tag key or Arabic name)', () => {
  assert.deepEqual(evaluateCsatEligibility({ ...base, tagKeys: ['spam'] }), { send: false, reason: 'spam_flagged' });
  assert.deepEqual(evaluateCsatEligibility({ ...base, tagKeys: ['vip', 'محظور'] }), { send: false, reason: 'spam_flagged' });
  assert.deepEqual(evaluateCsatEligibility({ ...base, tagKeys: ['vip'] }), { send: true });
});
check('7-day per-client cooldown: inside skips, at/after boundary sends', () => {
  assert.equal(CSAT_COOLDOWN_DAYS, 7);
  const sixDays = new Date(NOW.getTime() - 6 * 86400000).toISOString();
  const sevenDays = new Date(NOW.getTime() - 7 * 86400000).toISOString();
  const eightDays = new Date(NOW.getTime() - 8 * 86400000).toISOString();
  assert.deepEqual(evaluateCsatEligibility({ ...base, lastSentAt: sixDays }), { send: false, reason: 'cooldown' });
  assert.deepEqual(evaluateCsatEligibility({ ...base, lastSentAt: sevenDays }), { send: true });
  assert.deepEqual(evaluateCsatEligibility({ ...base, lastSentAt: eightDays }), { send: true });
});

// ─── الدرجة الموحّدة عبر القوالب الخمسة ───
check('exactly 5 approved templates exist, tri_quick is the default active', () => {
  assert.equal(CSAT_TEMPLATE_DEFS.length, 5);
  assert.equal(normalizeCsatConfig(null).active, 'tri_quick');
});
check('every option of every template normalizes to its declared score/NPS', () => {
  for (const def of CSAT_TEMPLATE_DEFS) {
    for (const opt of def.options) {
      assert.deepEqual(normalizedScoreFor(def.key, opt.state), { score: opt.score, nps: opt.nps });
    }
  }
});
check('tri-state templates share the 5/3/1 scale (comparable across templates)', () => {
  for (const key of ['tri_quick', 'tri_reason', 'warm_close']) {
    assert.equal(normalizedScoreFor(key, 'excellent')?.score, 5);
    assert.equal(normalizedScoreFor(key, 'good')?.score, 3);
    assert.equal(normalizedScoreFor(key, 'bad')?.score, 1);
  }
});
check('stars template maps 5..1 stars to 5..1', () => {
  for (let s = 1; s <= 5; s++) assert.equal(normalizedScoreFor('stars5', `s${s}`)?.score, s);
});
check('NPS is stored separately: score null, category set', () => {
  assert.deepEqual(normalizedScoreFor('nps', 'promoter'), { score: null, nps: 'promoter' });
  assert.deepEqual(normalizedScoreFor('nps', 'passive'), { score: null, nps: 'passive' });
  assert.deepEqual(normalizedScoreFor('nps', 'detractor'), { score: null, nps: 'detractor' });
});
check('unknown template/state normalize to null (never a fabricated score)', () => {
  assert.equal(normalizedScoreFor('nope', 'excellent'), null);
  assert.equal(normalizedScoreFor('tri_quick', 'nope'), null);
});
check('edited labels never change normalized scores (labels are display-only)', () => {
  const cfg = normalizeCsatConfig({
    active: 'tri_quick',
    overrides: {
      tri_quick: { message: 'نص معدّل', labels: { excellent: 'رائعة جداً', good: 'مقبولة', bad: 'ضعيفة' } },
    },
  });
  const tpl = resolveTemplate(cfg);
  assert.equal(tpl.options.find((o) => o.state === 'excellent')?.label, 'رائعة جداً');
  assert.equal(tpl.message, 'نص معدّل');
  // الدرجة تُشتق من الحالة عبر المعرّف — التسمية المعدّلة لا أثر لها
  const parsed = parseCsatReplyId(ratingReplyId('tri_quick', 'excellent'));
  assert.deepEqual(parsed, { kind: 'rating', templateKey: 'tri_quick', state: 'excellent' });
  assert.equal(normalizedScoreFor('tri_quick', 'excellent')?.score, 5);
});
check('config input validation: bad active key rejected, garbage normalized to defaults', () => {
  assert.equal(validateCsatConfigInput({ active: 'nope' }).ok, false);
  assert.equal(validateCsatConfigInput('x').ok, false);
  const ok = validateCsatConfigInput({ active: 'nps', overrides: { nps: { labels: { promoter: 'أكيد' } } } });
  assert.equal(ok.ok, true);
  assert.deepEqual(normalizeCsatConfig({ active: 'bogus', overrides: 'x' }), { active: 'tri_quick', overrides: {} });
});
check('override labels for unknown states are dropped by normalization', () => {
  const cfg = normalizeCsatConfig({ overrides: { tri_quick: { labels: { ghost: 'شبح' } } } });
  assert.equal(cfg.overrides.tri_quick, undefined);
});

// ─── مطابقة ردود الويب هوك ───
check('extracts button reply id + display text from an Evolution payload', () => {
  const message = {
    buttonsResponseMessage: { selectedButtonId: 'csat|stars5|s4', selectedDisplayText: '⭐⭐⭐⭐ ٤ — جيدة' },
  };
  assert.equal(extractInteractiveReplyId(message), 'csat|stars5|s4');
  assert.equal(extractInteractiveDisplayText(message), '⭐⭐⭐⭐ ٤ — جيدة');
  assert.deepEqual(parseCsatReplyId(extractInteractiveReplyId(message)), {
    kind: 'rating', templateKey: 'stars5', state: 's4',
  });
});
check('extracts list reply id (stars + reason forms)', () => {
  const listMsg = { listResponseMessage: { title: 'بطء الرد', singleSelectReply: { selectedRowId: 'csatr|slow' } } };
  assert.equal(extractInteractiveReplyId(listMsg), 'csatr|slow');
  assert.deepEqual(parseCsatReplyId('csatr|slow'), { kind: 'reason', reasonKey: 'slow' });
  assert.equal(parseCsatReplyId(reasonReplyId('attitude'))?.kind, 'reason');
});
check('non-CSAT and malformed ids are ignored', () => {
  assert.equal(parseCsatReplyId('poll|123'), null);
  assert.equal(parseCsatReplyId('csat|tri_quick'), null);
  assert.equal(parseCsatReplyId('csat|tri_quick|unknown_state'), null);
  assert.equal(parseCsatReplyId('csat|unknown_tpl|excellent'), null);
  assert.equal(parseCsatReplyId('csatr|unknown_reason'), null);
  assert.equal(parseCsatReplyId(null), null);
  assert.equal(extractInteractiveReplyId({ conversation: 'أهلاً' }), null);
  assert.equal(extractInteractiveReplyId(null), null);
});
check('reason follow-up only exists on the tri_reason template', () => {
  const withReason = CSAT_TEMPLATE_DEFS.find((d) => d.key === 'tri_reason');
  assert.equal(withReason?.hasReasonFollowup, true);
  for (const d of CSAT_TEMPLATE_DEFS) {
    if (d.key !== 'tri_reason') assert.equal(d.hasReasonFollowup, false);
  }
  const tpl = resolveTemplate(normalizeCsatConfig({ active: 'tri_reason' }));
  assert.deepEqual(tpl.reasons.map((r) => r.key), ['slow', 'insufficient', 'attitude', 'other']);
});

console.log(`tests/csat: ${passed} passed`);
if (process.exitCode) console.error('tests/csat: FAILURES above');
