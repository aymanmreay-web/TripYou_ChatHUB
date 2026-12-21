# DB-FIX — إيداع سجل الهجرة في المستودع (2026-11-24)

## ما أُودع
- `db/migrations/0014_dbfix_schema_parity.sql` — نص SQL المطبَّق حياً كما هو موثّق في سجل الهجرة (APPLIED_MIGRATION_RECORD.md)، بترتيبه الأصلي، مع ترويسة توثّق التطبيق الحي والتفويض ومكان النسخة الاحتياطية، وقسم التراجع في ذيل الملف كتعليقات.
- سطر واحد في `coordination/STATUS.md` يلخّص الإيداع (أُلحق بذيل الملف دون أي تعديل آخر — تحقّق المنسّق أن البايتات الأصلية لم تُمسّ).
- هذا التسليم نفسه.

## ما يوثّقه الملف (طُبّق حياً 2026-11-24 بأمر المالك المباشر، عبر Supabase Management API)
1. `hub.status_definitions.ordinal` — أُضيف وعُبّئ 1..11 بإعادة إنتاج الترتيب المرئي الحالي (sort_order, created_at) + فهرس مركّب؛ بلا DEFAULT رقمي عمداً، ولم يُضف key/is_custom (النموذج القانوني في الكود هو code + is_system).
2. `hub.roles.name_ar` — أُضيف وعُبّئ من `title_ar` (5/5 صفوف) ثم فُرض NOT NULL.
3. تكافؤ عروض public — أُعيد بناء 7 عروض بإضافات أعمدة في الذيل فقط وبـ security_invoker=true: permissions+desc_ar، messages+is_auto (العرض فقط — جدول hub.messages الأساس لم يُلمس: 2,198 صفاً/17 عموداً قبل وبعد)، inboxes+supervisor_id، whatsapp_groups+invite_code/invite_url/synced_at، roles+name_ar، status_definitions+ordinal، contact_phones+wa_checked_at. فرق التكافؤ النهائي: فارغ (0 أعمدة ناقصة في 27 عرضاً).
4. جداول التواقيع الثلاثة (staff_signatures / staff_signature_prefs / staff_signature_perms): `staff_id` من text إلى uuid — كل القيم الـ18 UUID صالحة ومطابقة لـ hub.staff، والربط الصارم يعيد 6/6/6.
5. `hub.contact_phones.wa_checked_at` — timestamptz قابل للخلو، بلا أي backfill (wa_status الحي unknown ×270 — لا فحص موثّق أصلاً، وNULL هي القيمة الصادقة). (`hub.import_rows` خارج النطاق عمداً.)

## النسخ الاحتياطية والتراجع
- النسخة الاحتياطية قبل أي تغيير (في مساحة عمل المنسّق، ليست في المستودع): `hidden_files/db-backup-2026-11-24-dbfix/` وتضم `views_before.sql` (تعريفات العروض الـ27 كاملة بخياراتها ومنحها) و`rows_and_columns_before.md` (صفوف وأعمدة كل جدول لُمس) و`APPLIED_MIGRATION_RECORD.md` (السجل الكامل الذي بُني منه ملف 0014).
- التراجع لكل تغيير موثّق في ذيل `db/migrations/0014_dbfix_schema_parity.sql` وفي سجل الهجرة: حذف الأعمدة الثلاثة المضافة، إعادة تعريفات العروض من views_before.sql، وإرجاع staff_id إلى text في الجداول الثلاثة. كل التغييرات إضافية وقابلة للعكس؛ لم يحدث أي حذف أو إعادة تسمية.

## ملاحظات
- الإيداع توثيق بأثر رجعي لتغييرات حية معتمدة ومنفّذة — ليس هجرة معلّقة، ولا يغيّر أي كود تطبيق.
- بقيت توصية موثّقة بلا تنفيذ: `public.inbox_read_receipts.inbox_id` يبقى text (71/257 فقط UUID — الترحيل كان سيكسر 186 صفاً).
