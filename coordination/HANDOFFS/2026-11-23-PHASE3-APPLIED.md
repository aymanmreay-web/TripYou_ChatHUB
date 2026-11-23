# Phase 3 — Live application run (2026-11-23) — COMPLETE: full approved package applied (01, 02, 02b, 03 v2, 04, 05); 06 held for separate approval

User approval (main chat, 2026-11-23 04:21 Asia/Damascus): "اعتمد الحزمة
كاملة ونفّذها على القاعدة الحية" — full package, decisions D1–D7 as
packaged in `db/proposals-consolidated/APPLY_ORDER.md`. Full execution
log: APPLY_ORDER.md §7 (first run + continuation run). This handoff is
the short version.

## What landed (verified live, Supabase project aypnxljvudjtasofiuhp)
- **01_base_0005_work.sql** ✅ — 12 new empty hub tables (tasks family,
  meetings, notifications, push_subscriptions, events_outbox).
- **02_hub101_tasks_additive.sql** ✅ — `hub.tasks.completed_at`,
  `completed_by`, partial index `tasks_assignee_due_idx`.
- **02b_tasks_manage_all.sql** ✅ (authored in the first run per D3) —
  `hub.permissions` row `tasks.manage_all` + super_admin grant.
- **03_hub102_signatures.sql v2** ✅ — see the fix below. Three new
  public tables (`signature_policy`, `staff_signature_prefs`,
  `staff_signature_perms`); legacy copy landed (prefs 6, perms 6,
  policy 'system' row enabled=true, enforcement='required' from live
  send_mode='always'); flag `signature_auto_compose` = **false**,
  readable through `public.company_settings`.
- **04_hub103_trash.sql** ✅ as packaged — 3 hub trash tables with RLS
  enabled and 6 policies; exactly 3 `trash.*` permissions, all
  super_only=true; exactly 3 grants, all to super_admin;
  `audit_log_target_idx` added; `hub.messages` untouched.
- **05_app_settings_dependency.sql** ✅ as packaged —
  `hub.app_settings` created (key text, value jsonb, updated_at
  timestamptz), 0 rows.

## The script-03 fix (coordinator decision D-03-fix)
- v1 failed at its section 2 and rolled back completely (single
  implicit transaction): live `public.company_settings` is a **VIEW**
  over `hub.company_settings`, and you cannot ADD COLUMN to a view.
  Prep check V7 missed the table_type distinction — corrected in
  APPLY_ORDER §7. Nothing partial landed from v1.
- Recon for the fix: live `pg_get_viewdef` = plain 10-column select
  from `hub.company_settings`; the merged HUB-102 code
  (`lib/signatures/server.ts` → `isAutoComposeEnabled`, called from
  the compose route with `getSupabaseAdmin()`, a default-schema
  PostgREST client) reads `.from('company_settings')` — i.e. the
  **public view**.
- v2 therefore: `ALTER TABLE hub.company_settings ADD COLUMN IF NOT
  EXISTS signature_auto_compose boolean NOT NULL DEFAULT false`, then
  `CREATE OR REPLACE VIEW public.company_settings` built from the
  captured live definition with the flag appended last (existing
  columns preserved in name/order/type). Sections 1 and 3 unchanged.
  Post-checks all passed (flag false via view and base; counts 6/6;
  legacy tables unchanged at 6 / 1 rows).

## What did NOT land
- **06_0008_remainder_proposal.sql** 📄 authored, NOT applied (D4):
  integrations/feature_modules/api_keys + tasks/notifications RLS
  excerpt, with risk note; needs separate approval. (Note: until
  `hub.feature_modules` exists, the HUB-101 wiring flip stays blocked.)

## Backup (D6)
Platform backups endpoint: 200, WAL-G enabled, PITR off, no enumerated
physical backups. Row snapshots of staff_signatures, signature_settings,
company_settings, hub.permissions, hub.role_permissions, hub.audit_log
in `~/workspace/goals/tripyou-chathub/hidden_files/db-backup-2026-11-23/`.
Pre-checks P1–P4 all passed before script 01.

## Next steps for the coordinator
1. Present 06 for separate approval.
2. SIGNATURE_AUTO_COMPOSE remains OFF (flag column now exists and is
   false). Enabling it is a separate launch decision after the
   coordinator wires the inbox send path and a real send test passes
   (preview = sent, character-for-character).
3. HUB-103 settings/trash code paths can now run against live tables
   (trash tables + hub.app_settings exist); smoke-test on next deploy.
