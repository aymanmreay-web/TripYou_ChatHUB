/** @task اختبارات مطابقة المواصفات والقرارات المعتمدة (الحزم 4–12) */
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const R = fileURLToPath(new URL('../..', import.meta.url));
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error('FAIL', n); } };

const { encryptSecret, decryptSecret, maskSecret } = await import(pathToFileURL(join(R, 'apps/hub-web/src/lib/cryptoSecrets.ts')).href);
const enc = encryptSecret('my-secret-token-123');
ok(enc !== 'my-secret-token-123' && enc.includes(':'), 'secret encrypted with iv:tag:data');
ok(decryptSecret(enc) === 'my-secret-token-123', 'secret decrypts roundtrip');
ok(maskSecret('my-secret-token-123') === 'my••••23', 'secret masked cleanly');

const { CALL_MENU_ACTIONS, MEETING_PROVIDERS_LIST, STICKER_EXPORT_SIZE, STICKER_DISPLAY_SIZE, JUMBO_EMOJI_MAX_COUNT, JUMBO_EMOJI_PX } = await import(
  pathToFileURL(join(R, 'apps/hub-web/src/lib/inbox/callMenuSpec.ts')).href
);
ok(CALL_MENU_ACTIONS.length === 4, 'call menu has strictly 4 actions');
ok(MEETING_PROVIDERS_LIST.length === 7, '7 meeting providers supported');
ok(MEETING_PROVIDERS_LIST.some((p) => p.key === 'google_meet') && MEETING_PROVIDERS_LIST.some((p) => p.key === 'microsoft_teams') && MEETING_PROVIDERS_LIST.some((p) => p.key === 'zoom'), 'mandatory Meet/Teams/Zoom present');
ok(STICKER_EXPORT_SIZE === 512 && STICKER_DISPLAY_SIZE === 140, 'sticker export 512 and display 140');
ok(JUMBO_EMOJI_MAX_COUNT === 3 && JUMBO_EMOJI_PX === 36, 'jumbo emoji 1-3 at 36px');

console.log(`specs-parity: pass ${pass} fail ${fail}`);
process.exit(fail ? 1 : 0);
