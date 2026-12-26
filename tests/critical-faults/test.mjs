/** @task اختبارات منع عودة أعطال الحزمة الثالثة الحرجة */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const R = fileURLToPath(new URL('../..', import.meta.url));
const read = (p) => readFileSync(join(R, p), 'utf8');
const imp = (p) => import(pathToFileURL(join(R, p)).href);
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) { pass++; } else { fail++; console.error('FAIL', name); } };

const route = read('apps/hub-web/src/app/api/inbox/hidden-messages/route.ts');
ok(route.includes('withClient') && route.includes("client.query('begin')") && route.includes("client.query('rollback')"), 'delete-for-me single transaction');
ok(route.includes('on conflict (message_id) do nothing') && route.includes('where not exists') && route.includes('on conflict do nothing'), 'delete-for-me idempotent no duplicate failure');
ok(route.includes('already_hidden') && route.includes('hidden: ids'), 'delete-for-me idempotent response + hidden alias');
ok(!/delete from hub\.messages/i.test(route), 'no physical message row delete');
const wp6 = read('apps/hub-web/src/components/desktop/inbox/useWp6Interactions.ts');
ok(wp6.includes("deleted_kind: 'for_me'") && wp6.includes("deleted_kind: 'for_everyone'"), 'tombstone kinds set');
const bubble = read('apps/hub-web/src/components/desktop/inbox/MessageBubble.tsx');
ok(bubble.includes('deletedForMeTombstone') && bubble.includes('deletedForEveryoneTombstone'), 'tombstone labels by kind');
ok((bubble.match(/max-h-\[calc\(100dvh-24px\)\]/g) || []).length >= 2, 'menus clamped inside viewport height');
const panel = read('apps/hub-web/src/components/desktop/inbox/ConversationInfoPanel.tsx');
ok(panel.includes("{conv.participant_count ? ` (${conv.participant_count})` : members"), 'member count single source participant_count first');
const avatar = read('apps/hub-web/src/components/ui/Avatar.tsx');
ok(avatar.includes("shape = 'circle'") && avatar.includes('initialsOrLetter'), 'avatar circle + no misleading letter');
const composer = read('apps/hub-web/src/components/desktop/inbox/Composer.tsx');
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

// ── متطلبات المالك الإضافية 2026-12-22: قنوات/مجتمعات، أسماء خط جديد، خطوط متصلة فقط ──
const { classifyChat, isChannelOrCommunity } = await imp('apps/hub-web/src/lib/inbox/chatKind.ts');
const { eligibleLines } = await imp('apps/hub-web/src/lib/inbox/lineEligibility.ts');
const { stageLineNames, safeChatName } = await imp('apps/hub-web/src/lib/contacts/nameSyncPlan.ts');
const { inboxLineFilterOptions } = await imp('apps/hub-web/src/lib/inbox/filterMenu.ts');
ok(classifyChat({ chat_jid: '120363@newsletter' }) === 'channel', 'newsletter is channel');
ok(classifyChat({ chat_jid: '120363@g.us', isCommunityAnnounce: true }) === 'community', 'community announce classified');
ok(!isChannelOrCommunity({ chat_jid: '120363@g.us' }) && !isChannelOrCommunity({ chat_jid: '9639@s.whatsapp.net' }), 'normal group/direct stay in list');
const convList = read('apps/hub-web/src/lib/inbox/conversationList.ts');
ok(convList.includes("if (isChannelOrCommunity(c)) return filterTab === 'channels';"), 'channels excluded from every normal filter, own section only');
ok(read('apps/hub-web/src/components/desktop/inbox/ConversationList.tsx').includes('القنوات والمجتمعات')
  && read('apps/hub-web/src/components/mobile/MobileConversationList.tsx').includes('القنوات والمجتمعات'), 'channels section desktop + mobile');
