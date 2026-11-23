-- =====================================================================
-- 02b_tasks_manage_all.sql  —  PHASE 3 PACKAGE (approved D3, 2026-11-23)
-- Source: APPLY_ORDER.md decision D3 (SQL quoted there for approval),
-- plus the matching super_admin grant from repo seed 0001.
--
-- WHY: live hub.permissions carries tasks.manage (granted to
-- super_admin) but NOT tasks.manage_all, which repo seed 0001 defines
-- and migration 0008's tasks RLS policies reference. Merged HUB-101
-- code was built against the repo permission set.
-- Verified live 2026-11-23 immediately before application:
-- tasks.manage row shape = (key, grp='tasks', label_ar, super_only=false,
-- desc_ar). This script mirrors it. The D3-approved insert sets
-- label_ar='إدارة كل المهام', super_only=false, grp='tasks'.
--
-- IDEMPOTENT: yes, ON CONFLICT DO NOTHING on both statements.
-- EFFECT: inserts at most ONE new permission row and ONE new grant
-- (super_admin). No existing row is updated or deleted.
-- =====================================================================

insert into hub.permissions (key, grp, label_ar, super_only)
values ('tasks.manage_all', 'tasks', 'إدارة كل المهام', false)
on conflict (key) do nothing;

insert into hub.role_permissions (role_id, permission_key)
  select id, 'tasks.manage_all' from hub.roles where key = 'super_admin'
on conflict do nothing;
