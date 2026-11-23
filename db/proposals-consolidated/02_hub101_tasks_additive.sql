-- =====================================================================
-- 02_hub101_tasks_additive.sql  —  PHASE 3 PACKAGE (PREPARED, NOT APPLIED)
-- Source: coordination/proposals/HUB-101.md (Q-008), sections 1-2 only.
-- (Proposal section 4, finer-grained tasks.* permissions, is a future
-- proposal and is deliberately NOT included.)
--
-- DEPENDS ON: 01_base_0005_work.sql (hub.tasks must exist).
-- IDEMPOTENT: yes, full IF NOT EXISTS guards; safe to re-run.
-- EFFECT: adds two nullable columns and one partial index to the NEW,
-- empty hub.tasks table created by script 01. No existing live table
-- and no existing row is touched (hub.tasks does not exist live until
-- script 01 runs).
-- Live context (verified 2026-11-23): hub.staff.id is uuid, matching
-- the completed_by foreign key below.
-- =====================================================================

-- 1) Completion columns (needed later for completion-time statistics).
--    Until applied, HUB-101 code does not reference these columns; it
--    records completion in hub.task_events (event='completed').
alter table hub.tasks
  add column if not exists completed_at timestamptz,
  add column if not exists completed_by uuid references hub.staff(id);

-- 2) Index for "my tasks / upcoming" lists by due date.
--    (0005 already creates an index on (assignee_id, status).)
create index if not exists tasks_assignee_due_idx
  on hub.tasks (assignee_id, due_at)
  where status not in ('done', 'cancelled');
