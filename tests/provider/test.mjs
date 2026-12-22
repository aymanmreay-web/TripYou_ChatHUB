/** @task اختبارات عقود المحوّل الهجين والقدرات وتوحيد الأخطاء (الحزمة 5) */
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';

const R = fileURLToPath(new URL('../..', import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), 'tripyou-prov-'));
const outfile = join(tmp, 'registry.mjs');
await build({
  entryPoints: [join(R, 'apps/hub-web/src/lib/provider/registry.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
});

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error('FAIL', n); } };

const { getProviderAdapter, normalizeProviderError } = await import(pathToFileURL(outfile).href);

const evo = getProviderAdapter('evolution');
const waha = getProviderAdapter('waha');
const meta = getProviderAdapter('meta');
const fallback = getProviderAdapter('unknown');

ok(evo.engine === 'evolution' && fallback.engine === 'evolution', 'default/fallback adapter is evolution');
ok(waha.engine === 'waha' && meta.engine === 'meta', 'waha and meta adapters registered');

const evoCaps = evo.capabilities({ instanceName: 'Master' });
const wahaCaps = waha.capabilities({ instanceName: 'TestWaha' });
const metaCaps = meta.capabilities({ instanceName: 'MetaLine' });

ok(evoCaps.voiceCall === 'unavailable' && evoCaps.groups === 'available', 'evolution capabilities honest');
ok(wahaCaps.pinMessage === 'available' && wahaCaps.disappearingMessages === 'available', 'waha capabilities complete');
ok(metaCaps.groups === 'unavailable' && metaCaps.voiceCall === 'conditional', 'meta official limitations explicit');

const err403 = normalizeProviderError('FORBIDDEN');
const err409 = normalizeProviderError('CONFIRMATION_REQUIRED');
const errWin = normalizeProviderError('WINDOW_CLOSED');
ok(err403.httpStatus === 403 && !err403.retryable, 'FORBIDDEN -> 403');
ok(err409.httpStatus === 409 && !err409.retryable, 'CONFIRMATION_REQUIRED -> 409');
ok(errWin.httpStatus === 400 && errWin.messageAr.includes('24'), 'WINDOW_CLOSED Arabic message');

rmSync(tmp, { recursive: true, force: true });
console.log(`provider: pass ${pass} fail ${fail}`);
process.exit(fail ? 1 : 0);
