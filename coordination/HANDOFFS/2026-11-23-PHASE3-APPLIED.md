# Phase 3 — Live application run (2026-11-23) — PARTIAL: 01, 02, 02b applied; 03 failed & rolled back; 04, 05 held

User approval (main chat, 2026-11-23 04:21 Asia/Damascus): "اعتمد الحزمة
كاملة ونفّذها على القاعدة الحية" — full package, decisions D1–D7 as
packaged in `db/proposals-consolidated/APPLY_ORDER.md`. Full execution
log: APPLY_ORDER.md §7. This handoff is the short version.

## What landed (verified live, Supabase project aypnxljvudjtasofiuhp)
- **01_base_0005_work.sql** ✅ — 12 new empty hub tables (tasks family,
  meetings, notifications, push_subscriptions, events_outbox).
- **02_hub101_tasks_additive.sql** ✅ — `hub.tasks.completed_at`,
  `completed_by`, partial index `tasks_assignee_due_idx`.
- **02b_tasks_manage_all.sql** ✅ (new file, authored this run per D3) —
  `hub.permissions` row `tasks.manage_all` + super_admin grant.

## What did NOT land
- **03_hub102_signatures.sql** ❌ FAILED at its section 2 and rolled
  back completely (single implicit transaction). Root cause: live
  `public.company_settings` is a **VIEW** over `hub.company_settings`,
  and you cannot ADD COLUMN to a view. Prep check V7 missed the
  table_type distinction — corrected in APPLY_ORDER §7. Nothing partial:
  no signature_policy/prefs/perms tables, no flag column, legacy tables
  untouched (staff_signatures 6, signature_settings 1).
  → Coordinator decision needed: add the flag column to the base table
  `hub.company_settings` and decide whether/how to extend the public
  view, based on how the HUB-102 code reads the flag.
- **04_hub103_trash.sql** ⏸ held (stop-on-error protocol; independent
  of 03, ready to run on instruction).
- **05_app_settings_dependency.sql** ⏸ held (same).
- **06_0008_remainder_proposal.sql** 📄 authored, NOT applied (D4):
  integrations/feature_modules/api_keys + tasks/notifications RLS
  excerpt, with risk note; needs separate approval.

## Backup (D6)
Platform backups endpoint: 200, WAL-G enabled, PITR off, no enumerated
physical backups. Row snapshots of staff_signatures, signature_settings,
company_settings, hub.permissions, hub.role_permissions, hub.audit_log
in `~/workspace/goals/tripyou-chathub/hidden_files/db-backup-2026-11-23/`.
Pre-checks P1–P4 all passed before script 01.

## Next steps for the coordinator
1. Decide the script-03 fix (base-table column ± view extension), then
   re-run 03 (it is idempotent by design).
2. Run 04 and 05 (both independent of 03).
3. Present 06 for separate approval.
4. SIGNATURE_AUTO_COMPOSE remains OFF (the flag column does not exist
   yet; code treats missing as OFF — unchanged behaviour).