ok(safeChatName({ pushName: 'المالك', lastMessage: { key: { fromMe: true } } }) === '', 'pushName ignored at fromMe');
ok(safeChatName({ pushName: 'عميل', lastMessage: { key: { fromMe: false } } }) === 'عميل', 'pushName kept inbound');
const staged = stageLineNames(
  [{ remoteJid: '777@lid', name: 'أحمد العميل' }, { remoteJid: '963962128616@s.whatsapp.net', pushName: 'أحمد العميل' }, { remoteJid: '120363332408429143@g.us' }],
  [{ remoteJid: '777@lid', pushName: 'المالك', lastMessage: { key: { fromMe: true, remoteJidAlt: '963962128616@s.whatsapp.net' } } }],
  [{ id: '120363332408429143@g.us', subject: 'لا يمل' }],
);
ok(staged.filter((s) => s.phone === '963962128616').length === 1 && staged[0].name === 'أحمد العميل', 'lid/phone duplicate resolved to one contact');
ok(staged.some((s) => s.isGroup && s.name === 'لا يمل'), 'group subject synced not raw number');
const lines = [
  { name: 'MasterNew', connectionStatus: 'open' },
  { name: 'Master', connectionStatus: 'close' },
  { name: 'Sells_2', connectionStatus: 'connecting' },
  { name: 'Sells_1', connectionStatus: 'open' },
];
ok(eligibleLines(lines, { role: 'super_admin' }).map((l) => l.name).join() === 'MasterNew,Sells_1', 'super admin: all open lines only');
ok(eligibleLines(lines, { role: 'agent', assigned_instances: ['MasterNew', 'Master'] }).map((l) => l.name).join() === 'MasterNew', 'staff: assigned open only, disconnected hidden');
ok(eligibleLines(lines, { role: 'agent', assigned_instances: [] }).length === 0, 'staff without lines sees none');
ok(inboxLineFilterOptions([{ id: 'b1', line_ids: ['Master', 'Sells_1'] }], 'all', lines).map((l) => l.name).join() === 'Sells_1', 'filter options open only');
ok(inboxLineFilterOptions([], 'all', lines, true).map((l) => l.name).join() === 'MasterNew,Sells_1', 'filter options super admin all open');
ok(read('apps/hub-web/src/app/api/evolution/lines/route.ts').includes('readableInstances'), 'lines rule enforced server-side');
ok(read('apps/hub-web/src/app/api/evolution/webhooks/route.ts').includes('syncLineNames'), 'name sync triggered on line open');
ok(read('apps/hub-web/src/lib/contacts/lineNameSync.ts').includes('findContacts') && read('apps/hub-web/src/lib/contacts/lineNameSync.ts').includes('hub.contacts'), 'findContacts stored to hub.contacts');


// ── عطل حي 2026-12-22: قائمة أسفل شاشة قصيرة + حذف عندي بصيغته الحية ──
const { placeMenu } = await imp('apps/hub-web/src/lib/inbox/menuPlacement.ts');
const shortScreen = placeMenu(200, 520, 224, 560, 800, 600);
ok(shortScreen.top + Math.min(560, shortScreen.maxHeight) <= 600 - 12 + 1, 'menu fully inside short screen, last option visible');
ok(shortScreen.top >= 12 && shortScreen.maxHeight === 576, 'menu clamped with internal scroll height');
const roomy = placeMenu(200, 100, 224, 400, 1200, 900);
ok(roomy.top === 100, 'menu opens downward when space allows');
const bubbleSrc = read('apps/hub-web/src/components/desktop/inbox/MessageBubble.tsx');
ok(bubbleSrc.includes('placeMenu(contextMenuPos') && !bubbleSrc.includes('innerHeight - 330'), 'context menu uses smart placement not assumed height');
const hideRoute = read('apps/hub-web/src/app/api/inbox/hidden-messages/route.ts');
ok(hideRoute.includes("access.level === 'none'") && !hideRoute.includes("access.level !== 'full'"), 'delete-for-me needs read access not full');
ok(hideRoute.includes('snapshot.body'), 'live snapshot object payload accepted');
const accessLib = read('apps/hub-web/src/lib/conversationAccess.ts');
ok(!/select ip\.visibility #>> '\{learning,enabled\}'[\s\S]{0,160}where il\.line_id = c\.line_id\s*\)/i.test(accessLib), 'pol_learning_explicit scalar subquery has limit 1');
ok(!/EVOLUTION_URL|deleteMessageForEveryone|WAHA/i.test(hideRoute), 'delete-for-me stays local to Hub and never calls WhatsApp');
const revokeRoute = read('apps/hub-web/src/app/api/evolution/instances/[name]/revoke/route.ts');
ok(revokeRoute.includes('deleteMessageForEveryone'), 'delete-for-everyone reflects on real WhatsApp');
ok(bubble.includes('نسخ النص'), 'copy text button in message context menu');
const msgMap = read('apps/hub-web/src/lib/inbox/messageMapping.ts');
ok(msgMap.includes("String(msgObj.protocolMessage.type).toUpperCase() === 'REVOKE'") && msgMap.includes('m.is_revoked'), 'revoked messages stay tombstones, never fallback to (رسالة)');
ok(bubble.includes('showMeta || Boolean(sigParts)') && !bubble.includes('ownLineLabel && !sigParts?.lineLabel'), 'every message shows its own signature and hides line label on read surface');
const mobData = read('apps/hub-web/src/components/mobile/useMobileInboxData.ts');
ok(mobData.includes("deleted_kind: 'for_everyone'"), 'mobile delete-for-everyone sets deleted_kind');

console.log(`critical-faults: pass ${pass} fail ${fail}`);
process.exit(fail ? 1 : 0);
