/**
 * اختبارات حزمة مطابقة واتساب (أمر المالك «يلا ابدأ» 2026-12-01):
 * 1) معرض الوسائط/الروابط/المستندات: التصنيف والعدّادات واستخراج الروابط.
 * 2) سمات المحادثة: الحلّ بالأسماء والأنماط (الافتراضية لا تلمس شيئاً).
 * 3) القوائم المخصصة: تطبيع الاسم والعضويات وفحص العضوية.
 * 4) حسم خط الإرسال الأصلي للتعديل (نفس منطق السحب).
 * 5) تعديل الرسالة في طبقة العرض: بروتوكول MESSAGE_EDIT يحدّث الهدف
 *    ويعلّمه «معدّلة» ولا يُرسم فقاعة مستقلة.
 * 6) فحوص توصيل ثابتة: المسارات والهجرة والواجهات موجودة وموصولة.
 * التشغيل من جذر المستودع: node tests/parity/run.mjs
 */
import fs from 'node:fs';
import {
  extractLinks,
  linkHost,
  buildConversationGallery,
  mediaFileName,
} from '../../apps/hub-web/src/lib/inbox/mediaGallery';
import {
  CHAT_THEMES,
  chatThemeByKey,
  isChatThemeKey,
  chatThemeStyle,
} from '../../apps/hub-web/src/lib/inbox/chatThemes';
import {
  normalizeListName,
  normalizeChatJids,
  conversationInList,
} from '../../apps/hub-web/src/lib/inbox/customLists';
import { pickOriginInstance } from '../../apps/hub-web/src/lib/inbox/originLine';
import { mapEvolutionMessages } from '../../apps/hub-web/src/lib/inbox/messageMapping';
import { normalizeArabic, arabicIncludes } from '../../apps/hub-web/src/lib/inbox/arabicSearch';
import { AUDIT_ACTIVITY_LABELS, mergeActivityPills } from '../../apps/hub-web/src/lib/inbox/activityLog';

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed++;
  else {
    failed++;
    console.error(`✗ ${label}\n  expected: ${e}\n  actual:   ${a}`);
  }
}
function ok(cond: boolean, label: string) {
  eq(cond, true, label);
}

/* ─── 1) المعرض والروابط ─── */
{
  eq(extractLinks('أهلا https://example.com/path. و https://www.trip.example/x?y=1،'), [
    'https://example.com/path',
    'https://www.trip.example/x?y=1',
  ], 'روابط: استخراج + تنظيف ترقيم ختامي');
  eq(extractLinks('لا روابط هنا'), [], 'روابط: نص بلا روابط');
  eq(extractLinks('https://a.example/1 https://a.example/1'), ['https://a.example/1'], 'روابط: إزالة التكرار');
  eq(extractLinks(null), [], 'روابط: null آمن');
  eq(linkHost('https://www.google.com/maps'), 'google.com', 'روابط: المضيف بلا www');
  eq(mediaFileName('https://cdn.example/files/report%20final.pdf?x=1'), 'report final.pdf', 'مستندات: اسم الملف من الرابط');
  eq(mediaFileName(null), 'ملف', 'مستندات: اسم افتراضي');

  const g = buildConversationGallery([
    { id: '1', body: 'صورة الحجز', media_type: 'image', media_url: 'https://x/1.jpg', sender_name: 'أ', direction: 'in', created_at: '2026-12-01T10:00:00Z' },
    { id: '2', body: '', media_type: 'video', media_url: 'https://x/2.mp4', sender_name: 'ب', direction: 'out', created_at: '2026-12-01T10:01:00Z' },
    { id: '3', body: 'العقد', media_type: 'document', media_url: 'https://x/3.pdf', sender_name: 'أ', direction: 'in', created_at: '2026-12-01T10:02:00Z' },
    { id: '4', body: '', media_type: 'audio', media_url: 'https://x/4.ogg', sender_name: 'ب', direction: 'out', created_at: '2026-12-01T10:03:00Z' },
    { id: '5', body: 'راجع https://booking.example/trip/9 من فضلك', media_type: 'text', media_url: null, sender_name: 'أ', direction: 'in', created_at: '2026-12-01T10:04:00Z' },
    { id: '6', body: '', media_type: 'image', media_url: null, sender_name: 'أ', direction: 'in', created_at: '2026-12-01T10:05:00Z' },
    { id: '7', body: 'نص عادي', media_type: 'text', media_url: null, sender_name: 'ب', direction: 'out', created_at: '2026-12-01T10:06:00Z' },
  ]);
  eq(g.counts, { media: 2, docs: 1, links: 1, audio: 1, total: 5 }, 'معرض: العدّادات بالأقسام');
  eq(g.media.map((m) => m.id), ['1', '2'], 'معرض: الوسائط صور وفيديو فقط');
  eq(g.links[0].host, 'booking.example', 'معرض: رابط بمضيفه');
  eq(g.docs[0].kind, 'document', 'معرض: المستند بنوعه');
}

