-- =====================================================================
-- 03_hub102_signatures.sql  —  PHASE 3 PACKAGE (PREPARED, NOT APPLIED)
-- Source: coordination/proposals/HUB-102.md (Q-010), sections 1-3,
-- verbatim in substance.
--
-- DEPENDS ON: nothing in this package (works against live public
-- signature tables). Independent of scripts 01/02/04/05.
-- IDEMPOTENT: yes. CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT
-- EXISTS, and all data-migration INSERTs use ON CONFLICT DO NOTHING.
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
-- - public.company_settings EXISTS live, 1 row, and does NOT yet have
--   the signature_auto_compose column.
-- - None of the three new tables exist live yet.
--
-- EFFECT ON EXISTING DATA: no existing row is updated or deleted.
-- Two flagged exceptions to "creates only":
-- (a) ADD COLUMN with DEFAULT false on public.company_settings fills
--     the new column with false for the existing row(s) — a metadata
--     change to an existing table, value = feature OFF.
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
alter table public.company_settings
  add column if not exists signature_auto_compose boolean not null default false;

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
