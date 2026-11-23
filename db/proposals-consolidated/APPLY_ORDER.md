# Phase 3 — Consolidated SQL Application Package (APPLIED — see §7)

> Status: **fully applied 2026-11-23** after the user's explicit approval
> of D1–D7 ("اعتمد الحزمة كاملة ونفّذها على القاعدة الحية"). Scripts 01, 02
> and the new 02b were applied and verified live in the first run. Script
> 03 v1 FAILED and was rolled back in full by the database (root cause:
> live `public.company_settings` is a VIEW, not a table — see §7); it was
> then rewritten as v2 under coordinator decision D-03-fix (flag column
> on the base table `hub.company_settings` + append-only view extension)
> and applied and verified, followed by scripts 04 and 05 as packaged.
> Only script 06 remains unapplied, by design (separate approval).
> Full record in §7 (Execution log).
> Sources: `coordination/proposals/HUB-101.md` (Q-008), `HUB-102.md` (Q-010),
> `HUB-103.md` (Q-009), `db/migrations/0005_work.sql`, `0008_integrations_settings_rls.sql`.
> Target: Supabase project **TripYou_ChatHUB**, ref `aypnxljvudjtasofiuhp`,
> eu-west-1, Postgres 17, `ACTIVE_HEALTHY`. Base repo state: main `d9fa589`.
> Master plan Phase 3 (plan §12): migrations for pinning/archiving/tasks
> expansion/`chat.start`/trash/signature unifier + RLS policies + backup and
> state scan, "via QUESTIONS.md". This package covers exactly the three merged
> agent proposals plus the two live gaps they depend on (base 0005 and
> `hub.app_settings`). Pinning/archiving/`chat.start` items belong to other
> plan phases and have no merged proposal yet — out of scope here.

## 1. Live re-verification (read-only, 2026-11-23, Supabase Management API)

All checks below were re-run while preparing this package (SELECT /
information_schema only). Results:

