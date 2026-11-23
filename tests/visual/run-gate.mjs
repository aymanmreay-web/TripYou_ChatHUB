#!/usr/bin/env node
/**
 * اختبار بوابة الإنتاج لحزام المعاينة WP0 (خطة التنفيذ v2، القسم 3-أ):
 * بناء إنتاج (next start) دون PREVIEW_FIXTURES يجب أن يعيد 404 لمسار
 * /dev/preview/*، ومع المتغير =1 يجب أن يعيد 200.
 *
 * المتطلب: بناء موجود في apps/hub-web/.next (شغّل npm run build أولاً).
 * التشغيل: node tests/visual/run-gate.mjs
 */
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const nextBin = path.join(root, 'node_modules', '.bin', 'next');
const appDir = path.join(root, 'apps', 'hub-web');

function get(port, p) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
  });
}

async function waitUp(port, timeoutMs = 60000) {
  const t0 = Date.now();
  for (;;) {
    try {
      await get(port, '/login');
      return;
    } catch {
      if (Date.now() - t0 > timeoutMs) throw new Error(`server on ${port} did not come up`);
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

async function runCase({ port, env, scene }) {
  const child = spawn(nextBin, ['start', '-p', String(port)], {
    cwd: appDir,
    env: { ...process.env, ...env },
    stdio: 'ignore',
  });
  try {
    await waitUp(port);
    return await get(port, `/dev/preview/${scene}`);
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
  }
}

let failed = 0;
const check = (name, cond, detail) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!cond) failed++;
};

const without = await runCase({ port: 3211, env: { PREVIEW_FIXTURES: '' }, scene: 'shell-inbox' });
check('بدون PREVIEW_FIXTURES: /dev/preview/shell-inbox → 404', without === 404, `got ${without}`);

const withoutList = await runCase({ port: 3212, env: {}, scene: 'list-only' });
check('بدون المتغير إطلاقاً: /dev/preview/list-only → 404', withoutList === 404, `got ${withoutList}`);

const withFlag = await runCase({ port: 3213, env: { PREVIEW_FIXTURES: '1' }, scene: 'shell-inbox' });
check('مع PREVIEW_FIXTURES=1: /dev/preview/shell-inbox → 200', withFlag === 200, `got ${withFlag}`);

console.log(failed === 0 ? '\nvisual gate: all passed' : `\nvisual gate: ${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
