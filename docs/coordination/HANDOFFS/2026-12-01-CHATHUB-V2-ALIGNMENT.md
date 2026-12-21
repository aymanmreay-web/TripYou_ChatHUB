# ملف تسليم واستكمال — مطابقة نافذة المحادثات مع التصميم المرجعي (ChatHUB v2)

**التاريخ:** 2026-12-01  
**الكوميت المرجعي على GitHub (`main`):** `b5dcd6a`  
**الحالة الحالية للإنتاج:** منشور ويعمل على `https://hub.69.62.122.89.sslip.io` (`HTTP 200`، الحاوية `tripyou-chathub-web` بحالة `running` على السيرفر `1507912`).

---

## 1. ما تم إنجازه وتأكيده بالكامل

### أ. قاعدة البيانات (`Supabase / Postgres`)
تم تطبيق الترحيل `db/migrations/0018_chathub_v2_gaps.sql` بنجاح والتحقق من وجود العناصر التالية فعلياً في القاعدة:
1. **`hub.messages`:**
   - أعمدة جديدة: `is_revoked boolean default false`، `revoked_at timestamptz`، `album_group_id text`.
   - توسيع `messages_media_type_check` ليشمل `'contact'` و `'poll'`.
   - توسيع `messages_status_check` ليشمل `'played'` (حالة سماع الرسالة الصوتية 🎧).
2. **`hub.conversation_notes`:** جدول الملاحظات الداخلية للمحادثة (لا تصل للعميل أبداً).
3. **`hub.conversation_participants`:** جدول المشاركين في المحادثة لدعم المشاركة بين الزملاء دون نقل الإسناد (`assigned_staff_id`).

### ب. مسارات الـ API و Evolution API
- `apps/hub-web/src/app/api/evolution/instances/[name]/rich/route.ts`: إرسال `sticker` و`location` و`contact` عبر Evolution API (`/message/sendSticker`, `/message/sendLocation`, `/message/sendContact`) مع حفظها في `hub.messages`.
- `apps/hub-web/src/app/api/evolution/webhooks/route.ts`: دعم تحديث حالة `played` في `messages.update` وحفظ أثر الحذف للجميع (`is_revoked = true`) عند ورود `protocolMessage` نوع `0` في `messages.upsert`.
- `apps/hub-web/src/app/api/evolution/instances/[name]/revoke/route.ts`: تحديث `is_revoked = true` في `hub.messages` عند تنفيذ الحذف للجميع.
- `apps/hub-web/src/lib/webhookHandlers/storeMessage.ts` و `apps/hub-web/src/lib/inbox/messageMapping.ts`: دعم `contact`, `location`, `poll`, `link_preview`.
- `apps/hub-web/src/app/api/conversations/notes/route.ts` و `apps/hub-web/src/app/api/conversations/participants/route.ts`.

### ج. الواجهة (`apps/hub-web/src/components/inbox/*`)
- **اللودر المعتمد:** `components/ui/TripYouLoader.tsx` + `app/loading.tsx` + `globals.css` (شعار TripYou المتحرك فقط).
- **القائمة الجانبية:**
  - `InboxTopRow.tsx`: مبدّل الصناديق المنسدل الذي يعرض خطوط الصندوق وحالتها داخله فقط، مع إزالة زر تصفية الوارد بالخط.
  - `ConversationList.tsx` و `lib/inbox/conversationList.ts`: استبدال صف التبويبات المفرود بمنتقٍ منسدل مضغوط (9 خيارات: `الكل، غير المقروءة، غير المسندة، مسندة إليّ، المجموعات، الفردية، المثبتة، بانتظار الرد، المؤرشفة`) مع عدّاداتها.
- **الفقاعات والقوائم:**
  - `MessageBubble.tsx`: منع تحديد/نسخ النصوص (`select-none`)، حذف زر «نسخ النص»، عرض الموقع وجهة الاتصال ومعاينة الروابط، وعرض التوقيع ككتلة منفصلة في الفردي فقط.
  - `NativeChatInbox.tsx`: إزالة «نسخ معرف/رقم المرسل» من قائمة عضو المجموعة واستبداله بـ «`@` إشارة في المؤلّف» و«إظهار الرقم (ملثّم)»، وربط `onSendRich`.
