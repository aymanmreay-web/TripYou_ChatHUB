-- 0018_chathub_v2_gaps.sql
-- سد فجوات قاعدة البيانات اللازمة لتصميم نافذة المحادثات المرجعية (ChatHUB v2):
-- 1) توسيع media_type ليشمل contact و poll
-- 2) توسيع status ليشمل played (سُمعت للرسائل الصوتية) + حقول أثر الحذف للجميع وتجميع الألبوم
-- 3) جدول الملاحظات الداخلية للمحادثة (hub.conversation_notes) - لا تصل للعميل أبداً
-- 4) جدول المشاركين في المحادثة (hub.conversation_participants) - للمشاركة دون نقل الإسناد

-- 1 & 2) تحديث القيود والأعمدة على hub.messages
do $$
declare
  c_name text;
begin
  -- إزالة قيد media_type القديم إن وجد وإعادة إنشائه موسّعاً
  select conname into c_name
  from pg_constraint
  where conrelid = 'hub.messages'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%media_type%';
  if c_name is not null then
    execute format('alter table hub.messages drop constraint %I', c_name);
  end if;

  -- إزالة قيد status القديم إن وجد وإعادة إنشائه موسّعاً
  select conname into c_name
  from pg_constraint
  where conrelid = 'hub.messages'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%status%';
  if c_name is not null then
    execute format('alter table hub.messages drop constraint %I', c_name);
  end if;
end $$;

alter table hub.messages
  add constraint messages_media_type_check
    check (media_type in ('text','image','audio','video','document','location','sticker','contact','poll','other'));

alter table hub.messages
  add constraint messages_status_check
    check (status in ('queued','sending','sent','delivered','read','played','failed'));

alter table hub.messages
  add column if not exists is_revoked boolean not null default false,
  add column if not exists revoked_at timestamptz,
  add column if not exists album_group_id text;

-- 3) جدول الملاحظات الداخلية للمحادثات (تظهر في لوحة التفاصيل فقط ولا ترسل للعميل)
create table if not exists hub.conversation_notes (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references hub.conversations(id) on delete cascade,
  author_id uuid references hub.staff(id) on delete set null,
  body text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_conversation_notes_conv on hub.conversation_notes(conversation_id, created_at desc);

-- 4) جدول المشاركين في المحادثة (المشاركة مع زميل دون نقل الإسناد)
create table if not exists hub.conversation_participants (
  conversation_id uuid not null references hub.conversations(id) on delete cascade,
  staff_id uuid not null references hub.staff(id) on delete cascade,
  added_by uuid references hub.staff(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (conversation_id, staff_id)
);
create index if not exists idx_conversation_participants_staff on hub.conversation_participants(staff_id);
