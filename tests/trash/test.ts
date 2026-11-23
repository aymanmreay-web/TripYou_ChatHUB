/**
 * اختبارات وحدة HUB-103: الاحتفاظ/أهلية التطهير، تأكيد الحذف بخطوتين،
 * قواعد الاستعادة، فحص المدير الأعلى، تقنيع IP، افتراضيات التحفيز، والتحقق.
 * التشغيل من جذر المستودع: node tests/trash/run.mjs
 */
import assert from 'node:assert/strict';
import {
  normalizeRetention,
  computePurgeAfter,
  daysUntilPurge,
  isPurgeEligible,
  shouldAutoPurge,
} from '../../apps/hub-web/src/lib/trash/retention';
import {
  isTokenExpired,
  tokenExpiry,
  hashesEqual,
  validatePurgeConfirmation,
  type PurgeTokenRecord,
} from '../../apps/hub-web/src/lib/trash/confirm';
import { canRestore, canPurgeState } from '../../apps/hub-web/src/lib/trash/restore';
import {
  canViewTrash,
  canRestoreTrash,
  canPurgeTrash,
  declaresTrashPermission,
} from '../../apps/hub-web/src/lib/trash/permissions';
import { validateTrashListQuery, isUuid, isMissingRelationError } from '../../apps/hub-web/src/lib/trash/validation';
import { maskIp, auditActionLabel, toAuditEntry } from '../../apps/hub-web/src/lib/audit/format';
import {
  DEFAULT_GAMIFICATION,
  normalizeGamification,
  validateGamificationInput,
} from '../../apps/hub-web/src/lib/settings/gamification';
import type { TrashItem } from '../../apps/hub-web/src/lib/trash/types';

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

const NOW = new Date('2026-11-23T12:00:00Z');
const mkItem = (partial: Partial<TrashItem>): TrashItem => ({
  id: '11111111-1111-1111-1111-111111111111',
  entity_type: 'conversation',
  entity_id: 'chat-1',
  chat_jid: '963900000000@s.whatsapp.net',
  title_snapshot: 'محادثة',
  summary: null,
  deleted_by: '22222222-2222-2222-2222-222222222222',
  deleted_at: '2026-11-20T12:00:00Z',
  delete_reason: null,
  purge_after: '2026-12-20T12:00:00Z',
  state: 'trashed',
  restored_by: null,
  restored_at: null,
  purged_by: null,
  purged_at: null,
  ...partial,
});

// ── الاحتفاظ والتطهير ─────────────────────────────────────
check('normalizeRetention: الافتراضي 30 يوماً وتطهير تلقائي معطّل', () => {
  assert.deepEqual(normalizeRetention(null), { retention_days: 30, auto_purge: false });
  assert.deepEqual(normalizeRetention({ retention_days: 45, auto_purge: 'yes' }), { retention_days: 30, auto_purge: false });
  assert.deepEqual(normalizeRetention({ retention_days: 7, auto_purge: true }), { retention_days: 7, auto_purge: true });
});
check('computePurgeAfter: الحذف + المدة، ومدة فاسدة ترجع لـ30', () => {
  assert.equal(computePurgeAfter(NOW, 30).toISOString(), '2026-12-23T12:00:00.000Z');
  assert.equal(computePurgeAfter(NOW, 7).toISOString(), '2026-11-30T12:00:00.000Z');
  assert.equal(computePurgeAfter(NOW, 999).toISOString(), '2026-12-23T12:00:00.000Z');
});
check('daysUntilPurge / isPurgeEligible', () => {
  assert.equal(daysUntilPurge('2026-12-20T12:00:00Z', NOW), 27);
  assert.equal(daysUntilPurge(null, NOW), null);
  assert.equal(isPurgeEligible(mkItem({ purge_after: '2026-11-22T12:00:00Z' }), NOW), true);
  assert.equal(isPurgeEligible(mkItem({}), NOW), false);
  assert.equal(isPurgeEligible(mkItem({ state: 'restored', purge_after: '2026-11-22T12:00:00Z' }), NOW), false);
});
check('shouldAutoPurge: لا يعمل أبداً ما لم يُفعَّل صراحة', () => {
  const due = mkItem({ purge_after: '2026-11-22T12:00:00Z' });
  assert.equal(shouldAutoPurge(due, { retention_days: 30, auto_purge: false }, NOW), false);
  assert.equal(shouldAutoPurge(due, { retention_days: 30, auto_purge: true }, NOW), true);
  assert.equal(shouldAutoPurge(mkItem({}), { retention_days: 30, auto_purge: true }, NOW), false);
});

