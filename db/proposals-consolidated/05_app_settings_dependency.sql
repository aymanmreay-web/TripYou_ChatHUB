-- =====================================================================
-- 05_app_settings_dependency.sql  —  PHASE 3 PACKAGE (PREPARED, NOT APPLIED)
--
-- *** NEW COORDINATOR FINDING — NOT PART OF ANY AGENT PROPOSAL ***
-- *** REQUIRES SEPARATE, EXPLICIT USER APPROVAL BEFORE APPLICATION ***
--
-- Finding (verified live 2026-11-23 via Supabase Management API):
-- hub.app_settings does NOT exist in the live database, although
-- migration 0008 defines it and merged code depends on it:
-- - HUB-103 code stores trash retention policy, gamification toggles
--   and the two-step purge confirmation token hashes in
--   hub.app_settings (keys: trash_retention, gamification,
--   trash_purge:<registry_id>). Without the table those settings fall
--   back to safe defaults and purge tokens cannot be stored.
-- - public.app_settings EXISTS live with the identical shape
--   (key text, value jsonb, updated_at), but the code addresses the
--   hub schema (hubDb), so the public table does not satisfy it.
--
-- This script creates the hub table with EXACTLY migration 0008's
-- definition (db/migrations/0008_integrations_settings_rls.sql):
--   create table hub.app_settings(key text primary key,
--     value jsonb not null, updated_at timestamptz not null default now());
-- Nothing else from 0008 is included: hub.integrations,
-- hub.feature_modules and hub.api_keys are also absent live, but they
-- are separate dependencies and are flagged in APPLY_ORDER.md as a
-- distinct decision (D4), not silently bundled here.
--
-- IDEMPOTENT: yes (IF NOT EXISTS).
-- EFFECT: creates one NEW EMPTY table. Touches no existing table or
-- row. Like 0008, no RLS is enabled on it; access is server-side only,
-- the same posture as the live public.app_settings.
-- =====================================================================

create table if not exists hub.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
