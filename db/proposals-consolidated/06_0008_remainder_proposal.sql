-- =====================================================================
-- 06_0008_remainder_proposal.sql  —  *** APPLIED 2026-11-23 ***
-- Status: authored 2026-11-23 during the Phase 3 application run, per
-- coordinator instruction on decision D4. Applied in full (§A + §B +
-- §C) on 2026-11-23 after the user's separate, explicit approval
-- ("اعتمد 06 كاملاً مع تدقيق RLS قبل مقتطفه", main chat 04:29
-- Asia/Damascus), with the live-vs-0008 RLS diff audit run before §C.
-- §B was executed with the 22 seed rows copied verbatim from
-- db/seed/0001_catalog.sql, followed by the coordinator wiring flip
-- tasks 'coming_soon' → 'live'. Full record: APPLY_ORDER.md §7
-- (Script 06 run). The rest of 0008 beyond this file's scope (staff/
-- contacts/phones/audit policies, staff_auth_user_fk, helper
-- redefinitions) remains HELD for a separate coordinator decision.
--
-- WHY THIS EXISTS: live re-verification (2026-11-23) confirmed that
-- migration 0008 was never fully applied live. Besides hub.app_settings
-- (applied separately as script 05 of the approved package), the
-- following 0008 objects are ABSENT live:
--   - hub.integrations
--   - hub.feature_modules   (blocks the HUB-101 coordinator wiring:
--                            flipping feature_modules.tasks to active)
--   - hub.api_keys
-- and the 0008 RLS enables + policies for hub.tasks / hub.notifications
-- (tasks_read, tasks_write, notif_own) do not exist live (script 01
-- created those tables with RLS disabled; decision D7 proceeded as
-- packaged, without 02c).
--
-- CONTENTS (verbatim from db/migrations/0008_integrations_settings_rls.sql,
-- minus hub.app_settings which script 05 already covers):
--   §A  the three missing tables
--   §B  feature_modules seed rows (from db/seed/0001_catalog.sql,
--       lines 192+; required for the table to be useful — the wiring
--       flip to 'live' for tasks is a separate coordinator step)
--   §C  RLS excerpt: enable RLS on hub.tasks, hub.notifications and
--       hub.feature_modules + policies tasks_read, tasks_write,
--       notif_own, modules_read
--
-- RISK NOTE (why separate approval is required):
-- 1. §C changes the live security posture of hub.tasks and
--    hub.notifications. The app server data layer uses the service
--    role (RLS-bypassing), so server paths keep working; but any
--    direct PostgREST/anon/authenticated access to these tables would
--    start being filtered by hub.has_permission()/current_staff_id(),
--    which resolve identity from the JWT `sub` claim. If any client
--    path reads tasks/notifications directly with a non-service key,
--    enabling RLS could hide rows until JWT plumbing is verified.
-- 2. tasks_read/tasks_write reference tasks.manage_all — that
--    permission is inserted by script 02b of the approved package, so
--    §C is safe to run only AFTER 02b.
-- 3. §A/§B are purely additive (new empty tables + seed rows in a new
--    table) and could be approved independently of §C.
-- 4. The rest of 0008 (staff/contacts/conversations/messages RLS
--    enables and their policies, staff_auth_user_fk, helper function
--    redefinitions) is deliberately NOT included: those objects are
--    already live in some form (V14: messages/staff/contacts/
--    conversations have RLS enabled live; helpers exist), and
--    re-applying 0008 wholesale is NOT idempotent (CREATE POLICY has
--    no IF NOT EXISTS in the original). A separate live-vs-0008 RLS
--    diff audit is the safe path for that remainder.
-- =====================================================================

-- §A — Missing tables (verbatim from 0008) ---------------------------
create table if not exists hub.integrations(
  key text primary key,            -- evolution, google, smtp, smtp ...
  enabled boolean not null default false,
  config jsonb not null default '{}'::jsonb,   -- NEVER store secrets here; secrets live in env/vault
  updated_at timestamptz not null default now()
);
create table if not exists hub.feature_modules(
  key text primary key,
  area text not null check (area in ('user','admin')),
  title_ar text not null,
  status text not null default 'coming_soon' check (status in ('live','beta','coming_soon','hidden')),
  required_permission text references hub.permissions(key),
  sort int not null default 100
);
create table if not exists hub.api_keys(id uuid primary key default gen_random_uuid(), name text not null, key_hash text not null, scopes text[] not null default '{}', created_at timestamptz not null default now(), revoked_at timestamptz);

-- §B — feature_modules seed (from db/seed/0001_catalog.sql) -----------
-- NOTE for the approver: copy the feature_modules INSERT block from
-- db/seed/0001_catalog.sql (the rows for inbox, contacts, tasks,
-- meetings, my_reports, campaigns, notifications, profile,
-- admin_dashboard, lines, ...) verbatim at approval time, so this
-- proposal never drifts from the seed. The tasks row ships with
-- status='coming_soon'; flipping it to active is the coordinator
-- wiring step, not part of this proposal.

-- §C — RLS excerpt for the 0005 tables + feature_modules --------------
-- (Requires 02b applied first: policies reference tasks.manage_all.)
alter table hub.tasks enable row level security;
alter table hub.notifications enable row level security;
alter table hub.feature_modules enable row level security;

create policy tasks_read on hub.tasks for select using (hub.has_permission('tasks.manage_all') or assignee_id = hub.current_staff_id() or creator_id = hub.current_staff_id());
create policy tasks_write on hub.tasks for all using (hub.has_permission('tasks.manage_all') or creator_id = hub.current_staff_id() or assignee_id = hub.current_staff_id()) with check (hub.has_permission('tasks.create') or hub.has_permission('tasks.manage_all'));
create policy notif_own on hub.notifications for all using (staff_id = hub.current_staff_id()) with check (staff_id = hub.current_staff_id());
create policy modules_read on hub.feature_modules for select using (hub.current_staff_id() is not null);