// ── تأكيد الحذف النهائي بخطوتين ────────────────────────────
const record: PurgeTokenRecord = {
  token_hash: 'abc123',
  item_id: 'item-1',
  staff_id: 'boss',
  expires_at: '2026-11-23T12:10:00Z',
};
check('validatePurgeConfirmation: النجاح يتطلب كلمة «حذف» + رمزاً صالحاً', () => {
  const ok = validatePurgeConfirmation({ typed: 'حذف', tokenHash: 'abc123', record, itemId: 'item-1', staffId: 'boss', now: NOW });
  assert.equal(ok.ok, true);
});
check('validatePurgeConfirmation: كلمة خاطئة أو ناقصة تُرفض', () => {
  assert.equal(validatePurgeConfirmation({ typed: 'حذ', tokenHash: 'abc123', record, itemId: 'item-1', staffId: 'boss', now: NOW }).ok, false);
  assert.equal(validatePurgeConfirmation({ typed: 'delete', tokenHash: 'abc123', record, itemId: 'item-1', staffId: 'boss', now: NOW }).ok, false);
  assert.equal(validatePurgeConfirmation({ typed: '', tokenHash: 'abc123', record, itemId: 'item-1', staffId: 'boss', now: NOW }).ok, false);
});
check('validatePurgeConfirmation: رمز منتهٍ/لغير الموظف/لغير العنصر يُرفض', () => {
  assert.equal(validatePurgeConfirmation({ typed: 'حذف', tokenHash: 'abc123', record, itemId: 'item-1', staffId: 'boss', now: new Date('2026-11-23T12:11:00Z') }).ok, false);
  assert.equal(validatePurgeConfirmation({ typed: 'حذف', tokenHash: 'abc123', record, itemId: 'item-1', staffId: 'other', now: NOW }).ok, false);
  assert.equal(validatePurgeConfirmation({ typed: 'حذف', tokenHash: 'abc123', record, itemId: 'item-2', staffId: 'boss', now: NOW }).ok, false);
  assert.equal(validatePurgeConfirmation({ typed: 'حذف', tokenHash: 'zzz999', record, itemId: 'item-1', staffId: 'boss', now: NOW }).ok, false);
  assert.equal(validatePurgeConfirmation({ typed: 'حذف', tokenHash: null, record: null, itemId: 'item-1', staffId: 'boss', now: NOW }).ok, false);
});
check('tokenExpiry = 10 دقائق، وisTokenExpired فشل آمن عند تاريخ فاسد', () => {
  assert.equal(tokenExpiry(NOW).toISOString(), '2026-11-23T12:10:00.000Z');
  assert.equal(isTokenExpired({ expires_at: 'not-a-date' }, NOW), true);
  assert.equal(isTokenExpired({ expires_at: '2026-11-23T12:10:00Z' }, NOW), false);
});
check('hashesEqual: تطابق صارم وطول مختلف مرفوض', () => {
  assert.equal(hashesEqual('abc', 'abc'), true);
  assert.equal(hashesEqual('abc', 'abd'), false);
  assert.equal(hashesEqual('abc', 'abcd'), false);
  assert.equal(hashesEqual('', ''), false);
});

// ── قواعد الاستعادة والتطهير (تعارض) ───────────────────────
check('canRestore: في السلة فقط؛ المستعاد والمحذوف نهائياً تعارض', () => {
  assert.equal(canRestore(mkItem({})).ok, true);
  assert.equal(canRestore(mkItem({ state: 'restored' })).ok, false);
  const purged = canRestore(mkItem({ state: 'purged' }));
  assert.equal(purged.ok, false);
  if (!purged.ok) assert.match(purged.error, /نهائياً/);
});
check('canPurgeState: لا تطهير لمستعاد أو محذوف أصلاً', () => {
  assert.equal(canPurgeState(mkItem({})).ok, true);
  assert.equal(canPurgeState(mkItem({ state: 'restored' })).ok, false);
  assert.equal(canPurgeState(mkItem({ state: 'purged' })).ok, false);
});

