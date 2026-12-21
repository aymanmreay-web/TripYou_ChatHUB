# مقترح WP4 — سكربت مسح الحالات والعدادات القديمة (G13، قرار المالك 10)

- المصدر: خطة التنفيذ v2 ‏§5-WP4 + §5-WP8 («سكربت مسح الحالات (WP4)» ضمن ترحيلات WP8 عبر QUESTIONS.md) وقرار المالك 10 في الخطة الرئيسية.
- سؤال المنسق: **Q-016** في coordination/QUESTIONS.md (رُقّم أصلاً Q-015 عند كتابة WP4، وأعاد المنسق ترقيمه إلى Q-016 بتاريخ 2026-11-24 لأن Q-015 محجوز لحزمة SIG-FIX عند بوابة المالك).
- الحالة: **مقترح فقط — لا يُنفَّذ في WP4.** التنفيذ للمنسق (Main) حصراً، بعد نسخ احتياطي متحقق منه، وبموافقة المالك. WP4 يجهّز الواجهة للوضع الجديد (الصف لا يرسم شارة حالة أصلاً؛ انظر «جاهزية الواجهة»).
- الهدف: `hub.conversations` يحمل اليوم حالات وعدادات غير مقروء متراكمة من عهد ما قبل النظام الحالي، فتظهر محادثات قديمة ومجموعات وكأن لها «حالة» سارية. بعد المسح: لا حالة ولا عدّاد لأي محادثة قائمة، و«مفتوحة» تُنشأ فقط لمحادثة فردية يصلها رسالة عميل **بعد** لحظة النشر.

## 1. النسخ الاحتياطي (قبل أي تنفيذ — خطوة المنسق)

```sql
-- لقطة كاملة للجدول داخل القاعدة نفسها (استعادة فورية) + تصدير pg_dump خارجي يحفظه المنسق
create table hub.conversations_backup_wp4 as
  select * from hub.conversations;
-- التحقق: عدد صفوف النسخة = عدد صفوف الأصل قبل التنفيذ
select (select count(*) from hub.conversations) as live,
       (select count(*) from hub.conversations_backup_wp4) as backup;
```

## 2. توسيع العمود (شرط مسبق لقيمة «بلا حالة»)

`status` اليوم `text not null default 'open'` بقيد فحص. «بلا حالة» تتطلب NULL:

```sql
alter table hub.conversations alter column status drop not null;
-- قيد الفحص الحالي يمرّر NULL أصلاً (CHECK لا يرفض NULL)، فلا حاجة لتعديله.
-- يبقى default 'open' في مكانه احتياطاً، لكن المشغّل في الخطوة 4 يتحكم بالقيمة فعلياً عند الإدراج.
```

## 3. المسح نفسه (دفعة واحدة داخل معاملة)

```sql
begin;
update hub.conversations
   set status = null,
       unread_count = 0;
commit;
-- التحقق بعد التنفيذ:
select count(*) filter (where status is not null) as with_status,  -- يجب: 0
       count(*) filter (where unread_count <> 0)  as with_unread   -- يجب: 0
  from hub.conversations;
```

## 4. قاعدة «من الآن فصاعداً» (مشغّلان — تُنشأ قبل المسح أو معه)

مسار الكتابة الوحيد للمحادثات الجديدة هو `storeMessage` (webhook) الذي يُدخل الصف دون `status` فيأخذ الافتراضي، وعند التعارض يحدّث `last_customer_message_at` دون مساس بالحالة. المشغّلان يجعلان القاعدة حتمية مهما كان مسار الكتابة:

```sql
create or replace function hub.wp4_status_on_insert() returns trigger
language plpgsql as $$
begin
  -- محادثة جديدة: «مفتوحة» للفردية فقط، والمجموعات بلا حالة
  new.status := case when new.is_group then null else 'open' end;
  return new;
end $$;

drop trigger if exists trg_wp4_status_on_insert on hub.conversations;
create trigger trg_wp4_status_on_insert
  before insert on hub.conversations
  for each row execute function hub.wp4_status_on_insert();

create or replace function hub.wp4_status_on_customer_message() returns trigger
language plpgsql as $$
begin
  -- أول رسالة عميل بعد النشر لمحادثة فردية بلا حالة ← تُفتح
  if new.last_customer_message_at is distinct from old.last_customer_message_at
     and new.last_customer_message_at is not null
     and not new.is_group
     and new.status is null then
    new.status := 'open';
  end if;
  return new;
end $$;

drop trigger if exists trg_wp4_status_on_customer_message on hub.conversations;
create trigger trg_wp4_status_on_customer_message
  before update on hub.conversations
  for each row execute function hub.wp4_status_on_customer_message();
```

ملاحظة صدق: المحادثة الفردية القائمة التي يردّ عليها الموظف أولاً (رسالة صادرة) تبقى بلا حالة حتى تصلها رسالة عميل — هذا هو نص القرار حرفياً («تصلها رسالة»). والمحادثات التي لها حالة شرعية بعد النشر (قيد المعالجة/محلولة…) لا يمسّها المشغّل الثاني لأنه يشترط `status is null`.

## 5. جاهزية الواجهة (ما فعله WP4 وما يلزم لاحقاً)

- صف القائمة (WP4) لا يرسم شارة حالة إطلاقاً (تصميم v3) — متوافق مع NULL فوراً.
- **يلزم مع التنفيذ (خارج WP4):** `statusLabel/statusBadge` في `lib/inbox/uiMaps.ts` يعيدان «مفتوحة» عند غياب الحالة، وترويسة المحادثة ترسم الشارة دائماً — بعد المسح ستُعرض «مفتوحة» زوراً للمجموعات والقديمة. التعديل المصاحب للتنفيذ: إرجاع قيمة فارغة عند `status == null` وإخفاء الشارة في الترويسة/اللوحة، وتمرير `status` الحقيقي (قد يكون null) من دمج قاعدة البيانات بدل إسناد `'open'` احتياطياً. يُنفَّذ كإيداع مصاحب لسكربت القاعدة في خطوة المنسق/WP8، لا قبله (اليوم كل الصفوف لها حالة فلا أثر مرئي).
- عدّاد «غير مقروء» في الواجهة يأتي من Evolution مباشرة لا من `hub.conversations.unread_count`، فتصفير عمود القاعدة لا يغيّر ما يراه الموظف؛ أثره على تقارير/واجهات تقرأ العمود فقط.

## 6. التراجع

```sql
begin;
update hub.conversations c
   set status = b.status, unread_count = b.unread_count
  from hub.conversations_backup_wp4 b
 where b.id = c.id;
drop trigger if exists trg_wp4_status_on_insert on hub.conversations;
drop trigger if exists trg_wp4_status_on_customer_message on hub.conversations;
alter table hub.conversations alter column status set not null;  -- بعد التأكد أن لا NULL متبقياً
commit;
-- جدول النسخ يبقى حتى يقرر المالك حذفه.
```

## أسئلة للمنسق/المالك عند التنفيذ
1. توقيت النشر المرجعي: لحظة تنفيذ الخطوة 3 هي «وقت النشر» في القرار — أي محادثة فردية وصلتها رسالة قبلها ولو بدقيقة تبقى بلا حالة. تأكيد؟
2. هل يُراد أيضاً تصفير `last_customer_message_at` للمحادثات القديمة؟ **لا يقترحه هذا المقترح**: القيمة وقائعية (آخر رسالة حقيقية) وعدّاد SLA/رادار الاقتناص يعتمدان عليها؛ المسح في القرار للحالات والعدادات فقط.
