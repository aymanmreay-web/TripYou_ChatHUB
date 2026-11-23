-- =====================================================================
-- 03_hub102_signatures.sql  —  PHASE 3 PACKAGE — v2 (2026-11-23)
-- Source: coordination/proposals/HUB-102.md (Q-010), sections 1-3,
-- verbatim in substance.
--
-- v2 CHANGE (coordinator decision D-03-fix, after the v1 live failure):
-- v1 ran `alter table public.company_settings add column ...` and the
-- database rejected it with 42809 and rolled the whole script back:
-- live `public.company_settings` is a VIEW over the base table
-- `hub.company_settings`, not a table. v2 therefore puts the flag
-- column on the BASE table `hub.company_settings` and extends the
-- public view ADDITIVELY (CREATE OR REPLACE VIEW, every existing
-- column preserved in name/order/type, `signature_auto_compose`
-- appended last), so the app's read path keeps working unchanged:
-- the merged HUB-102 code (`lib/signatures/server.ts`
-- `isAutoComposeEnabled`) reads `.from('company_settings')` through
-- `getSupabaseAdmin()`, a default-schema (public) PostgREST client —
-- i.e. it reads the public view. The view replacement below was built
-- from the live `pg_get_viewdef('public.company_settings')` output
-- captured 2026-11-23, not from memory:
--   SELECT id, company_name, platform_name, logo_url, tagline,
--          primary_color, timezone, contact_email, contact_phone,
--          updated_at FROM hub.company_settings;
-- Sections 1 and 3 are unchanged from v1.
--
-- DEPENDS ON: nothing in this package (works against live public
-- signature tables). Independent of scripts 01/02/04/05.
-- IDEMPOTENT: yes. CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT
-- EXISTS, CREATE OR REPLACE VIEW (append-only), and all
-- data-migration INSERTs use ON CONFLICT DO NOTHING.
--
-- LIVE REALITY (re-verified 2026-11-23 via Supabase Management API):
-- - public.staff_signatures EXISTS live (created outside repo SQL):
--   staff_id TEXT, custom_part1/2/3, is_active, allow_custom_edit,
--   can_disable_signature, updated_at; 6 rows. Hence staff_id is TEXT
--   in the new tables and there is NO foreign key yet (public.staff.id
--   is uuid, but the legacy key is free text; adding an FK is a later
--   coordinator decision, per the proposal).
-- - public.signature_settings EXISTS live, 1 row: scope_type='system',
--   send_mode='always'. The section-3 mapping therefore produces
--   enabled=true, enforcement='required' for the 'system' policy row.
-- - hub.company_settings is the base table (10 columns: id smallint,
--   company_name, platform_name, logo_url, tagline, primary_color,
--   timezone, contact_email, contact_phone, updated_at; 1 row) and
--   public.company_settings is a view over it selecting those 10
--   columns in that order. Neither has signature_auto_compose yet.
-- - None of the three new tables exist live yet.
--
-- EFFECT ON EXISTING DATA: no existing row is updated or deleted.
-- Two flagged exceptions to "creates only":
-- (a) ADD COLUMN with DEFAULT false on hub.company_settings fills the
--     new column with false for the existing row(s) — a metadata
--     change to an existing table, value = feature OFF — and the
--     public view is replaced with an append-only extension exposing
--     it (existing view columns unchanged in name/order/type).
-- (b) Section 3 INSERTs rows into the NEW tables copied from the live
--     legacy tables (up to 6 prefs + 6 perms + 1 policy row). Source
--     rows are only read, never modified.
-- The flag stays OFF after this script; enabling it is a separate
-- launch decision after inbox wiring and a real send test.
-- =====================================================================

-- 1) New tables (public — same schema as the live signature tables the
--    API reads through Supabase)

-- Global signature policy: one 'system' row (+ optional future rows)
create table if not exists public.signature_policy (
  scope text primary key default 'system',
  enabled boolean not null default true,
  enforcement text not null default 'optional'
    check (enforcement in ('optional','required','by_role')),
  allow_name_edit boolean not null default true,
  allow_color_change boolean not null default true,
  show_line_default boolean not null default true,
  role_enforcement jsonb not null default '{}'::jsonb,  -- {"sales":"required","admin":"exempt"}
  updated_at timestamptz not null default now()
);

-- Per-staff preferences (a row exists only after an actual customisation)
create table if not exists public.staff_signature_prefs (
  staff_id text primary key,
  display_name text,          -- null = derive from the staff name at compose time
  dot_color text,             -- null = no dot
  show_line boolean,          -- null = follow the policy default
  enabled boolean,            -- null = follow the policy
  updated_at timestamptz not null default now()
);

-- Per-staff admin overrides (managed by administration only)
create table if not exists public.staff_signature_perms (
  staff_id text primary key,
  allow_custom_edit boolean not null default true,
  can_disable boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 2) Feature flag on company settings: SIGNATURE_AUTO_COMPOSE.
--    Default OFF; the code also treats a missing column as OFF.
--    v2: the column goes on the BASE table hub.company_settings
--    (public.company_settings is a view — v1's ALTER on it failed
--    with 42809), and the view is then extended append-only so the
--    public read path exposes the flag.
alter table hub.company_settings
  add column if not exists signature_auto_compose boolean not null default false;

-- Append-only view extension: the first 10 columns are the verified
-- live definition, in the original order; the flag is appended last.
create or replace view public.company_settings as
  select id,
         company_name,
         platform_name,
         logo_url,
         tagline,
         primary_color,
         timezone,
         contact_email,
         contact_phone,
         updated_at,
         signature_auto_compose
    from hub.company_settings;

-- 3) One-time data migration into the NEW tables (no data loss; the
--    legacy tables stay untouched as the fallback source).

insert into public.staff_signature_prefs (staff_id, display_name, enabled)
select staff_id,
       nullif(regexp_replace(coalesce(custom_part1, ''), '\*', '', 'g'), ''),
       is_active
  from public.staff_signatures
 where custom_part1 is not null or is_active is not null
on conflict (staff_id) do nothing;

insert into public.staff_signature_perms (staff_id, allow_custom_edit, can_disable)
select staff_id,
       coalesce(allow_custom_edit, true),
       coalesce(can_disable_signature, false)
  from public.staff_signatures
on conflict (staff_id) do nothing;

-- signature_settings (send_mode -> enforcement)
insert into public.signature_policy (scope, enabled, enforcement)
select 'system',
       coalesce(send_mode, 'always') <> 'disabled',
       case coalesce(send_mode, 'always')
         when 'manual' then 'optional'
         else 'required'
       end
  from public.signature_settings
 where scope_type = 'system'
on conflict (scope) do nothing;
