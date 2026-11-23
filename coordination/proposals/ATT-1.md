# مقترح ATT-1 — الورديات والحضور (SQL إضافي فقط)

الحالة: **مقترح — لم يُطبَّق شيء على القاعدة الحية.** الكود في فرع
`agent/feature/ATT-1` مبني بالتدهور الرشيق: ما يعمل بلا هذا المقترح
يعمل اليوم، وما ينتظره يعيد حالة «غير مفعّلة بعد» عربية (503
بالتصميم، نمط سلة HUB-103) — لا انهيار في أي سطح.

## ما يعمل اليوم بلا أي SQL جديد (لا يحتاج هذا المقترح)

- كاتب الحضور على جداول 0012 القائمة أصلاً: `hub.staff_sessions`
  (فتح/إغلاق/استبدال)، `hub.staff_activity_log` (login/logout/
  heartbeat/timeout مع `detail.last_activity_at` ولحظات النشاط)،
  `hub.staff_presence` (الحالة اللحظية) — مع الكنّاس الذي يغلق
  الجلسات المعلّقة عند آخر نبضة لها.
- إعدادات «زمن العمل» (المنطقة الافتراضية للنظام + عتبة إيقاف
  الخمول) في `hub.app_settings` بالمفتاح `work_time` (نمط 0008).
- عدّادات اليوم ومراقبة الدوام: تُحسب بمحرك نقي في التطبيق من
  جلسات ونبضات 0012 — **لا تعتمد على `hub.v_attendance_daily`**
  (انظر البند 3 أدناه).

## البند 1 — جدولا القوالب والإسنادات (جديدان)

```sql
create table if not exists hub.shift_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  mode text not null check (mode in ('fixed','free')),
  -- للنمط المحدد
  start_time time,
  end_time time,
  -- للنمط الحر
  target_net_minutes int,
  window_start time,
  window_end time,
  peak_start time,
  peak_end time,
  -- مشترك
  breaks jsonb not null default '[]'::jsonb,
  late_grace_minutes int not null default 10,
  is_system boolean not null default false,
  created_by uuid references hub.staff(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (mode = 'fixed' or target_net_minutes is not null),
  check ((peak_start is null) = (peak_end is null)),
  check ((window_start is null) = (window_end is null))
);

create table if not exists hub.staff_shift_assignments (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references hub.staff(id) on delete cascade,
  template_id uuid not null references hub.shift_templates(id) on delete cascade,
  days jsonb not null default '[]'::jsonb,        -- أرقام 0 (الأحد) .. 6 (السبت)
  override jsonb,                                  -- تخصيص المدير: أي حقل فيه يغلب القالب
  active_from date,
  active_to date,
  created_by uuid references hub.staff(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (active_to is null or active_from is null or active_to >= active_from)
);
create index if not exists idx_shift_assignments_staff
  on hub.staff_shift_assignments(staff_id);
create index if not exists idx_shift_assignments_template
  on hub.staff_shift_assignments(template_id);
```

بذرة القوالب السبعة المعتمدة من المالك في صفحة المعاينة (تُدخل
بأسماء ثابتة و`is_system = true`؛ لا تُحذف من الواجهة، تُعطَّل
بالتخصيص): الصباحية 09:00–17:00 (غداء 60 غير مدفوع)، المبكرة
07:00–15:00 (30 غير مدفوع)، المسائية 16:00–00:00 (45 غير مدفوع)،
الليلية 22:00–06:00 (60 غير مدفوع)، النهارية الكاملة 08:00–20:00
(غداء 60 غير مدفوع + قصيرة 15 مدفوعة)، المرن (حر: هدف 480 دقيقة،
نافذة تواجد 08:00–22:00، استراحة 60 غير مدفوعة)، جزئي 10:00–14:00
(بلا بريكات). سماح التأخر الافتراضي 10 دقائق في الكل. البذرة نفسها
موجودة في الكود (`DEFAULT_SHIFT_TEMPLATES`) مرجعاً حرفياً للقيم.

