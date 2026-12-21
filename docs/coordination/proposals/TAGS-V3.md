# TAGS-V3 — جداول ربط وسوم الحملات والمهام (أمر مالك 2026-11-24)

قرار المالك عند اعتماد معاينة الوسوم v3: «أضف الحملات والمهام إلى حسب الاستخدام
وبرمج بنية بحيث تصبح قابلة للوسم مع تأكيد الربط الصحيح بالجداول».

## المطبَّق حياً (بعد لقطة ما قبل في goals hidden_files/db-backup-2026-11-24-tagsv3/)
- `hub.task_tags(task_id → hub.tasks.id, tag_id → hub.hub_tags.id, PK(task_id,tag_id), created_at, created_by → hub.staff.id)` — RLS مفعّل + سياسة "Allow all for authenticated and service_role" بنمط جداول الربط الشقيقة.
- `hub.campaign_tags(campaign_id → public.campaigns.id, tag_id → hub.hub_tags.id, PK pair, created_at, created_by)` — FK عابرة للمخططات صالحة في Postgres؛ نفس RLS/السياسة.
- إثبات رحلة كاملة حياً: إدخال رابط لمهمة وحملة حقيقيتين + عدّ + حذف تنظيف (الجدولان فارغان بعد الإثبات).
- التراجع: DROP TABLE للجدولين (في ROLLBACK.md باللقطة).

## الواجهات
- GET/PUT /api/campaigns/[id]/tags (كتابة: campaigns.manage) + GET/PUT /api/tasks/[id]/tags (كتابة: tasks.view + رؤية المهمة).
- محرّر EntityTagEditor في بطاقة الحملة ولوحة تفاصيل المهمة؛ عدّادات صفحة الوسوم و«حسب الاستخدام» تقرأ الجدولين.

## مرتبط بنفس الحزمة (بيانات معتمدة من المعاينة)
إصلاح VIEW public.hub_tags (category_key+description ذيلاً)، تصنيفا «النطاق الجغرافي» و«عملاء الموظفين»،
تصنيف الـ28، إعادة تسمية «عميل VIP»، حذف 3 وسوم معتمدة، إعادة تلوين افتراضية (11 عائلة × 8 درجات).
