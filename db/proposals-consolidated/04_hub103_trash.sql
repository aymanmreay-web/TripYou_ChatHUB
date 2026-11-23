-- =====================================================================
-- 04_hub103_trash.sql  —  PHASE 3 PACKAGE (PREPARED, NOT APPLIED)
-- Source: coordination/proposals/HUB-103.md (Q-009), sections 1-4.
-- (Proposal section 5 needs no SQL: retention/gamification/purge-token
-- storage lives in hub.app_settings — see script 05.)
--
-- DEPENDS ON: hub.has_permission() — verified present live (2026-11-23),
-- together with hub.current_staff_id(). hub.audit_log exists live with
-- the exact columns the proposal assumes (id bigint, actor_id uuid,
-- action, target_type, target_id text, detail jsonb, ip inet, at).
-- IDEMPOTENT: yes. Tables/indexes use IF NOT EXISTS; policies use
-- DROP POLICY IF EXISTS + CREATE POLICY (PostgreSQL has no
-- CREATE POLICY IF NOT EXISTS); permission inserts are conflict-safe.
--
-- LIVE REALITY (re-verified 2026-11-23): none of the three trash
-- tables exist live; no trash.* permission exists live;
-- hub.permissions has the exact columns used below (key, grp,
-- label_ar, super_only, desc_ar); role 'super_admin' exists live.
--
-- EFFECT ON EXISTING DATA: inserts 3 NEW permission rows and 3 NEW
-- role-permission grants (super_admin only). FLAGGED EXCEPTION: the
-- permissions insert uses ON CONFLICT DO UPDATE, so on a re-run after
-- a manual edit it would overwrite grp/label_ar/super_only of those
-- same three trash.* rows only (forcing super_only=true, by design).
-- No other existing row is touched. hub.messages is never touched.
-- =====================================================================

-- 1) Trash tables (new, additive — plan section 16)
create table if not exists hub.trash_registry (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in
    ('conversation','message','contact','task','canned_reply','tag','list')),
  entity_id text not null,
  chat_jid text,
  title_snapshot text,
  summary jsonb,
  deleted_by uuid references hub.staff(id),
  deleted_at timestamptz not null default now(),
  delete_reason text,
  purge_after timestamptz,
  state text not null default 'trashed' check (state in ('trashed','restored','purged')),
  restored_by uuid references hub.staff(id),
  restored_at timestamptz,
  purged_by uuid references hub.staff(id),
  purged_at timestamptz
);
create index if not exists trash_registry_state_deleted_idx
  on hub.trash_registry (state, deleted_at desc);
create index if not exists trash_registry_chat_idx
  on hub.trash_registry (chat_jid) where chat_jid is not null;

create table if not exists hub.trash_chat_hidden (
  chat_jid text primary key,
  hidden_at timestamptz not null default now()
);
create table if not exists hub.trash_message_hidden (
  message_id text primary key,
  hidden_at timestamptz not null default now()
);

-- 2) RLS for the trash tables (plan 16-ز). The API layer additionally
--    enforces caller.isSuper (role_key='super_admin') on every route.
alter table hub.trash_registry enable row level security;
alter table hub.trash_chat_hidden enable row level security;
alter table hub.trash_message_hidden enable row level security;

drop policy if exists trash_registry_read on hub.trash_registry;
create policy trash_registry_read on hub.trash_registry
  for select using (hub.has_permission('trash.view'));
drop policy if exists trash_registry_write on hub.trash_registry;
create policy trash_registry_write on hub.trash_registry
  for all using (hub.has_permission('trash.restore') or hub.has_permission('trash.purge'))
  with check (hub.has_permission('trash.restore') or hub.has_permission('trash.purge'));

drop policy if exists trash_hidden_read on hub.trash_chat_hidden;
create policy trash_hidden_read on hub.trash_chat_hidden
  for select using (hub.has_permission('trash.view'));
drop policy if exists trash_hidden_write on hub.trash_chat_hidden;
create policy trash_hidden_write on hub.trash_chat_hidden
  for all using (hub.has_permission('trash.restore') or hub.has_permission('trash.purge'))
  with check (hub.has_permission('trash.restore') or hub.has_permission('trash.purge'));

drop policy if exists trash_msg_hidden_read on hub.trash_message_hidden;
create policy trash_msg_hidden_read on hub.trash_message_hidden
  for select using (hub.has_permission('trash.view'));
drop policy if exists trash_msg_hidden_write on hub.trash_message_hidden;
create policy trash_msg_hidden_write on hub.trash_message_hidden
  for all using (hub.has_permission('trash.restore') or hub.has_permission('trash.purge'))
  with check (hub.has_permission('trash.restore') or hub.has_permission('trash.purge'));

-- 3) trash.* permissions — super-admin only (super_only, not grantable
--    to any other role).
insert into hub.permissions (key, grp, label_ar, super_only) values
  ('trash.view',    'trash', 'عرض سلة المحذوفات',   true),
  ('trash.restore', 'trash', 'استعادة من السلة',     true),
  ('trash.purge',   'trash', 'الحذف النهائي من السلة', true)
on conflict (key) do update set grp = excluded.grp, label_ar = excluded.label_ar, super_only = true;

insert into hub.role_permissions (role_id, permission_key)
  select id, 'trash.view'    from hub.roles where key = 'super_admin' on conflict do nothing;
insert into hub.role_permissions (role_id, permission_key)
  select id, 'trash.restore' from hub.roles where key = 'super_admin' on conflict do nothing;
insert into hub.role_permissions (role_id, permission_key)
  select id, 'trash.purge'   from hub.roles where key = 'super_admin' on conflict do nothing;
-- Never grant to any other role, and never add individual overrides
-- (staff_permission_overrides) for non-super-admins.

-- 4) Audit log — additive extension only (the table already exists;
--    before/after values are written inside the existing detail jsonb).
create index if not exists audit_log_target_idx
  on hub.audit_log (target_type, target_id, at desc);
