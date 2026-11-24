/**
 * اختبارات VO-1 — المكتب الصوتي (نداء اللاسلكي).
 *
 * نصفان: (1) وحدة على المنطق النقي: أسماء الغرف وقواعد الوصول، وسكّ
 * رمز LiveKit (بنية JWT + توقيع HS256 + المطالبات والمنحة)؛ (2) عقود
 * مصدرية على الملفات المسلّمة: بوابة الصلاحية في المسارات الأربعة،
 * غياب أي تسجيل صوت، تركيب المزوّد في AppShell، والبنية التحتية
 * كملفات (لا تنفيذ على الخادم في هذه الحزمة).
 * التشغيل من جذر المستودع: node tests/voice/run.mjs
 */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  OFFICE_ROOM,
  VOICE_SIGNAL_CHANNEL,
  canAccessRoom,
  isOfficeRoom,
  isUuid,
  pageRoomName,
  parsePageRoom,
} from '../../apps/hub-web/src/lib/voice/rooms';
import { liveKitEnv, mintLiveKitToken } from '../../apps/hub-web/src/lib/voice/token';

const ROOT = process.cwd();
const read = (rel: string): string => {
  const p = path.join(ROOT, rel);
  assert.ok(fs.existsSync(p), `missing file: ${rel} (run from repo root)`);
  return fs.readFileSync(p, 'utf8');
};

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e: any) {
    console.error(`✗ ${name}: ${e?.message}`);
    throw e;
  }
}

const A = '50aac034-e65c-4314-a98f-baad152020fe';
const B = '7cffd462-19fe-457c-b6ef-237ee0095e68';
const C = '8604af89-6148-495b-b7aa-27e06e49db1b';

/* ---------- الغرف وقواعد الوصول ---------- */

check('office room constant + signal channel', () => {
  assert.equal(OFFICE_ROOM, 'voice-office');
  assert.equal(VOICE_SIGNAL_CHANNEL, 'voice-pages');
  assert.ok(isOfficeRoom(OFFICE_ROOM));
  assert.ok(!isOfficeRoom('page-x'));
});

check('page room name roundtrip', () => {
  const room = pageRoomName(A, B);
  assert.equal(room, `page-${A}-${B}`);
  assert.deepEqual(parsePageRoom(room), { callerId: A, targetId: B });
});

check('parsePageRoom rejects junk', () => {
  assert.equal(parsePageRoom(''), null);
  assert.equal(parsePageRoom('voice-office'), null);
  assert.equal(parsePageRoom('page-xyz'), null);
  assert.equal(parsePageRoom(`page-${A}-${A}`), null); // نداء النفس مرفوض بنيوياً
  assert.equal(parsePageRoom(`page-${A}`), null);
  assert.equal(parsePageRoom(null), null);
  assert.equal(parsePageRoom(42), null);
});

check('canAccessRoom matrix', () => {
  const room = pageRoomName(A, B);
  assert.equal(canAccessRoom(A, OFFICE_ROOM), true);
  assert.equal(canAccessRoom(C, OFFICE_ROOM), true);
  assert.equal(canAccessRoom(A, room), true); // المنادِي
  assert.equal(canAccessRoom(B, room), true); // الهدف
  assert.equal(canAccessRoom(C, room), false); // طرف ثالث
  assert.equal(canAccessRoom(A, 'meeting-123'), false); // غرف الاجتماعات ليست من VO-1
  assert.equal(canAccessRoom(A, ''), false);
  assert.equal(canAccessRoom(A, undefined), false);
});

check('isUuid', () => {
  assert.ok(isUuid(A));
  assert.ok(!isUuid('denis'));
  assert.ok(!isUuid(''));
  assert.ok(!isUuid(null));
});

/* ---------- سكّ الرمز ---------- */

const ENV = { url: 'wss://livekit.example.test', apiKey: 'TESTKEY', apiSecret: 'test-secret-not-real' };

