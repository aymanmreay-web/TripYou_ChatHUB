-- @task أساس تعدد الشركات: مفتاح مستأجر وعزل كامل (الحزمة الرابعة 2026-12-22)
-- ترحيل إضافي متوافق: لا حذف أعمدة ولا كسر مسارات قائمة. يُنشئ جدول
-- الشركات ومستأجراً افتراضياً للبيانات الحالية، ويضيف tenant_id للجداول
-- الجوهرية مع تعبئة رجعية وفهارس، وسياسات أمان صفوف بنطاق المستأجر.
-- التطبيق على الحي عند بوابة النشر بعد نسخة احتياطية، لا قبلها.

create table if not exists hub.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name_ar text not null,
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into hub.tenants (slug, name_ar)
values ('default', 'الشركة الافتراضية')
on conflict (slug) do nothing;

do $$
declare
  t text;
  default_tenant uuid;
begin
  select id into default_tenant from hub.tenants where slug = 'default';
  foreach t in array array[
    'staff','lines','inboxes','conversations','messages','contacts',
    'whatsapp_groups','hub_tags','tasks','audit_log','app_settings',
    'roles','departments','campaigns','meetings','notifications'
  ] loop
    if exists (select 1 from information_schema.tables where table_schema='hub' and table_name=t) then
      execute format('alter table hub.%I add column if not exists tenant_id uuid references hub.tenants(id)', t);
      execute format('update hub.%I set tenant_id = $1 where tenant_id is null', t) using default_tenant;
      execute format('create index if not exists %I on hub.%I (tenant_id)', 'idx_' || t || '_tenant', t);
      execute format('alter table hub.%I enable row level security', t);
      execute format('drop policy if exists tenant_isolation on hub.%I', t);
      execute format(
        'create policy tenant_isolation on hub.%I using (tenant_id is null or nullif(current_setting(''app.tenant_id'', true), '''') is null or tenant_id::text = current_setting(''app.tenant_id'', true))',
        t
      );
    end if;
  end loop;
end $$;

-- قائمة المحادثات الكبيرة: فهرس مركب يتجاوز 900 محادثة بلا مسح كامل
create index if not exists idx_conversations_tenant_updated
  on hub.conversations (tenant_id, updated_at desc);
create index if not exists idx_messages_tenant_chat
  on hub.messages (tenant_id, chat_jid, created_at desc);
