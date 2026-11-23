-- 0014_dbfix_schema_parity.sql
-- DB-FIX — schema parity fixes, APPLIED LIVE on 2026-11-24 by DB-FIX under the owner's
-- direct order («اصلح جداول الداتا بيز كما تراه مناسبا — تصرف كمهندس بيانات محترف عالمي»,
-- in reply to the schema-drift audit), via the Supabase Management API helper.
-- Project: TripYou_ChatHUB (ref aypnxljvudjtasofiuhp). This file is the in-repo record of
-- SQL that has ALREADY been applied and verified live; it is deposited for bookkeeping,
-- not as a pending migration.
-- Backup taken BEFORE any change (coordinator workspace):
--   hidden_files/db-backup-2026-11-24-dbfix/ — views_before.sql (all 27 public view
--   definitions with options + grants) and rows_and_columns_before.md (rows/columns of
--   every touched table), plus APPLIED_MIGRATION_RECORD.md (the full applied record).
-- Rollback: see the trailing comment block at the end of this file.
-- Verified after application: public-view ↔ hub parity diff EMPTY (0 missing columns in
-- 27 views); hard drift in main's scope = ZERO; hub.messages base table untouched
-- (2,198 rows / 17 columns before and after — only its public VIEW gained is_auto).

-- 1) status_definitions.ordinal
ALTER TABLE hub.status_definitions ADD COLUMN IF NOT EXISTS ordinal integer;
UPDATE hub.status_definitions s SET ordinal = r.rn
  FROM (SELECT id, row_number() OVER (ORDER BY sort_order, created_at) AS rn
        FROM hub.status_definitions) r
 WHERE r.id = s.id AND s.ordinal IS NULL;                       -- 11 rows: 1..11
CREATE INDEX IF NOT EXISTS idx_status_definitions_sort_ordinal
  ON hub.status_definitions (sort_order, ordinal, created_at);
-- القرار: لا DEFAULT رقمي (يبقى NULL عمداً — انظر التقرير)، ولا key/is_custom (انظر التقرير).

-- 2) roles.name_ar
ALTER TABLE hub.roles ADD COLUMN IF NOT EXISTS name_ar text;
UPDATE hub.roles SET name_ar = title_ar WHERE name_ar IS NULL;  -- 5 rows
ALTER TABLE hub.roles ALTER COLUMN name_ar SET NOT NULL;

-- 3) contact_phones.wa_checked_at (إضافة المنسّق)
ALTER TABLE hub.contact_phones ADD COLUMN IF NOT EXISTS wa_checked_at timestamp with time zone;
-- بلا أي backfill: كل الصفوف wa_status='unknown' (270/270) — لا فحص موثّق أصلاً، وNULL هو القيمة الصادقة.

-- 4) تكافؤ الـVIEWs (إضافات أعمدة فقط، بنفس الترتيب القائم، security_invoker محفوظة صراحةً)
CREATE OR REPLACE VIEW public.roles WITH (security_invoker = true) AS
  SELECT id, key, title_ar, is_system, created_at, name_ar FROM hub.roles;
CREATE OR REPLACE VIEW public.status_definitions WITH (security_invoker = true) AS
  SELECT id, code, title_ar, description, color, sla_minutes, sort_order, is_system, is_active, created_at, updated_at, ordinal FROM hub.status_definitions;
CREATE OR REPLACE VIEW public.contact_phones WITH (security_invoker = true) AS
  SELECT id, contact_id, phone_e164, is_primary, wa_status, created_at, wa_checked_at FROM hub.contact_phones;
CREATE OR REPLACE VIEW public.inboxes WITH (security_invoker = true) AS
  SELECT id, key, name_ar, description, color, icon, department_id, default_line_id, sla_first_response_sec, sort_order, is_active, created_at, updated_at, filter_type, supervisor_id FROM hub.inboxes;
CREATE OR REPLACE VIEW public.messages WITH (security_invoker = true) AS
  SELECT id, conversation_id, chat_jid, wa_message_id, line_id, sender_jid, sender_name, direction, body, media_type, media_url, sent_by, status, signature, raw_payload, created_at, is_auto FROM hub.messages;
CREATE OR REPLACE VIEW public.permissions WITH (security_invoker = true) AS
  SELECT key, grp, label_ar, super_only, desc_ar FROM hub.permissions;
CREATE OR REPLACE VIEW public.whatsapp_groups WITH (security_invoker = true) AS
  SELECT id, group_jid, subject, subject_owner, subject_time, picture_url, description, announcement, restricted, participant_count, line_instance, contact_id, created_at, updated_at, invite_code, invite_url, synced_at FROM hub.whatsapp_groups;

-- 5) تواقيع: staff_id نص → uuid (كل القيم صالحة ومطابقة لـhub.staff، لا تبعيات)
ALTER TABLE public.staff_signatures        ALTER COLUMN staff_id TYPE uuid USING staff_id::uuid;
ALTER TABLE public.staff_signature_prefs   ALTER COLUMN staff_id TYPE uuid USING staff_id::uuid;
ALTER TABLE public.staff_signature_perms   ALTER COLUMN staff_id TYPE uuid USING staff_id::uuid;

-- ============================================================================
-- ROLLBACK (from APPLIED_MIGRATION_RECORD.md — التراجع لكل تغيير)
-- 1) ALTER TABLE hub.status_definitions DROP COLUMN ordinal;  (+ DROP INDEX idx_status_definitions_sort_ordinal;)
-- 2) ALTER TABLE hub.roles DROP COLUMN name_ar;
-- 3) ALTER TABLE hub.contact_phones DROP COLUMN wa_checked_at;
-- 4) إعادة تعريفات الـVIEWs السابقة من views_before.sql في مجلد النسخة الاحتياطية (نفس الترتيب/الأعمدة).
-- 5) ALTER TABLE public.staff_signatures ALTER COLUMN staff_id TYPE text USING staff_id::text;  (×3 جداول)
-- ============================================================================
