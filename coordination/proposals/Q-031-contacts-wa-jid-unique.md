# Q-031 — hub.contacts(wa_jid): full unique index for the webhook store upsert

**Status: APPLIED 2026-11-25** (owner approval 2026-11-25 02:45 Asia/Damascus, main chat: «نعم — طبّق إصلاح Q-031 الآن»).
Applied via the secure Supabase Management connector (project `aypnxljvudjtasofiuhp`). Records: goals `hidden_files/db-backup-2026-11-25-q031/` (`PRE-STATE.md`, `APPLIED-RECORD.md`). Diagnosis: goals `hidden_files/webhook-onconflict-diagnosis.md`.

## Problem

The webhook store statement — `storeMessageRecord()` in `apps/hub-web/src/lib/webhookHandlers/storeMessage.ts` (single atomic CTE) — upserts the contact with a bare `ON CONFLICT (wa_jid) DO UPDATE`. On the live database the only unique index on `hub.contacts(wa_jid)` was **partial**:

```
contacts_wa_jid_uniq — CREATE UNIQUE INDEX contacts_wa_jid_uniq ON hub.contacts USING btree (wa_jid) WHERE (wa_jid IS NOT NULL)
```

PostgreSQL can use a partial index as an ON CONFLICT arbiter only when the statement repeats the index predicate. The bare form cannot infer it, so planning the statement raises **42P10 «there is no unique or exclusion constraint matching the ON CONFLICT specification»** — and because the contact, conversation and message writes are one atomic CTE, the entire statement fails. The route returns `{ ok: true }` to Evolution, so nothing is retried and the inbound message is permanently lost from platform storage.

**Impact:** inbound message storage failed on every `messages.upsert` event from **2026-11-17 19:55:07 UTC** (last inbound row in `hub.messages`) until the fix. Outbound staff sends use a separate statement and were unaffected. Proven read-only by EXPLAIN of the exact production CTE against the live schema (42P10 reproduced; every sibling upsert plans cleanly with a named full arbiter).

## Fix (two statements, no code change, no deploy)

```sql
-- 1) Create the full unique index.
create unique index contacts_wa_jid_key on hub.contacts (wa_jid);

-- 2) Verify before dropping anything: EXPLAIN of the storeMessageRecord CTE
--    must plan and show "Conflict Arbiter Indexes: contacts_wa_jid_key".

-- 3) Drop the partial index (the non-unique contacts_wa_jid_idx remains
--    for lookups; the new index also serves them).
drop index hub.contacts_wa_jid_uniq;

-- Rollback (if ever needed):
--   drop index hub.contacts_wa_jid_key;
--   create unique index contacts_wa_jid_uniq on hub.contacts (wa_jid) where wa_jid is not null;
```

**Preconditions verified immediately before applying:** 0 duplicate non-null `wa_jid` groups; 268 rows with `wa_jid IS NULL` (a full unique index in PostgreSQL treats NULLs as distinct — they neither block it nor change behaviour); table size 4,756 rows.

## Applied record (2026-11-24 23:46–23:47 UTC / 2026-11-25 02:46 Asia/Damascus)

1. `create unique index contacts_wa_jid_key on hub.contacts (wa_jid);` → success.
2. EXPLAIN of the exact production store CTE → plans cleanly, `Conflict Arbiter Indexes: contacts_wa_jid_key`, no 42P10.
3. `drop index hub.contacts_wa_jid_uniq;` → success; EXPLAIN re-run — identical clean verdict. Final state: `contacts_wa_jid_key` is the full unique index; the partial index is gone; `contacts_wa_jid_idx` retained for lookups; nothing else touched.

**Remaining live proof:** the first natural inbound WhatsApp message landing in `hub.messages`. Post-apply monitoring (02:47–02:55 Damascus, deep night) saw no natural inbound arrive; a spot-check at WP11 docs closure (2026-11-25) still showed zero inbound rows after the fix — the EXPLAIN proof is complete and conclusive, and the first-message proof completes with morning traffic.

**Separate owner decision (not part of this fix):** the 2026-11-17 → fix inbound history gap exists only in WhatsApp/Evolution; a backfill is a separate decision.