/* ─── 2) السمات ─── */
{
  ok(CHAT_THEMES.length >= 5, 'سمات: مجموعة سمات متاحة');
  eq(chatThemeByKey('sky').key, 'sky', 'سمات: حلّ سمة معروفة');
  eq(chatThemeByKey('nope').key, 'default', 'سمات: مجهولة ⇒ الافتراضية');
  eq(chatThemeByKey(null).key, 'default', 'سمات: null ⇒ الافتراضية');
  ok(isChatThemeKey('night'), 'سمات: isChatThemeKey موجب');
  ok(!isChatThemeKey('nope'), 'سمات: isChatThemeKey سالب');
  eq(chatThemeStyle('default'), {}, 'سمات: الافتراضية بلا أي نمط (لا لمس للمظهر)');
  const night = chatThemeStyle('night');
  ok(typeof night['--bubble-user-bg'] === 'string' && night['--bubble-user-bg'].length > 0, 'سمات: ليلية تعرّف لون فقاعة الصادر');
  ok(typeof night.background === 'string' && night.background.length > 0, 'سمات: ليلية تعرّف خلفية الخيط');
}

/* ─── 3) القوائم المخصصة ─── */
{
  eq(normalizeListName('  حجوزات   مؤكدة  '), 'حجوزات مؤكدة', 'قوائم: تطبيع الاسم (حذف حواف + ضغط مسافات)');
  eq(normalizeListName('   '), null, 'قوائم: اسم فارغ مرفوض');
  eq(normalizeListName('x'.repeat(61)), null, 'قوائم: اسم أطول من الحد مرفوض');
  eq(normalizeListName(42), null, 'قوائم: غير نصي مرفوض');
  eq(
    normalizeChatJids([' 120@g.us ', '120@g.us', '', '963@s.whatsapp.net', 7, null]),
    ['120@g.us', '963@s.whatsapp.net'],
    'قوائم: تطبيع العضويات (تنقية + إزالة تكرار)'
  );
  eq(normalizeChatJids('nope'), [], 'قوائم: غير مصفوفة ⇒ فارغ');
  const members = new Set(['120@g.us']);
  ok(conversationInList(members, ['120@g.us']), 'قوائم: عضوية موجبة');
  ok(!conversationInList(members, ['999@g.us']), 'قوائم: عضوية سالبة');
  ok(conversationInList(members, [null, '120@g.us']), 'قوائم: أي معرّف مرشّح يكفي');
}

/* ─── 4) خط الإرسال الأصلي ─── */
{
  const lines = [
    { instance_name: 'Sells_1', phone_e164: '+963111111111' },
    { instance_name: 'Sells_2', phone_e164: '+963222222222' },
  ];
  eq(
    pickOriginInstance({ direction: 'out', sender_jid: '963222222222@s.whatsapp.net', instance_name: 'Sells_1' }, lines, 'Sells_1'),
    'Sells_2',
    'أصل: رقم المرسل يغلب خط الصف'
  );
  eq(
    pickOriginInstance({ direction: 'out', sender_jid: null, instance_name: 'Sells_1' }, lines, 'Sells_2'),
    'Sells_1',
    'أصل: بلا مرسل ⇒ خط صف الرسالة الصادرة'
  );
  eq(
    pickOriginInstance({ direction: 'in', sender_jid: '963999999999@s.whatsapp.net', instance_name: null }, lines, 'Sells_2'),
    'Sells_2',
    'أصل: واردة بلا خط صف ⇒ خط الطلب'
  );
  eq(pickOriginInstance(null, lines, 'Master'), 'Master', 'أصل: بلا صف ⇒ خط الطلب');
}

