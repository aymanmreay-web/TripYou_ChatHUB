-- @task أساس قاعدة البيانات للقنوات والمزوّدين والملصقات والأحداث الواردة (الحزمة الرابعة 2026-12-22)
-- ترحيل إضافي متوافق مع الكود القديم والجديد، لا يحذف أعمدة ولا يكسر مسارات قائمة.

create table if not exists hub.providers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references hub.tenants(id),
  provider_kind text not null check (provider_kind in ('whatsapp','email','telegram','meeting','gif')),
  engine text not null,
  display_name text not null,
  base_url text,
  credentials_ciphertext text,
  config_json jsonb not null default '{}'::jsonb,
  health_status text not null default 'unconfigured' check (health_status in ('healthy','degraded','down','reauth','unconfigured')),
  last_health_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists hub.channel_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references hub.tenants(id),
  channel_kind text not null check (channel_kind in ('email_personal','email_shared','email_campaign','telegram','meeting','gif')),
  provider_key text not null,
  owner_staff_id uuid references hub.staff(id) on delete set null,
  display_name text not null,
  identifier text,
  credentials_ciphertext text,
  settings_json jsonb not null default '{}'::jsonb,
  is_enabled boolean not null default true,
  health_status text not null default 'unconfigured' check (health_status in ('healthy','degraded','down','reauth','unconfigured')),
  last_tested_at timestamptz,
  last_error text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists hub.inbound_webhook_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references hub.tenants(id),
  line_id uuid references hub.lines(id) on delete cascade,
  external_message_id text not null,
  event_type text not null,
  raw_payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','processed','failed','skipped')),
  error_message text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create unique index if not exists uq_inbound_webhook_dedup
  on hub.inbound_webhook_events (coalesce(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid), line_id, external_message_id, event_type);

create table if not exists hub.sticker_packs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references hub.tenants(id),
  owner_staff_id uuid references hub.staff(id) on delete set null,
  name text not null,
  icon_path text,
  scope text not null default 'company' check (scope in ('system','company','personal')),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists hub.stickers (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references hub.sticker_packs(id) on delete cascade,
  tenant_id uuid references hub.tenants(id),
  storage_path text not null,
  format text not null default 'webp' check (format in ('webp','png','lottie')),
  width int not null default 512,
  height int not null default 512,
  content_hash text,
  created_at timestamptz not null default now()
);

create table if not exists hub.staff_stickers (
  staff_id uuid not null references hub.staff(id) on delete cascade,
  sticker_id uuid not null references hub.stickers(id) on delete cascade,
  tenant_id uuid references hub.tenants(id),
  relation_kind text not null check (relation_kind in ('favorite','recent')),
  use_count int not null default 1,
  last_used_at timestamptz not null default now(),
  primary key (staff_id, sticker_id, relation_kind)
);

-- توسيع متوافق للجداول القائمة
alter table if exists hub.lines
  add column if not exists provider_id uuid references hub.providers(id) on delete set null,
  add column if not exists engine text not null default 'evolution',
  add column if not exists capabilities_json jsonb not null default '{}'::jsonb;

alter table if exists hub.messages
  add column if not exists deletion_kind text,
  add column if not exists deleted_by_role text,
  add column if not exists client_mutation_id text;

create unique index if not exists uq_messages_client_mutation
  on hub.messages (tenant_id, client_mutation_id) where client_mutation_id is not null;

alter table if exists hub.whatsapp_groups
  add column if not exists group_category text not null default 'general';

-- تفعيل عزل المستأجر RLS على الجداول الجديدة
do $$
declare t text;
begin
  foreach t in array array['providers','channel_accounts','inbound_webhook_events','sticker_packs','stickers','staff_stickers'] loop
    execute format('create index if not exists %I on hub.%I (tenant_id)', 'idx_' || t || '_tenant', t);
    execute format('alter table hub.%I enable row level security', t);
    execute format('drop policy if exists tenant_isolation on hub.%I', t);
    execute format(
      'create policy tenant_isolation on hub.%I using (tenant_id is null or nullif(current_setting(''app.tenant_id'', true), '''') is null or tenant_id::text = current_setting(''app.tenant_id'', true))',
      t
    );
  end loop;
end $$;