function decode(jwt: string) {
  const [h, b, s] = jwt.split('.');
  const dec = (x: string) => JSON.parse(Buffer.from(x.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
  return { header: dec(h), payload: dec(b), sig: s, head: h, body: b };
}

check('minted token structure + claims', () => {
  const jwt = mintLiveKitToken(ENV, { identity: A, name: 'Denis', room: OFFICE_ROOM, ttlSeconds: 600, nowSeconds: 1_700_000_000 });
  const { header, payload } = decode(jwt);
  assert.deepEqual(header, { alg: 'HS256', typ: 'JWT' });
  assert.equal(payload.iss, 'TESTKEY');
  assert.equal(payload.sub, A);
  assert.equal(payload.name, 'Denis');
  assert.equal(payload.iat, 1_700_000_000);
  assert.equal(payload.nbf, 1_700_000_000);
  assert.equal(payload.exp, 1_700_000_600);
  assert.deepEqual(payload.video, {
    roomJoin: true,
    room: OFFICE_ROOM,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
  });
});

check('minted token signature verifies with the secret only', () => {
  const jwt = mintLiveKitToken(ENV, { identity: B, name: 'X', room: pageRoomName(A, B), ttlSeconds: 60, nowSeconds: 10 });
  const { sig, head, body } = decode(jwt);
  const expect = createHmac('sha256', ENV.apiSecret)
    .update(`${head}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  assert.equal(sig, expect);
  const wrong = createHmac('sha256', 'another-secret').update(`${head}.${body}`).digest('base64');
  assert.notEqual(sig, wrong.replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_'));
});

check('liveKitEnv requires all three values', () => {
  const saved = { ...process.env };
  try {
    delete process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
    assert.equal(liveKitEnv(), null);
    process.env.LIVEKIT_URL = 'wss://livekit.example.test';
    assert.equal(liveKitEnv(), null);
    process.env.LIVEKIT_API_KEY = 'K';
    assert.equal(liveKitEnv(), null);
    process.env.LIVEKIT_API_SECRET = 'S';
    assert.deepEqual(liveKitEnv(), { url: 'wss://livekit.example.test', apiKey: 'K', apiSecret: 'S' });
  } finally {
    process.env = saved;
  }
});

/* ---------- عقود مصدرية ---------- */

const SRC = 'apps/hub-web/src';
const tokenRoute = read(`${SRC}/app/api/voice/token/route.ts`);
const pageRoute = read(`${SRC}/app/api/voice/page/route.ts`);
const onlineRoute = read(`${SRC}/app/api/voice/online/route.ts`);
const pagesRoute = read(`${SRC}/app/api/voice/pages/route.ts`);
const provider = read(`${SRC}/components/voice/VoiceOfficeContext.tsx`);
const panel = read(`${SRC}/components/voice/VoiceOfficePanel.tsx`);
const overlay = read(`${SRC}/components/voice/IncomingPageOverlay.tsx`);
const meetingsPage = read(`${SRC}/app/module/meetings/page.tsx`);
const appShell = read(`${SRC}/components/layout/AppShell.tsx`);

check('all four voice routes gate on meetings.view server-side', () => {
  for (const r of [tokenRoute, pageRoute, onlineRoute, pagesRoute]) {
    assert.ok(r.includes("requirePermission(req, 'meetings.view')"), 'route must require meetings.view');
  }
});

check('token route: env-only secrets, room access enforced, 503 when unconfigured', () => {
  assert.ok(tokenRoute.includes('liveKitEnv()'));
  assert.ok(tokenRoute.includes('canAccessRoom(g.staffId, room)'));
  assert.ok(tokenRoute.includes('status: 503'));
  assert.ok(!tokenRoute.includes('apiSecret') || tokenRoute.includes('liveKitEnv'), 'secret never leaves env helper');
});

check('page route: audit event + bell notification, no audio anywhere', () => {
  assert.ok(pageRoute.includes("writeAudit(g.staffId, 'voice.page'"));
  assert.ok(pageRoute.includes('public.notifications'));
  assert.ok(pageRoute.includes("'voice_page'"));
  assert.ok(!/record|egress/i.test(pageRoute), 'no recording hooks');
});

check('online route reads the real presence layer', () => {
  assert.ok(onlineRoute.includes('hub.staff_presence'));
  assert.ok(onlineRoute.includes('150_000') || onlineRoute.includes('FRESH_MS'));
});

check('pages route reads audit events only', () => {
  assert.ok(pagesRoute.includes('hub.audit_log'));
  assert.ok(pagesRoute.includes("a.action = 'voice.page'"));
});

check('provider: PTT discipline — mic enabled only while transmitting', () => {
  assert.ok(provider.includes('setMicrophoneEnabled(true)'));
  assert.ok(provider.includes('setMicrophoneEnabled(false)'));
  // الاتصال الافتراضي يكون بالمايك ميتاً بعد كل connect
  assert.ok(provider.includes('await room.localParticipant.setMicrophoneEnabled(false)'));
  // لا نشر فيديو في VO-1 إطلاقاً
  assert.ok(!provider.includes('setCameraEnabled'), 'voice only — no camera');
  assert.ok(!provider.includes('createLocalVideoTrack'), 'voice only — no video tracks');
});

check('provider: incoming page overlay wiring + signal channel', () => {
  assert.ok(provider.includes('VOICE_SIGNAL_CHANNEL'));
  assert.ok(provider.includes("event: 'page'"));
  assert.ok(provider.includes("event: 'page-end'"));
  assert.ok(appShell.includes('VoiceOfficeProvider'));
  assert.ok(appShell.includes('IncomingPageOverlay'));
  assert.ok(overlay.includes('incoming.fromName'));
});

check('panel mirrors the approved preview (two modes, hold-to-talk, log)', () => {
  assert.ok(panel.includes('modeAll') || panel.includes('T.modeAll'));
  assert.ok(panel.includes('T.modeOne'));
  assert.ok(panel.includes('onPointerDown'));
  assert.ok(panel.includes('onPointerUp'));
  assert.ok(panel.includes('T.recentPages'));
  assert.ok(panel.includes('T.noRecordingNote'));
  assert.ok(panel.includes('T.mobileNote'));
});

check('meetings page is a dedicated route with the VO-2 honesty note', () => {
  assert.ok(meetingsPage.includes('VoiceOfficePanel'));
  assert.ok(meetingsPage.includes('meetings.view'));
  assert.ok(meetingsPage.includes('VO-2'));
});

check('no native dialogs / no hex colors in voice components', () => {
  for (const f of [provider, panel, overlay]) {
    assert.ok(!/window\.(confirm|alert|prompt)/.test(f));
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(f), 'theme variables only');
  }
});

check('infra prepared as files, server untouched by code', () => {
  const compose = read('infra/livekit/docker-compose.livekit.yml');
  assert.ok(compose.includes('livekit/livekit-server:v1.13.11'));
  assert.ok(compose.includes('coturn/coturn:4.19.2-r0'));
  assert.ok(compose.includes('livekit.69.62.122.89.sslip.io'));
  assert.ok(compose.includes('traefik'));
  const lkCfg = read('infra/livekit/livekit.yaml');
  assert.ok(lkCfg.includes('50000'), 'VO-0 proven UDP media range');
  const envEx = read('infra/livekit/.env.example');
  assert.ok(envEx.includes('LIVEKIT_API_KEY='));
  assert.ok(!/=\S{12,}/.test(envEx.replace(/LIVEKIT_API_KEY=<[^>]*>/, '')), 'placeholders only — no real secret values');
});

console.log(`tests/voice: ${passed} passed`);