/* ─── 5) تعديل الرسالة في طبقة العرض ─── */
{
  const chatJid = '963900000000@s.whatsapp.net';
  const raw: any[] = [
    {
      key: { remoteJid: chatJid, fromMe: true, id: 'MSG1' },
      message: { conversation: 'النص الأصلي' },
      messageTimestamp: 1764600000,
      status: 'READ',
    },
    {
      key: { remoteJid: chatJid, fromMe: true, id: 'EDIT1' },
      message: {
        protocolMessage: {
          type: 14,
          key: { remoteJid: chatJid, fromMe: true, id: 'MSG1' },
          editedMessage: { conversation: 'النص بعد التعديل' },
        },
      },
      messageTimestamp: 1764600060,
    },
    {
      key: { remoteJid: chatJid, fromMe: false, id: 'MSG2' },
      message: { conversation: 'رد العميل' },
      messageTimestamp: 1764600120,
    },
  ];
  const mapped = mapEvolutionMessages(raw, chatJid, 'Sells_1');
  eq(mapped.length, 2, 'تعديل: رسالة البروتوكول لا تُرسم فقاعة');
  const target = mapped.find((m) => m.msg_key_id === 'MSG1');
  eq(target?.body, 'النص بعد التعديل', 'تعديل: نص الهدف محدّث');
  eq(target?.is_edited, true, 'تعديل: الهدف معلّم «معدّلة»');
  const other = mapped.find((m) => m.msg_key_id === 'MSG2');
  eq(other?.is_edited, undefined, 'تعديل: رسالة أخرى لا تُعلَّم');
}

/* ─── 6) فحوص التوصيل ─── */
{
  const read = (p: string) => fs.readFileSync(p, 'utf8');
  const mig = read('db/migrations/0023_whatsapp_parity.sql');
  ok(mig.includes('conversation_lists') && mig.includes('conversation_appearance') && mig.includes('ephemeral_expiration') && mig.includes('is_edited'), 'هجرة 0023: الجداول والأعمدة');
  ok(read('apps/hub-web/src/app/api/conversations/media-gallery/route.ts').includes('is_revoked'), 'مسار المعرض: يستبعد المحذوفة');
  ok(read('apps/hub-web/src/app/api/conversations/read-all/route.ts').includes('readableInstances'), 'مسار قراءة الكل: نطاق المقروء');
  ok(read('apps/hub-web/src/app/api/conversation-lists/route.ts').includes('add_items'), 'مسار القوائم: إضافة عضويات');
  ok(read('apps/hub-web/src/app/api/groups/manage/route.ts').includes('toggleEphemeral'), 'إدارة المجموعات: الرسائل المؤقتة موصولة');
  ok(read('apps/hub-web/src/app/api/evolution/instances/[name]/edit/route.ts').includes('/chat/updateMessage'), 'مسار التعديل: updateMessage');
  const bulkBar = read('apps/hub-web/src/components/desktop/inbox/BulkActionBar.tsx');
  ok(bulkBar.includes('onFavorite') && bulkBar.includes('onClearChats'), 'الشريط الجماعي: مفضلة + مسح');
  ok(read('apps/hub-web/src/lib/inbox/bulkActions.ts').includes('/api/conversations/clear'), 'التنفيذ الجماعي: مسح عبر نفس المسار الفردي');
  const composer = read('apps/hub-web/src/components/desktop/inbox/Composer.tsx');
  ok(composer.includes("capture=\"environment\"") && composer.includes('/api/polls'), 'مؤلّف سطح المكتب: كاميرا + استطلاع');
  const mobConv = read('apps/hub-web/src/components/mobile/MobileConversation.tsx');
  ok(mobConv.includes('capture="environment"') && mobConv.includes('/api/polls'), 'مؤلّف الجوال: كاميرا + استطلاع');
  const panel = read('apps/hub-web/src/components/desktop/inbox/ConversationInfoPanel.tsx');
  ok(panel.includes('MediaGallerySection') && panel.includes('GroupAdminSection'), 'اللوحة: المعرض + إدارة المجموعة');
  const bubble = read('apps/hub-web/src/components/desktop/inbox/MessageBubble.tsx');
  ok(bubble.includes('onEditMessage') && bubble.includes('onMessageInfo') && bubble.includes('معدّلة'), 'الفقاعة: تعديل + معلومات + شارة معدّلة');
  ok(read('apps/hub-web/src/components/desktop/inbox/NativeChatInbox.tsx').includes('ListsMenuButton'), 'سطح المكتب: زر القوائم موصول');
  ok(read('apps/hub-web/src/components/mobile/MobileConversationList.tsx').includes('parity'), 'الجوال: القوائم/قراءة الكل في قائمة الفلاتر');
}

