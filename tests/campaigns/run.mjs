#!/usr/bin/env node
/** تجميع وتشغيل اختبارات الحملات C-1 (esbuild كسائر حزم الاختبارات). */
import { buildSync } from 'esbuild';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'campaigns-'));
const outfile = path.join(tmp, 'test.cjs');
buildSync({
  entryPoints: [path.join(here, 'test.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile,
  logLevel: 'silent',
});
const res = spawnSync(process.execPath, [outfile], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(res.status ?? 1);