// ── صلاحيات المدير الأعلى ──────────────────────────────────
check('صلاحيات السلة: المدير الأعلى وحده — صلاحية trash.* بلا isSuper لا تكفي', () => {
  const superAdmin = { isSuper: true, permissions: [] as string[] };
  const adminWithPerms = { isSuper: false, permissions: ['trash.view', 'trash.restore', 'trash.purge'] };
  const plain = { isSuper: false, permissions: [] as string[] };
  assert.equal(canViewTrash(superAdmin), true);
  assert.equal(canRestoreTrash(superAdmin), true);
  assert.equal(canPurgeTrash(superAdmin), true);
  assert.equal(canViewTrash(adminWithPerms), false);
  assert.equal(canPurgeTrash(adminWithPerms), false);
  assert.equal(canViewTrash(plain), false);
  // declaresTrashPermission للتوثيق فقط
  assert.equal(declaresTrashPermission(adminWithPerms, 'trash.view'), true);
  assert.equal(declaresTrashPermission(plain, 'trash.view'), false);
});

// ── تقنيع IP وتنسيق التدقيق ────────────────────────────────
check('maskIp: IPv4 وIPv6 مقنّعان، والفاسد مخفي بالكامل', () => {
  assert.equal(maskIp('192.168.1.25'), '192.168.••.••');
  assert.equal(maskIp('2001:db8:85a3:1234:5678:8a2e:0370:7334'), '2001:db8:••••:••••');
  assert.equal(maskIp('garbage'), '••••');
  assert.equal(maskIp(null), null);
  assert.equal(maskIp(''), null);
});
check('toAuditEntry: يقنّع IP ويحوّل detail النصي لكائن', () => {
  const e = toAuditEntry({ id: '5', actor_id: 'a', action: 'trash.purge', target_type: 'conversation', target_id: 'c1', detail: '{"x":1}', ip: '10.0.0.9', at: '2026-11-23T00:00:00Z' });
  assert.equal(e.ip_masked, '10.0.••.••');
  assert.deepEqual(e.detail, { x: 1 });
  assert.equal(auditActionLabel('trash.purge'), 'حذف نهائي من السلة');
});

// ── التحفيز: افتراضيات وتطبيع وتحقق ────────────────────────
check('DEFAULT_GAMIFICATION: الثلاثة معطّلة', () => {
  assert.deepEqual(DEFAULT_GAMIFICATION, { show_satisfaction: false, show_leaderboards: false, show_badges: false });
  assert.deepEqual(normalizeGamification(null), DEFAULT_GAMIFICATION);
  assert.deepEqual(normalizeGamification({ show_badges: 'yes' }), DEFAULT_GAMIFICATION);
  assert.deepEqual(normalizeGamification({ show_badges: true }), { ...DEFAULT_GAMIFICATION, show_badges: true });
});
check('validateGamificationInput: قيم غير منطقية مرفوضة', () => {
  assert.equal(validateGamificationInput(null).ok, false);
  assert.equal(validateGamificationInput({ show_badges: 1 }).ok, false);
  const ok = validateGamificationInput({ show_satisfaction: true });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.value, { show_satisfaction: true, show_leaderboards: false, show_badges: false });
});

// ── تحقق مدخلات القائمة وأخطاء الجدول الغائب ───────────────
check('validateTrashListQuery: نوع/حالة فاسدة مرفوضة والترقيم محدود', () => {
  assert.equal(validateTrashListQuery(new URLSearchParams('entity_type=bogus')).ok, false);
  assert.equal(validateTrashListQuery(new URLSearchParams('state=nope')).ok, false);
  const ok = validateTrashListQuery(new URLSearchParams('entity_type=task&page_size=500'));
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.value.page_size, 100);
});
check('isUuid / isMissingRelationError', () => {
  assert.equal(isUuid('11111111-1111-1111-1111-111111111111'), true);
  assert.equal(isUuid('abc'), false);
  assert.equal(isMissingRelationError({ code: '42P01' }), true);
  assert.equal(isMissingRelationError(new Error('relation "hub.trash_registry" does not exist')), true);
  assert.equal(isMissingRelationError(new Error('connection refused')), false);
});

console.log(`tests/trash: ${passed} passed${process.exitCode ? ' (with failures)' : ''}`);
