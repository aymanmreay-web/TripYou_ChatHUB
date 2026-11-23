# مقترح FIX-TAGS — تصنيفات الوسوم (Tag Categories) — إضافي فقط

> الفرع: `agent/fix/FIX-TAGS` · السؤال: Q-015 · الحالة: بانتظار اعتماد المالك/المنسق — **لم يُطبَّق شيء على القاعدة الحية**.
> الكود المدموج في الفرع يعمل اليوم **بالتدهور الرشيق**: بلا هذا المقترح تظهر كل الوسوم تحت تصنيف «عام» واحد، وتُحفظ الحقول الإضافية (category_key/description) فقط عند توفر البنية. تطبيق المقترح يُفعّل التصنيف الكامل دون أي تغيير كود لاحق.

## 1) المشكلة

- `hub.hub_tags` مسطّح: لا تصنيف يجمع الوسوم، ولا وصف، رغم أن واجهات FIX-TAGS (صفحة الوسوم، منتقي الوسوم المشترك في جهات الاتصال وصندوق الوارد) مصممة حول تصنيفات معتمدة من المالك بسلسلة عمل محددة.
- الفحص الحي (2026-11-24): `hub.tag_categories` غير موجود، و`hub.hub_tags` بلا `category_key` وبلا `description` (الأعمدة الحية: id, key, name_ar, color, kind, whatsapp_label_id, sort_order, is_active, created_at, updated_at, scope).

## 2) التغيير المقترح (إضافي محض — لا حذف ولا إعادة تسمية ولا تغيير أنواع)

```sql
-- (أ) جدول التصنيفات
create table if not exists hub.tag_categories (
  key        text primary key,
  name_ar    text not null,
  color      text,
  scope      text not null default 'both'
             check (scope in ('contact','conversation','both')),
  sort_order integer not null default 0,
  is_system  boolean not null default false,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- (ب) عمودان على hub_tags
alter table hub.hub_tags add column if not exists category_key text;
alter table hub.hub_tags add column if not exists description  text;
create index if not exists hub_tags_category_idx on hub.hub_tags (category_key);
-- لا قيد FK صلب: بقاء category_key نصاً حراً يمنع كسر أي صف قائم،
-- والكود يتعامل مع أي قيمة غير معروفة كـ«عام».
```

## 3) RLS (بنفس نمط Q-011 — hub.has_permission)

```sql
alter table hub.tag_categories enable row level security;
create policy tag_categories_read on hub.tag_categories
  for select using (hub.has_permission('tags.view'));
create policy tag_categories_write on hub.tag_categories
  for all using (hub.has_permission('tags.manage'))
  with check (hub.has_permission('tags.manage'));
```
(صلاحيتا tags.view/tags.manage موجودتان حياً أصلاً — لا صلاحيات جديدة.)

## 4) البذرة (تصنيفات + وسوم المالك المعتمدة)

التصنيفات: `general` («عام»، نظامية — وجهة كل وسم بلا تصنيف) + سبع تصنيفات محادثات بترتيب سلسلة العمل المعتمد + `marketing` («تسويق وحملات»، نطاق both).

| key | name_ar | scope | sort_order |
|---|---|---|---|
| general | عام | both | 0 |
| req_type | نوع الطلب | conversation | 1 |
| booking_stage | مرحلة الحجز | conversation | 2 |
| payment | الدفع | conversation | 3 |
| follow_up | المتابعة | conversation | 4 |
| outcome | النتيجة | conversation | 5 |
| client_type | نوع العميل | conversation | 6 |
| request_nature | طبيعة الطلب | conversation | 7 |
| marketing | تسويق وحملات | both | 8 |

وسوم المحادثات الـ35 (key = `<category>_<slug>`، scope='conversation'، kind='custom'، sort_order داخل تصنيفها):

- **req_type**: طيران `req_type_flights` · فنادق `req_type_hotels` · باقة سياحية `req_type_package` · تأشيرة `req_type_visa` · نقل ومواصلات `req_type_transfer` · شهر عسل `req_type_honeymoon` · سفر عمل `req_type_business`
- **booking_stage**: استفسار أولي `booking_stage_inquiry` · عرض سعر مُرسل `booking_stage_quoted` · حجز مؤقت `booking_stage_held` · حجز مؤكد `booking_stage_confirmed` · اكتملت الرحلة `booking_stage_completed`
- **payment**: بانتظار الدفع `payment_pending` · دفعة أولى مستلمة `payment_deposit` · مدفوع بالكامل `payment_full` · استرداد قيد المعالجة `payment_refunding`
- **follow_up**: متابعة اليوم `follow_up_today` · متابعة لاحقاً `follow_up_later` · عميل متردد `follow_up_hesitant` · يحتاج تصعيداً `follow_up_escalate` · عاجل `follow_up_urgent`
- **outcome**: حجز ناجح `outcome_booked` · خسارة — السعر `outcome_lost_price` · خسارة — توقف عن الرد `outcome_lost_silent` · شكوى `outcome_complaint` · عميل راضٍ `outcome_happy`
- **client_type**: عميل جديد `client_type_new` · عميل عائد `client_type_returning` · VIP `client_type_vip` · شركة `client_type_company` · وكيل سفر `client_type_agent`
- **request_nature**: عائلة `request_nature_family` · مجموعة `request_nature_group` · فردي `request_nature_solo`

وسوم التسويق السبعة (مفاتيح `mkt_*`، scope='both') تُزرع حياً فوراً كمفاتيح مسطّحة (انظر تسليم FIX-TAGS)؛ عند تطبيق هذا المقترح يُحدَّث `category_key='marketing'` لها بعبارة UPDATE واحدة مشروطة بالمفاتيح — بلا إعادة إنشاء وبلا فقدان أي روابط قائمة.

كل الإدراجات `ON CONFLICT (key) DO NOTHING` — إعادة التشغيل آمنة (idempotent).

## 5) الترحيل/الباكفل

- الوسوم القائمة كلها (30 حياً عند كتابة المقترح) تبقى `category_key = NULL` ⇒ يعرضها الكود تحت «عام» — **لا فقدان ولا إعادة تسمية ولا تغيير روابط** (contact_tags/conversation_tags لا تُمس).
- المدير يستطيع بعدها نقل أي وسم لتصنيفه من صفحة الوسوم (حقل التصنيف في التحرير يعمل فور توفر البنية).

## 6) التراجع

```sql
alter table hub.hub_tags drop column if exists category_key;
alter table hub.hub_tags drop column if exists description;
drop table if exists hub.tag_categories;
```
(حذف البذرة اختياري: صفوف الوسوم المزروعة تبقى وسومًا عادية صالحة بلا تصنيف.)

## 7) ما لا يشمله المقترح

- لا تغيير على `hub.conversation_tags`/`hub.contact_tags` (الروابط والصمود مثبتان حياً).
- لا مساس بـ `hub.messages` ولا بمنطق الإرسال.
- تصنيفات واتساب (kind='whatsapp') تبقى خارج التصنيفات اليدوية — تُدار من تبويب المزامنة.
