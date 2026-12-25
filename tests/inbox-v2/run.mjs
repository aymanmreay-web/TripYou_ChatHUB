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
  `export * from ${JSON.stringify(join(R, 'apps/hub-web/src/lib/inbox-v2/gif.ts'))};`,
  `export { cleanDisplayName, sanitizeMentions } from ${JSON.stringify(join(R, 'apps/hub-web/src/lib/inbox-v2/waText.tsx'))};`,
].join('\n'));
await build({ entryPoints: [join(tmp, 'entry.ts')], outfile: join(tmp, 'bundle.mjs'),
  bundle: true, format: 'esm', platform: 'node', logLevel: 'error' });
const { mapEligibleLines, mapChat, groupMapOf, mergeDbAndPersonal, splitChannels,
  memberCountLabel, dedupeDisplay, mapMessages, canDeleteForEveryone, placeMenu,
  gifProviderStates, mapGiphyResults, mapTenorResults, mergeGifResults, cleanDisplayName, sanitizeMentions } =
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
  if (/toLocale(String|DateString|TimeString)\('ar(?![^']*nu-latn)/.test(t)) badLocale++;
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
ok(read('apps/hub-web/src/components/inbox-v2/V2ListMenus.tsx').includes("'trash'") &&
   read('apps/hub-web/src/components/inbox-v2/V2ListMenus.tsx').includes('سلة المحذوفات'), 'trash row action present');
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
const assign = read('apps/hub-web/src/components/inbox-v2/V2DetailsAssign.tsx');
ok(assign.includes('fetchStaffOptions') && assign.includes('/api/statuses') &&
   assign.includes('patchConv({ staff_id:') && assign.includes('patchConv({ status:'),
  'assign + dynamic status wired in details');
