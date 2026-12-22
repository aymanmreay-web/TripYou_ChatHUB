/** @task اختبارات منع عودة أعطال الحزمة الثالثة الحرجة */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../..', import.meta.url).pathname;
const read = (p) => readFileSync(join(R, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) { pass++; } else { fail++; console.error('FAIL', name); } };

const route = read('apps/hub-web/src/app/api/inbox/hidden-messages/route.ts');
ok(route.includes('withClient') && route.includes("client.query('begin')") && route.includes("client.query('rollback')"), 'delete-for-me single transaction');
ok(route.includes('on conflict (message_id) do nothing') && route.includes('where not exists') && route.includes('on conflict do nothing'), 'delete-for-me idempotent no duplicate failure');
ok(route.includes('already_hidden') && route.includes('hidden: ids'), 'delete-for-me idempotent response + hidden alias');
ok(!/delete from hub\.messages/i.test(route), 'no physical message row delete');
const wp6 = read('apps/hub-web/src/components/inbox/useWp6Interactions.ts');
ok(wp6.includes("deleted_kind: 'for_me'") && wp6.includes("deleted_kind: 'for_everyone'"), 'tombstone kinds set');
const bubble = read('apps/hub-web/src/components/inbox/MessageBubble.tsx');
ok(bubble.includes('deletedForMeTombstone') && bubble.includes('deletedForEveryoneTombstone'), 'tombstone labels by kind');
ok((bubble.match(/max-h-\[calc\(100dvh-24px\)\]/g) || []).length >= 2, 'menus clamped inside viewport height');
const panel = read('apps/hub-web/src/components/inbox/ConversationInfoPanel.tsx');
ok(panel.includes("{conv.participant_count ? ` (${conv.participant_count})` : members"), 'member count single source participant_count first');
const avatar = read('apps/hub-web/src/components/ui/Avatar.tsx');
ok(avatar.includes("shape = 'circle'") && avatar.includes('initialsOrLetter'), 'avatar circle + no misleading letter');
const composer = read('apps/hub-web/src/components/inbox/Composer.tsx');
ok(!composer.includes('data-composer-status') && !composer.includes('systemOnline}'), 'composer status strip removed');
const contracts = read('packages/contracts/permissions.json');
ok(!contracts.includes('قواعد الفتح') && contracts.includes('قواعد الاستجابة'), 'banned label replaced');
function walk(d, out = []) { for (const e of readdirSync(d)) { const p = join(d, e); if (statSync(p).isDirectory()) walk(p, out); else if (/\.(ts|tsx)$/.test(e)) out.push(p); } return out; }
let badLocale = 0;
for (const f of walk(join(R, 'apps/hub-web/src'))) {
  const t = readFileSync(f, 'utf8');
  if (/toLocale(String|DateString|TimeString)\('ar(-SA|-SY)?'[,)]/.test(t)) badLocale++;
}
ok(badLocale === 0, 'western digits locales everywhere');
console.log(`critical-faults: pass ${pass} fail ${fail}`);
process.exit(fail ? 1 : 0);
