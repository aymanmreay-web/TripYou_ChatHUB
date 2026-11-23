-- =====================================================================
-- 01_base_0005_work.sql  —  PHASE 3 PACKAGE (PREPARED, NOT APPLIED)
-- Source: db/migrations/0005_work.sql from main @ d9fa589, VERBATIM below
-- the header. Do not edit the body: any change must go back to the repo
-- migration, not to this copy.
--
-- WHY THIS IS IN THE PACKAGE (live gap, verified 2026-11-23 via the
-- Supabase Management API, project ref aypnxljvudjtasofiuhp):
-- migration 0005 was NEVER applied to the live database. None of its
-- 12 tables exist live (hub schema holds 39 objects, none task-related).
-- The merged HUB-101 tasks module cannot work live until this runs.
--
-- IDEMPOTENCY: the original migration has NO "if not exists" guards and
-- is therefore NOT re-runnable. It is safe to run exactly once, gated by
-- the pre-check in APPLY_ORDER.md (all 12 tables confirmed absent live
-- on 2026-11-23). If the pre-check ever shows a table present, STOP.
--
-- EFFECT: creates 12 NEW EMPTY tables only. Touches no existing table,
-- no existing row. Foreign keys reference hub.staff / hub.conversations
-- / hub.contacts, all verified present live, hub.staff.id is uuid.
-- NOTE: 0005 creates the tables WITHOUT RLS policies; the tasks and
-- notifications policies live in migration 0008 (not in this package —
-- see APPLY_ORDER.md, decision D7).
-- =====================================================================

-- 0005 tasks, meetings, notifications
create table hub.tasks(
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status text not null default 'open' check (status in ('open','in_progress','blocked','done','cancelled')),
  priority int not null default 2 check (priority between 1 and 4),
  assignee_id uuid references hub.staff(id),
  creator_id uuid references hub.staff(id),
  due_at timestamptz,
  conversation_id uuid references hub.conversations(id),
  contact_id uuid references hub.contacts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on hub.tasks(assignee_id, status);
create table hub.task_watchers(task_id uuid references hub.tasks(id) on delete cascade, staff_id uuid references hub.staff(id) on delete cascade, primary key(task_id, staff_id));
create table hub.task_comments(id uuid primary key default gen_random_uuid(), task_id uuid not null references hub.tasks(id) on delete cascade, author_id uuid references hub.staff(id), body text not null, created_at timestamptz not null default now());
create table hub.task_checklist(id uuid primary key default gen_random_uuid(), task_id uuid not null references hub.tasks(id) on delete cascade, text text not null, done boolean not null default false, sort int not null default 0);
create table hub.task_events(id bigserial primary key, task_id uuid not null references hub.tasks(id) on delete cascade, actor_id uuid references hub.staff(id), event text not null, detail jsonb, at timestamptz not null default now());
create table hub.task_attachments(id uuid primary key default gen_random_uuid(), task_id uuid not null references hub.tasks(id) on delete cascade, storage_path text not null, filename text, created_at timestamptz not null default now());

create table hub.meetings(
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  meet_url text,
  google_event_id text,
  organizer_id uuid references hub.staff(id),
  contact_id uuid references hub.contacts(id),
  conversation_id uuid references hub.conversations(id),
  created_at timestamptz not null default now()
);
create table hub.meeting_deliveries(
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references hub.meetings(id) on delete cascade,
  channel text not null default 'whatsapp',
  status text not null default 'pending' check (status in ('pending','sent','failed')),
  sent_at timestamptz,
  error text
);

create table hub.notifications(
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references hub.staff(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on hub.notifications(staff_id, read_at, created_at desc);
create table hub.notification_preferences(staff_id uuid references hub.staff(id) on delete cascade, kind text not null, in_app boolean not null default true, push boolean not null default true, primary key(staff_id, kind));
create table hub.push_subscriptions(id uuid primary key default gen_random_uuid(), staff_id uuid not null references hub.staff(id) on delete cascade, endpoint text unique not null, keys jsonb not null, created_at timestamptz not null default now());
create table hub.events_outbox(id bigserial primary key, topic text not null, payload jsonb not null, created_at timestamptz not null default now(), processed_at timestamptz);
