/** @task اختبارات منع عودة واجهة المحادثات الجديدة: عقود وقوائم وحذف وقنوات وخطوط وغياب القديم */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const R = fileURLToPath(new URL('../..', import.meta.url));
const read = (p) => readFileSync(join(R, p), 'utf8');
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.error('FAIL', name); } };

// تجميع المكتبات النقية بـ esbuild (استيرادات بلا امتداد) ثم استيراد الحزمة
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
const tmp = mkdtempSync(join(tmpdir(), 'inbox-v2-test-'));
writeFileSync(join(tmp, 'entry.ts'), [
  `export * from ${JSON.stringify(join(R, 'apps/hub-web/src/lib/inbox-v2/mapList.ts'))};`,
  `export * from ${JSON.stringify(join(R, 'apps/hub-web/src/lib/inbox-v2/mapMessages.ts'))};`,
  `export { placeMenu } from ${JSON.stringify(join(R, 'apps/hub-web/src/lib/inbox/menuPlacement.ts'))};`,
].join('\n'));
await build({ entryPoints: [join(tmp, 'entry.ts')], outfile: join(tmp, 'bundle.mjs'),
  bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { mapEligibleLines, mapChat, groupMapOf, mergeDbAndPersonal, splitChannels,
  memberCountLabel, dedupeDisplay, mapMessages, canDeleteForEveryone, placeMenu } =
  await import(pathToFileURL(join(tmp, 'bundle.mjs')).href);

// عقد الخطوط: مصفوفة مباشرة من المسار، open فقط، بصلاحيات الموظف والمدير الأعلى
const instances = [
  { name: 'MasterNew', connectionStatus: 'open' },
  { name: 'Master', connectionStatus: 'close' },
  { name: 'Sells_1', connectionStatus: 'open' },
  { name: 'Sells_2', connectionStatus: 'connecting' },
];
ok(mapEligibleLines(instances, { role: 'super_admin' }).map((l) => l.instanceName).join() === 'MasterNew,Sells_1',
  'super admin sees all open lines only');
ok(mapEligibleLines(instances, { role: 'agent', assigned_instances: ['Sells_1', 'Master'] })
  .map((l) => l.instanceName).join() === 'Sells_1', 'staff sees assigned open only');
ok(mapEligibleLines(instances, { role: 'agent', inbox_line_names: ['MasterNew'] })
  .map((l) => l.instanceName).join() === 'MasterNew', 'staff sees inbox lines');
ok(mapEligibleLines(instances, { role: 'agent' }).length === 0, 'staff without scope sees none');
ok(mapEligibleLines({ instances }, { role: 'super_admin' }).length === 2, 'wrapped shape tolerated');

// عقد القائمة: chat_kind/is_community/resolved_title تمر وتصل العرض
const groups = groupMapOf([
  { id: '111@g.us', subject: 'مجموعة عادية', size: 12 },
  { id: '222@g.us', subject: 'مجتمع', size: 99, isCommunityAnnounce: true },
]);
const dm = mapChat({ remoteJid: '963900000000@s.whatsapp.net', name: 'عميل', unreadCount: 2, updatedAt: '2026-12-22T10:00:00Z',
  lastMessage: { key: { fromMe: false }, message: { conversation: 'مرحبا' } } }, 'MasterNew', groups);
const grp = mapChat({ remoteJid: '111@g.us', updatedAt: '2026-12-22T11:00:00Z',
  lastMessage: { key: { fromMe: true }, message: { conversation: 'أهلا' } } }, 'MasterNew', groups);
const community = mapChat({ remoteJid: '222@g.us', isCommunityAnnounce: true, updatedAt: '2026-12-22T12:00:00Z' }, 'MasterNew', groups);
const channel = mapChat({ remoteJid: '333@newsletter', name: 'قناة', updatedAt: '2026-12-22T13:00:00Z' }, 'MasterNew', groups);
ok(dm.chatKind === 'direct' && grp.chatKind === 'group', 'direct/group classified');
ok(community.chatKind === 'community' && community.isCommunity === true, 'community flagged on item');
ok(channel.chatKind === 'channel', 'newsletter is channel');
const split = splitChannels([dm, grp, community, channel]);
ok(split.regular.length === 2 && split.channels.length === 2, 'channels/communities absent from regular, present in own section');
ok(!split.regular.some((c) => c.chatKind === 'channel' || c.chatKind === 'community'), 'no leak into regular list');
ok(memberCountLabel(grp) === '12 عضو' && memberCountLabel(dm) === null, 'member count single source');
const merged = mergeDbAndPersonal([dm], [{
  chat_jid: dm.chatJid, instance_name: 'MasterNew', db_id: 'db-1',
  resolved_title: 'الاسم المحلول', status: 'open', assigned_staff_name: 'موظف',
  tags: [{ id: 't1', name: 'وسم' }], access_level: 'full', access_can_send: true,
}], { pins: new Set(), archives: new Set(), mutes: {}, favorites: new Set() });
ok(merged[0].title === 'الاسم المحلول' && merged[0].resolvedTitle === 'الاسم المحلول', 'resolved_title reaches display');
ok(merged[0].dbId === 'db-1' && merged[0].tags.length === 1, 'db id and tags merged');
const dupGroup = dedupeDisplay([grp, { ...grp, id: 'Sells_1__111@g.us', lineId: 'Sells_1', lastTs: grp.lastTs - 1000 }]);
ok(dupGroup.length === 1, 'group displays once across lines');

// رسائل: وسائط وحالة حقيقية وشواهد حذف بنوع ووقت
const conv = { ...grp };
const records = [
  { key: { id: 'm1', fromMe: true, remoteJid: grp.chatJid }, messageTimestamp: 1766400000, status: 'READ',
    message: { conversation: 'نصنا' } },
  { key: { id: 'm2', fromMe: false, remoteJid: grp.chatJid, participant: '9639@s.whatsapp.net' },
    messageTimestamp: 1766400060, pushName: 'عضو', message: { imageMessage: { caption: 'صورة', url: 'https://x/y.jpg' } } },
  { key: { id: 'm3', fromMe: false, remoteJid: grp.chatJid }, messageTimestamp: 1766400120,
    message: { conversation: 'سيحذف عندي' } },
];
const msgs = mapMessages(records, conv, new Set(['m3']));
const byId = Object.fromEntries(msgs.map((m) => [m.keyId, m]));
ok(byId.m1 && byId.m1.fromMe && byId.m1.status === 'read', 'outgoing status from source not fixed');
ok(byId.m2 && byId.m2.mediaType === 'image', 'media type mapped');
ok(byId.m3 && byId.m3.isDeleted && byId.m3.deletedKind === 'for_me' && byId.m3.timeLabel !== '--:--',
  'delete-for-me tombstone with kind and time');
ok(canDeleteForEveryone(byId.m1, conv, false) === true, 'own message delete-for-everyone');
ok(canDeleteForEveryone(byId.m2, conv, false) === false, 'member message denied for non-admin');
ok(canDeleteForEveryone(byId.m2, conv, true) === true, 'group admin may delete member message');
ok(canDeleteForEveryone(byId.m2, dm, true) === false, 'no admin delete outside group');

// قص القوائم عند الحواف: أسفل شاشة قصيرة وأعلىها وجانبها
for (const [x, y, w, h, vw, vh] of [[200, 520, 256, 560, 800, 600], [700, 580, 256, 400, 800, 600], [10, 10, 256, 560, 360, 640], [300, 630, 256, 560, 360, 640]]) {
  const p = placeMenu(x, y, w, h, vw, vh);
  ok(p.top >= 12 && p.top + Math.min(h, p.maxHeight) <= vh - 12 + 1 && p.left >= 12 && p.left + w <= vw - 12 + 1,
    `menu fully inside viewport ${vw}x${vh} at ${x},${y}`);
}
const smart = read('apps/hub-web/src/components/inbox-v2/V2SmartMenu.tsx');
ok(smart.includes('calc(100dvh - 24px)') && smart.includes('overflow-y-auto'), 'smart menu internal scroll cap');

// أرقام غربية: لا محليات عربية في الواجهة الجديدة
function walk(d, out = []) {
  for (const e of readdirSync(d)) {
    const p = join(d, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
}
let badLocale = 0; let arabicDigits = 0;
for (const f of [...walk(join(R, 'apps/hub-web/src/components/inbox-v2')), ...walk(join(R, 'apps/hub-web/src/lib/inbox-v2'))]) {
  const t = readFileSync(f, 'utf8');
  if (/toLocale(String|DateString|TimeString)\('ar/.test(t)) badLocale++;
  if (/[٠-٩]/.test(t)) arabicDigits++;
}
ok(badLocale === 0 && arabicDigits === 0, 'western digits only in new inbox UI');

// غياب ملفات الواجهة القديمة ومساراتها
const gone = [
  'apps/hub-web/src/components/inbox',
  'apps/hub-web/src/components/mobile/MobileConversation.tsx',
  'apps/hub-web/src/components/mobile/MobileConversationDetails.tsx',
  'apps/hub-web/src/components/mobile/MobileConversationList.tsx',
  'apps/hub-web/src/components/mobile/MobileInbox.tsx',
  'apps/hub-web/src/components/mobile/useMobileInboxData.ts',
  'apps/hub-web/src/app/inbox-v2/page.tsx',
  'apps/hub-web/src/app/dev/preview/MobilePreviewScene.tsx',
  'apps/hub-web/src/app/dev/preview/fixtures/conversations.ts',
  'apps/hub-web/src/app/dev/preview/fixtures/messages.ts',
];
ok(gone.every((p) => !existsSync(join(R, p))), 'old conversation UI files absent');
ok(!read('apps/hub-web/src/app/globals.css').includes('.mobile-conv'), 'mobile-conv styles absent');
ok(read('apps/hub-web/next.config.mjs').includes("source: '/inbox-v2'") &&
   read('apps/hub-web/next.config.mjs').includes('permanent: true'), 'permanent redirect for old route');
ok(read('apps/hub-web/src/app/inbox/page.tsx').includes('InboxV2Workspace'), 'inbox route renders new workspace');
const hook = read('apps/hub-web/src/components/inbox-v2/useInboxV2Data.ts');
ok(!hook.includes('/api/conversations?limit=') && !hook.includes('lJson.instances'), 'broken contracts not reintroduced');
const api = read('apps/hub-web/src/lib/inbox-v2/api.ts');
ok(api.includes('/chats') && api.includes('fetchConversationsBatch') && api.includes('mapEligibleLines'),
  'list wired to chats + db batch + eligible lines');


// ربط الواجهة الجديدة ببقية أقسام المنصة (منع عودة الكسور)
const ws = read('apps/hub-web/src/components/inbox-v2/InboxV2Workspace.tsx');
ok(ws.includes('useMobileShell') && ws.includes('setInConversation') && ws.includes('setChatsUnreadTotal'),
  'mobile shell bridge published (tab bar hides in conversation, unread badge)');
ok(!ws.includes('MOBILE_NAV') && !ws.includes("aria-label=\"التنقل السفلي\""),
  'no duplicate mobile bottom nav inside workspace');
ok(ws.includes("permissions?.includes('inbox.delete')") && ws.includes('currentUserId'),
  'trash permission + current user passed to list');
const list = read('apps/hub-web/src/components/inbox-v2/V2ConversationList.tsx');
ok(list.includes('c.assigneeId !== props.currentUserId'), 'mine filter is assignee is me');
ok(list.includes("'trash'") && list.includes('سلة المحذوفات'), 'trash row action present');
ok(api.includes('/api/conversations/trash'), 'trash wired to server registry route');
ok(api.includes('resolveSendText') && api.includes('composeMediaCaption'),
  'signature policy compose wired for text and media');
ok(api.includes('override_quiet') && api.includes('cross_line_confirmed'),
  'guard confirm flags wired');
const guard = read('apps/hub-web/src/components/inbox-v2/useGuardConfirm.ts');
ok(hook.includes('withGuardConfirm') && guard.includes("code === 'quiet_hours'") &&
   guard.includes('cross_line_confirm_required') && guard.includes('useOverlay'),
  'guard confirm sheet via unified ask');
ok(hook.includes("rowActionApi(conv, 'read')"), 'opening conversation marks read server-side');
const deep = read('apps/hub-web/src/lib/inbox/deepLink.ts');
ok(deep.includes("params.get('phone')") && deep.includes("delete('phone')"),
  'contacts ?phone= deep link consumed');
const favMobile = read('apps/hub-web/src/components/mobile/MobileFavorites.tsx');
ok(favMobile.includes('/inbox?chat='), 'mobile favorites opens the conversation itself');
const details = read('apps/hub-web/src/components/inbox-v2/V2DetailsPane.tsx');
ok(details.includes('fetchStaffOptions') && details.includes('/api/statuses') &&
   details.includes("patchConv({ staff_id:") && details.includes("patchConv({ status:"),
  'assign + dynamic status wired in details');
ok(details.includes("can('inbox.assign')") && details.includes("can('inbox.change_status')"),
  'assign/status permission gated in UI, server final guard');
const tabs = read('apps/hub-web/src/components/inbox-v2/V2DetailsTabs.tsx');
ok(tabs.includes('statusLabel(conv.statusLabel'), 'status shown with arabic label not raw code');
// لا مرجع استيراد لملف واجهة محذوف في كل src
let deletedRefs = 0;
for (const f of walk(join(R, 'apps/hub-web/src'))) {
  const src = readFileSync(f, 'utf8');
  if (/from\s+['"][^'"]*components\/inbox\/|from\s+['"][^'"]*MobileConversation|from\s+['"][^'"]*useMobileInboxData/.test(src)) deletedRefs++;
}
ok(deletedRefs === 0, 'no import references deleted conversation UI');
// مسارات الأقسام التي تربطها الواجهة موجودة صفحاتها
const sectionRoutes = ['module/contacts', 'module/tasks', 'module/favorites', 'module/meetings',
  'module/notifications', 'module/campaigns', 'admin/channels', 'admin/tags', 'admin/signatures',
  'admin/system', 'settings/appearance', 'profile', 'inbox'];
ok(sectionRoutes.every((r) => existsSync(join(R, 'apps/hub-web/src/app', r, 'page.tsx'))),
  'all linked platform section routes exist');

console.log(`inbox-v2: pass ${pass} fail ${fail}`);
process.exit(fail ? 1 : 0);
