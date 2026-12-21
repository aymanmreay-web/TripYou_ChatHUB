# مقترح WP8 — تثبيت/أرشفة المحادثات لكل موظف + صلاحية chat.start (Q-027)

سياق: خطة التنفيذ V2 — حزمة WP8 (الفجوتان G28/G29)، بأمر المالك 2026-11-24
«ابدأ WP8 الآن بالتوازي». التشخيص الحي قبل البناء (عبر موصّل Supabase الآمن):

- لا جدولا `conversation_pins`/`conversation_archives` ولا أي عمود تثبيت/أرشفة
  على `hub.conversations` — التثبيت القائم رسائلي فقط (`hub.pinned_messages`
  و`metadata.pinned` ≤5) والمفضلة (`hub.favorites`) ميزة مختلفة؛ افتراض الخطة
  «لا جداول ولا كود» صحيح حرفياً.
- `chat.start` غائبة من الكتالوج (67 صلاحية / 124 منحة أدوار قبل التنفيذ).
- زر «جديدة» معطّل في الواجهة بتعليق مصدري يصرّح أن WP9 تربط إذن chat.start
  وتدفق الإنشاء — فالتزام WP8 هو الكتالوج والمنح وربط الزر بسبب التعطيل،
  والتدفق نفسه يبقى WP9.
- عروض public الـ27: ‏26 بـ`security_invoker=true` والأخير `company_settings`.

## §١ — الجدولان والمشغّلان (هجرة 0015)

`hub.conversation_pins` و`hub.conversation_archives`: ‏(staff_id, conversation_id)
مفتاح مركّب، FK حقيقية إلى `hub.staff`/`hub.conversations` بحذف متسلسل، RLS
مفعّل بسياسة نمط البيت «Allow all for authenticated and service_role» (الخصوصية
يفرضها مسار الـAPI: معرّف الموظف من الجلسة حصراً — نمط المفضلة والمسودات، وقبول
الخطة: «موظف لا يرى تثبيت غيره»).

- حدّ التثبيت 10 لكل موظف **بمشغّل قاعدة** `trg_conversation_pin_limit`
  يرفع `PIN_LIMIT_EXCEEDED` بـERRCODE ‏`P0010`؛ مسار التثبيت يترجمه إلى
  رسالة عربية نظيفة (409) — لا خطأ Postgres خاماً يصل الواجهة أبداً.
- خروج الأرشيف التلقائي بمشغّل `trg_unarchive_on_customer_message` على
  `hub.conversations` عند تغيّر `last_customer_message_at` (يحدّثه كاتب
  الويب هوك عند رسائل العملاء فقط): يحذف صف أرشيف **المسند إليه الحالي**
  وحده كما تنص الخطة («لمن أُسندت إليه») — دون أي مساس بمسار تخزين
  `hub.messages` أو منطق الإرسال.

## §٢ — صلاحية `chat.start` ومنحها

مفتاح إضافي واحد: grp=inbox، ‏super_only=false (قابل للمنح/السحب من مصفوفة
الأدوار). المنح الافتراضية بقرار المنسّق الموثّق هنا: `super_admin` +
`sales_lead` + `support_agent` — الأدوار العاملة في الصندوق التي تبدأ
محادثات يومياً (نص الخطة: «صلاحية chat.start + منح الأدوار»)؛ لا تُمنح
لـ`trainee` (وضع التعلم قراءة فقط) ولا `observer`. المدير الأعلى يتجاوز
الفحص أصلاً في serverAuth. مرآة العقود `packages/contracts/permissions.json`
حُدّثت بنفس الصف.

## §٣ — security_invoker

`alter view public.company_settings set (security_invoker = true)` — الجدول
الأساس يملك سياسة allow-all للمصادَقين وسياسة قراءة anon، ولكلا الدورين
منح جدول كاملة، فمسارا القراءة (العلامة التجارية العامة + جلسة الموظف)
يعملان بهوية المستدعي؛ يُتحقق منهما حياً قبل/بعد التنفيذ بـSET ROLE.

## التنفيذ والتراجع

- يُنفَّذ عبر موصّل Supabase الآمن بعد بوابة الكود، بلقطة ما قبل في
  `goals/.../hidden_files/db-backup-2026-11-24-wp8/` (الصلاحيات والمنح كاملة
  + عدّادات المحادثات + حالة العروض + إثبات غياب الجدولين).
- التراجع بسطر واحد لكل جزء: حذف صف المنح ثم صف الكتالوج؛
  `drop trigger` + `drop table` للجدولين (فارغان عند الولادة)؛
  `alter view public.company_settings set (security_invoker = false)`.
- النص الكامل: `db/migrations/0015_wp8_pins_archives_chat_start.sql`.
