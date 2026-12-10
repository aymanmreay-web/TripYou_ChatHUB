-- 0019 — تصعيد SLA عند التجاوز (P9)
--
-- علامة «أُبلغ المشرفون عن نافذة الانتظار الحالية» على المحادثة.
-- مسار POST /api/conversations/sla-breach يدّعيها ذرّياً عند أول مشاهدة
-- تجاوز (آخر رسالة عميل أقدم من عتبة الحرجة 10د، بلا ردّ موظف بعدها،
-- وحالة ينطبق عليها SLA)، فلا يُبلَّغ إلا مرة واحدة لكل نافذة انتظار.
-- إعادة التسلّح تلقائية: رسالة عميل أحدث من العلامة تفتح نافذة جديدة
-- (المقارنة زمنية في قرار التصعيد — لا كتابة على مسارات التخزين).
--
-- الحالة: جاهزة — بانتظار نافذة النشر (لا تُطبَّق من بيئة البناء المحلي).
-- التحقق بعد التطبيق:
--   select column_name, data_type from information_schema.columns
--    where table_schema = 'hub' and table_name = 'conversations'
--      and column_name = 'sla_breach_notified_at';   -- صف واحد timestamptz
--   select count(*) from hub.conversations where sla_breach_notified_at is not null; -- 0 عند التطبيق

alter table hub.conversations
  add column if not exists sla_breach_notified_at timestamptz;

comment on column hub.conversations.sla_breach_notified_at is
  'P9: لحظة إبلاغ المشرفين عن تجاوز SLA لنافذة الانتظار الحالية — null = لم يُبلَّغ عن النافذة الحالية';