ok(assign.includes("can('inbox.assign')") && assign.includes("can('inbox.change_status')"),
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

// إكمال تفاصيل الجولة 15: GIF بمصدرين، اقتباس، أقفال، اجتماع عميل،
// مرسل مجموعة، طابور حل، لحظي، محادثة جديدة، إبلاغ، قوائم وفلاتر
const gifStates = gifProviderStates({});
ok(gifStates.every((p) => !p.configured), 'gif unconfigured state explicit without keys');
ok(gifProviderStates({ GIPHY_API_KEY: 'x' }).filter((p) => p.configured).length === 1,
  'one gif provider can work alone');
const giphy = mapGiphyResults({ data: [{ id: 'g1', title: 'فرح',
  images: { fixed_height_small: { url: 'https://g/p.gif' }, original: { mp4: 'https://g/o.mp4', width: '480', height: '270' } } }] });
const tenor = mapTenorResults({ results: [{ id: 't1', content_description: 'ضحك',
  media_formats: { tinygif: { url: 'https://t/p.gif' }, mp4: { url: 'https://t/o.mp4' }, gif: { url: 'https://t/o.gif', dims: [320, 240] } } }] });
ok(giphy[0].source === 'giphy' && giphy[0].sendUrl.endsWith('.mp4'), 'giphy mapped with mp4 send url');
ok(tenor[0].source === 'tenor' && tenor[0].width === 320, 'tenor mapped with dims');
ok(mergeGifResults(giphy, tenor).map((i) => i.source).join() === 'giphy,tenor', 'gif sources merged interleaved');
const gifRoute = read('apps/hub-web/src/app/api/inbox/gif-search/route.ts');
ok(gifRoute.includes('GIPHY_API_KEY') && gifRoute.includes('TENOR_API_KEY') &&
   gifRoute.includes('configured: false') && gifRoute.includes("requirePermission(req, 'inbox.view')"),
  'gif search server contract with env keys and setup state');
const picker = read('apps/hub-web/src/components/inbox-v2/V2UnifiedPicker.tsx');
ok(picker.includes('searchGifApi') && !picker.includes('media.giphy.com/...'),
  'picker searches both gif sources, no fake url field');

const quotedMsgs = mapMessages([
  { key: { id: 'q1', fromMe: false, remoteJid: grp.chatJid, participant: '9639@s.whatsapp.net' },
    messageTimestamp: 1766400200, pushName: 'عضو',
    message: { extendedTextMessage: { text: 'ردي', contextInfo: {
      stanzaId: 'm1', participant: '9639@s.whatsapp.net',
      quotedMessage: { conversation: 'الأصل' } } } } },
], conv, new Set());
ok(quotedMsgs[0].quoted && quotedMsgs[0].quoted.body === 'الأصل', 'quoted reply mapped into bubble contract');
ok(api.includes('quoted_message_id') && api.includes('quoted_participant'), 'quoted send wired to server contract');
const composer = read('apps/hub-web/src/components/inbox-v2/V2Composer.tsx');
ok(composer.includes('إلغاء الرد المقتبس') && composer.includes('استطلاع رأي') &&
   composer.includes('جهة اتصال') && composer.includes('كاميرا'), 'composer quoted bar + full attach menu');
const bubble = read('apps/hub-web/src/components/inbox-v2/V2MessageBubble.tsx');
ok(bubble.includes('msg.quoted') && bubble.includes('showReactors'), 'bubble quoted block + reactors list');

const lockMerged = mergeDbAndPersonal([dm], [], {
  pins: new Set(), archives: new Set(), mutes: {}, favorites: new Set(),
  locks: new Map([[`dm:${dm.chatJid}|MasterNew`, false]]), lockPinSet: true, lockHasFingerprint: true,
});
ok(lockMerged[0].isLocked === true && lockMerged[0].lockUnlocked === false &&
   lockMerged[0].lockPinSet === true, 'db lock merged into list item');
const lockGate = read('apps/hub-web/src/components/inbox-v2/V2LockGate.tsx');
ok(lockGate.includes('unlockWithPin') && lockGate.includes('unlockWithFingerprint') &&
   lockGate.includes('لا رمز ولا بصمة'), 'lock gate pin + fingerprint + setup state');
ok(api.includes('/api/conversations/locks'), 'locks snapshot fetched with list');

const actions = read('apps/hub-web/src/lib/inbox-v2/actions.ts');
for (const route of ['/api/conversations/start', '/api/conversations/report',
  '/api/resolution-requests', '/api/meetings/client', '/api/meetings/client/report',
  '/api/contacts', '/api/conversation-lists', '/forward', '/api/pins', '/api/polls']) {
  ok(actions.includes(route), `action contract wired: ${route}`);
}
const reportRoute = read('apps/hub-web/src/app/api/conversations/report/route.ts');
ok(reportRoute.includes('hub.conversation_reports') && reportRoute.includes('denyConversation') &&
   reportRoute.includes('resolveTenantForStaff'), 'report contract db + access + tenant');
ok(existsSync(join(R, 'db/migrations/0027_conversation_reports.sql')), 'report migration present');
const realtime = read('apps/hub-web/src/components/inbox-v2/useInboxRealtime.ts');
ok(realtime.includes('INBOX_NUDGE_CHANNEL') && realtime.includes('INBOX_TYPING_CHANNEL') &&
   realtime.includes('removeChannel'), 'realtime nudge + typing subscription with cleanup');
ok(hook.includes('useInboxRealtime') && hook.includes('playReceiveSound'), 'hook consumes realtime');
const newChat = read('apps/hub-web/src/components/inbox-v2/V2NewChatDialog.tsx');
ok(newChat.includes('startConversationApi') && list.includes('V2NewChatDialog'),
  'new conversation from list wired');
const menu2 = read('apps/hub-web/src/components/inbox-v2/V2MessageMenu.tsx');
ok(menu2.includes('إضافة المرسل إلى جهات الاتصال') && menu2.includes('رد مقتبس') &&
   menu2.includes('تحويل') && menu2.includes('تثبيت الرسالة'), 'message menu sender + reply + forward + pin');
const queue = read('apps/hub-web/src/components/inbox-v2/V2ResolutionQueue.tsx');
ok(queue.includes('requestResolutionApi') && queue.includes('decideResolutionApi'),
  'resolution queue request + decide wired');
const dActions = read('apps/hub-web/src/components/inbox-v2/V2DetailsActions.tsx');
ok(dActions.includes('اجتماع العميل') && dActions.includes('إبلاغ') &&
   dActions.includes('إضافة إلى قائمة'),
  'details client meeting + report + danger + lists');
const listMenus = read('apps/hub-web/src/components/inbox-v2/V2ListMenus.tsx');
ok(listMenus.includes('حسب الوسوم') && listMenus.includes('حسب الصندوق') &&
   listMenus.includes('مغادرة المجموعة') && listMenus.includes('تعليم كغير مقروءة'),
  'more filters tags/inboxes + full row actions');
const schedule = read('apps/hub-web/src/components/inbox-v2/V2ScheduleCallModal.tsx');
ok(!schedule.includes('call.whatsapp.com/voice/') && !schedule.includes('Math.random'),
  'no invented whatsapp call link');
const chatPane = read('apps/hub-web/src/components/inbox-v2/V2ChatPane.tsx');
ok(chatPane.includes('V2LockGate') && chatPane.includes('MEETING_PROVIDERS_LIST') &&
   chatPane.includes('V2PinnedBar'), 'chat pane lock gate + provider choice + pinned bar');


// إصلاح الجوال 2026-12-23: صور عبر الوكيل، وسائط عبر الوكيل، عدادات محادثات،
// فلاتر صف واحد، منتقي ملفات متزامن، لوحة تفاصيل كاملة الأقسام.
const mapListFix = read('apps/hub-web/src/lib/inbox-v2/mapList.ts');
ok(mapListFix.includes('/api/avatars/') && !mapListFix.includes('db?.avatar_url || item.avatarUrl'),
  'avatar single proxy source, no expired direct url');
const mapMsgsFix = read('apps/hub-web/src/lib/inbox-v2/mapMessages.ts');
ok(mapMsgsFix.includes('/media/proxy?id='), 'message media via decrypt proxy');
const workspaceFix = read('apps/hub-web/src/components/inbox-v2/InboxV2Workspace.tsx');
ok(workspaceFix.includes('(c.unreadCount || 0) > 0).length'), 'unread count is conversations not message sum');
ok(list.includes('MOBILE_TABS') && list.includes('flex-wrap'), 'mobile filters wrap as mockup, more on later row');
const composerFix = read('apps/hub-web/src/components/inbox-v2/V2Composer.tsx');
ok(composerFix.includes('input.accept = ACCEPT[kind]') && !composerFix.includes('requestAnimationFrame(() => fileRef'),
  'file picker synchronous in user gesture');
const extraFix = read('apps/hub-web/src/components/inbox-v2/V2DetailsExtra.tsx');
ok(['بيانات المحادثة','الرسائل المفضلة','الرسائل المثبتة','كتم الإشعارات','تحديد الرسائل',
  'التوقيع في هذه المحادثة','الرسائل المختفية','سمة المحادثة','حظر جهة الاتصال','مسح المحادثة','حذف المحادثة']
  .every((t) => extraFix.includes(t)), 'details panel complete sections');
const avatarFix = read('apps/hub-web/src/components/inbox-v2/V2Avatar.tsx');
ok(avatarFix.includes('onError') && avatarFix.includes('initialsOf'), 'avatar fallback never broken icon');
const apiFix = read('apps/hub-web/src/lib/inbox-v2/api.ts');
ok(apiFix.includes('warnings.push'), 'list fetch failures surfaced not swallowed');

// إصلاح لقطات المالك 2026-12-23 مساءً: لا معرف خام، تنسيق واتساب،
// توقيع مفصول، أوراق سفلية ملونة، إشعار واحد أسفل، غلاف ثابت،
// صور بديلة فورية، قائمة بلا «عرض المزيد»، تنقل أربعة بنود.
ok(cleanDisplayName('43980549013566@lid') === 'مشارك', 'raw lid name sanitized');
ok(cleanDisplayName('116441646911738') === 'مشارك', 'raw digits name sanitized');
ok(cleanDisplayName('Maya Haddad') === 'Maya Haddad', 'real name kept');
ok(sanitizeMentions('أهلا @43980549013566 تابع') === 'أهلا @مشارك تابع', 'raw mention sanitized');
const grpConv23 = { ...grp, title: 'فريق الحجوزات', isGroup: true, lineId: 'MasterNew', chatJid: '111@g.us' };
const mappedRaw23 = mapMessages([
  { key: { id: 'x1', remoteJid: '111@g.us', fromMe: false, participant: '43980549013566@lid' },
    pushName: '43980549013566@lid', messageTimestamp: 1766500000,
    message: { extendedTextMessage: { text: 'تم *التأكيد* @43980549013566',
      contextInfo: { stanzaId: 'x0', participant: '43980549013566@lid',
        quotedMessage: { conversation: 'سابق' } } } } },
  { key: { id: 'x2', remoteJid: '111@g.us', fromMe: true }, messageTimestamp: 1766500060,
    message: { conversation: 'تمام، أرسلت التأكيد.\n\nأيمن مريعي · مدير الحجوزات · واتساب الرئيسي' } },
], grpConv23, new Set(), new Set());
ok(mappedRaw23[0].senderName === 'مشارك' && mappedRaw23[0].quoted.senderName === 'مشارك',
  'sender and quoted raw ids never displayed');
ok(mappedRaw23[1].signature?.includes('واتساب الرئيسي') && !mappedRaw23[1].body.includes('واتساب الرئيسي'),
  'outgoing signature split from body');
const bubble23 = read('apps/hub-web/src/components/inbox-v2/V2MessageBubble.tsx');
ok(bubble23.includes('WaText') && bubble23.includes("calc(86% - 36px)") && bubble23.includes("'fit-content'"),
  'bubble whatsapp formatting and mockup width');
const composer23 = read('apps/hub-web/src/components/inbox-v2/V2Composer.tsx');
ok(!composer23.includes('للإرسال ·') && composer23.includes("compact ? 'اكتب رسالتك...'"),
  'no explanatory hint, mobile placeholder as mockup');
ok(['ملصق جديد','معاينة واعتماد قبل الإرسال','مشاركة موقع الفندق','إرفاق']
  .every((t) => composer23.includes(t)), 'attach sheet items descriptions sticker');
const menus23 = read('apps/hub-web/src/components/inbox-v2/V2ListMenus.tsx');
ok(!menus23.includes('sm:max-w-[340px]') && menus23.includes('V2SheetItem'),
  'row menu always bottom sheet with colored items');
const smart23 = read('apps/hub-web/src/components/inbox-v2/V2SmartMenu.tsx');
ok(smart23.includes('rgba(15, 23, 42, 0.45)') && !smart23.includes('ds-bg) 70%'),
  'sheet backdrop dark not washed');
const toaster23 = read('apps/hub-web/src/components/common/Toaster.tsx');
ok(toaster23.includes('84px') && !toaster23.includes('top-4'), 'single toast bottom, never covering header');
const shell23 = read('apps/hub-web/src/components/layout/AppShell.tsx');
ok(shell23.includes('fixed inset-0') && shell23.includes("setProperty('zoom'"),
  'shell23 fixed height and wide-viewport zoom calibration');
const globals23 = read('apps/hub-web/src/app/globals.css');
ok(globals23.includes('overflow-x: clip'), 'document never overflows or shrink-to-fits');
const avatar23 = read('apps/hub-web/src/components/inbox-v2/V2Avatar.tsx');
ok(avatar23.includes('initialsOf') && avatar23.includes('opacity'), 'avatar initials immediate under photo');
const avatarRoute23 = read('apps/hub-web/src/app/api/avatars/[jid]/route.ts');
ok(avatarRoute23.includes('negativeCache') && avatarRoute23.includes('max-age=3600'),
  'avatar negative cache at live volume');
ok(!list.includes('>عرض المزيد<') && list.includes('IntersectionObserver'),
  'list continuous scroll, no load-more button or empty gap');
const tabsLib23 = read('apps/hub-web/src/lib/pwa/tabs.ts');
const tabsBlock = tabsLib23.slice(tabsLib23.indexOf('MOBILE_TABS'), tabsLib23.indexOf('];', tabsLib23.indexOf('MOBILE_TABS')));
ok(tabsBlock.indexOf("'chats'") < tabsBlock.indexOf("'contacts'")
  && tabsBlock.indexOf("'contacts'") < tabsBlock.indexOf("'tasks'")
  && tabsBlock.indexOf("'tasks'") < tabsBlock.indexOf("'more'")
  && !tabsBlock.includes('notifications'), 'bottom nav four items as mockup');

console.log
console.log(`inbox-v2: pass ${pass} fail ${fail}`);
process.exit(fail ? 1 : 0);
