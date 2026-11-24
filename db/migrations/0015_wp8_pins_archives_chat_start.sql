-- 0015 — WP8: تثبيت المحادثات وأرشفتها (لكل موظف) + صلاحية chat.start
-- خطة التنفيذ V2 — WP8 (الفجوتان G28/G29)، مقترح Q-027.
-- إضافي خالص: جدولان جديدان + مشغّلان + مفتاح كتالوج واحد ومنحه الافتراضية.
-- لا تعديل على hub.messages ولا على منطق الإرسال ولا على أي جدول قائم.
-- يُنفَّذ عبر موصّل Supabase الآمن بعد نسخة احتياطية
-- (goals hidden_files/db-backup-2026-11-24-wp8) وبقرار المالك «ابدأ WP8 الآن».

-- ── ١) تثبيت المحادثات: خاص بكل موظف، حدّ ١٠ يُفرض بمشغّل في القاعدة ──
create table if not exists hub.conversation_pins (
  staff_id        uuid not null references hub.staff(id) on delete cascade,
  conversation_id uuid not null references hub.conversations(id) on delete cascade,
  pinned_at       timestamptz not null default now(),
  primary key (staff_id, conversation_id)
);

create or replace function hub.enforce_conversation_pin_limit()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from hub.conversation_pins where staff_id = new.staff_id) >= 10 then
    raise exception 'PIN_LIMIT_EXCEEDED' using errcode = 'P0010';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_conversation_pin_limit on hub.conversation_pins;
create trigger trg_conversation_pin_limit
  before insert on hub.conversation_pins
  for each row execute function hub.enforce_conversation_pin_limit();

alter table hub.conversation_pins enable row level security;
drop policy if exists "Allow all for authenticated and service_role" on hub.conversation_pins;
create policy "Allow all for authenticated and service_role"
  on hub.conversation_pins
  for all to authenticated, service_role
  using (true) with check (true);

-- ── ٢) أرشفة المحادثات: خاصة بكل موظف ──
create table if not exists hub.conversation_archives (
  staff_id        uuid not null references hub.staff(id) on delete cascade,
  conversation_id uuid not null references hub.conversations(id) on delete cascade,
  archived_at     timestamptz not null default now(),
  primary key (staff_id, conversation_id)
);

alter table hub.conversation_archives enable row level security;
drop policy if exists "Allow all for authenticated and service_role" on hub.conversation_archives;
create policy "Allow all for authenticated and service_role"
  on hub.conversation_archives
  for all to authenticated, service_role
  using (true) with check (true);

-- خروج المحادثة من أرشيف الموظف المسندة إليه عند وصول رسالة عميل جديدة:
-- كاتب الويب هوك (storeMessage) يحدّث last_customer_message_at عند رسائل
-- العملاء فقط، فالمشغّل على هذا العمود تحديداً — دون مساس بمسار التخزين.
create or replace function hub.unarchive_on_customer_message()
returns trigger
language plpgsql
as $$
begin
  if new.assigned_staff_id is not null
     and new.last_customer_message_at is distinct from old.last_customer_message_at then
    delete from hub.conversation_archives
     where conversation_id = new.id
       and staff_id = new.assigned_staff_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_unarchive_on_customer_message on hub.conversations;
create trigger trg_unarchive_on_customer_message
  after update of last_customer_message_at on hub.conversations
  for each row execute function hub.unarchive_on_customer_message();

-- ── ٣) صلاحية بدء محادثة جديدة (G29): كتالوج + منح افتراضية للأدوار العاملة ──
insert into hub.permissions (key, grp, label_ar, desc_ar, super_only)
values ('chat.start', 'inbox', 'بدء محادثة جديدة',
        'يبدأ محادثة جديدة مع جهة أو رقم من زر «جديدة» في صندوق المحادثات (تدفق الإنشاء يُبنى في WP9).',
        false)
on conflict do nothing;

insert into hub.role_permissions (role_id, permission_key)
select r.id, 'chat.start'
  from hub.roles r
 where r.key in ('super_admin', 'sales_lead', 'support_agent')
on conflict do nothing;

-- ── ٤) security_invoker لعرض public.company_settings ──
-- الأخير من عروض public الـ27 بلا الخاصية (تحقق حي 2026-11-24: 26/27).
-- الجدول الأساس يملك سياسة «Allow all for authenticated and service_role»
-- وسياسة قراءة عامة للزائر (anon SELECT) فمسارا القراءة يعملان بهوية المستدعي.
alter view public.company_settings set (security_invoker = true);
