import assert from 'node:assert/strict';
import { DEFAULT_COMPANY_PREFERENCE, sanitizeConfigPatch, mergePreference } from '../../apps/hub-web/src/design-system/types/appearancePreference';
import { safeSenderName } from '../../apps/hub-web/src/lib/inbox/dmDedupe';
let passed = 0;
function check(name: string, fn: () => void) { try { fn(); passed++; } catch (e: any) { console.error(`x ${name}: ${e.message}`); process.exitCode = 1; } }
check('defaults auto-fit on, mockup widths, standard row', () => {
  const c = DEFAULT_COMPANY_PREFERENCE.config;
  assert.equal(c.listAutoFit, true); assert.equal(c.listManualWidth, 340);
  assert.equal(c.infoAutoFit, true); assert.equal(c.infoManualWidth, 320);
  assert.equal(c.rowHeight, 'standard');
});
check('sanitize clamps widths and whitelists row height', () => {
  const out = sanitizeConfigPatch({ listAutoFit: false, listManualWidth: 999, infoManualWidth: 100, rowHeight: 'huge' });
  assert.equal(out.listAutoFit, false); assert.equal(out.listManualWidth, 440);
  assert.equal(out.infoManualWidth, 260); assert.equal(out.rowHeight, undefined);
  assert.equal(sanitizeConfigPatch({ rowHeight: 'spacious' }).rowHeight, 'spacious');
});
check('user patch merges over company default', () => {
  const eff = mergePreference(DEFAULT_COMPANY_PREFERENCE, { config: { infoAutoFit: false, infoManualWidth: 360, rowHeight: 'compact' } });
  assert.equal(eff.config.infoAutoFit, false); assert.equal(eff.config.infoManualWidth, 360);
  assert.equal(eff.config.listAutoFit, true); assert.equal(eff.config.rowHeight, 'compact');
});
check('raw sender id never reaches surface', () => {
  assert.equal(safeSenderName('104978077237376'), 'مشارك');
  assert.equal(safeSenderName('123@lid'), 'مشارك');
  assert.equal(safeSenderName('Diana'), 'Diana');
});
console.log(`desktop-layout: ${passed}/4`);