ملاحظة تصميم: لا جدول `work_schedules` جديد ولا تعديل على
`hub.work_schedules` القائم من 0001 — ذلك الجدول يصف جداول أسبوعية
ساكنة بلا إسنادات متعددة ولا تخصيصات؛ نموذج ATT-1 (قالب + إسناد +
تخصيص) مختلف بنيوياً، وإعادة استعماله كانت ستفرض أعمدة لا معنى
لها. الإسناد المتعدد (موظف × قوالب × أيام × نطاق سريان) هو قلب
قرار المالك، وهذا المقترح هو أبسط شكل يحمله.

## البند 2 — التجاوز الشخصي للمنطقة الزمنية

```sql
alter table hub.staff add column if not exists timezone text;
```

قيمة IANA (مثل `Asia/Damascus`) أو NULL = افتراضي النظام من
`app_settings.work_time`. الكود يتحقق من صلاحية الاسم بـ Intl قبل
الحفظ وبعده؛ قيمة فاسدة تسقط للافتراضي ثم لدمشق — لا تنكسر أي
شاشة. التجاوز يقود: الأوقات المعروضة للمشاهد، حدّ يوم عدّاده،
ونطاقات تقاريره. اللحظات تُخزّن UTC دائماً ولا يتغير ذلك.

## البند 3 — إصلاح منطقة العرض اليومي في الـ VIEW القائم

`hub.v_attendance_daily` (من 0012) يحسب اليوم بـ
`at time zone 'Asia/Riyadh'` — منطقة خاطئة لهذا المشروع (قرار
المالك: دمشق). الإصلاح استبدال حرفي في تعريف الـ VIEW فقط:

```sql
create or replace view hub.v_attendance_daily as
  -- نفس تعريف 0012 حرفياً مع 'Asia/Damascus' بدل 'Asia/Riyadh'
  -- في الموضعين (عمود day وتجميع group by)
  select ... (ss.started_at at time zone 'Asia/Damascus')::date as day ...;
```

محرك ATT-1 لا يقرأ هذا الـ VIEW (يحسب من الجلسات مباشرة
بالمنطقة الفعّالة)، فالإصلاح يخص أي مستهلك قاعدة مباشر مستقبلاً —
ويبقى واجباً لأن بقاء «الرياض» في تعريف حي يزرع خطأ صامتاً.

## البند 4 — RLS

```sql
alter table hub.shift_templates enable row level security;
alter table hub.staff_shift_assignments enable row level security;
-- سياسات قراءة للموظفين المصادقين وكتابة لخدمة التطبيق، بنمط
-- سياسات جداول 0008/0012 القائمة؛ الفرض الحقيقي للصلاحيات
-- (staff.manage / staff.view / settings.manage) خادمي في الكود.
```

لا صلاحيات جديدة في الكتالوج: القوالب والإسنادات تُدار بـ
`staff.manage`، والمراقبة تُقرأ بـ `staff.view` أو
`reports.view_team`/`reports.view_all`، وإعدادات زمن العمل بـ
`settings.manage` — كلها مزروعة أصلاً.

## التراجع

```sql
drop table if exists hub.staff_shift_assignments;
drop table if exists hub.shift_templates;
alter table hub.staff drop column if exists timezone;
-- وإعادة تعريف v_attendance_daily بنسخة 0012 الأصلية إن لزم
```

حذف الجدولين يعيد الواجهة لحالة «غير مفعّلة بعد» فوراً دون كسر
كاتب الحضور أو العدّادات (تعمل على 0012 وapp_settings).

## ما لا يمسّه المقترح

`hub.messages` وبنية تخزينها ومسار الإرسال — خارج النطاق كلياً.
جداول 0012 الثلاثة — تُستعمل كما هي، بلا أي تعديل تعريف.