- **المؤلّف ولوحة التفاصيل:**
  - `Composer.tsx`: الموجة الصوتية الحية + زر تثبيت التسجيل، تبويب الملصقات السريعة، وإرسال الموقع وجهة الاتصال.
  - `ConversationInfoPanel.tsx`: عرض وإضافة الملاحظات الداخلية وعرض المشاركين في المحادثة.

---

## 2. ما تبقى للمكمّل (المهام التالية بدقة)

للوصول إلى تطابق 100% مع كل بنود التصميم المرجعي الـ 15، يُرجى استكمال النقاط التالية بالترتيب:

1. **تجميع ألبوم الصور كفقاعة واحدة (`MessageList.tsx` / `MessageBubble.tsx`):**
   - واتساب يرسل كل صورة كرسالة مستقلة. المطلوب تجميع الصور المتتالية من نفس المرسل خلال ~10 ثوانٍ (أو عبر `album_group_id`) في شبكة صور واحدة (`2/3/4` مع عدّاد `+N`) وفتحها في `MediaLightbox` بالتنقّل الكامل.
2. **معاينة الوسائط الإلزامية عند السحب والإفلات واللصق (`NativeChatInbox.tsx` / `Composer.tsx`):**
   - ربط حدث `onDrop` على منطقة المحادثة و `onPaste` للملفات بفتح `BatchSendDialog` / `AttachmentSendDialog` لإتاحة الترتيب والحذف والإضافة والتعليق قبل أي إرسال.
3. **منتقي الإيموجي الاحترافي (`emoji-picker-element`):**
   - تثبيت حزمة `emoji-picker-element` في `apps/hub-web` وربطها في `Composer.tsx` وفي التفاعلات الكاملة في `MessageBubble.tsx` (مع fallback آمن في SSR).
4. **أزرار الحفظ/الإلغاء المثبتة ومنتقي قالب CSAT وزر طلب النقل/المشاركة في `ConversationInfoPanel.tsx`:**
   - إضافة أزرار طلب «نقل لزميل» و«مشاركة زميل» للموظف داخل لوحة التفاصيل وربطها بـ `/api/permission-requests`.
   - عرض منتقي قالب CSAT المفعّل (من `lib/csat/templates.ts` و `/api/settings/csat-templates`) ونتيجة آخر رد عميل داخل اللوحة.
   - تثبيت شريط الحفظ/الإلغاء أسفل لوحة التفاصيل وإزالة دالة `copyPhone` من اللوحة (للالتزام التام بقاعدة «لا نسخ رقم أبداً»).
5. **شاشة الجوال (`components/mobile/MobileInbox.tsx`):**
   - مراجعة مطابقة شريط التبويبات السفلي الخماسي في شاشة القائمة وإخفائه داخل المحادثة، وتفعيل السحب على الفقاعة للرد باقتباس جاهز.
6. **الفحص البصري والنشر:**
   - تشغيل `npx tsc --noEmit` واختبارات `tests/inbox`, `tests/assign`, `tests/csat`, `tests/signatures` ثم الرفع لـ `main` والنشر على السيرفر `1507912` عبر Hostinger MCP (`vps_docker_create`).

---

## 3. معلومات السيرفر والنشر (للمرجعية)
- **معرّف السيرفر (Hostinger MCP):** `virtualMachineId: 1507912` (`69.62.122.89`)
- **اسم مشروع Docker Compose:** `resvbar-hub`
- **مسار الملف على السيرفر:** `/opt/resvbar-hub/docker-compose.hub.yml`
- **الصورة:** `ttl.sh/tripyou-chathub-web-prod:24h` (تُبنى تلقائياً عبر `.github/workflows/build-deploy.yml` عند الرفع إلى `main`).
- **فحص النوع المحلي:** `Push-Location resvbar-hub\apps\hub-web; npx tsc --noEmit; Pop-Location`
- **تطبيق أي migration جديد:** `Push-Location resvbar-hub; node scripts/apply_sql.mjs db/migrations/<file>.sql; Pop-Location`