/* ─── 7) موجات الإضافات (22:46–23:14): بحث عربي، SLA، أثر الحذف، معاينة إلزامية، صحة الخط، إعادة المحاولة، المنجّمة، اللودر، القشرة ─── */
{
  // بحث مُطبَّع عربياً (بند D)
  eq(normalizeArabic('أحمد'), 'احمد', 'بحث عربي: همزات');
  eq(normalizeArabic('سارة'), 'ساره', 'بحث عربي: ة/ه');
  eq(normalizeArabic('ليلى'), 'ليلي', 'بحث عربي: ي/ى');
  ok(arabicIncludes('+966505500298', '٩٦٦٥٠٥'), 'بحث عربي: أرقام عربية مشرقية تجد اللاتينية');
  ok(arabicIncludes('أحمد عطا', 'احمد'), 'بحث عربي: «احمد» يجد «أحمد»');
  ok(!arabicIncludes('خالد', 'احمد'), 'بحث عربي: لا تطابق زائف');

  const read = (p: string) => fs.readFileSync(p, 'utf8');
  // سجل النشاط + تصعيد SLA (بند B)
  eq(AUDIT_ACTIVITY_LABELS['conversation.sla_breach'], 'تجاوزت المحادثة مهلة الرد (SLA)', 'نشاط: تسمية تصعيد SLA');
  ok(read('apps/hub-web/src/app/api/conversations/sla-breach/route.ts').includes('conversation.sla_breach'), 'تصعيد SLA: يُكتب في سجل النشاط');
  ok(read('apps/hub-web/src/app/api/conversations/activity/route.ts').includes('conversation_events'), 'مسار النشاط: يقرأ أحداث المحادثة');
  // معلومات الرسالة: الطوابع الثلاثة (بند H)
  const info = read('apps/hub-web/src/app/api/conversations/message-info/route.ts');
  ok(info.includes('delivered_at') && info.includes('read_at'), 'معلومات الرسالة: أعمدة التسليم والقراءة');
  ok(read('apps/hub-web/src/components/desktop/inbox/MessageEditInfo.tsx').includes('سُلّمت'), 'معلومات الرسالة: صفوف الطوابع الثلاثة');
  // أثر الحذف (بند E)
  ok(read('apps/hub-web/src/lib/i18n/ar.ts').includes('حُذفت هذه الرسالة'), 'أثر الحذف: نص الفقاعة المعتمد');
  ok(read('apps/hub-web/src/lib/inbox/searchNormalize.ts').includes('is_deleted'), 'أثر الحذف: الاستبعاد من بحث المحادثة');
  ok(read('apps/hub-web/src/components/desktop/inbox/MessageBubble.tsx').includes('quotedDeleted'), 'أثر الحذف: اقتباس المحذوفة');
  // منتقي الإيموجي المعتمد عالمياً ببيانات محلية (بند G)
  const picker = read('apps/hub-web/src/components/desktop/inbox/EmojiPicker.tsx');
  ok(picker.includes('emoji-picker-element') && picker.includes("'/emoji-data/en.json'"), 'إيموجي: emoji-picker-element ببيانات محلية');
  ok(!picker.includes('cdn') && !picker.includes('jsdelivr'), 'إيموجي: لا مصدر CDN');
  const pkg = read('apps/hub-web/package.json');
  ok(!pkg.includes('@emoji-mart'), 'إيموجي: أُزيل بديل emoji-mart');
  // معاينة الوسائط الإلزامية (23:14)
  const mob = read('apps/hub-web/src/components/mobile/MobileConversation.tsx');
  ok(mob.includes('pendingMedia') && mob.includes('معاينة قبل الإرسال'), 'معاينة الجوال: شاشة معاينة قبل الإرسال');
  ok(!mob.includes('const ok = await data.sendMediaFile(file, composerText.trim());'), 'معاينة الجوال: لا إرسال مباشر من الاختيار');
  ok(read('apps/hub-web/src/components/desktop/inbox/NativeChatInbox.tsx').includes('handleExternalFiles'), 'معاينة سطح المكتب: سحب/لصق يمر بالمعاينة');
  // صحة الخط + إعادة المحاولة + المنجّمة (23:14)
  ok(read('apps/hub-web/src/components/desktop/inbox/LineHealthDot.tsx').includes('متصل'), 'صحة الخط: مكوّن النقطة مع نص الحالة');
  ok(read('apps/hub-web/src/components/desktop/inbox/useMessageActions.ts').includes('getLineConnectionStatus'), 'إعادة المحاولة: حارس حالة الخط');
  ok(read('apps/hub-web/src/components/desktop/inbox/ConversationHeader.tsx').includes('onOpenStarred'), 'المنجّمة: مدخل من قائمة الترويسة');
  // اللودر المعتمد وحده في مواضع التحميل (23:13)
  ok(read('apps/hub-web/src/components/ui/TripYouLoader.tsx').includes('ty-seg'), 'اللودر: شعار TripYou المتحرك');
  ok(read('apps/hub-web/src/components/mobile/MobileConversationList.tsx').includes('TripYouLoader'), 'اللودر: قائمة الجوال تستخدمه');
  ok(read('apps/hub-web/src/components/desktop/inbox/ConversationList.tsx').includes('TripYouLoader'), 'اللودر: قائمة سطح المكتب تستخدمه');
  // قشرة الشريط السفلي (تصعيد 22:50)
  const css = read('apps/hub-web/src/app/globals.css');
  ok(css.includes('--bottom-inset') && css.includes('--tabbar-h'), 'القشرة: رمزا ارتفاع الشريط السفلي');
  ok(css.includes('.msg-flow-in') && css.includes('.msg-quote-glow'), 'التدفق: حركتا الدخول وومض الاقتباس');
  ok(read('apps/hub-web/src/components/mobile/MobileSheet.tsx').includes('--bottom-inset'), 'القشرة: الأوراق السفلية فوق الشريط');
  ok(read('apps/hub-web/src/components/overlay/Menu.tsx').includes('--bottom-inset'), 'القشرة: القوائم محدودة فوق الشريط');
  // رأس تبويب جهة الاتصال: الاسم والرقم على سطرين منفصلين (عيب 22:46)
  const panel = read('apps/hub-web/src/components/desktop/inbox/ConversationInfoPanel.tsx');
  ok(panel.includes('leading-relaxed') && panel.includes('break-words'), 'رأس جهة الاتصال: اسم مكسّر الأسطر بلا تراكب');
  // مهام المحادثة: لا تجاوز أفقي (عيب 22:48)
  ok(read('apps/hub-web/src/components/tasks/TaskQuickCreate.tsx').includes('min-w-0'), 'مهام المحادثة: الحقول لا تتجاوز البطاقة');
  // الكتابة/التسجيل بالأسماء (22:54 + 23:13)
  ok(read('apps/hub-web/src/lib/inbox/typingLabel.ts').includes('يسجّل صوتًا الآن'), 'الحضور: تسمية التسجيل الصوتي');
  ok(read('apps/hub-web/src/lib/inboxNudge.ts').includes("'recording' : 'composing'"), 'الحضور: البث يحمل حالة التسجيل');
  // منشن الملاحظات الداخلية
  ok(read('apps/hub-web/src/app/api/conversations/notes/route.ts').includes('extractMentionedStaff'), 'ملاحظات: منشن الزميل يُشعر');
  // حبوب النظام في الخط الزمني
  ok(Array.isArray(mergeActivityPills([], [])), 'حبوب النظام: دالة الدمج موجودة');
}

console.log(`\nparity: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