| # | Assumption | Live result |
|---|---|---|
| V1 | hub has no 0005 tables | ✅ Confirmed. hub holds **39 objects**; `tasks`, `task_watchers`, `task_comments`, `task_checklist`, `task_events`, `task_attachments`, `meetings`, `meeting_deliveries`, `notifications`, `notification_preferences`, `push_subscriptions`, `events_outbox` are **all absent** |
| V2 | `hub.app_settings` absent; `public.app_settings` exists | ✅ Confirmed. hub: absent. public: present with (key text, value jsonb, updated_at timestamptz) — identical shape to 0008's hub definition |
| V3 | Other 0008 objects live? | ⚠️ `hub.integrations`, `hub.feature_modules`, `hub.api_keys` are **also absent live** (0008 was never fully applied). Out of this package — decision D4 |
| V4 | `public.staff_signatures` shape/rows | ✅ (staff_id **text**, custom_part1/2/3, is_active, allow_custom_edit, can_disable_signature, updated_at), **6 rows** |
| V5 | `public.signature_settings` | ✅ 1 row: scope_type='system', send_mode='always' → script 03 maps it to enabled=true, enforcement='required' |
| V6 | `hub.signature_settings` absent; no signature_policy/prefs/perms | ✅ Confirmed absent (hub and public) |
| V7 | `public.company_settings` flag column | ✅ Table exists (1 row); `signature_auto_compose` column **absent** |
| V8 | `staff.id` types for FKs | ✅ `hub.staff.id` is **uuid** (0005 and trash FKs valid); `public.staff.id` is also uuid — but the legacy signature key is free **text**, so script 03 keeps TEXT and no FK (per Q-010) |
| V9 | `hub.permissions` shape; trash.* absent | ✅ Columns (key, grp, label_ar, super_only, desc_ar). No `trash.*` keys. Present: audit.view (super_only=false), settings.manage (false), tasks.view/create/assign/**manage** |
| V10 | `tasks.manage_all` live? | ⚠️ **Absent live.** Repo seed 0001 defines it and 0008's tasks RLS policies reference it, but the live DB carries `tasks.manage` instead (granted to super_admin). Decision D3 |
| V11 | Roles | ✅ Live roles: observer, sales_lead, **super_admin**, support_agent, trainee. (Repo seed also references admin/dept_manager — not live; irrelevant to this package, script 04 grants to super_admin only) |
| V12 | `hub.has_permission()` / `hub.current_staff_id()` | ✅ Both exist live (trash RLS in script 04 can rely on them) |
| V13 | `hub.audit_log` | ✅ Exists: id bigint, actor_id uuid, action, target_type, target_id **text**, detail jsonb, ip inet, at; 3 rows; indexes: pkey, idx_audit_log_at, idx_audit_log_actor (script 04's target index is new) |
| V14 | Extensions / RLS posture | ✅ pgcrypto + uuid-ossp installed (gen_random_uuid available). Live hub tables messages/staff/contacts/conversations have RLS **enabled**; audit_log has RLS disabled live |

## 2. Backup (mandatory before script 01)

Per plan §0 (backup before any migration), do **both**:

1. **Platform backup**: Supabase Dashboard → Database → Backups — confirm a
   recent daily backup exists (or trigger one / note PITR status) for project
   `aypnxljvudjtasofiuhp`, and record its timestamp in the application report.
2. **Row-level snapshots** of every existing table this package reads or
   alters, exported and stored outside the database before running anything:
   - `public.staff_signatures` (6 rows — script 03 reads it)
   - `public.signature_settings` (1 row — script 03 reads it)
   - `public.company_settings` (1 row — script 03 adds a column)
   - `hub.permissions` (55 rows) and `hub.role_permissions` (script 04 inserts)
   - `hub.audit_log` (3 rows — script 04 adds an index only; snapshot optional but cheap)
   Suggested: `select *` exports to CSV/SQL files kept with the application
   report in the goal workspace. The new tables need no snapshot (they do not
   exist yet).

## 3. Application order

Run strictly in this order, one script per transaction where the runner
allows it, stopping on any error. Scripts 03 and 05 are independent of the
others but keep the numeric order for a single auditable run.

| Order | Script | Source | Depends on |
|---|---|---|---|
| 1 | `01_base_0005_work.sql` | migration 0005 verbatim | live FK targets hub.staff/conversations/contacts ✅ |
| 2 | `02_hub101_tasks_additive.sql` | Q-008 §1–2 | script 01 |
| 3 | `03_hub102_signatures.sql` | Q-010 §1–3 | live public signature tables ✅ |
| 4 | `04_hub103_trash.sql` | Q-009 §1–4 | hub.has_permission ✅ |
| 5 | `05_app_settings_dependency.sql` | 0008 definition (coordinator finding) | — |

### Pre-checks (run immediately before the whole package; abort on mismatch)

```sql
-- P1: none of the new tables may exist yet (expect 0 rows)
select table_schema, table_name from information_schema.tables
where (table_schema='hub' and table_name in
 ('tasks','task_watchers','task_comments','task_checklist','task_events',
  'task_attachments','meetings','meeting_deliveries','notifications',
  'notification_preferences','push_subscriptions','events_outbox',
  'app_settings','trash_registry','trash_chat_hidden','trash_message_hidden'))
 or (table_schema='public' and table_name in
 ('signature_policy','staff_signature_prefs','staff_signature_perms'));
-- P2: flag column must still be absent (expect 0)
select 1 from information_schema.columns
where table_schema='public' and table_name='company_settings'
  and column_name='signature_auto_compose';
-- P3: no trash.* permissions yet (expect 0)
select count(*) from hub.permissions where key like 'trash.%';
-- P4: backup from §2 confirmed and timestamp recorded.
```

### Post-checks (after each script)

- **After 01** — expect 12 tables: the P1 hub list minus app_settings/trash
  returns exactly the 12 names of 0005; row counts all 0.
  `select count(*) from hub.tasks;` → 0.
- **After 02** — `information_schema.columns` shows `hub.tasks.completed_at`
  (timestamptz) and `completed_by` (uuid); `pg_indexes` shows
  `tasks_assignee_due_idx` on hub.tasks.
- **After 03** — the three public tables exist; `signature_auto_compose`
  present and **false** for the existing company_settings row;
  `staff_signature_prefs` row count = number of qualifying legacy rows
  (≤ 6), `staff_signature_perms` ≤ 6, `signature_policy` has the 'system'
  row with enforcement='required' (from live send_mode='always');
  legacy tables unchanged: staff_signatures still 6 rows,
  signature_settings still 1 row.
- **After 04** — three trash tables exist with RLS enabled and 6 policies;
  `hub.permissions` gains exactly trash.view/trash.restore/trash.purge
  (super_only=true); `hub.role_permissions` gains exactly 3 rows, all for
  super_admin; `audit_log_target_idx` present; hub.messages untouched.
- **After 05** — `hub.app_settings` exists, 0 rows.

## 4. Rollback notes (per script)

- **01**: the 12 tables are new and empty at apply time.
  `drop table hub.push_subscriptions, hub.notification_preferences, hub.notifications, hub.meeting_deliveries, hub.meetings, hub.task_attachments, hub.task_events, hub.task_checklist, hub.task_comments, hub.task_watchers, hub.tasks, hub.events_outbox;`
  (order respects FKs; add `cascade` only if the app has already written rows
  and the coordinator accepts losing them — check counts first).
- **02**: `drop index if exists hub.tasks_assignee_due_idx; alter table hub.tasks drop column if exists completed_at, drop column if exists completed_by;`
  (Only before the app records completions; afterwards prefer keeping the
  nullable columns — they are inert.)
- **03** (v2): `drop table public.staff_signature_prefs, public.staff_signature_perms, public.signature_policy;` then restore the original view (`create or replace view public.company_settings as select id, company_name, platform_name, logo_url, tagline, primary_color, timezone, contact_email, contact_phone, updated_at from hub.company_settings;`) and only then `alter table hub.company_settings drop column if exists signature_auto_compose;` (the view must stop referencing the column before it can be dropped).
  Legacy tables were never modified, so rollback loses only the copied rows.
- **04**: `delete from hub.role_permissions where permission_key like 'trash.%'; delete from hub.permissions where key like 'trash.%'; drop table hub.trash_registry, hub.trash_chat_hidden, hub.trash_message_hidden; drop index if exists hub.audit_log_target_idx;`
  (Check trash row counts first — a non-empty registry is operational data.)
- **05**: `drop table hub.app_settings;` after checking its row count —
  once HUB-103 code runs, it holds retention/gamification settings and
  short-lived purge tokens; export before dropping.

## 5. Risk table — effect on existing data

Promise of the package: **no script UPDATEs or DELETEs any pre-existing
row.** Every exception is listed here; there are no others.

| Script | Creates | Alters existing objects | Writes into existing tables | Exceptions / notes |
|---|---|---|---|---|
| 01 | 12 new empty tables | none | none | ⚠️ **Not idempotent** (verbatim migration, no IF NOT EXISTS). Safe exactly once, gated by pre-check P1. Also creates tables **without RLS policies** (the tasks/notifications policies live in 0008) — see D7 |
| 02 | 1 partial index | adds 2 nullable columns to hub.tasks (created by 01, empty) | none | FK on completed_by is added with the column; a re-run after a manual column add would not retro-add the FK (documented in the script header) |
| 03 | 3 new tables | ⚠️ **v2 (as applied):** adds `signature_auto_compose boolean not null default false` to the **base table** `hub.company_settings` (the existing row gains the value **false**, feature OFF) and replaces the `public.company_settings` VIEW with an append-only extension exposing the flag (v1 targeted the view directly and failed — §7) | inserts copied rows into the **new** tables only (≤6 prefs, ≤6 perms, 1 policy) | Legacy `staff_signatures`/`signature_settings` are read-only sources. Mapping send_mode 'always' → enforcement 'required' is semantic, and the new policy only governs the new code path; the flag stays OFF (D5) |
| 04 | 3 new tables, 6 RLS policies, 1 index on existing hub.audit_log | enables RLS on the 3 **new** tables only | ⚠️ inserts 3 permission rows + 3 role grants (all new rows) | ⚠️ The permissions insert uses `ON CONFLICT DO UPDATE` (verbatim from Q-009): on re-run it would overwrite grp/label_ar/super_only of the three trash.* rows themselves (forcing super_only=true by design). No other row can be affected. `hub.messages` is never touched |
| 05 | 1 new empty table (hub.app_settings) | none | none | **New coordinator finding**, not an agent proposal — needs its own approval (D2). Mirrors 0008's definition exactly; no RLS (same posture as live public.app_settings and as 0008 wrote it) |

## 6. Decisions the user must approve before application

- **D1 — Apply base migration 0005 live.** This is the largest item: it
  creates the tasks/meetings/notifications family (12 empty tables) that the
  already-merged HUB-101 module needs. Until now only *proposals* existed;
  0005 itself was never applied to the live DB.
- **D2 — Script 05 (`hub.app_settings`).** A new coordinator finding, present
  in no agent proposal: merged HUB-103 code depends on this table (retention,
  gamification, purge tokens). Approve creating it with 0008's exact
  definition, or HUB-103 settings fall back to defaults and purge
  confirmation tokens cannot be stored.
- **D3 — `tasks.manage_all` live gap (V10).** Live permissions carry
  `tasks.manage` (super_admin) but not `tasks.manage_all`, which repo seed
  0001 defines and 0008's tasks RLS uses. Proposed follow-up (SQL quoted here
  for approval, deliberately **not** an executable script in this package):
  `insert into hub.permissions (key, grp, label_ar, super_only) values ('tasks.manage_all','tasks','إدارة كل المهام',false) on conflict (key) do nothing;`
  plus the matching super_admin grant from seed 0001. Approve adding it as a
  script 02b, or defer (app-level checks in merged HUB-101 code were built
  against the repo permission set — deferral keeps the discrepancy).
- **D4 — Rest of 0008 is also missing live (V3).** `hub.integrations`,
  `hub.feature_modules`, `hub.api_keys` do not exist live. `feature_modules`
  in particular blocks the HUB-101 coordinator wiring (flipping
  `feature_modules.tasks` to active). Out of this package: approve scoping a
  follow-up package for the 0008 remainder, or defer.
- **D5 — Script 03 data migration + flag posture.** Approve copying the
  legacy signature data into the new tables (with the 'always' → 'required'
  mapping) and confirm `SIGNATURE_AUTO_COMPOSE` stays **false** after
  application; enabling it remains a separate launch decision after the
  coordinator wires the inbox send path and a real send test passes
  (preview = sent, character-for-character).
- **D6 — Backup method and window.** Approve the §2 backup (platform backup
  confirmation + row snapshots of the 5 listed tables) and the application
  window. All scripts are additive and quick, but 01/03 run against the live
  production project.
- **D7 — RLS posture of the 0005 tables.** Script 01 creates tasks and
  notifications tables without RLS enabled; their policies are in 0008
  (tasks_read/tasks_write, notif_own). The app's server data layer accesses
  hub through the service role (RLS-bypassing), so function is unaffected,
  but the posture differs from live neighbours (messages/staff have RLS on).
  Approve proceeding as packaged, or approve adding the 0008 policy excerpt
  for tasks/notifications as a script 02c before application.

## 7. Execution log (2026-11-23, live application run)

Approved by the user in the main chat, 2026-11-23 04:21 Asia/Damascus:
"اعتمد الحزمة كاملة ونفّذها على القاعدة الحية" (full package, D1–D7 as
packaged). Executed by the coordinator via the Supabase Management API
helper (`supabase_api.py query-file`), project `aypnxljvudjtasofiuhp`.
Execution method note: `query-file` posts each file as ONE query; the
endpoint executed the multi-statement files as a single implicit
transaction (proven by script 03's all-or-nothing rollback below). No
statement splitting was needed and no SQL content was improvised.

### Backup (D6, before anything) — 01:21–01:22 UTC
- Platform backups endpoint (`GET /v1/projects/<ref>/database/backups`)
  answered 200: `walg_enabled=true`, `pitr_enabled=false`, physical
  backups list EMPTY (no enumerated platform backup was returned).
  Proceeded on row snapshots, as the approval contemplated.
- Row snapshots saved to
  `~/workspace/goals/tripyou-chathub/hidden_files/db-backup-2026-11-23/`:
  `staff_signatures.json` (6 rows), `signature_settings.json` (1),
  `company_settings.json` (1), `hub_permissions.json` (55),
  `hub_role_permissions.json` (110), `hub_audit_log.json` (3),
  plus `counts.json` and `platform_backups.json`.

### Pre-checks — all passed
- P1: 0 of the new tables exist. P2: flag column absent. P3: trash.*
  permissions = 0. P4: backup above completed and recorded.

### Script 01 — `01_base_0005_work.sql` — ✅ APPLIED 01:22:54 UTC
- HTTP 201, empty result. Post-check: exactly the 12 expected tables
  exist in hub (tasks, task_watchers, task_comments, task_checklist,
  task_events, task_attachments, meetings, meeting_deliveries,
  notifications, notification_preferences, push_subscriptions,
  events_outbox); row counts 0 (tasks/meetings/notifications/outbox
  spot-checked).

### Script 02 — `02_hub101_tasks_additive.sql` — ✅ APPLIED 01:23:04 UTC
- HTTP 201. Post-check: `hub.tasks.completed_at` (timestamptz) and
  `completed_by` (uuid) present; index `tasks_assignee_due_idx` present
  (alongside 0005's `tasks_assignee_id_status_idx` and the pkey).

### Script 02b — `02b_tasks_manage_all.sql` — ✅ APPLIED 01:23:07 UTC
- Authored into the package for this run per D3 (the SQL quoted in §6
  plus the seed-0001 super_admin grant; shape mirrored from the live
  tasks.manage row: grp='tasks', super_only=false). HTTP 201.
  Post-check: permission row `tasks.manage_all` exists
  (label_ar='إدارة كل المهام', super_only=false, desc_ar null) and
  exactly one grant, to super_admin.

### Script 03 — `03_hub102_signatures.sql` — ❌ FAILED 01:23:17 UTC, fully rolled back
- Error: `42809: ALTER action ADD COLUMN cannot be performed on
  relation "company_settings" — This operation is not supported for
  views.` (section 2 of the script).
- Root cause (verified read-only immediately after): live
  `public.company_settings` is a **VIEW** over the base table
  `hub.company_settings` (view definition selects id, company_name,
  platform_name, logo_url, tagline, primary_color, timezone,
  contact_email, contact_phone, updated_at from hub.company_settings).
  Prep check V7 inspected `information_schema.tables` without
  distinguishing `table_type`, so the view was recorded as a table.
  Prep error, now corrected here.
- State after failure: because the file ran as one implicit
  transaction, NOTHING from script 03 landed — `signature_policy`,
  `staff_signature_prefs`, `staff_signature_perms` do not exist, the
  flag column was not added anywhere, and the legacy tables are
  untouched (staff_signatures 6 rows, signature_settings 1 row,
  re-verified). No partial state, no rollback action needed.
- Fix direction (NOT applied — needs coordinator/user decision):
  add `signature_auto_compose` to the BASE table
  `hub.company_settings` instead of the view, and check how the
  HUB-102 code reads the flag (public view via PostgREST would not
  expose the new column unless the view is also extended; hubDb reads
  may see it directly). Do not improvise: the view definition is
  explicit-column, so extending it is a deliberate view replacement.

### Scripts 04 and 05 — ⏸ NOT RUN
- Stopped per the package protocol (on any error: stop, verify state,
  report). Both remain exactly as packaged, ready to run on the
  coordinator's instruction. Neither depends on script 03.

### D4 follow-up authored (not applied)
- `06_0008_remainder_proposal.sql` was added to this folder: the 0008
  remainder (hub.integrations / hub.feature_modules / hub.api_keys +
  the tasks/notifications/feature_modules RLS excerpt), clearly marked
  NOT APPLIED, with a risk note. It returns for separate approval
  because enabling 0008 RLS could affect the live app.

### Final state of the run
- Applied and verified: 01, 02, 02b.
- Not applied: 03 (failed, rolled back, fix pending decision),
  04 (held), 05 (held), 06 (proposal only, by design).
- Pre-existing data integrity re-verified after the run:
  staff_signatures 6 rows, signature_settings 1 row, hub.tasks 0 rows,
  tasks.manage_all present with its super_admin grant.

### Continuation run — script 03 v2 fix + scripts 04, 05 (2026-11-23)

Coordinator decision **D-03-fix** (inside the user's full-package
approval): the flag column goes on the BASE table `hub.company_settings`,
and the `public.company_settings` view is extended ADDITIVELY (CREATE OR
REPLACE VIEW preserving every existing column name/order/type, appending
`signature_auto_compose` last), because the merged HUB-102 code reads
the flag through the public view. Scripts 04 and 05 then run as packaged.

Recon (read-only, before touching anything):
- `pg_get_viewdef('public.company_settings')` live: `SELECT id,
  company_name, platform_name, logo_url, tagline, primary_color,
  timezone, contact_email, contact_phone, updated_at FROM
  hub.company_settings;` — no WHERE, no aliases.
- `hub.company_settings` columns verified: exactly those 10, in that
  order (id smallint … updated_at timestamptz); no flag column yet.
- Code read path: `lib/signatures/server.ts` `isAutoComposeEnabled()`
  does `.from('company_settings').select('signature_auto_compose')` on
  the client passed by `app/api/signatures/compose/route.ts`, which is
  `getSupabaseAdmin()` from `lib/supabase.ts` — a default-schema
  PostgREST client (no `db.schema` override), i.e. it reads
  **public.company_settings (the view)**. The view extension is
  therefore required, exactly as D-03-fix prescribes.

Script 03 rewritten as **v2** in place: sections 1 (three CREATE TABLEs)
and 3 (legacy copy inserts) unchanged; section 2 replaced by
`alter table hub.company_settings add column if not exists
signature_auto_compose boolean not null default false;` + the
append-only `create or replace view public.company_settings` built from
the captured live viewdef. Header marked v2 with the reason. Fully
idempotent.

- **Script 03 v2 — ✅ APPLIED** (HTTP 201). Post-checks:
  `signature_auto_compose` = **false** for the existing row, read both
  through the view and on the base table; view row count 1; new viewdef
  = original 10 columns in order + `signature_auto_compose` appended;
  `staff_signature_prefs` = 6 rows, `staff_signature_perms` = 6 rows
  (both ≤ 6 as specified); `signature_policy` 'system' row: enabled=true,
  enforcement='required' (from live send_mode='always'); legacy tables
  unchanged: staff_signatures 6, signature_settings 1.
- **Script 04 — `04_hub103_trash.sql` — ✅ APPLIED as packaged**
  (HTTP 201). Post-checks: `hub.trash_registry`, `hub.trash_chat_hidden`,
  `hub.trash_message_hidden` exist with RLS **enabled** and **6 policies**
  total (2 per table); exactly **3** `trash.*` permissions
  (trash.view, trash.restore, trash.purge), all `super_only=true`;
  exactly **3** role grants, all to **super_admin** (verified via join
  on `hub.roles` — `role_permissions.role_id` is a uuid); index
  `audit_log_target_idx` present on hub.audit_log (target_type,
  target_id, at DESC); all three trash tables empty (0 rows);
  `hub.messages` untouched (script 04 never references it for writes).
- **Script 05 — `05_app_settings_dependency.sql` — ✅ APPLIED as
  packaged** (HTTP 201). Post-check: `hub.app_settings` exists with
  columns (key text, value jsonb, updated_at timestamptz) and **0 rows**.

### Final state after the continuation run
- Applied and verified live: **01, 02, 02b, 03 (v2), 04, 05** — the full
  approved package.
- Not applied: **06 only** (0008 remainder proposal; separate approval,
  unchanged).
- `SIGNATURE_AUTO_COMPOSE` remains **OFF** (flag = false; enabling is a
  separate launch decision after inbox wiring + a real send test).
- Integrity spot-checks after the run: hub.tasks 0 rows,
  hub.permissions total 59 (= 55 at backup + tasks.manage_all + 3
  trash.*), legacy signature tables unchanged (6 / 1 rows).


### Script 06 run (2026-11-23, after separate user approval)

User approval (main chat, 2026-11-23 04:29 Asia/Damascus): "اعتمد 06
كاملاً مع تدقيق RLS قبل مقتطفه" — full 06 approved, RLS diff audit
before the §C excerpt. This supersedes the continuation run's "Not
applied: 06 only" line above. Executed via the Supabase helper against
project aypnxljvudjtasofiuhp.

Backup extension (before anything): fresh snapshots
`hub_permissions_pre06.json` (59 rows) and
`hub_role_permissions_pre06.json`, plus the full pre-06 live RLS state
(`pg_policies` for schema hub + `relrowsecurity` for every hub table)
saved as `rls_state_pre06.json`, all in
`~/workspace/goals/tripyou-chathub/hidden_files/db-backup-2026-11-23/`.

- **§A — ✅ APPLIED** (HTTP 201). `hub.integrations`,
  `hub.feature_modules`, `hub.api_keys` created verbatim from repo
  migration 0008 (with IF NOT EXISTS guards). Post-check:
  information_schema columns match 0008 exactly (names, types,
  nullability, defaults), including the feature_modules status CHECK
  vocabulary ('live','beta','coming_soon','hidden') and the
  required_permission FK to hub.permissions(key).
- **§B — ✅ APPLIED** (HTTP 201). All 22 feature_modules rows from
  db/seed/0001_catalog.sql (lines 192+) inserted (ON CONFLICT DO
  NOTHING; all 19 referenced permission keys verified live first, so
  no FK failures). Coordinator wiring flip (owed from HUB-101):
  tasks row status **'coming_soon' → 'live'** — the seed/CHECK
  vocabulary has no 'active' value; 'live' is the enabled state.
  Before/after recorded; final listing: 22 modules, 3 live (inbox,
  profile, tasks).
- **§C — RLS diff audit first (read-only), then ✅ APPLIED in full.**
  Audit method: live per-table relrowsecurity + pg_policy names vs
  every prescription in repo 0008 (saved pre-state:
  rls_state_pre06.json). Findings for the §C items: RLS was OFF and
  zero policies existed on hub.tasks, hub.notifications and
  hub.feature_modules; policies tasks_read, tasks_write, notif_own,
  modules_read were all missing live. Every §C item passed the
  coordinator's gates: (a) missing live, (b) purely additive on the
  new 0005/06 tables only, (c) touches no existing live policy and
  changes no pre-existing table's RLS posture. Applied (HTTP 201):
  `alter table … enable row level security` on the three tables +
  the 4 policies verbatim from 0008. Post-check: tasks → RLS on,
  tasks_read + tasks_write; notifications → RLS on, notif_own;
  feature_modules → RLS on, modules_read. Identity in these policies
  resolves via hub.has_permission()/hub.current_staff_id() (both
  exist live); the app's server data layer uses the service role
  (RLS-bypassing), so server paths are unaffected; direct
  PostgREST/anon/authenticated reads of tasks/notifications are now
  filtered by those helpers.
- **HELD — rest of 0008, outside 06's scope, NOT applied** (needs a
  separate coordinator decision; live posture differs from 0008 and
  none of it is in the approved 06 excerpt):
  - RLS enables 0008 prescribes for hub.audit_log (live: RLS OFF) —
    pre-existing table, posture change.
  - Policies staff_read/staff_write (hub.staff), contacts_read/
    contacts_write (hub.contacts), phones_read/phones_write
    (hub.contact_phones), audit_read (hub.audit_log) — none exist
    live under those names; the live tables carry different,
    pre-existing policies (e.g. staff: "Allow all read for
    authenticated and service_role" + hub_write_staff). Creating the
    0008 policies would ADD permission-based filtering alongside
    them on production tables.
  - Constraint staff_auth_user_fk (hub.staff → auth.users) — not
    verified/applied.
  - Helper redefinitions hub.current_staff_id()/hub.has_permission()
    — live versions exist (V12); 0008's text was not re-applied.
  - RLS posture of the other 0005 family tables (task_watchers,
    task_comments, task_checklist, task_events, task_attachments,
    meetings, meeting_deliveries, notification_preferences,
    push_subscriptions, events_outbox): 0008 prescribes nothing for
    them; live RLS remains OFF, unchanged.
- **Final integrity post-checks:** hub.permissions = 59 (unchanged —
  06 adds no permissions); public.staff_signatures = 6; hub.messages
  = 2,191 rows and a normal ordered read succeeds; hub.integrations
  = 0, hub.api_keys = 0; hub.feature_modules = 22 rows (3 'live').
- **Phase 3 loose end closed:** hub.feature_modules now exists live
  and the tasks module is 'live', so the HUB-101 coordinator wiring
  flip is DONE at the DB level (the code-side Sidebar gating was the
  other half). SIGNATURE_AUTO_COMPOSE remains OFF (separate launch
  decision, unchanged).
