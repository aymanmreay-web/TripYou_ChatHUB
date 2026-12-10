-- 0025 — ربط الصناديق بالوسوم (إعادة هيكلة إدارة الصناديق، المرحلة 1):
-- نوع تصفية جديد للصندوق «حسب الوسوم» (filter_type = 'tags') يحتاج جدول
-- ربط بين الصندوق ووسومه. نفس نمط جداول الربط القائمة (hub.inbox_lines /
-- hub.conversation_tags): مفتاح مركّب من الطرفين وحذف متسلسل من الطرفين —
-- حذف صندوق أو وسم يزيل روابطه فقط، والمحادثات نفسها لا تُمسّ.
-- يُنشأ الجدول فقط هنا؛ التطبيق الحي يتم عبر المنسّق بعد نجاح الاختبارات.

create table if not exists hub.inbox_tags (
  inbox_id uuid not null references hub.inboxes(id) on delete cascade,
  tag_id   uuid not null references hub.hub_tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (inbox_id, tag_id)
);

create index if not exists idx_inbox_tags_tag_id
  on hub.inbox_tags (tag_id);

-- مرآة public للوصول عبر Supabase JS (نفس اتفاقية 0014: security_invoker)
create or replace view public.inbox_tags with (security_invoker = true) as
  select inbox_id, tag_id, created_at from hub.inbox_tags;
