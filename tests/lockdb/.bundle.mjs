var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// tests/lockdb/shim-next.mjs
var NextResponse, NextRequest;
var init_shim_next = __esm({
  "tests/lockdb/shim-next.mjs"() {
    NextResponse = class _NextResponse {
      constructor(body, init = {}) {
        this._body = body;
        this.status = init.status ?? 200;
        this.headers = new Map(Object.entries(init.headers || {}));
      }
      static json(data2, init = {}) {
        const r = new _NextResponse(JSON.stringify(data2), init);
        r.data = data2;
        return r;
      }
      static redirect(u, s = 307) {
        return new _NextResponse(null, { status: s });
      }
      async json() {
        return this.data ?? JSON.parse(this._body);
      }
    };
    NextRequest = class extends Request {
      get nextUrl() {
        return new URL(this.url);
      }
    };
  }
});

// tests/lockdb/mock-pg.mjs
function freshState() {
  return {
    lines: /* @__PURE__ */ new Map(),
    conversations: /* @__PURE__ */ new Map(),
    locks: /* @__PURE__ */ new Map(),
    grants: /* @__PURE__ */ new Map(),
    pins: /* @__PURE__ */ new Map(),
    credentials: [],
    convSeq: 100,
    credSeq: 1
  };
}
async function query(text, params = []) {
  const state = globalThis.__DB;
  const sql = String(text).replace(/\s+/g, " ").trim().toLowerCase();
  const p = params;
  if (sql.startsWith("with line as") && sql.includes("insert into hub.conversations")) {
    const line = state.lines.get(p[1]);
    if (!line) return { rows: [] };
    for (const c of state.conversations.values()) {
      if (c.chat_jid === p[0] && c.line_id === line.id) return { rows: [{ id: c.id }] };
    }
    const id = `conv-${++state.convSeq}`;
    state.conversations.set(id, { id, chat_jid: p[0], line_id: line.id, status: "open", metadata: {} });
    return { rows: [{ id }] };
  }
  if (sql.startsWith("select id from hub.conversations")) {
    const line = state.lines.get(p[1]);
    if (!line) return { rows: [] };
    for (const c of state.conversations.values()) {
      if (c.chat_jid === p[0] && c.line_id === line.id) return { rows: [{ id: c.id }] };
    }
    return { rows: [] };
  }
  if (sql.startsWith("insert into hub.conversation_locks")) {
    state.locks.set(key(p[0], p[1]), { staff_id: p[0], conversation_id: p[1], locked_at: now() });
    return { rows: [{ locked_at: now() }] };
  }
  if (sql.startsWith("delete from hub.conversation_locks")) {
    const existed = state.locks.delete(key(p[0], p[1]));
    return { rows: existed ? [{ conversation_id: p[1] }] : [] };
  }
  if (sql.startsWith("insert into hub.conversation_unlock_grants")) {
    const expires = new Date(Date.now() + Number(p[3]) * 6e4);
    state.grants.set(key(p[0], p[1]), { method: p[2] || "pin", expires_at: expires });
    return { rows: [{ expires_at: expires }] };
  }
  if (sql.startsWith("delete from hub.conversation_unlock_grants")) {
    state.grants.delete(key(p[0], p[1]));
    return { rows: [] };
  }
  if (sql.includes("select l.locked_at, g.expires_at, g.method")) {
    const lock = state.locks.get(key(p[0], p[1]));
    if (!lock) return { rows: [] };
    const grant = state.grants.get(key(p[0], p[1]));
    return {
      rows: [{
        locked_at: lock.locked_at,
        expires_at: grant ? grant.expires_at : null,
        method: grant ? grant.method : null
      }]
    };
  }
  if (sql.startsWith("select c.chat_jid from hub.conversation_locks")) {
    const line = state.lines.get(p[1]);
    const rows = [];
    if (line) {
      for (const lock of state.locks.values()) {
        if (lock.staff_id !== p[0]) continue;
        const conv = state.conversations.get(lock.conversation_id);
        if (!conv || conv.line_id !== line.id) continue;
        const grant = state.grants.get(key(lock.staff_id, lock.conversation_id));
        if (grant && grant.expires_at > now()) continue;
        rows.push({ chat_jid: conv.chat_jid });
      }
    }
    return { rows };
  }
  if (sql.includes("select l.conversation_id, c.chat_jid")) {
    const rows = [];
    for (const lock of state.locks.values()) {
      if (lock.staff_id !== p[0]) continue;
      const conv = state.conversations.get(lock.conversation_id);
      if (!conv) continue;
      const line = [...state.lines.values()].find((l) => l.id === conv.line_id);
      const grant = state.grants.get(key(lock.staff_id, lock.conversation_id));
      const unlocked = !!grant && grant.expires_at > now();
      rows.push({
        conversation_id: lock.conversation_id,
        chat_jid: conv.chat_jid,
        instance: line ? line.instance_name : null,
        locked_at: lock.locked_at,
        unlocked,
        grant_expires_at: unlocked ? grant.expires_at : null,
        grant_method: unlocked ? grant.method : null
      });
    }
    return { rows };
  }
  if (sql.startsWith("select pin_hash, failed_attempts, locked_until from hub.staff_lock_pins")) {
    const row = state.pins.get(p[0]);
    return { rows: row ? [{ ...row }] : [] };
  }
  if (sql.startsWith("insert into hub.staff_lock_pins")) {
    state.pins.set(p[0], { pin_hash: p[1], failed_attempts: 0, locked_until: null });
    return { rows: [] };
  }
  if (sql.startsWith("update hub.staff_lock_pins set failed_attempts = 0, locked_until = now()")) {
    const row = state.pins.get(p[0]);
    if (row) {
      row.failed_attempts = 0;
      row.locked_until = new Date(Date.now() + Number(p[1]) * 6e4);
    }
    return { rows: [] };
  }
  if (sql.startsWith("update hub.staff_lock_pins set failed_attempts = $2")) {
    const row = state.pins.get(p[0]);
    if (row) row.failed_attempts = p[1];
    return { rows: [] };
  }
  if (sql.startsWith("update hub.staff_lock_pins set failed_attempts = 0, locked_until = null")) {
    const row = state.pins.get(p[0]);
    if (row) {
      row.failed_attempts = 0;
      row.locked_until = null;
    }
    return { rows: [] };
  }
  if (sql.includes("select count(*) from hub.staff_lock_pins")) {
    const creds = state.credentials.filter((c) => c.staff_id === p[0]).length;
    return { rows: [{ n: (state.pins.has(p[0]) ? 1 : 0) + creds }] };
  }
  if (sql.startsWith("select id, credential_id, public_key, counter")) {
    let rows = state.credentials.filter((c) => c.staff_id === p[0]);
    if (sql.includes("credential_id = $2")) rows = rows.filter((c) => c.credential_id === p[1]);
    return { rows: rows.map((c) => ({ ...c })) };
  }
  if (sql.startsWith("select id, device_label, created_at, last_used_at")) {
    const rows = state.credentials.filter((c) => c.staff_id === p[0]).map((c) => ({ id: c.id, device_label: c.device_label, created_at: c.created_at, last_used_at: c.last_used_at }));
    return { rows };
  }
  if (sql.startsWith("insert into hub.staff_webauthn_credentials")) {
    if (state.credentials.some((c) => c.credential_id === p[1])) return { rows: [] };
    const row = {
      id: `cred-${state.credSeq++}`,
      staff_id: p[0],
      credential_id: p[1],
      public_key: p[2],
      counter: Number(p[3]),
      device_label: p[4],
      transports: p[5],
      device_type: p[6],
      backed_up: p[7],
      created_at: now(),
      last_used_at: null
    };
    state.credentials.push(row);
    return { rows: [{ id: row.id }] };
  }
  if (sql.startsWith("update hub.staff_webauthn_credentials")) {
    const cred = state.credentials.find((c) => c.id === p[0]);
    if (cred) {
      cred.counter = Number(p[1]);
      cred.last_used_at = now();
    }
    return { rows: [] };
  }
  if (sql.startsWith("delete from hub.staff_webauthn_credentials")) {
    const idx = state.credentials.findIndex((c) => c.id === p[1] && c.staff_id === p[0]);
    if (idx < 0) return { rows: [] };
    state.credentials.splice(idx, 1);
    return { rows: [{ id: p[1] }] };
  }
  throw new Error("mock-pg: unhandled query: " + sql.slice(0, 160));
}
async function q(text, params) {
  return (await query(text, params)).rows;
}
var key, now;
var init_mock_pg = __esm({
  "tests/lockdb/mock-pg.mjs"() {
    if (!globalThis.__DB) globalThis.__DB = freshState();
    key = (a, b) => `${a}|${b}`;
    now = () => /* @__PURE__ */ new Date();
  }
});

// apps/hub-web/src/lib/inbox/pinsArchives.ts
function validateChatInstanceInput(body) {
  const chatJid = typeof body?.chat_jid === "string" ? body.chat_jid.trim() : "";
  const instance = typeof body?.instance === "string" ? body.instance.trim() : "";
  if (!chatJid || !instance) {
    return { ok: false, error: "chat_jid \u0648 instance \u0645\u0637\u0644\u0648\u0628\u0627\u0646" };
  }
  return {
    ok: true,
    value: {
      chatJid,
      instance,
      title: typeof body?.title === "string" ? body.title : void 0
    }
  };
}
async function resolveConversationId(chatJid, instance, title) {
  const rows = await q(
    `with line as (
       select id from hub.lines where instance_name = $2 limit 1
     ), ins as (
       insert into hub.conversations (chat_jid, line_id, title, is_group)
       select $1, line.id, coalesce($3, split_part($1, '@', 1)), $1 like '%@g.us'
       from line
       on conflict (chat_jid, line_id) do nothing
       returning id
     )
     select id from ins
     union all
     select c.id from hub.conversations c
     join hub.lines l on l.id = c.line_id
     where c.chat_jid = $1 and l.instance_name = $2
     limit 1`,
    [chatJid, instance, title || null]
  );
  return rows[0]?.id ?? null;
}
async function findConversationId(chatJid, instance) {
  const rows = await q(
    `select id from hub.conversations
      where chat_jid = $1
        and line_id = (select id from hub.lines where instance_name = $2 limit 1)
      limit 1`,
    [chatJid, instance]
  );
  return rows[0]?.id ?? null;
}
var init_pinsArchives = __esm({
  "apps/hub-web/src/lib/inbox/pinsArchives.ts"() {
    "use strict";
    init_mock_pg();
  }
});

// apps/hub-web/src/lib/inbox/locks.ts
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
function validateLockPin(pin) {
  if (typeof pin !== "string" || !/^\d{4,6}$/.test(pin)) {
    return "\u064A\u062C\u0628 \u0623\u0646 \u064A\u062A\u0643\u0648\u0651\u0646 \u0627\u0644\u0631\u0645\u0632 \u0645\u0646 4 \u0625\u0644\u0649 6 \u0623\u0631\u0642\u0627\u0645";
  }
  return null;
}
async function hashLockPin(pin) {
  const salt = randomBytes(SCRYPT.saltBytes);
  const hash = await scryptAsync(pin, salt, SCRYPT.keylen, {
    N: SCRYPT.N,
    r: SCRYPT.r,
    p: SCRYPT.p
  });
  return [
    "scrypt",
    SCRYPT.N,
    SCRYPT.r,
    SCRYPT.p,
    salt.toString("base64"),
    hash.toString("base64")
  ].join("$");
}
async function verifyLockPin(pin, stored) {
  try {
    const parts = String(stored || "").split("$");
    if (parts.length !== 6 || parts[0] !== "scrypt") return false;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false;
    const salt = Buffer.from(parts[4], "base64");
    const expected = Buffer.from(parts[5], "base64");
    if (salt.length === 0 || expected.length === 0) return false;
    const actual = await scryptAsync(pin, salt, expected.length, { N, r, p });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
async function getPinRow(staffId) {
  const rows = await q(
    `select pin_hash, failed_attempts, locked_until from hub.staff_lock_pins where staff_id = $1`,
    [staffId]
  );
  return rows[0] || null;
}
function pinLockoutMinutesLeft(row, now2 = Date.now()) {
  if (!row?.locked_until) return 0;
  const left = new Date(row.locked_until).getTime() - now2;
  return left > 0 ? Math.ceil(left / 6e4) : 0;
}
async function registerPinFailure(staffId, row) {
  const attempts = (row.failed_attempts || 0) + 1;
  if (attempts >= PIN_MAX_FAILED_ATTEMPTS) {
    await q(
      `update hub.staff_lock_pins
          set failed_attempts = 0,
              locked_until = now() + ($2 || ' minutes')::interval,
              updated_at = now()
        where staff_id = $1`,
      [staffId, String(PIN_LOCKOUT_MINUTES)]
    );
  } else {
    await q(
      `update hub.staff_lock_pins set failed_attempts = $2, updated_at = now() where staff_id = $1`,
      [staffId, attempts]
    );
  }
}
async function registerPinSuccess(staffId) {
  await q(
    `update hub.staff_lock_pins set failed_attempts = 0, locked_until = null, updated_at = now()
      where staff_id = $1`,
    [staffId]
  );
}
async function checkStaffPin(staffId, pin) {
  const row = await getPinRow(staffId);
  if (!row) return { ok: false, reason: "no_pin" };
  const left = pinLockoutMinutesLeft(row);
  if (left > 0) return { ok: false, reason: "locked_out", lockoutMinutes: left };
  const valid = typeof pin === "string" && await verifyLockPin(pin, row.pin_hash);
  if (!valid) {
    await registerPinFailure(staffId, row);
    const after = await getPinRow(staffId);
    const leftAfter = pinLockoutMinutesLeft(after);
    if (leftAfter > 0) return { ok: false, reason: "locked_out", lockoutMinutes: leftAfter };
    return { ok: false, reason: "wrong_pin" };
  }
  await registerPinSuccess(staffId);
  return { ok: true };
}
async function setStaffPin(staffId, newPin, currentPin) {
  const invalid = validateLockPin(newPin);
  if (invalid) return { ok: false, reason: "invalid", error: invalid };
  const existing = await getPinRow(staffId);
  if (existing) {
    const check = await checkStaffPin(staffId, currentPin);
    if (!check.ok) {
      return check.reason === "locked_out" ? { ok: false, reason: "locked_out", lockoutMinutes: check.lockoutMinutes } : { ok: false, reason: "wrong_pin" };
    }
  }
  const hash = await hashLockPin(String(newPin));
  await q(
    `insert into hub.staff_lock_pins (staff_id, pin_hash, failed_attempts, locked_until, updated_at)
     values ($1, $2, 0, null, now())
     on conflict (staff_id) do update
       set pin_hash = excluded.pin_hash, failed_attempts = 0, locked_until = null, updated_at = now()`,
    [staffId, hash]
  );
  return { ok: true };
}
async function getLockState(staffId, conversationId) {
  const rows = await q(
    `select l.locked_at, g.expires_at, g.method
       from hub.conversation_locks l
       left join hub.conversation_unlock_grants g
         on g.staff_id = l.staff_id and g.conversation_id = l.conversation_id
      where l.staff_id = $1 and l.conversation_id = $2
      limit 1`,
    [staffId, conversationId]
  );
  const row = rows[0];
  if (!row) return { locked: false, unlocked: false, grantExpiresAt: null, grantMethod: null };
  const unlocked = !!row.expires_at && new Date(row.expires_at).getTime() > Date.now();
  return {
    locked: true,
    unlocked,
    grantExpiresAt: unlocked ? row.expires_at : null,
    grantMethod: unlocked ? row.method : null
  };
}
async function isWithheld(staffId, conversationId) {
  const state = await getLockState(staffId, conversationId);
  return state.locked && !state.unlocked;
}
async function isWithheldByJid(staffId, chatJid, instance) {
  const convId = await findConversationId(chatJid, instance);
  if (!convId) return false;
  return isWithheld(staffId, convId);
}
async function withheldJidsForInstance(staffId, instance) {
  const rows = await q(
    `select c.chat_jid
       from hub.conversation_locks l
       join hub.conversations c on c.id = l.conversation_id
       join hub.lines li on li.id = c.line_id
       left join hub.conversation_unlock_grants g
         on g.staff_id = l.staff_id and g.conversation_id = l.conversation_id
      where l.staff_id = $1 and li.instance_name = $2
        and (g.expires_at is null or g.expires_at <= now())`,
    [staffId, instance]
  );
  return new Set(rows.map((r) => r.chat_jid));
}
async function hasLockIdentity(staffId) {
  const rows = await q(
    `select (
       (select count(*) from hub.staff_lock_pins where staff_id = $1) +
       (select count(*) from hub.staff_webauthn_credentials where staff_id = $1)
     )::int as n`,
    [staffId]
  );
  return (rows[0]?.n || 0) > 0;
}
async function lockConversation(staffId, conversationId) {
  await q(
    `insert into hub.conversation_locks (staff_id, conversation_id)
     values ($1, $2)
     on conflict (staff_id, conversation_id) do nothing`,
    [staffId, conversationId]
  );
}
async function grantUnlock(staffId, conversationId, method) {
  const rows = await q(
    `insert into hub.conversation_unlock_grants (staff_id, conversation_id, method, granted_at, expires_at)
     values ($1, $2, $3, now(), now() + ($4 || ' minutes')::interval)
     on conflict (staff_id, conversation_id) do update
       set method = excluded.method, granted_at = excluded.granted_at, expires_at = excluded.expires_at
     returning expires_at`,
    [staffId, conversationId, method, String(UNLOCK_WINDOW_MINUTES)]
  );
  return { expiresAt: rows[0].expires_at };
}
async function unlockWithPin(staffId, conversationId, pin) {
  const state = await getLockState(staffId, conversationId);
  if (!state.locked) return { ok: false, reason: "not_locked" };
  const check = await checkStaffPin(staffId, pin);
  if (!check.ok) {
    return check.reason === "locked_out" ? { ok: false, reason: "locked_out", lockoutMinutes: check.lockoutMinutes } : { ok: false, reason: check.reason };
  }
  const grant = await grantUnlock(staffId, conversationId, "pin");
  return { ok: true, expiresAt: grant.expiresAt };
}
async function relockConversation(staffId, conversationId) {
  await q(
    `delete from hub.conversation_unlock_grants where staff_id = $1 and conversation_id = $2`,
    [staffId, conversationId]
  );
}
async function removeLock(staffId, conversationId) {
  await q(
    `delete from hub.conversation_unlock_grants where staff_id = $1 and conversation_id = $2`,
    [staffId, conversationId]
  );
  await q(
    `delete from hub.conversation_locks where staff_id = $1 and conversation_id = $2`,
    [staffId, conversationId]
  );
}
async function getMyLockSnapshot(staffId) {
  const locks = await q(
    `select l.conversation_id, c.chat_jid, li.instance_name as instance, l.locked_at,
            (g.expires_at is not null and g.expires_at > now()) as unlocked,
            case when g.expires_at > now() then g.expires_at else null end as grant_expires_at,
            case when g.expires_at > now() then g.method else null end as grant_method
       from hub.conversation_locks l
       join hub.conversations c on c.id = l.conversation_id
       join hub.lines li on li.id = c.line_id
       left join hub.conversation_unlock_grants g
         on g.staff_id = l.staff_id and g.conversation_id = l.conversation_id
      where l.staff_id = $1
      order by l.locked_at desc`,
    [staffId]
  );
  const pin = await getPinRow(staffId);
  const credentials = await q(
    `select id, device_label, created_at, last_used_at
       from hub.staff_webauthn_credentials
      where staff_id = $1
      order by created_at asc`,
    [staffId]
  );
  return { locks, pinSet: !!pin, credentials };
}
async function withheldByJidSafe(staffId, chatJid, instance) {
  try {
    return await isWithheldByJid(staffId, chatJid, instance);
  } catch (e) {
    console.error("[locks] withheld check failed:", e?.message);
    return false;
  }
}
async function withheldJidsSafe(staffId, instance) {
  try {
    return await withheldJidsForInstance(staffId, instance);
  } catch (e) {
    console.error("[locks] withheld set failed:", e?.message);
    return /* @__PURE__ */ new Set();
  }
}
var scryptAsync, UNLOCK_WINDOW_MINUTES, PIN_MAX_FAILED_ATTEMPTS, PIN_LOCKOUT_MINUTES, MSG_LOCKED_SEND, MSG_LOCKED_FORWARD, MSG_PIN_WRONG, MSG_NO_LOCK_IDENTITY, SCRYPT;
var init_locks = __esm({
  "apps/hub-web/src/lib/inbox/locks.ts"() {
    "use strict";
    init_mock_pg();
    init_pinsArchives();
    scryptAsync = promisify(scrypt);
    UNLOCK_WINDOW_MINUTES = 30;
    PIN_MAX_FAILED_ATTEMPTS = 5;
    PIN_LOCKOUT_MINUTES = 15;
    MSG_LOCKED_SEND = "\u0647\u0630\u0647 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u0642\u0641\u0644\u0629 \u0644\u062F\u064A\u0643 \u2014 \u0641\u0643\u0651 \u0627\u0644\u0642\u0641\u0644 \u0623\u0648\u0644\u0627\u064B \u0642\u0628\u0644 \u0627\u0644\u0625\u0631\u0633\u0627\u0644";
    MSG_LOCKED_FORWARD = "\u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0644\u0645\u0635\u062F\u0631 \u0645\u0642\u0641\u0644\u0629 \u0644\u062F\u064A\u0643 \u2014 \u0641\u0643\u0651 \u0627\u0644\u0642\u0641\u0644 \u0623\u0648\u0644\u0627\u064B \u0642\u0628\u0644 \u0627\u0644\u062A\u062D\u0648\u064A\u0644";
    MSG_PIN_WRONG = "\u0627\u0644\u0631\u0645\u0632 \u0627\u0644\u0633\u0631\u064A \u063A\u064A\u0631 \u0635\u062D\u064A\u062D\u060C \u064A\u064F\u0631\u062C\u0649 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u062B\u0627\u0646\u064A\u0629";
    MSG_NO_LOCK_IDENTITY = "\u0639\u064A\u0651\u0646 \u0631\u0645\u0632 \u0642\u0641\u0644 \u0634\u062E\u0635\u064A\u0627\u064B \u0623\u0648 \u0633\u062C\u0651\u0644 \u0628\u0635\u0645\u062A\u0643 \u0623\u0648\u0644\u0627\u064B \u0645\u0646 \xAB\u0645\u0644\u0641\u064A\xBB \u0644\u062A\u062A\u0645\u0643\u0646 \u0645\u0646 \u0642\u0641\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0627\u062A";
    SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32, saltBytes: 16 };
  }
});

// apps/hub-web/src/lib/inbox/lockWebauthn.ts
import { createHash, randomBytes as randomBytes2 } from "node:crypto";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse
} from "@simplewebauthn/server";
function rpConfig() {
  return {
    rpID: process.env.WEBAUTHN_RP_ID || "hub.69.62.122.89.sslip.io",
    origin: process.env.WEBAUTHN_ORIGIN || "https://hub.69.62.122.89.sslip.io"
  };
}
function challengeKey(staffId, purpose) {
  return `${staffId}:${purpose}`;
}
function setChallenge(staffId, purpose, challenge, label = "") {
  challenges.set(challengeKey(staffId, purpose), {
    challenge,
    label,
    expires: Date.now() + CHALLENGE_TTL_MS
  });
}
function takeChallenge(staffId, purpose) {
  const key2 = challengeKey(staffId, purpose);
  const entry = challenges.get(key2);
  if (!entry) return null;
  challenges.delete(key2);
  if (entry.expires < Date.now()) return null;
  return { challenge: entry.challenge, label: entry.label };
}
function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}
function issueStepUpToken(staffId) {
  const token = randomBytes2(32).toString("hex");
  stepups.set(hashToken(token), { staffId, expires: Date.now() + STEPUP_TTL_MS });
  return token;
}
function consumeStepUpToken(token, staffId) {
  if (typeof token !== "string" || !token) return false;
  const key2 = hashToken(token);
  const entry = stepups.get(key2);
  if (!entry) return false;
  stepups.delete(key2);
  return entry.staffId === staffId && entry.expires >= Date.now();
}
function __resetWebauthnStores() {
  challenges.clear();
  stepups.clear();
}
async function listCredentialRows(staffId) {
  return q(
    `select id, credential_id, public_key, counter, device_label, transports
       from hub.staff_webauthn_credentials
      where staff_id = $1
      order by created_at asc`,
    [staffId]
  );
}
async function findCredentialRow(staffId, credentialId) {
  const rows = await q(
    `select id, credential_id, public_key, counter, device_label, transports
       from hub.staff_webauthn_credentials
      where staff_id = $1 and credential_id = $2
      limit 1`,
    [staffId, credentialId]
  );
  return rows[0] || null;
}
function toWebAuthnCredential(row) {
  return {
    id: row.credential_id,
    publicKey: new Uint8Array(Buffer.from(row.public_key, "base64url")),
    counter: Number(row.counter) || 0,
    transports: row.transports || []
  };
}
async function buildRegistrationOptions(staffId, staffName, deviceLabel) {
  const { rpID } = rpConfig();
  const existing = await listCredentialRows(staffId);
  const options = await generateRegistrationOptions({
    rpName: RP_NAME,
    rpID,
    userName: staffName || staffId,
    userID: new TextEncoder().encode(staffId),
    userDisplayName: staffName || void 0,
    attestationType: "none",
    excludeCredentials: existing.map((c) => ({
      id: c.credential_id,
      transports: c.transports || []
    })),
    authenticatorSelection: {
      authenticatorAttachment: "platform",
      residentKey: "preferred",
      userVerification: "required"
    }
  });
  setChallenge(staffId, "register", options.challenge, deviceLabel || "");
  return options;
}
async function verifyAndStoreRegistration(staffId, response, deviceLabel) {
  const pending = takeChallenge(staffId, "register");
  if (!pending) return { ok: false, error: "\u0627\u0646\u062A\u0647\u062A \u062C\u0644\u0633\u0629 \u0627\u0644\u062A\u0633\u062C\u064A\u0644 \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629" };
  const { rpID, origin } = rpConfig();
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: pending.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true
    });
  } catch (e) {
    return { ok: false, error: "\u062A\u0639\u0630\u0651\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0628\u0635\u0645\u0629 \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629" };
  }
  if (!verification.verified || !verification.registrationInfo) {
    return { ok: false, error: "\u062A\u0639\u0630\u0651\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0628\u0635\u0645\u0629 \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629" };
  }
  const info = verification.registrationInfo;
  const credential = info.credential;
  const label = (deviceLabel || pending.label || "").slice(0, 60);
  const rows = await q(
    `insert into hub.staff_webauthn_credentials
       (staff_id, credential_id, public_key, counter, device_label, transports, device_type, backed_up)
     values ($1, $2, $3, $4, $5, $6, $7, $8)
     on conflict (credential_id) do nothing
     returning id`,
    [
      staffId,
      credential.id,
      Buffer.from(credential.publicKey).toString("base64url"),
      credential.counter || 0,
      label,
      credential.transports || [],
      info.credentialDeviceType || null,
      !!info.credentialBackedUp
    ]
  );
  if (!rows[0]) return { ok: false, error: "\u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0645\u0633\u062C\u0651\u0644 \u0644\u062F\u064A\u0643 \u0645\u0646 \u0642\u0628\u0644" };
  return { ok: true, credentialRowId: rows[0].id };
}
async function buildAssertionOptions(staffId, purpose) {
  const { rpID } = rpConfig();
  const existing = await listCredentialRows(staffId);
  if (existing.length === 0) {
    return { ok: false, error: "\u0644\u0627 \u062A\u0648\u062C\u062F \u0628\u0635\u0645\u0629 \u0645\u0633\u062C\u0651\u0644\u0629 \u0644\u0647\u0630\u0627 \u0627\u0644\u062D\u0633\u0627\u0628" };
  }
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: existing.map((c) => ({
      id: c.credential_id,
      transports: c.transports || []
    }))
  });
  setChallenge(staffId, `assert-${purpose}`, options.challenge);
  return { ok: true, options };
}
async function verifyAssertion(staffId, purpose, response) {
  const pending = takeChallenge(staffId, `assert-${purpose}`);
  if (!pending) return { ok: false, error: "\u0627\u0646\u062A\u0647\u062A \u062C\u0644\u0633\u0629 \u0627\u0644\u062A\u062D\u0642\u0642 \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629" };
  const credentialId = typeof response?.id === "string" ? response.id : "";
  const row = credentialId ? await findCredentialRow(staffId, credentialId) : null;
  if (!row) return { ok: false, error: "\u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u063A\u064A\u0631 \u0645\u0633\u062C\u0651\u0644 \u0644\u0647\u0630\u0627 \u0627\u0644\u062D\u0633\u0627\u0628" };
  const { rpID, origin } = rpConfig();
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: pending.challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: toWebAuthnCredential(row),
      requireUserVerification: true
    });
  } catch (e) {
    return { ok: false, error: "\u062A\u0639\u0630\u0651\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0628\u0635\u0645\u0629 \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629" };
  }
  if (!verification.verified) {
    return { ok: false, error: "\u062A\u0639\u0630\u0651\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0628\u0635\u0645\u0629 \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629" };
  }
  await q(
    `update hub.staff_webauthn_credentials
        set counter = $2, last_used_at = now()
      where id = $1`,
    [row.id, verification.authenticationInfo.newCounter]
  );
  return { ok: true, credentialRowId: row.id };
}
var RP_NAME, CHALLENGE_TTL_MS, challenges, STEPUP_TTL_MS, stepups;
var init_lockWebauthn = __esm({
  "apps/hub-web/src/lib/inbox/lockWebauthn.ts"() {
    "use strict";
    init_mock_pg();
    RP_NAME = "TripYou ChatHUB";
    CHALLENGE_TTL_MS = 5 * 6e4;
    challenges = /* @__PURE__ */ new Map();
    STEPUP_TTL_MS = 5 * 6e4;
    stepups = /* @__PURE__ */ new Map();
  }
});

// tests/lockdb/shim-auth.mjs
async function requireStaff() {
  const a = globalThis.__AUTH;
  if (!a) return NextResponse.json({ error: "\u064A\u062C\u0628 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062F\u062E\u0648\u0644 \u0623\u0648\u0644\u0627\u064B" }, { status: 401 });
  return {
    staffId: a.staffId,
    fullName: "\u0645\u062E\u062A\u0628\u0650\u0631",
    roleKey: a.roleKey || "support_agent",
    isSuper: !!a.isSuper,
    permissions: new Set(a.permissions || [])
  };
}
async function requirePermission(req2, permission) {
  const c = await requireStaff();
  if (c instanceof NextResponse) return c;
  if (!c.isSuper && !c.permissions.has(permission)) {
    return NextResponse.json({ error: "\u0644\u0627 \u062A\u0645\u0644\u0643 \u0635\u0644\u0627\u062D\u064A\u0629 \u062A\u0646\u0641\u064A\u0630 \u0647\u0630\u0627 \u0627\u0644\u0625\u062C\u0631\u0627\u0621" }, { status: 403 });
  }
  return c;
}
async function writeAudit(actorId, action, targetType, targetId, detail) {
  (globalThis.__AUDITS ||= []).push({ actorId, action, targetType, targetId, detail });
}
var init_shim_auth = __esm({
  "tests/lockdb/shim-auth.mjs"() {
    init_shim_next();
  }
});

// apps/hub-web/src/lib/inboxPolicy.ts
async function logPolicyEvent(p) {
  try {
    await q(
      `insert into hub.inbox_policy_events (inbox_id, rule_id, chat_jid, actor, action, details)
       values ($1, $2, $3, $4, $5, $6::jsonb)`,
      [p.inboxId ?? null, p.ruleId ?? null, p.chatJid ?? null, p.actor, p.action, JSON.stringify(p.details ?? {})]
    );
  } catch (e) {
    console.error("[policy event]", e?.message);
  }
}
var init_inboxPolicy = __esm({
  "apps/hub-web/src/lib/inboxPolicy.ts"() {
    "use strict";
    init_mock_pg();
    init_shim_auth();
  }
});

// apps/hub-web/src/lib/webhookHandlers/notify.ts
async function insertNotification(n) {
  try {
    await q(
      `insert into public.notifications (staff_id, kind, title, body, link, chat_jid, instance_name)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [n.staffId, n.kind, n.title, n.body || null, n.link || null, n.chatJid || null, n.instanceName || null]
    );
  } catch (err) {
    console.warn("[notify] non-critical:", err.message);
  }
}
async function notifyStaffIds(staffIds, payload) {
  if (!staffIds.length) return 0;
  try {
    const res = await q(
      `insert into public.notifications (staff_id, kind, title, body, link, chat_jid, instance_name)
       select sid, $2, $3, $4, $5, $6, $7
       from unnest($1::uuid[]) as sid`,
      [
        staffIds,
        payload.kind,
        payload.title,
        payload.body || null,
        payload.link || null,
        payload.chatJid || null,
        payload.instanceName || null
      ]
    );
    return res.length;
  } catch (err) {
    console.warn("[notifyStaffIds] non-critical:", err.message);
    return 0;
  }
}
var init_notify = __esm({
  "apps/hub-web/src/lib/webhookHandlers/notify.ts"() {
    "use strict";
    init_mock_pg();
  }
});

// apps/hub-web/src/lib/reports/guarded.ts
function isMissingRelationError(err) {
  const code = err?.code;
  if (code === "42P01" || code === "42703") return true;
  const msg = String(err?.message || "");
  return /does not exist/i.test(msg) && /(relation|column|table)/i.test(msg);
}
var ProposalLatch;
var init_guarded = __esm({
  "apps/hub-web/src/lib/reports/guarded.ts"() {
    "use strict";
    ProposalLatch = class {
      constructor(label) {
        this.label = label;
      }
      off = false;
      /** نفّذ كتابة مقترح محروسة — لا ترمِ أبداً */
      async run(fn) {
        if (this.off) return;
        try {
          await fn();
        } catch (e) {
          if (isMissingRelationError(e)) {
            this.off = true;
            console.warn(
              `[${this.label}] \u062C\u062F\u0648\u0644/\u0639\u0645\u0648\u062F \u0627\u0644\u0645\u0642\u062A\u0631\u062D \u063A\u064A\u0631 \u0645\u0637\u0628\u0651\u0642 \u0628\u0639\u062F \u2014 \u062A\u064F\u062E\u0637\u0651\u0649 \u0627\u0644\u0643\u062A\u0627\u0628\u0629 \u062D\u062A\u0649 \u062A\u0637\u0628\u064A\u0642 SQL \u0627\u0644\u0645\u0642\u062A\u0631\u062D (Q-025)`
            );
          } else {
            console.error(`[${this.label}]`, e?.message);
          }
        }
      }
      /** لأغراض الاختبار/التشخيص فقط */
      get isOff() {
        return this.off;
      }
    };
  }
});

// apps/hub-web/src/lib/reports/conversationEvents.ts
function deriveAssignmentEvent(fromStaffId, toStaffId) {
  const from = fromStaffId || null;
  const to = toStaffId || null;
  if (from === to) return null;
  if (from === null) return "assigned";
  if (to === null) return "unassigned";
  return "reassigned";
}
async function recordConversationEvent(query2, input) {
  if (!input.conversationId || !input.event) return;
  await latch.run(async () => {
    await query2(
      `insert into hub.conversation_events
         (conversation_id, chat_jid, event, actor_id, from_value, to_value, detail)
       values ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        input.conversationId,
        input.chatJid ?? null,
        input.event,
        input.actorId ?? null,
        input.fromValue ?? null,
        input.toValue ?? null,
        JSON.stringify(input.detail ?? {})
      ]
    );
  });
}
async function recordAssignmentConversationEvent(query2, input) {
  const event = deriveAssignmentEvent(input.fromStaffId, input.toStaffId);
  if (!event) return;
  await recordConversationEvent(query2, {
    conversationId: input.conversationId,
    chatJid: input.chatJid,
    event,
    actorId: input.actorId,
    fromValue: input.fromStaffId ?? null,
    toValue: input.toStaffId ?? null,
    detail: input.detail
  });
}
var latch;
var init_conversationEvents = __esm({
  "apps/hub-web/src/lib/reports/conversationEvents.ts"() {
    "use strict";
    init_guarded();
    latch = new ProposalLatch("conversation-events");
  }
});

// apps/hub-web/src/lib/requests/engine.ts
function assignmentHistoryAction(fromStaffId, toStaffId) {
  if (fromStaffId && toStaffId && fromStaffId !== toStaffId) return "conversation.transfer";
  if (!fromStaffId && toStaffId) return "conversation.assign";
  if (fromStaffId && !toStaffId) return "conversation.unassign";
  return "conversation.assign";
}
async function writeAssignmentHistory(queryFn, p) {
  if (p.fromStaffId === p.toStaffId) return;
  await queryFn(
    `insert into hub.audit_log (actor_id, action, target_type, target_id, detail)
     values ($1, $2, 'conversation', $3, $4::jsonb)`,
    [
      p.actorId,
      assignmentHistoryAction(p.fromStaffId, p.toStaffId),
      p.chatJid,
      JSON.stringify({
        from_staff_id: p.fromStaffId,
        to_staff_id: p.toStaffId,
        via: p.via,
        request_id: p.requestId ?? null
      })
    ]
  );
}
var REQUEST_TTL_MS;
var init_engine = __esm({
  "apps/hub-web/src/lib/requests/engine.ts"() {
    "use strict";
    init_mock_pg();
    init_notify();
    init_conversationEvents();
    REQUEST_TTL_MS = 24 * 60 * 60 * 1e3;
  }
});

// apps/hub-web/src/lib/autoOpen.ts
var autoOpen_exports = {};
__export(autoOpen_exports, {
  DEFAULT_SILENCE_HOURS: () => DEFAULT_SILENCE_HOURS,
  MODE_STRENGTH: () => MODE_STRENGTH,
  closeExpiredGrants: () => closeExpiredGrants,
  conversationTagIds: () => conversationTagIds,
  evaluateConversation: () => evaluateConversation,
  filtersMatch: () => filtersMatch,
  loadConversationById: () => loadConversationById,
  loadConversationByJid: () => loadConversationByJid,
  loadRulesForInbox: () => loadRulesForInbox,
  releaseClaim: () => releaseClaim,
  releaseSilentClaims: () => releaseSilentClaims,
  resolveAudience: () => resolveAudience,
  runAutoOpenSweep: () => runAutoOpenSweep,
  scheduleActive: () => scheduleActive,
  startAutoOpenSweeper: () => startAutoOpenSweeper,
  tryFirstResponderClaim: () => tryFirstResponderClaim
});
function damascusParts(now2) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Damascus",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  const parts = Object.fromEntries(fmt.formatToParts(now2).map((p) => [p.type, p.value]));
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hour = parseInt(parts.hour, 10) % 24;
  return {
    weekday: weekdayMap[parts.weekday] ?? 0,
    minutes: hour * 60 + parseInt(parts.minute, 10),
    date: `${parts.year}-${parts.month}-${parts.day}`
  };
}
function hmToMinutes(hm) {
  const [h, m] = hm.split(":").map((x) => parseInt(x, 10));
  return (h || 0) * 60 + (m || 0);
}
function scheduleActive(schedule, now2) {
  const s = schedule || {};
  const p = damascusParts(now2);
  if (s.date_from && p.date < s.date_from) return false;
  if (s.date_to && p.date > s.date_to) return false;
  if (Array.isArray(s.weekdays) && s.weekdays.length > 0 && !s.weekdays.includes(p.weekday)) return false;
  if (s.daily_start && s.daily_end) {
    const start = hmToMinutes(s.daily_start);
    const end = hmToMinutes(s.daily_end);
    if (start <= end) {
      if (p.minutes < start || p.minutes >= end) return false;
    } else {
      if (p.minutes < start && p.minutes >= end) return false;
    }
  }
  return true;
}
function filtersMatch(filters, conv, tagIds) {
  const f = filters || {};
  if (f.is_group !== void 0 && f.is_group !== conv.is_group) return false;
  if (Array.isArray(f.line_ids) && f.line_ids.length > 0 && !f.line_ids.includes(conv.line_id)) return false;
  if (f.assignment === "unassigned" && conv.assigned_staff_id) return false;
  if (f.assignment === "assigned" && !conv.assigned_staff_id) return false;
  if (Array.isArray(f.statuses) && f.statuses.length > 0 && !f.statuses.includes(conv.status)) return false;
  if (Array.isArray(f.tag_ids) && f.tag_ids.length > 0) {
    if ((f.tag_match || "any") === "all") {
      if (!f.tag_ids.every((t) => tagIds.has(t))) return false;
    } else if (!f.tag_ids.some((t) => tagIds.has(t))) {
      return false;
    }
  }
  return true;
}
async function loadRulesForInbox(inboxId, enabledOnly = true) {
  const rows = await q(
    `select * from hub.inbox_auto_open_rules where inbox_id = $1 ${enabledOnly ? "and enabled = true" : ""} order by priority desc, created_at asc`,
    [inboxId]
  );
  return rows;
}
async function loadConversationById(id) {
  const rows = await q(
    `select id, chat_jid, line_id, is_group, assigned_staff_id, status, contact_id from hub.conversations where id = $1 limit 1`,
    [id]
  );
  return rows[0] || null;
}
async function loadConversationByJid(chatJid, instance) {
  const rows = instance ? await q(
    `select c.id, c.chat_jid, c.line_id, c.is_group, c.assigned_staff_id, c.status, c.contact_id
         from hub.conversations c join hub.lines l on l.id = c.line_id
         where c.chat_jid = $1 and l.instance_name = $2 limit 1`,
    [chatJid, instance]
  ) : await q(
    `select id, chat_jid, line_id, is_group, assigned_staff_id, status, contact_id from hub.conversations where chat_jid = $1 limit 1`,
    [chatJid]
  );
  return rows[0] || null;
}
async function conversationTagIds(conv) {
  const ids = /* @__PURE__ */ new Set();
  const ct = await q(
    `select tag_id from hub.conversation_tags where conversation_id = $1`,
    [conv.id]
  );
  ct.forEach((r) => ids.add(r.tag_id));
  if (conv.contact_id) {
    const kt = await q(
      `select tag_id from hub.contact_tags where contact_id = $1`,
      [conv.contact_id]
    );
    kt.forEach((r) => ids.add(r.tag_id));
  }
  return ids;
}
async function inboxIdsForLine(lineId) {
  const rows = await q(
    `select inbox_id from hub.inbox_lines where line_id = $1`,
    [lineId]
  );
  return rows.map((r) => r.inbox_id);
}
async function resolveAudience(rule, lineId, need = "read") {
  const members = await q(
    `select ia.staff_id, s.role as role_key
     from hub.inbox_access ia join hub.staff s on s.id = ia.staff_id
     where ia.inbox_id = $1 and s.status = 'active'`,
    [rule.inbox_id]
  );
  const a = rule.audience || { type: "all" };
  let pool;
  if (a.type === "roles") {
    const keys = new Set(a.role_keys || []);
    pool = members.filter((m) => keys.has(m.role_key)).map((m) => m.staff_id);
  } else if (a.type === "staff") {
    const ids = new Set(a.staff_ids || []);
    pool = members.filter((m) => ids.has(m.staff_id)).map((m) => m.staff_id);
  } else if (a.type === "trainees") {
    pool = members.filter((m) => m.role_key === "trainee").map((m) => m.staff_id);
  } else {
    pool = members.map((m) => m.staff_id);
  }
  if (pool.length === 0) return [];
  const access = await q(
    `select staff_id from hub.line_access where line_id = $1 and ${need === "send" ? "can_send" : "can_read"} = true`,
    [lineId]
  );
  const allowed = new Set(access.map((r) => r.staff_id));
  return pool.filter((id) => allowed.has(id));
}
async function evaluateConversation(convId, now2 = /* @__PURE__ */ new Date()) {
  const result = { granted: 0, updated: 0, skipped: 0 };
  const conv = await loadConversationById(convId);
  if (!conv) return result;
  const inboxIds = await inboxIdsForLine(conv.line_id);
  if (inboxIds.length === 0) return result;
  const rules = [];
  for (const inboxId of inboxIds) {
    rules.push(...await loadRulesForInbox(inboxId, true));
  }
  if (rules.length === 0) return result;
  const tagIds = await conversationTagIds(conv);
  const matching = rules.filter((r) => filtersMatch(r.filters, conv, tagIds) && scheduleActive(r.schedule, now2));
  if (matching.length === 0) return result;
  const winners = /* @__PURE__ */ new Map();
  for (const rule of matching) {
    const audience = await resolveAudience(rule, conv.line_id, "read");
    for (const staffId of audience) {
      const cur = winners.get(staffId);
      if (!cur || MODE_STRENGTH[rule.mode] > MODE_STRENGTH[cur.mode] || MODE_STRENGTH[rule.mode] === MODE_STRENGTH[cur.mode] && (rule.priority > cur.priority || rule.priority === cur.priority && rule.created_at < cur.created_at)) {
        winners.set(staffId, rule);
      }
    }
  }
  for (const [staffId, rule] of Array.from(winners.entries())) {
    const existing = await q(
      `select id, source, rule_id, can_send from hub.conversation_participants
       where conversation_id = $1 and staff_id = $2 and removed_at is null
         and (expires_at is null or expires_at > now())
       order by created_at asc`,
      [conv.id, staffId]
    );
    if (existing.some((r) => r.source !== "auto_rule")) {
      result.skipped++;
      continue;
    }
    const canSend = rule.mode === "participate_reply";
    const expiresAt = rule.grant_ttl_hours ? new Date(now2.getTime() + rule.grant_ttl_hours * 36e5).toISOString() : null;
    const autoRow = existing.find((r) => r.source === "auto_rule");
    if (autoRow) {
      const currentRule = rules.find((r) => r.id === autoRow.rule_id);
      const currentStrength = currentRule ? MODE_STRENGTH[currentRule.mode] : 0;
      if (MODE_STRENGTH[rule.mode] <= currentStrength && autoRow.rule_id !== rule.id) {
        result.skipped++;
        continue;
      }
      if (autoRow.rule_id === rule.id && autoRow.can_send === canSend) {
        result.skipped++;
        continue;
      }
      await q(
        `update hub.conversation_participants set rule_id = $3, can_send = $4, expires_at = $5 where id = $1 and staff_id = $2`,
        [autoRow.id, staffId, rule.id, canSend, expiresAt]
      );
      result.updated++;
      continue;
    }
    await q(
      `insert into hub.conversation_participants (conversation_id, staff_id, source, rule_id, can_send, expires_at, added_by)
       values ($1, $2, 'auto_rule', $3, $4, $5, null)`,
      [conv.id, staffId, rule.id, canSend, expiresAt]
    );
    await logPolicyEvent({
      inboxId: rule.inbox_id,
      ruleId: rule.id,
      chatJid: conv.chat_jid,
      actor: "system",
      action: "auto_open_grant",
      details: { staff_id: staffId, mode: rule.mode, expires_at: expiresAt }
    });
    result.granted++;
  }
  return result;
}
async function firstResponderCoverage(caller, conv, now2) {
  const inboxIds = await inboxIdsForLine(conv.line_id);
  const tagIds = await conversationTagIds(conv);
  for (const inboxId of inboxIds) {
    const rules = await loadRulesForInbox(inboxId, true);
    for (const rule of rules) {
      if (!rule.first_responder) continue;
      if (!filtersMatch(rule.filters, conv, tagIds) || !scheduleActive(rule.schedule, now2)) continue;
      const audience = await resolveAudience(rule, conv.line_id, "send");
      if (audience.includes(caller.staffId)) {
        return {
          rule,
          inboxId,
          silenceHours: rule.first_responder_opts?.silence_hours ?? DEFAULT_SILENCE_HOURS,
          excludeOversight: rule.first_responder_opts?.exclude_oversight ?? true
        };
      }
    }
    const pol = await q(
      `select first_responder from hub.inbox_policies where inbox_id = $1 limit 1`,
      [inboxId]
    );
    const fr = pol[0]?.first_responder;
    if (fr && fr.enabled === true) {
      const synthetic = {
        id: "",
        inbox_id: inboxId,
        name: "\u0633\u064A\u0627\u0633\u0629 \u0627\u0644\u0635\u0646\u062F\u0648\u0642",
        enabled: true,
        mode: "participate_reply",
        audience: { type: "all" },
        filters: {},
        schedule: {},
        grant_ttl_hours: null,
        first_responder: true,
        first_responder_opts: fr,
        priority: 0,
        created_by: null,
        created_at: "",
        updated_at: ""
      };
      const audience = await resolveAudience(synthetic, conv.line_id, "send");
      if (audience.includes(caller.staffId)) {
        return {
          rule: null,
          inboxId,
          silenceHours: fr.silence_hours ?? DEFAULT_SILENCE_HOURS,
          excludeOversight: fr.exclude_oversight ?? true
        };
      }
    }
  }
  return null;
}
async function tryFirstResponderClaim(caller, chatJid, instance, now2 = /* @__PURE__ */ new Date()) {
  const conv = await loadConversationByJid(chatJid, instance);
  if (!conv || conv.is_group) return { outcome: "not_covered" };
  if (conv.assigned_staff_id) return { outcome: "not_unassigned" };
  const inboxIds = await inboxIdsForLine(conv.line_id);
  const tagIds = await conversationTagIds(conv);
  let oversightBlocked = false;
  for (const inboxId of inboxIds) {
    const rules = await loadRulesForInbox(inboxId, true);
    if (rules.some(
      (r) => r.first_responder && (r.first_responder_opts?.exclude_oversight ?? true) && filtersMatch(r.filters, conv, tagIds) && scheduleActive(r.schedule, now2)
    )) {
      oversightBlocked = true;
    }
    const pol = await q(
      `select first_responder from hub.inbox_policies where inbox_id = $1 limit 1`,
      [inboxId]
    );
    const fr = pol[0]?.first_responder;
    if (fr?.enabled === true && (fr.exclude_oversight ?? true)) oversightBlocked = true;
  }
  if (oversightBlocked) {
    if (caller.isSuper) return { outcome: "oversight" };
    for (const inboxId of inboxIds) {
      const sup = await q(
        `select supervisor_id from hub.inboxes where id = $1 limit 1`,
        [inboxId]
      );
      if (sup[0]?.supervisor_id === caller.staffId) return { outcome: "oversight" };
    }
  }
  const coverage = await firstResponderCoverage(caller, conv, now2);
  if (!coverage) return { outcome: "not_covered" };
  const won = await q(
    `update hub.conversations set assigned_staff_id = $2 where id = $1 and assigned_staff_id is null returning id`,
    [conv.id, caller.staffId]
  );
  if (won.length === 0) return { outcome: "lost" };
  const ruleId = coverage.rule?.id || null;
  await q(
    `insert into hub.conversation_assignment_history (conversation_id, chat_jid, from_staff_id, to_staff_id, actor_id, reason, request_id)
     values ($1, $2, null, $3, $3, 'first_responder', null)`,
    [conv.id, conv.chat_jid, caller.staffId]
  );
  await recordAssignmentConversationEvent(q, {
    conversationId: conv.id,
    chatJid: conv.chat_jid,
    actorId: caller.staffId,
    fromStaffId: null,
    toStaffId: caller.staffId,
    detail: { via: "first_responder", rule_id: ruleId }
  });
  await writeAssignmentHistory(q, {
    actorId: caller.staffId,
    chatJid: conv.chat_jid,
    fromStaffId: null,
    toStaffId: caller.staffId,
    via: "first_responder"
  }).catch(() => {
  });
  await logPolicyEvent({
    inboxId: coverage.inboxId,
    ruleId,
    chatJid: conv.chat_jid,
    actor: caller.staffId,
    action: "first_responder_claim",
    details: { claimer: caller.staffId, silence_hours: coverage.silenceHours }
  });
  const supRows = await q(
    `select supervisor_id from hub.inboxes where id = $1 limit 1`,
    [coverage.inboxId]
  );
  const supervisorId = supRows[0]?.supervisor_id;
  if (supervisorId && supervisorId !== caller.staffId) {
    await insertNotification({
      staffId: supervisorId,
      kind: "first_responder_claim",
      title: "\u0627\u0642\u062A\u0646\u0627\u0635 \u0628\u0627\u0644\u0645\u0633\u062A\u062C\u064A\u0628 \u0627\u0644\u0623\u0648\u0644",
      body: `${caller.fullName} \u0627\u0642\u062A\u0646\u0635 \u0645\u062D\u0627\u062F\u062B\u0629 \u0641\u0631\u062F\u064A\u0629 \u0628\u0623\u0648\u0644 \u0631\u062F`,
      chatJid: conv.chat_jid,
      instanceName: instance
    });
  }
  if (coverage.rule) {
    const audience = await resolveAudience(coverage.rule, conv.line_id, "send");
    const others = audience.filter((id) => id !== caller.staffId && id !== supervisorId);
    await notifyStaffIds(others, {
      kind: "first_responder_claim",
      title: "\u0645\u062D\u0627\u062F\u062B\u0629 \u0627\u0642\u062A\u064F\u0646\u0635\u062A \u0628\u0623\u0648\u0644 \u0631\u062F",
      body: `${caller.fullName} \u0623\u0635\u0628\u062D \u0627\u0644\u0645\u0633\u0646\u062F \u0625\u0644\u064A\u0647 \u2014 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0644\u0645 \u062A\u0639\u062F \u0645\u062A\u0627\u062D\u0629 \u0644\u0644\u0627\u0642\u062A\u0646\u0627\u0635`,
      chatJid: conv.chat_jid,
      instanceName: instance
    });
  }
  return { outcome: "claimed", ruleId, inboxId: coverage.inboxId };
}
async function releaseClaim(caller, chatJid, instance) {
  const conv = await loadConversationByJid(chatJid, instance);
  if (!conv || conv.assigned_staff_id !== caller.staffId) return;
  await q(
    `update hub.conversations set assigned_staff_id = null where id = $1 and assigned_staff_id = $2`,
    [conv.id, caller.staffId]
  );
  await logPolicyEvent({
    inboxId: null,
    chatJid: conv.chat_jid,
    actor: "system",
    action: "first_responder_release",
    details: { claimer: caller.staffId, reason: "send_failed" }
  });
}
async function releaseSilentClaims(now2 = /* @__PURE__ */ new Date(), limit = 50) {
  const claims = await q(
    `select e.chat_jid, e.details, e.created_at, c.id as conv_id, c.assigned_staff_id, c.status
     from hub.inbox_policy_events e
     join hub.conversations c on c.chat_jid = e.chat_jid
     where e.action = 'first_responder_claim'
       and c.assigned_staff_id is not null
       and c.status <> 'resolved'
     order by e.created_at desc
     limit $1`,
    [limit * 4]
  );
  let released = 0;
  const seen = /* @__PURE__ */ new Set();
  for (const row of claims) {
    if (released >= limit) break;
    if (seen.has(row.chat_jid)) continue;
    seen.add(row.chat_jid);
    const claimer = row.details?.claimer;
    const silenceHours = row.details?.silence_hours ?? DEFAULT_SILENCE_HOURS;
    if (!claimer || row.assigned_staff_id !== claimer) continue;
    const claimAgeMs = now2.getTime() - new Date(row.created_at).getTime();
    if (claimAgeMs < silenceHours * 36e5) continue;
    const later = await q(
      `select count(*)::int as n from hub.messages where chat_jid = $1 and sent_by = $2 and created_at > $3`,
      [row.chat_jid, claimer, row.created_at]
    );
    if ((later[0]?.n || 0) > 0) continue;
    const upd = await q(
      `update hub.conversations set assigned_staff_id = null where id = $1 and assigned_staff_id = $2 returning id`,
      [row.conv_id, claimer]
    );
    if (upd.length === 0) continue;
    await writeAssignmentHistory(q, {
      actorId: null,
      chatJid: row.chat_jid,
      fromStaffId: claimer,
      toStaffId: null,
      via: "first_responder_silence"
    }).catch(() => {
    });
    await recordAssignmentConversationEvent(q, {
      conversationId: row.conv_id,
      chatJid: row.chat_jid,
      actorId: null,
      fromStaffId: claimer,
      toStaffId: null,
      detail: { via: "first_responder_silence" }
    });
    await logPolicyEvent({
      inboxId: null,
      chatJid: row.chat_jid,
      actor: "system",
      action: "first_responder_release",
      details: { claimer, reason: "silence", silence_hours: silenceHours }
    });
    released++;
  }
  return released;
}
async function closeExpiredGrants(limit = 200) {
  const rows = await q(
    `select p.id, c.chat_jid, r.inbox_id, p.rule_id, p.staff_id
     from hub.conversation_participants p
     join hub.conversations c on c.id = p.conversation_id
     left join hub.inbox_auto_open_rules r on r.id = p.rule_id
     where p.source = 'auto_rule' and p.removed_at is null
       and ((p.expires_at is not null and p.expires_at <= now()) or c.status = 'resolved')
     limit $1`,
    [limit]
  );
  for (const row of rows) {
    await q(
      `update hub.conversation_participants set removed_at = now(), removed_by = null where id = $1 and removed_at is null`,
      [row.id]
    );
    await logPolicyEvent({
      inboxId: row.inbox_id,
      ruleId: row.rule_id,
      chatJid: row.chat_jid,
      actor: "system",
      action: "grant_expire",
      details: { staff_id: row.staff_id }
    });
  }
  return rows.length;
}
async function runAutoOpenSweep() {
  if (sweeperRunning) return;
  sweeperRunning = true;
  try {
    const inboxes = await q(
      `select distinct inbox_id from hub.inbox_auto_open_rules where enabled = true`
    );
    for (const { inbox_id } of inboxes) {
      const convs = await q(
        `select c.id from hub.conversations c
         join hub.inbox_lines il on il.line_id = c.line_id
         where il.inbox_id = $1 and c.status in ('open','in_progress')
         order by c.updated_at desc limit 100`,
        [inbox_id]
      );
      for (const c of convs) {
        await evaluateConversation(c.id).catch(() => {
        });
      }
    }
    await closeExpiredGrants().catch(() => {
    });
    await releaseSilentClaims().catch(() => {
    });
  } catch (err) {
    console.warn("[auto-open sweep]", err.message);
  } finally {
    sweeperRunning = false;
  }
}
function startAutoOpenSweeper(intervalMs = 6e4) {
  if (sweeperTimer) return;
  sweeperTimer = setInterval(() => {
    void runAutoOpenSweep();
  }, intervalMs);
  setTimeout(() => void runAutoOpenSweep(), 15e3);
}
var MODE_STRENGTH, DEFAULT_SILENCE_HOURS, sweeperTimer, sweeperRunning;
var init_autoOpen = __esm({
  "apps/hub-web/src/lib/autoOpen.ts"() {
    "use strict";
    init_mock_pg();
    init_inboxPolicy();
    init_notify();
    init_engine();
    init_conversationEvents();
    MODE_STRENGTH = { read: 1, participate: 2, participate_reply: 3 };
    DEFAULT_SILENCE_HOURS = 24;
    sweeperTimer = null;
    sweeperRunning = false;
  }
});

// apps/hub-web/src/lib/webhookHandlers/storeMessage.ts
var storeMessage_exports = {};
__export(storeMessage_exports, {
  extractBody: () => extractBody,
  isGroupJid: () => isGroupJid,
  isIgnorableJid: () => isIgnorableJid,
  mapMediaType: () => mapMediaType,
  normalizeEvolutionMessage: () => normalizeEvolutionMessage,
  storeMessageRecord: () => storeMessageRecord,
  storeOutboundStaffMessage: () => storeOutboundStaffMessage
});
function isGroupJid(jid) {
  return typeof jid === "string" && jid.endsWith(GROUP_SUFFIX);
}
function isIgnorableJid(jid) {
  if (!jid) return true;
  return jid === "status@broadcast" || jid.endsWith("@broadcast") || jid.endsWith("@newsletter") || jid.endsWith("@status");
}
function mapMediaType(messageType) {
  switch (messageType) {
    case "conversation":
    case "extendedTextMessage":
    case "protocolMessage":
      return "text";
    case "imageMessage":
      return "image";
    case "audioMessage":
    case "pttMessage":
      return "audio";
    case "videoMessage":
      return "video";
    case "documentMessage":
    case "documentWithCaptionMessage":
      return "document";
    case "locationMessage":
    case "liveLocationMessage":
      return "location";
    case "stickerMessage":
      return "sticker";
    case "contactMessage":
    case "contactsArrayMessage":
      return "contact";
    case "pollCreationMessage":
    case "pollCreationMessageV2":
    case "pollCreationMessageV3":
      return "poll";
    default:
      return "other";
  }
}
function extractBody(message) {
  if (!message) return "";
  return message.conversation || message.extendedTextMessage?.text || message.imageMessage?.caption || message.videoMessage?.caption || message.documentMessage?.caption || message.documentWithCaptionMessage?.caption || message.locationMessage?.name || message.locationMessage?.address || message.contactMessage?.displayName || message.pollCreationMessage?.name || message.pollCreationMessageV2?.name || message.pollCreationMessageV3?.name || "";
}
function normalizeEvolutionMessage(instance, data2) {
  const key2 = data2?.key;
  if (!key2?.remoteJid || !key2?.id) return null;
  if (isIgnorableJid(key2.remoteJid)) return null;
  return {
    instance,
    chatJid: key2.remoteJid,
    waMessageId: key2.id,
    fromMe: !!key2.fromMe,
    senderJid: key2.participantAlt || key2.participant || (key2.fromMe ? null : key2.remoteJid),
    senderName: data2.pushName || null,
    body: extractBody(data2.message) || "",
    mediaType: mapMediaType(data2.messageType),
    raw: data2
  };
}
async function storeMessageRecord(msg) {
  const isGroup = isGroupJid(msg.chatJid);
  const direction = msg.fromMe ? "out" : "in";
  const title = msg.senderName || (isGroup ? "\u0645\u062C\u0645\u0648\u0639\u0629" : msg.chatJid.split("@")[0]);
  const rows = await q(
    `with line as (
       select id from hub.lines where instance_name = $1 limit 1
     ), contact as (
       insert into hub.contacts (display_name, full_name, wa_jid, entity_type, primary_phone_e164, source)
       values (
         $3,
         $3,
         $2,
         case when $4 then 'group' else 'individual' end,
         case when not $4 and $2 not like '%@lid' then split_part($2, '@', 1) else null end,
         'evolution'
       )
       on conflict (wa_jid) do update set
         display_name = coalesce(nullif(hub.contacts.display_name, ''), excluded.display_name),
         full_name = coalesce(nullif(hub.contacts.full_name, ''), excluded.full_name),
         updated_at = now()
       returning id
     ), conv as (
       insert into hub.conversations
         (chat_jid, line_id, contact_id, title, is_group, last_message_text, last_message_at, last_customer_message_at, unread_count)
       values ($2, (select id from line), (select id from contact), $3, $4, $5, now(),
               case when $6 then now() else null end,
               case when $6 then 1 else 0 end)
       on conflict (chat_jid, line_id) do update set
         contact_id = coalesce(hub.conversations.contact_id, (select id from contact)),
         last_message_text = excluded.last_message_text,
         last_message_at = excluded.last_message_at,
         last_customer_message_at = case when $6 then now() else hub.conversations.last_customer_message_at end,
         unread_count = case when $6 then hub.conversations.unread_count + 1 else hub.conversations.unread_count end
       returning id, unread_count, assigned_staff_id
     ), msg as (
       insert into hub.messages
         (conversation_id, chat_jid, wa_message_id, line_id, sender_jid, sender_name,
          direction, body, media_type, raw_payload, is_auto)
       select conv.id, $2, $7, (select id from line), $8, $3, $9, $5, $10, $11, false
       from conv
       on conflict (chat_jid, wa_message_id) do nothing
       returning 1
     )
     select conv.id as conversation_id, conv.unread_count, conv.assigned_staff_id,
            (select id from line) as line_id,
            exists (select 1 from msg) as stored
     from conv`,
    [
      msg.instance,
      msg.chatJid,
      title,
      isGroup,
      msg.body || (msg.mediaType !== "text" ? `[${msg.mediaType}]` : ""),
      direction === "in",
      msg.waMessageId,
      msg.senderJid,
      direction,
      msg.mediaType,
      JSON.stringify(msg.raw ?? {})
    ]
  );
  if (rows.length > 0) {
    const r = rows[0];
    const unread = Number(r.unread_count ?? 0);
    const direction2 = msg.fromMe ? "out" : "in";
    return {
      stored: r.stored === true,
      conversationId: r.conversation_id ?? null,
      lineId: r.line_id ?? null,
      unreadCount: unread,
      assignedStaffId: r.assigned_staff_id ?? null,
      firstUnread: unread === 1 && direction2 === "in",
      isGroup
    };
  }
  const conv = await q(
    `select c.id, c.unread_count, c.assigned_staff_id, c.line_id
     from hub.conversations c
     join hub.lines l on l.id = c.line_id
     where c.chat_jid = $1 and l.instance_name = $2 limit 1`,
    [msg.chatJid, msg.instance]
  );
  return {
    stored: false,
    conversationId: conv[0]?.id ?? null,
    lineId: conv[0]?.line_id ?? null,
    unreadCount: conv[0] ? Number(conv[0].unread_count) : null,
    assignedStaffId: conv[0]?.assigned_staff_id ?? null,
    firstUnread: false,
    isGroup
  };
}
async function storeOutboundStaffMessage(opts) {
  try {
    const isGroup = isGroupJid(opts.chatJid);
    await q(
      `with line as (
         select id from hub.lines where instance_name = $1 limit 1
       ), conv as (
         insert into hub.conversations
           (chat_jid, line_id, title, is_group, last_message_text, last_message_at)
         values ($2, (select id from line), $2, $7, $3, now())
         on conflict (chat_jid, line_id) do update set
           last_message_text = excluded.last_message_text,
           last_message_at = excluded.last_message_at
         returning id
       )
       insert into hub.messages
         (conversation_id, chat_jid, wa_message_id, line_id, direction, body,
          media_type, sent_by, signature, is_auto)
       select conv.id, $2, $4, (select id from line), 'out', $3, $5, $6, $8, $9
       from conv
       on conflict (chat_jid, wa_message_id) do nothing`,
      [
        opts.instance,
        opts.chatJid,
        opts.body || "",
        opts.waMessageId,
        opts.mediaType || "text",
        opts.staffId,
        isGroup,
        opts.signature || null,
        !!opts.isAuto
      ]
    );
  } catch (err) {
    console.warn("[storeOutboundStaffMessage] non-critical:", err.message);
  }
}
var GROUP_SUFFIX;
var init_storeMessage = __esm({
  "apps/hub-web/src/lib/webhookHandlers/storeMessage.ts"() {
    "use strict";
    init_mock_pg();
    GROUP_SUFFIX = "@g.us";
  }
});

// apps/hub-web/src/app/api/conversations/locks/webauthn/assert/route.ts
var route_exports = {};
__export(route_exports, {
  POST: () => POST8,
  dynamic: () => dynamic
});
async function POST8(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body = {};
  try {
    body = await req2.json();
  } catch {
    body = {};
  }
  const purpose = body?.purpose === "stepup" ? "stepup" : "unlock";
  try {
    const result = await buildAssertionOptions(auth.staffId, purpose);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json(result.options);
  } catch (err) {
    console.error("[locks webauthn assert POST]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u0628\u062F\u0621 \u0627\u0644\u062A\u062D\u0642\u0642 \u0628\u0627\u0644\u0628\u0635\u0645\u0629" }, { status: 500 });
  }
}
var dynamic;
var init_route = __esm({
  "apps/hub-web/src/app/api/conversations/locks/webauthn/assert/route.ts"() {
    "use strict";
    init_shim_next();
    init_shim_auth();
    init_lockWebauthn();
    dynamic = "force-dynamic";
  }
});

// apps/hub-web/src/app/api/conversations/locks/webauthn/assert/verify/route.ts
var route_exports2 = {};
__export(route_exports2, {
  POST: () => POST9,
  dynamic: () => dynamic2
});
async function POST9(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body;
  try {
    body = await req2.json();
  } catch {
    return NextResponse.json({ error: "\u062C\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" }, { status: 400 });
  }
  if (!body?.response) {
    return NextResponse.json({ error: "\u0631\u062F\u0651 \u0627\u0644\u0628\u0635\u0645\u0629 \u0645\u0641\u0642\u0648\u062F" }, { status: 400 });
  }
  const purpose = body?.purpose === "stepup" ? "stepup" : "unlock";
  try {
    const verified = await verifyAssertion(auth.staffId, purpose, body.response);
    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: 400 });
    }
    if (purpose === "stepup") {
      return NextResponse.json({ success: true, stepup_token: issueStepUpToken(auth.staffId) });
    }
    const valid = validateChatInstanceInput(body);
    if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (!convId) {
      return NextResponse.json({ error: "\u0644\u0645 \u064A\u064F\u0639\u062B\u0631 \u0639\u0644\u0649 \u0647\u0630\u0647 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629" }, { status: 404 });
    }
    const state = await getLockState(auth.staffId, convId);
    if (!state.locked) {
      return NextResponse.json({ error: "\u0647\u0630\u0647 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u063A\u064A\u0631 \u0645\u0642\u0641\u0644\u0629 \u0644\u062F\u064A\u0643" }, { status: 409 });
    }
    const grant = await grantUnlock(auth.staffId, convId, "webauthn");
    await writeAudit(auth.staffId, "conversation.unlock", "conversation", convId, {
      chat_jid: valid.value.chatJid,
      instance: valid.value.instance,
      method: "webauthn"
    });
    return NextResponse.json({ success: true, expires_at: grant.expiresAt });
  } catch (err) {
    console.error("[locks webauthn assert verify]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u0625\u062A\u0645\u0627\u0645 \u0627\u0644\u062A\u062D\u0642\u0642 \u0628\u0627\u0644\u0628\u0635\u0645\u0629" }, { status: 500 });
  }
}
var dynamic2;
var init_route2 = __esm({
  "apps/hub-web/src/app/api/conversations/locks/webauthn/assert/verify/route.ts"() {
    "use strict";
    init_shim_next();
    init_shim_auth();
    init_pinsArchives();
    init_locks();
    init_lockWebauthn();
    dynamic2 = "force-dynamic";
  }
});

// apps/hub-web/src/lib/inbox/bulkActions.ts
var bulkActions_exports = {};
__export(bulkActions_exports, {
  BULK_CHUNK_SIZE: () => BULK_CHUNK_SIZE,
  archiveAction: () => archiveAction,
  ensureOk: () => ensureOk,
  lockAction: () => lockAction,
  patchAction: () => patchAction,
  pinAction: () => pinAction,
  runBulk: () => runBulk,
  tagAction: () => tagAction,
  targetsOf: () => targetsOf,
  taskAction: () => taskAction,
  toggleSelected: () => toggleSelected,
  trashConversations: () => trashConversations,
  unarchiveAction: () => unarchiveAction,
  unpinAction: () => unpinAction
});
async function runBulk(targets, fn, chunkSize = BULK_CHUNK_SIZE) {
  const results = [];
  for (let i = 0; i < targets.length; i += chunkSize) {
    const chunk = targets.slice(i, i + chunkSize);
    const settled = await Promise.allSettled(chunk.map((t) => fn(t)));
    settled.forEach((s, idx) => {
      const target = chunk[idx];
      if (s.status === "fulfilled") results.push({ target, ok: true });
      else
        results.push({
          target,
          ok: false,
          error: s.reason instanceof Error ? s.reason.message : "\u0641\u0634\u0644 \u063A\u064A\u0631 \u0645\u0639\u0631\u0648\u0641"
        });
    });
  }
  const okCount = results.filter((r) => r.ok).length;
  return { results, okCount, failCount: results.length - okCount };
}
async function ensureOk(res, fallback) {
  const data2 = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data2?.error === "string" && data2.error ? data2.error : fallback);
  return data2;
}
function pinAction(fetchFn) {
  return async (t) => {
    const res = await fetchFn(
      "/api/conversations/pins",
      jsonInit("POST", { chat_jid: t.chat_jid, instance: t.instance, title: t.title })
    );
    await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u062A\u062B\u0628\u064A\u062A \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629");
  };
}
function unpinAction(fetchFn) {
  return async (t) => {
    const res = await fetchFn(
      "/api/conversations/pins",
      jsonInit("DELETE", { chat_jid: t.chat_jid, instance: t.instance })
    );
    await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u0625\u0632\u0627\u0644\u0629 \u062A\u062B\u0628\u064A\u062A \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629");
  };
}
function archiveAction(fetchFn) {
  return async (t) => {
    const res = await fetchFn(
      "/api/conversations/archives",
      jsonInit("POST", { chat_jid: t.chat_jid, instance: t.instance, title: t.title })
    );
    await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u0623\u0631\u0634\u0641\u0629 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629");
  };
}
function unarchiveAction(fetchFn) {
  return async (t) => {
    const res = await fetchFn(
      "/api/conversations/archives",
      jsonInit("DELETE", { chat_jid: t.chat_jid, instance: t.instance })
    );
    await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u0625\u062E\u0631\u0627\u062C \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u0646 \u0627\u0644\u0623\u0631\u0634\u064A\u0641");
  };
}
function lockAction(fetchFn) {
  return async (t) => {
    const res = await fetchFn(
      "/api/conversations/locks",
      jsonInit("POST", { chat_jid: t.chat_jid, instance: t.instance, title: t.title })
    );
    await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u0642\u0641\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629");
  };
}
function patchAction(fetchFn, patch) {
  return async (t) => {
    const res = await fetchFn(
      "/api/conversations",
      jsonInit("PATCH", { chat_jid: t.chat_jid, instance: t.instance, ...patch })
    );
    await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u062A\u0637\u0628\u064A\u0642 \u0627\u0644\u062A\u0639\u062F\u064A\u0644");
  };
}
function tagAction(fetchFn, tagId, action) {
  return async (t) => {
    const res = await fetchFn(
      "/api/conversations",
      jsonInit("POST", { chat_jid: t.chat_jid, instance: t.instance, tag_id: tagId, action, all_lines: true })
    );
    await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u062A\u0637\u0628\u064A\u0642 \u0627\u0644\u0648\u0633\u0645");
  };
}
function taskAction(fetchFn, titleFor) {
  return async (t) => {
    if (!t.db_id) throw new Error("\u0644\u0645 \u064A\u0635\u0644 \u0645\u0639\u0631\u0651\u0641 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u0645\u0646 \u0627\u0644\u0642\u0627\u0639\u062F\u0629 \u0628\u0639\u062F \u2014 \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0628\u0639\u062F \u0627\u0643\u062A\u0645\u0627\u0644 \u0627\u0644\u062A\u062D\u0645\u064A\u0644");
    const res = await fetchFn(
      "/api/tasks",
      jsonInit("POST", { title: titleFor(t), conversation_id: t.db_id })
    );
    await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u0625\u0646\u0634\u0627\u0621 \u0627\u0644\u0645\u0647\u0645\u0629");
  };
}
async function trashConversations(fetchFn, targets) {
  const res = await fetchFn(
    "/api/conversations/trash",
    jsonInit("POST", {
      items: targets.map((t) => ({ chat_jid: t.chat_jid, instance: t.instance, title: t.title }))
    })
  );
  const data2 = await ensureOk(res, "\u062A\u0639\u0630\u0651\u0631 \u0646\u0642\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0627\u062A \u0625\u0644\u0649 \u0627\u0644\u0633\u0644\u0629");
  const byKey = /* @__PURE__ */ new Map();
  for (const r of Array.isArray(data2?.results) ? data2.results : []) {
    byKey.set(`${r.chat_jid}|${r.instance}`, { ok: !!r.ok, error: r.error });
  }
  const results = targets.map((t) => {
    const r = byKey.get(`${t.chat_jid}|${t.instance}`);
    return r ? { target: t, ok: r.ok, error: r.error } : { target: t, ok: false, error: "\u0644\u0627 \u0646\u062A\u064A\u062C\u0629 \u0645\u0646 \u0627\u0644\u062E\u0627\u062F\u0645" };
  });
  const okCount = results.filter((r) => r.ok).length;
  return { results, okCount, failCount: results.length - okCount };
}
function toggleSelected(selected, id) {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
function targetsOf(items, selected) {
  return items.filter((c) => selected.has(c.id));
}
var BULK_CHUNK_SIZE, jsonInit;
var init_bulkActions = __esm({
  "apps/hub-web/src/lib/inbox/bulkActions.ts"() {
    "use strict";
    BULK_CHUNK_SIZE = 8;
    jsonInit = (method, body) => ({
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }
});

// tests/lockdb/test.ts
init_shim_next();
init_locks();
init_lockWebauthn();
import { createHash as createHash2, generateKeyPairSync, sign as cryptoSign, randomBytes as randomBytes3 } from "node:crypto";

// apps/hub-web/src/app/api/conversations/locks/route.ts
init_shim_next();
init_shim_auth();
init_pinsArchives();
init_locks();

// apps/hub-web/src/lib/inbox/lockProof.ts
init_locks();
init_lockWebauthn();
async function verifyManagementProof(staffId, body) {
  const pinRow = await getPinRow(staffId);
  const credentials = await listCredentialRows(staffId);
  if (!pinRow && credentials.length === 0) return { ok: true };
  if (typeof body?.stepup_token === "string" && consumeStepUpToken(body.stepup_token, staffId)) {
    return { ok: true };
  }
  if (pinRow && typeof body?.pin === "string") {
    const check = await checkStaffPin(staffId, body.pin);
    if (check.ok) return { ok: true };
    if (check.reason === "locked_out") {
      return {
        ok: false,
        status: 429,
        error: `\u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0643\u062B\u064A\u0631\u0629 \u062E\u0627\u0637\u0626\u0629 \u2014 \u0623\u064F\u0648\u0642\u0641\u062A \u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0627\u0644\u0631\u0645\u0632 ${check.lockoutMinutes} \u062F\u0642\u064A\u0642\u0629`
      };
    }
    return { ok: false, status: 403, error: "\u0627\u0644\u0631\u0645\u0632 \u0627\u0644\u0633\u0631\u064A \u063A\u064A\u0631 \u0635\u062D\u064A\u062D" };
  }
  return {
    ok: false,
    status: 403,
    error: pinRow ? "\u0623\u062F\u062E\u0644 \u0631\u0645\u0632 \u0627\u0644\u0642\u0641\u0644 \u0623\u0648 \u0623\u0643\u0651\u062F \u0628\u0628\u0635\u0645\u062A\u0643 \u0623\u0648\u0644\u0627\u064B \u0644\u0625\u062A\u0645\u0627\u0645 \u0647\u0630\u0627 \u0627\u0644\u0625\u062C\u0631\u0627\u0621" : "\u0623\u0643\u0651\u062F \u0628\u0628\u0635\u0645\u062A\u0643 \u0623\u0648\u0644\u0627\u064B \u0644\u0625\u062A\u0645\u0627\u0645 \u0647\u0630\u0627 \u0627\u0644\u0625\u062C\u0631\u0627\u0621"
  };
}

// apps/hub-web/src/app/api/conversations/locks/route.ts
async function GET(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  try {
    const snapshot = await getMyLockSnapshot(auth.staffId);
    return NextResponse.json({
      data: {
        locks: snapshot.locks,
        pin_set: snapshot.pinSet,
        credentials: snapshot.credentials
      }
    });
  } catch (err) {
    console.error("[conversation locks GET]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u062C\u0644\u0628 \u0623\u0642\u0641\u0627\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0627\u062A" }, { status: 500 });
  }
}
async function POST(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body;
  try {
    body = await req2.json();
  } catch {
    return NextResponse.json({ error: "\u062C\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" }, { status: 400 });
  }
  const valid = validateChatInstanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    if (!await hasLockIdentity(auth.staffId)) {
      return NextResponse.json(
        { error: MSG_NO_LOCK_IDENTITY, code: "LOCK_IDENTITY_REQUIRED" },
        { status: 412 }
      );
    }
    const convId = await resolveConversationId(
      valid.value.chatJid,
      valid.value.instance,
      valid.value.title
    );
    if (!convId) {
      return NextResponse.json({ error: "\u0644\u0645 \u064A\u064F\u0639\u062B\u0631 \u0639\u0644\u0649 \u0627\u0644\u062E\u0637 \u0644\u0647\u0630\u0647 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629" }, { status: 404 });
    }
    await lockConversation(auth.staffId, convId);
    await writeAudit(auth.staffId, "conversation.lock", "conversation", convId, {
      chat_jid: valid.value.chatJid,
      instance: valid.value.instance
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[conversation locks POST]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u0642\u0641\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629" }, { status: 500 });
  }
}
async function DELETE(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body;
  try {
    body = await req2.json();
  } catch {
    return NextResponse.json({ error: "\u062C\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" }, { status: 400 });
  }
  const valid = validateChatInstanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const proof = await verifyManagementProof(auth.staffId, body);
    if (!proof.ok) {
      return NextResponse.json({ error: proof.error }, { status: proof.status });
    }
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (convId) {
      await removeLock(auth.staffId, convId);
      await writeAudit(auth.staffId, "conversation.lock_remove", "conversation", convId, {
        chat_jid: valid.value.chatJid,
        instance: valid.value.instance
      });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[conversation locks DELETE]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u0625\u0632\u0627\u0644\u0629 \u0642\u0641\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629" }, { status: 500 });
  }
}

// apps/hub-web/src/app/api/conversations/locks/unlock/route.ts
init_shim_next();
init_shim_auth();
init_pinsArchives();
init_locks();
async function POST2(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body;
  try {
    body = await req2.json();
  } catch {
    return NextResponse.json({ error: "\u062C\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" }, { status: 400 });
  }
  const valid = validateChatInstanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (!convId) {
      return NextResponse.json({ error: "\u0644\u0645 \u064A\u064F\u0639\u062B\u0631 \u0639\u0644\u0649 \u0647\u0630\u0647 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629" }, { status: 404 });
    }
    const result = await unlockWithPin(auth.staffId, convId, body?.pin);
    if (!result.ok) {
      switch (result.reason) {
        case "not_locked":
          return NextResponse.json({ error: "\u0647\u0630\u0647 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629 \u063A\u064A\u0631 \u0645\u0642\u0641\u0644\u0629 \u0644\u062F\u064A\u0643" }, { status: 409 });
        case "no_pin":
          return NextResponse.json(
            { error: "\u0644\u0627 \u064A\u0648\u062C\u062F \u0631\u0645\u0632 \u0642\u0641\u0644 \u0645\u0639\u064A\u0651\u0646 \u0644\u062D\u0633\u0627\u0628\u0643 \u2014 \u0641\u0643\u0651 \u0628\u0628\u0635\u0645\u062A\u0643 \u0623\u0648 \u0639\u064A\u0651\u0646 \u0631\u0645\u0632\u0627\u064B \u0645\u0646 \xAB\u0645\u0644\u0641\u064A\xBB", code: "NO_LOCK_PIN" },
            { status: 412 }
          );
        case "locked_out":
          return NextResponse.json(
            { error: `\u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0643\u062B\u064A\u0631\u0629 \u062E\u0627\u0637\u0626\u0629 \u2014 \u0623\u064F\u0648\u0642\u0641\u062A \u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0627\u0644\u0631\u0645\u0632 ${result.lockoutMinutes} \u062F\u0642\u064A\u0642\u0629` },
            { status: 429 }
          );
        default:
          return NextResponse.json({ error: MSG_PIN_WRONG }, { status: 403 });
      }
    }
    await writeAudit(auth.staffId, "conversation.unlock", "conversation", convId, {
      chat_jid: valid.value.chatJid,
      instance: valid.value.instance,
      method: "pin"
    });
    return NextResponse.json({ success: true, expires_at: result.expiresAt });
  } catch (err) {
    console.error("[conversation locks unlock POST]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u0641\u0643\u0651 \u0642\u0641\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629" }, { status: 500 });
  }
}
async function DELETE2(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body;
  try {
    body = await req2.json();
  } catch {
    return NextResponse.json({ error: "\u062C\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" }, { status: 400 });
  }
  const valid = validateChatInstanceInput(body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  try {
    const convId = await findConversationId(valid.value.chatJid, valid.value.instance);
    if (convId) {
      await relockConversation(auth.staffId, convId);
      await writeAudit(auth.staffId, "conversation.relock", "conversation", convId, {
        chat_jid: valid.value.chatJid,
        instance: valid.value.instance
      });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[conversation locks unlock DELETE]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631\u062A \u0625\u0639\u0627\u062F\u0629 \u0642\u0641\u0644 \u0627\u0644\u0645\u062D\u0627\u062F\u062B\u0629" }, { status: 500 });
  }
}

// apps/hub-web/src/app/api/conversations/locks/pin/route.ts
init_shim_next();
init_shim_auth();
init_locks();
async function POST3(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body;
  try {
    body = await req2.json();
  } catch {
    return NextResponse.json({ error: "\u062C\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" }, { status: 400 });
  }
  try {
    const hadPin = !!await getPinRow(auth.staffId);
    const result = await setStaffPin(auth.staffId, body?.pin, body?.current_pin);
    if (!result.ok) {
      switch (result.reason) {
        case "invalid":
          return NextResponse.json({ error: result.error }, { status: 400 });
        case "locked_out":
          return NextResponse.json(
            { error: `\u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0643\u062B\u064A\u0631\u0629 \u062E\u0627\u0637\u0626\u0629 \u2014 \u0623\u064F\u0648\u0642\u0641\u062A \u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0627\u0644\u0631\u0645\u0632 ${result.lockoutMinutes} \u062F\u0642\u064A\u0642\u0629` },
            { status: 429 }
          );
        default:
          return NextResponse.json({ error: "\u0627\u0644\u0631\u0645\u0632 \u0627\u0644\u062D\u0627\u0644\u064A \u063A\u064A\u0631 \u0635\u062D\u064A\u062D" }, { status: 403 });
      }
    }
    await writeAudit(
      auth.staffId,
      hadPin ? "lock.pin_change" : "lock.pin_set",
      "staff",
      auth.staffId,
      {}
    );
    return NextResponse.json({ success: true, pin_set: true });
  } catch (err) {
    console.error("[locks pin POST]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u062D\u0641\u0638 \u0631\u0645\u0632 \u0627\u0644\u0642\u0641\u0644" }, { status: 500 });
  }
}

// apps/hub-web/src/app/api/conversations/locks/stepup/route.ts
init_shim_next();
init_shim_auth();
init_locks();
init_lockWebauthn();
async function POST4(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body;
  try {
    body = await req2.json();
  } catch {
    return NextResponse.json({ error: "\u062C\u0633\u0645 \u0627\u0644\u0637\u0644\u0628 \u063A\u064A\u0631 \u0635\u0627\u0644\u062D" }, { status: 400 });
  }
  try {
    const check = await checkStaffPin(auth.staffId, body?.pin);
    if (!check.ok) {
      switch (check.reason) {
        case "no_pin":
          return NextResponse.json({ error: "\u0644\u0627 \u064A\u0648\u062C\u062F \u0631\u0645\u0632 \u0642\u0641\u0644 \u0645\u0639\u064A\u0651\u0646 \u0644\u062D\u0633\u0627\u0628\u0643" }, { status: 412 });
        case "locked_out":
          return NextResponse.json(
            { error: `\u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0643\u062B\u064A\u0631\u0629 \u062E\u0627\u0637\u0626\u0629 \u2014 \u0623\u064F\u0648\u0642\u0641\u062A \u0645\u062D\u0627\u0648\u0644\u0627\u062A \u0627\u0644\u0631\u0645\u0632 ${check.lockoutMinutes} \u062F\u0642\u064A\u0642\u0629` },
            { status: 429 }
          );
        default:
          return NextResponse.json({ error: MSG_PIN_WRONG }, { status: 403 });
      }
    }
    return NextResponse.json({ success: true, stepup_token: issueStepUpToken(auth.staffId) });
  } catch (err) {
    console.error("[locks stepup POST]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u0631\u0645\u0632" }, { status: 500 });
  }
}

// apps/hub-web/src/app/api/conversations/locks/webauthn/register/route.ts
init_shim_next();
init_shim_auth();
init_lockWebauthn();
async function POST5(req2) {
  const auth = await requireStaff(req2);
  if (auth instanceof NextResponse) return auth;
  let body = {};
  try {
    body = await req2.json();
  } catch {
    body = {};
  }
  try {
    const proof = await verifyManagementProof(auth.staffId, body);
    if (!proof.ok) {
      return NextResponse.json({ error: proof.error }, { status: proof.status });
    }
    const label = typeof body?.label === "string" ? body.label.slice(0, 60) : "";
    const options = await buildRegistrationOptions(auth.staffId, auth.fullName, label);
    return NextResponse.json(options);
  } catch (err) {
    console.error("[locks webauthn register POST]", err?.message);
    return NextResponse.json({ error: "\u062A\u0639\u0630\u0651\u0631 \u0628\u062F\u0621 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u0628\u0635\u0645\u0629" }, { status: 500 });
  }
}

// apps/hub-web/src/app/api/evolution/instances/[name]/messages/route.ts
init_shim_next();
init_shim_auth();

// tests/lockdb/shim-access.mjs
init_shim_next();
async function denyLine(auth, instance, mode) {
  const denied = globalThis.__DENY_LINES;
  if (denied && denied.has(instance)) {
    return NextResponse.json(
      { error: `\u0644\u0627 \u062A\u0635\u0631\u064A\u062D ${mode === "send" ? "\u0625\u0631\u0633\u0627\u0644" : "\u0642\u0631\u0627\u0621\u0629"} \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062E\u0637` },
      { status: 403 }
    );
  }
  return null;
}
async function denyConversation() {
  return null;
}

// apps/hub-web/src/app/api/evolution/instances/[name]/messages/route.ts
init_locks();
var EVOLUTION_URL = process.env.EVOLUTION_URL || "https://evo.69.62.122.89.sslip.io";
var EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY || "bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db";
async function GET2(req2, { params }) {
  const auth = await requirePermission(req2, "inbox.view");
  if (auth instanceof NextResponse) return auth;
  {
    const d = await denyLine(auth, params.name, "read");
    if (d) return d;
  }
  const { searchParams } = new URL(req2.url);
  const chatId = searchParams.get("chatId");
  const limit = searchParams.get("limit") || "50";
  if (!chatId) {
    return NextResponse.json({ error: "chatId is required" }, { status: 400 });
  }
  {
    const d = await denyConversation(auth, chatId, params.name, "read");
    if (d) return d;
  }
  if (await withheldByJidSafe(auth.staffId, chatId, params.name)) {
    return NextResponse.json({ locked: true, messages: { records: [] } });
  }
  try {
    const { name } = params;
    const res = await fetch(`${EVOLUTION_URL}/chat/findMessages/${name}`, {
      method: "POST",
      headers: { "apikey": EVOLUTION_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        where: { key: { remoteJid: chatId } },
        limit: parseInt(limit)
      }),
      cache: "no-store"
    });
    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json({ error: `Evolution API error: ${res.status}`, detail: text }, { status: res.status });
    }
    const data2 = await res.json();
    return NextResponse.json(data2);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
async function POST6(req2, { params }) {
  const auth = await requirePermission(req2, "inbox.reply");
  if (auth instanceof NextResponse) return auth;
  {
    const d = await denyLine(auth, params.name, "send");
    if (d) return d;
  }
  try {
    const { name } = params;
    const body = await req2.json();
    const { to, text, type = "text", staff_id, signature, quoted_message_id } = body;
    if (!to || !text) {
      return NextResponse.json({ error: "to and text are required" }, { status: 400 });
    }
    {
      const d = await denyConversation(auth, to, name, "send");
      if (d) return d;
    }
    if (await withheldByJidSafe(auth.staffId, to, name)) {
      return NextResponse.json({ error: MSG_LOCKED_SEND }, { status: 423 });
    }
    let claimOutcome = null;
    try {
      const { tryFirstResponderClaim: tryFirstResponderClaim2 } = await Promise.resolve().then(() => (init_autoOpen(), autoOpen_exports));
      const claim = await tryFirstResponderClaim2(auth, to, name);
      claimOutcome = claim.outcome;
      if (claim.outcome === "lost") {
        const d = await denyConversation(auth, to, name, "send");
        if (d) return d;
      }
    } catch {
    }
    const payload = { number: to, text };
    if (quoted_message_id) {
      payload.quotedMessageId = quoted_message_id;
      payload.quoted = {
        key: {
          id: quoted_message_id,
          remoteJid: to,
          fromMe: Boolean(body.quoted_from_me),
          ...body.quoted_participant ? { participant: body.quoted_participant } : {}
        },
        message: {
          conversation: body.quoted_body || ""
        }
      };
    }
    const res = await fetch(`${EVOLUTION_URL}/message/sendText/${name}`, {
      method: "POST",
      headers: { "apikey": EVOLUTION_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const text2 = await res.text();
      if (claimOutcome === "claimed") {
        try {
          const { releaseClaim: releaseClaim2 } = await Promise.resolve().then(() => (init_autoOpen(), autoOpen_exports));
          await releaseClaim2(auth, to, name);
        } catch {
        }
      }
      return NextResponse.json({ error: `Evolution API error: ${res.status}`, detail: text2 }, { status: res.status });
    }
    const data2 = await res.json();
    const waId = data2?.key?.id;
    if (waId) {
      const { storeOutboundStaffMessage: storeOutboundStaffMessage2 } = await Promise.resolve().then(() => (init_storeMessage(), storeMessage_exports));
      await storeOutboundStaffMessage2({
        instance: name,
        chatJid: to,
        waMessageId: waId,
        staffId: staff_id || null,
        body: text,
        mediaType: "text",
        signature: signature || null
      });
    }
    return NextResponse.json(data2);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// apps/hub-web/src/app/api/evolution/instances/[name]/chats/route.ts
init_shim_next();
init_shim_auth();
init_locks();
var EVOLUTION_URL2 = process.env.EVOLUTION_URL || "https://evo.69.62.122.89.sslip.io";
var EVOLUTION_API_KEY2 = process.env.EVOLUTION_API_KEY || "bc6075e9f95967407faae5d0fa9ac875a8d88a94782172db";
async function GET3(req2, { params }) {
  const auth = await requirePermission(req2, "inbox.view");
  if (auth instanceof NextResponse) return auth;
  {
    const d = await denyLine(auth, params.name, "read");
    if (d) return d;
  }
  try {
    const { name } = params;
    const res = await fetch(`${EVOLUTION_URL2}/chat/findChats/${name}`, {
      method: "POST",
      headers: { "apikey": EVOLUTION_API_KEY2, "Content-Type": "application/json" },
      body: JSON.stringify({}),
      cache: "no-store"
    });
    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json({ error: `Evolution API error: ${res.status}`, detail: text }, { status: res.status });
    }
    const data2 = await res.json();
    if (Array.isArray(data2)) {
      const withheld = await withheldJidsSafe(auth.staffId, name);
      if (withheld.size > 0) {
        for (const chat of data2) {
          const jid = chat?.remoteJid || chat?.id || "";
          if (jid && withheld.has(jid)) {
            delete chat.lastMessage;
            chat.locked = true;
          }
        }
      }
    }
    return NextResponse.json(data2);
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// apps/hub-web/src/app/api/evolution/instances/[name]/forward/route.ts
init_shim_next();
init_shim_auth();
init_locks();
var EVOLUTION_URL3 = process.env.EVOLUTION_URL || "https://evo.69.62.122.89.sslip.io";
var EVOLUTION_API_KEY3 = process.env.EVOLUTION_API_KEY || "";
async function POST7(req2, { params }) {
  const auth = await requirePermission(req2, "inbox.forward");
  if (auth instanceof NextResponse) return auth;
  {
    const d = await denyLine(auth, params.name, "send");
    if (d) return d;
  }
  try {
    const instanceName = params.name;
    const body = await req2.json();
    const { to, key: key2 } = body;
    if (!to || !key2?.id || !key2?.remoteJid) {
      return NextResponse.json({ error: "to and key(remoteJid,id) required" }, { status: 400 });
    }
    if (await withheldByJidSafe(auth.staffId, String(key2.remoteJid), instanceName)) {
      return NextResponse.json({ error: MSG_LOCKED_FORWARD }, { status: 423 });
    }
    const payload = {
      number: to,
      key: {
        remoteJid: key2.remoteJid,
        fromMe: !!key2.fromMe,
        id: key2.id,
        ...key2.participant ? { participant: key2.participant } : {}
      }
    };
    const res = await fetch(`${EVOLUTION_URL3}/message/forward/${encodeURIComponent(instanceName)}`, {
      method: "POST",
      headers: { apikey: EVOLUTION_API_KEY3, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store"
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return NextResponse.json(
        { error: `Evolution API error: ${res.status}`, detail: detail.slice(0, 300) },
        { status: res.status }
      );
    }
    const data2 = await res.json().catch(() => ({}));
    return NextResponse.json({ success: true, data: data2 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// tests/lockdb/test.ts
var passed = 0;
var failed = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed++;
  else {
    failed++;
    console.error(`\u2717 ${label}
  expected: ${e}
  actual:   ${a}`);
  }
}
function ok(cond, label) {
  eq(cond, true, label);
}
var STAFF_A = "staff-a";
var STAFF_B = "staff-b";
var JID = "963900000001@s.whatsapp.net";
var INST = "inst-1";
function freshDb() {
  globalThis.__DB = {
    lines: /* @__PURE__ */ new Map([[INST, { id: "line-1", instance_name: INST, is_active: true }]]),
    conversations: /* @__PURE__ */ new Map(),
    locks: /* @__PURE__ */ new Map(),
    grants: /* @__PURE__ */ new Map(),
    pins: /* @__PURE__ */ new Map(),
    credentials: [],
    convSeq: 100,
    credSeq: 1
  };
  globalThis.__AUDITS = [];
  __resetWebauthnStores();
}
function setStaff(id) {
  globalThis.__AUTH = { staffId: id, email: `${id}@test`, roleKey: "sales", permissions: /* @__PURE__ */ new Set(["inbox.view", "inbox.reply", "inbox.forward"]) };
}
function req(body, url = "http://test.local/api") {
  return new NextRequest(url, {
    method: "POST",
    headers: { authorization: "Bearer test-token", "content-type": "application/json" },
    body: body === void 0 ? void 0 : JSON.stringify(body)
  });
}
async function data(res) {
  return res.json();
}
function audits() {
  return globalThis.__AUDITS || [];
}
function cborHead(major, n) {
  const m = major << 5;
  if (n < 24) return Buffer.from([m | n]);
  if (n < 256) return Buffer.from([m | 24, n]);
  if (n < 65536) return Buffer.from([m | 25, n >> 8 & 255, n & 255]);
  throw new Error("cbor: too big");
}
function cbor(value) {
  if (typeof value === "number") {
    if (!Number.isInteger(value)) throw new Error("cbor: int only");
    if (value >= 0) return cborHead(0, value);
    return cborHead(1, -1 - value);
  }
  if (typeof value === "string") {
    const b = Buffer.from(value, "utf8");
    return Buffer.concat([cborHead(3, b.length), b]);
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    const b = Buffer.from(value);
    return Buffer.concat([cborHead(2, b.length), b]);
  }
  if (Array.isArray(value)) {
    return Buffer.concat([cborHead(4, value.length), ...value.map(cbor)]);
  }
  if (value && typeof value === "object") {
    const entries = value instanceof Map ? [...value.entries()] : Object.entries(value);
    return Buffer.concat([cborHead(5, entries.length), ...entries.flatMap(([k, v]) => [cbor(k), cbor(v)])]);
  }
  throw new Error("cbor: unsupported " + typeof value);
}
var b64url = (buf) => Buffer.from(buf).toString("base64url");
var sha256 = (data2) => createHash2("sha256").update(data2).digest();
function makeAuthenticator() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const cose = cbor(/* @__PURE__ */ new Map([
    [1, 2],
    [3, -7],
    [-1, 1],
    [-2, Buffer.from(jwk.x, "base64url")],
    [-3, Buffer.from(jwk.y, "base64url")]
  ]));
  return { credId: randomBytes3(32), privateKey, publicKeyCose: cose, counter: 0 };
}
function clientData(type, challenge, origin) {
  return Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }), "utf8");
}
function registrationResponse(auth, challenge, rpId, origin) {
  const flags = Buffer.from([69]);
  const signCount = Buffer.alloc(4);
  signCount.writeUInt32BE(auth.counter);
  const credIdLen = Buffer.alloc(2);
  credIdLen.writeUInt16BE(auth.credId.length);
  const authData = Buffer.concat([sha256(rpId), flags, signCount, Buffer.alloc(16), credIdLen, auth.credId, auth.publicKeyCose]);
  const attestationObject = cbor(/* @__PURE__ */ new Map([["fmt", "none"], ["attStmt", /* @__PURE__ */ new Map()], ["authData", authData]]));
  const cd = clientData("webauthn.create", challenge, origin);
  return {
    id: b64url(auth.credId),
    rawId: b64url(auth.credId),
    type: "public-key",
    response: {
      attestationObject: b64url(attestationObject),
      clientDataJSON: b64url(cd),
      transports: ["internal"]
    },
    clientExtensionResults: {}
  };
}
function assertionResponse(auth, challenge, rpId, origin) {
  auth.counter += 1;
  const flags = Buffer.from([5]);
  const signCount = Buffer.alloc(4);
  signCount.writeUInt32BE(auth.counter);
  const authData = Buffer.concat([sha256(rpId), flags, signCount]);
  const cd = clientData("webauthn.get", challenge, origin);
  const signature = cryptoSign("sha256", Buffer.concat([authData, sha256(cd)]), auth.privateKey);
  return {
    id: b64url(auth.credId),
    rawId: b64url(auth.credId),
    type: "public-key",
    response: {
      authenticatorData: b64url(authData),
      clientDataJSON: b64url(cd),
      signature: b64url(signature),
      userHandle: null
    },
    clientExtensionResults: {}
  };
}
{
  const hash = await hashLockPin("4821");
  ok(hash.startsWith("scrypt$"), "\u062A\u062C\u0632\u0626\u0629: \u0635\u064A\u063A\u0629 scrypt \u0645\u0648\u0633\u0648\u0645\u0629");
  ok(!hash.includes("4821"), "\u062A\u062C\u0632\u0626\u0629: \u0627\u0644\u0646\u0635 \u0627\u0644\u0623\u0635\u0644\u064A \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F \u0641\u064A \u0627\u0644\u062A\u062C\u0632\u0626\u0629");
  eq(await verifyLockPin("4821", hash), true, "\u062A\u062C\u0632\u0626\u0629: \u0627\u0644\u0631\u0645\u0632 \u0627\u0644\u0635\u062D\u064A\u062D \u064A\u062A\u062D\u0642\u0642");
  eq(await verifyLockPin("4822", hash), false, "\u062A\u062C\u0632\u0626\u0629: \u0631\u0645\u0632 \u062E\u0627\u0637\u0626 \u064A\u064F\u0631\u0641\u0636");
  eq(await verifyLockPin("4821", "garbage"), false, "\u062A\u062C\u0632\u0626\u0629: \u0642\u064A\u0645\u0629 \u0645\u062E\u0632\u0651\u0646\u0629 \u0641\u0627\u0633\u062F\u0629 \u062A\u064F\u0631\u0641\u0636 \u0628\u0623\u0645\u0627\u0646");
  ok(await hashLockPin("4821") !== hash, "\u062A\u062C\u0632\u0626\u0629: \u0645\u0644\u062D \u0639\u0634\u0648\u0627\u0626\u064A \u2014 \u062A\u062C\u0632\u0626\u062A\u0627\u0646 \u0645\u062E\u062A\u0644\u0641\u062A\u0627\u0646 \u0644\u0644\u0631\u0645\u0632 \u0646\u0641\u0633\u0647");
  eq(validateLockPin("123"), "\u064A\u062C\u0628 \u0623\u0646 \u064A\u062A\u0643\u0648\u0651\u0646 \u0627\u0644\u0631\u0645\u0632 \u0645\u0646 4 \u0625\u0644\u0649 6 \u0623\u0631\u0642\u0627\u0645", "\u0635\u064A\u063A\u0629: 3 \u0623\u0631\u0642\u0627\u0645 \u0645\u0631\u0641\u0648\u0636\u0629");
  eq(validateLockPin("1234567"), "\u064A\u062C\u0628 \u0623\u0646 \u064A\u062A\u0643\u0648\u0651\u0646 \u0627\u0644\u0631\u0645\u0632 \u0645\u0646 4 \u0625\u0644\u0649 6 \u0623\u0631\u0642\u0627\u0645", "\u0635\u064A\u063A\u0629: 7 \u0623\u0631\u0642\u0627\u0645 \u0645\u0631\u0641\u0648\u0636\u0629");
  eq(validateLockPin("12a4"), "\u064A\u062C\u0628 \u0623\u0646 \u064A\u062A\u0643\u0648\u0651\u0646 \u0627\u0644\u0631\u0645\u0632 \u0645\u0646 4 \u0625\u0644\u0649 6 \u0623\u0631\u0642\u0627\u0645", "\u0635\u064A\u063A\u0629: \u062D\u0631\u0648\u0641 \u0645\u0631\u0641\u0648\u0636\u0629");
  eq(validateLockPin("123456"), null, "\u0635\u064A\u063A\u0629: 6 \u0623\u0631\u0642\u0627\u0645 \u0645\u0642\u0628\u0648\u0644\u0629");
}
freshDb();
setStaff(STAFF_A);
{
  let res = await POST(req({ chat_jid: JID, instance: INST }));
  eq(res.status, 412, "\u0642\u0641\u0644 \u0628\u0644\u0627 \u0631\u0645\u0632/\u0628\u0635\u0645\u0629: 412 \u0647\u0648\u064A\u0629 \u0642\u0641\u0644 \u0645\u0637\u0644\u0648\u0628\u0629");
  res = await POST3(req({ pin: "4821" }));
  eq(res.status, 200, "\u062A\u0639\u064A\u064A\u0646 \u0627\u0644\u0631\u0645\u0632: 200");
  const stored = globalThis.__DB.pins.get(STAFF_A);
  ok(stored && stored.pin_hash.startsWith("scrypt$"), "\u0627\u0644\u0631\u0645\u0632 \u0645\u062E\u0632\u0651\u0646 \u0645\u064F\u062C\u0632\u0651\u0623\u064B \u0641\u0642\u0637");
  ok(!JSON.stringify(stored).includes('"4821"') && stored.pin_hash !== "4821", "\u0644\u0627 \u0631\u0645\u0632 \u062E\u0627\u0645\u0627\u064B \u0641\u064A \u0627\u0644\u062A\u062E\u0632\u064A\u0646");
  res = await POST(req({ chat_jid: JID, instance: INST }));
  eq(res.status, 200, "\u0627\u0644\u0642\u0641\u0644 \u0628\u0639\u062F \u062A\u0639\u064A\u064A\u0646 \u0627\u0644\u0631\u0645\u0632: 200");
  const lockJson = JSON.stringify(await data(res));
  ok(!lockJson.includes("scrypt"), "\u0631\u062F \u0627\u0644\u0642\u0641\u0644 \u0644\u0627 \u064A\u062D\u0645\u0644 \u0623\u064A \u062A\u062C\u0632\u0626\u0629");
  res = await GET(req(void 0, "http://test.local/api/conversations/locks"));
  const snap = (await data(res)).data;
  eq(snap.locks.length, 1, "\u0627\u0644\u0644\u0642\u0637\u0629: \u0642\u0641\u0644 \u0648\u0627\u062D\u062F");
  eq(snap.locks[0].unlocked, false, "\u0627\u0644\u0644\u0642\u0637\u0629: \u0645\u062D\u062C\u0648\u0628\u0629 \u0642\u0628\u0644 \u0623\u064A \u0641\u0643\u0651");
  eq(snap.pin_set, true, "\u0627\u0644\u0644\u0642\u0637\u0629: \u0627\u0644\u0631\u0645\u0632 \u0645\u0639\u064A\u0651\u0646");
  ok(!JSON.stringify(snap).includes("scrypt"), "\u0627\u0644\u0644\u0642\u0637\u0629 \u0644\u0627 \u062A\u062D\u0645\u0644 \u0623\u064A \u062A\u062C\u0632\u0626\u0629");
  setStaff(STAFF_B);
  res = await GET(req(void 0, "http://test.local/api/conversations/locks"));
  const snapB = (await data(res)).data;
  eq(snapB.locks.length, 0, "\u0639\u0632\u0644: \u0644\u0642\u0637\u0629 \u0645\u0648\u0638\u0641 \u0622\u062E\u0631 \u0641\u0627\u0631\u063A\u0629");
  eq(await isWithheld(STAFF_B, snap.locks[0].conversation_id), false, "\u0639\u0632\u0644: \u0644\u0627 \u062D\u062C\u0628 \u0639\u0644\u0649 \u0645\u0648\u0638\u0641 \u0622\u062E\u0631");
  res = await POST2(req({ chat_jid: JID, instance: INST, pin: "4821" }));
  eq(res.status, 409, "\u0639\u0632\u0644: \u0641\u0643\u0651 \u0642\u0641\u0644 \u063A\u064A\u0631 \u0645\u0648\u062C\u0648\u062F \u0644\u0644\u0645\u0648\u0638\u0641 \u0627\u0644\u0622\u062E\u0631 409");
  setStaff(STAFF_A);
  res = await DELETE(req({ chat_jid: JID, instance: INST }));
  eq(res.status, 403, "\u0625\u0632\u0627\u0644\u0629 \u0627\u0644\u0642\u0641\u0644 \u0628\u0644\u0627 \u0625\u062B\u0628\u0627\u062A: 403");
  res = await POST2(req({ chat_jid: JID, instance: INST, pin: "9999" }));
  eq(res.status, 403, "\u0641\u0643\u0651 \u0628\u0631\u0645\u0632 \u062E\u0627\u0637\u0626: 403");
  res = await POST2(req({ chat_jid: JID, instance: INST, pin: "4821" }));
  eq(res.status, 200, "\u0641\u0643\u0651 \u0628\u0631\u0645\u0632 \u0635\u062D\u064A\u062D: 200");
  const unlockBody = await data(res);
  const mins = (new Date(unlockBody.expires_at).getTime() - Date.now()) / 6e4;
  ok(mins > 29 && mins <= 30, "\u0646\u0627\u0641\u0630\u0629 \u0627\u0644\u0641\u0643\u0651: 30 \u062F\u0642\u064A\u0642\u0629 (\u0642\u0631\u0627\u0631 \u0627\u0644\u062A\u0635\u0645\u064A\u0645)");
  eq(await isWithheld(STAFF_A, snap.locks[0].conversation_id), false, "\u0628\u0639\u062F \u0627\u0644\u0641\u0643\u0651: \u063A\u064A\u0631 \u0645\u062D\u062C\u0648\u0628\u0629");
  res = await DELETE2(req({ chat_jid: JID, instance: INST }));
  eq(res.status, 200, "\u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0642\u0641\u0644: 200");
  eq(await isWithheld(STAFF_A, snap.locks[0].conversation_id), true, "\u0628\u0639\u062F \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0642\u0641\u0644: \u0645\u062D\u062C\u0648\u0628\u0629");
  await POST2(req({ chat_jid: JID, instance: INST, pin: "4821" }));
  const grantKey = `${STAFF_A}|${snap.locks[0].conversation_id}`;
  globalThis.__DB.grants.get(grantKey).expires_at = new Date(Date.now() - 1e3);
  eq(await isWithheld(STAFF_A, snap.locks[0].conversation_id), true, "\u0627\u0646\u062A\u0647\u0627\u0621 \u0627\u0644\u0645\u0646\u062D\u0629: \u062D\u062C\u0628 \u062A\u0644\u0642\u0627\u0626\u064A");
  res = await DELETE(req({ chat_jid: JID, instance: INST, pin: "4821" }));
  eq(res.status, 200, "\u0625\u0632\u0627\u0644\u0629 \u0646\u0647\u0627\u0626\u064A\u0629 \u0628\u0627\u0644\u0631\u0645\u0632: 200");
  res = await GET(req(void 0, "http://test.local/api/conversations/locks"));
  eq((await data(res)).data.locks.length, 0, "\u0628\u0639\u062F \u0627\u0644\u0625\u0632\u0627\u0644\u0629: \u0644\u0627 \u0623\u0642\u0641\u0627\u0644");
  const actions = audits().map((a) => a.action);
  ok(actions.includes("conversation.lock"), "\u062A\u062F\u0642\u064A\u0642: conversation.lock");
  ok(actions.includes("conversation.unlock"), "\u062A\u062F\u0642\u064A\u0642: conversation.unlock");
  ok(actions.includes("conversation.lock_remove"), "\u062A\u062F\u0642\u064A\u0642: conversation.lock_remove");
  ok(!JSON.stringify(audits()).includes("4821"), "\u062A\u062F\u0642\u064A\u0642: \u0644\u0627 \u0631\u0645\u0632 \u0641\u064A \u0633\u062C\u0644 \u0627\u0644\u062A\u062F\u0642\u064A\u0642");
}
freshDb();
setStaff(STAFF_A);
{
  await POST3(req({ pin: "1357" }));
  await POST(req({ chat_jid: JID, instance: INST }));
  for (let i = 1; i <= 4; i++) {
    const r2 = await POST2(req({ chat_jid: JID, instance: INST, pin: "0000" }));
    eq(r2.status, 403, `\u0645\u0639\u062F\u0644: \u0645\u062D\u0627\u0648\u0644\u0629 \u062E\u0627\u0637\u0626\u0629 ${i} \u2192 403`);
  }
  const fifth = await POST2(req({ chat_jid: JID, instance: INST, pin: "0000" }));
  eq(fifth.status, 429, "\u0645\u0639\u062F\u0644: \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0627\u0644\u062E\u0627\u0645\u0633\u0629 \u2192 429 \u0625\u064A\u0642\u0627\u0641 \u0645\u0624\u0642\u062A");
  const duringLockout = await POST2(req({ chat_jid: JID, instance: INST, pin: "1357" }));
  eq(duringLockout.status, 429, "\u0645\u0639\u062F\u0644: \u062D\u062A\u0649 \u0627\u0644\u0631\u0645\u0632 \u0627\u0644\u0635\u062D\u064A\u062D \u0645\u0631\u0641\u0648\u0636 \u0623\u062B\u0646\u0627\u0621 \u0627\u0644\u0625\u064A\u0642\u0627\u0641");
  globalThis.__DB.pins.get(STAFF_A).locked_until = new Date(Date.now() - 1e3);
  const after = await POST2(req({ chat_jid: JID, instance: INST, pin: "1357" }));
  eq(after.status, 200, "\u0645\u0639\u062F\u0644: \u0628\u0639\u062F \u0627\u0646\u0642\u0636\u0627\u0621 \u0627\u0644\u0625\u064A\u0642\u0627\u0641 \u064A\u0646\u062C\u062D \u0627\u0644\u0631\u0645\u0632 \u0627\u0644\u0635\u062D\u064A\u062D");
  eq(globalThis.__DB.pins.get(STAFF_A).failed_attempts, 0, "\u0645\u0639\u062F\u0644: \u0627\u0644\u0646\u062C\u0627\u062D \u064A\u0635\u0641\u0651\u0631 \u0627\u0644\u0639\u062F\u0651\u0627\u062F");
  let r = await POST3(req({ pin: "2468", current_pin: "0000" }));
  eq(r.status, 403, "\u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0631\u0645\u0632: \u0627\u0644\u062D\u0627\u0644\u064A \u0627\u0644\u062E\u0627\u0637\u0626 403");
  r = await POST3(req({ pin: "2468", current_pin: "1357" }));
  eq(r.status, 200, "\u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0631\u0645\u0632: \u0628\u0627\u0644\u062D\u0627\u0644\u064A \u0627\u0644\u0635\u062D\u064A\u062D 200");
  eq(await verifyLockPin("2468", globalThis.__DB.pins.get(STAFF_A).pin_hash), true, "\u062A\u063A\u064A\u064A\u0631 \u0627\u0644\u0631\u0645\u0632: \u0627\u0644\u062C\u062F\u064A\u062F \u0641\u0639\u0651\u0627\u0644");
}
freshDb();
setStaff(STAFF_A);
{
  await POST3(req({ pin: "4821" }));
  await POST(req({ chat_jid: JID, instance: INST }));
  let fetchCalls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    fetchCalls.push(String(url));
    if (String(url).includes("findMessages")) {
      return { ok: true, status: 200, json: async () => ({ messages: { records: [{ id: "m1" }] } }), text: async () => "" };
    }
    if (String(url).includes("findChats")) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { remoteJid: JID, lastMessage: { message: { conversation: "\u0633\u0631\u0651\u064A" } } },
          { remoteJid: "963900000002@s.whatsapp.net", lastMessage: { message: { conversation: "\u0639\u0644\u0646\u064A" } } }
        ],
        text: async () => ""
      };
    }
    return { ok: true, status: 200, json: async () => ({}), text: async () => "" };
  };
  try {
    fetchCalls = [];
    let res = await GET2(
      req(void 0, `http://test.local/api?chatId=${encodeURIComponent(JID)}`),
      { params: { name: INST } }
    );
    eq(res.status, 200, "\u062D\u062C\u0628 \u0627\u0644\u0631\u0633\u0627\u0626\u0644: 200 \u0628\u0639\u0642\u062F \u0627\u0644\u0645\u062D\u0638\u0648\u0631");
    const lockedBody = await data(res);
    eq(lockedBody.locked, true, "\u062D\u062C\u0628 \u0627\u0644\u0631\u0633\u0627\u0626\u0644: locked=true");
    eq(lockedBody.messages.records.length, 0, "\u062D\u062C\u0628 \u0627\u0644\u0631\u0633\u0627\u0626\u0644: \u0635\u0641\u0631 \u0633\u062C\u0644\u0627\u062A");
    eq(fetchCalls.length, 0, "\u062D\u062C\u0628 \u0627\u0644\u0631\u0633\u0627\u0626\u0644: Evolution \u0644\u0645 \u064A\u064F\u0633\u062A\u062F\u0639\u064E \u0623\u0635\u0644\u0627\u064B");
    res = await GET3(req(void 0, "http://test.local/api"), { params: { name: INST } });
    const chats = await data(res);
    eq(chats[0].locked, true, "\u062D\u062C\u0628 \u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629: \u0627\u0644\u0645\u0642\u0641\u0644\u0629 \u0645\u064F\u0639\u0644\u064E\u0651\u0645\u0629 locked");
    eq("lastMessage" in chats[0], false, "\u062D\u062C\u0628 \u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629: lastMessage \u0645\u0646\u0632\u0648\u0639\u0629 \u0645\u0646 \u0627\u0644\u062D\u0645\u0648\u0644\u0629");
    eq(chats[1].lastMessage.message.conversation, "\u0639\u0644\u0646\u064A", "\u062D\u062C\u0628 \u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629: \u063A\u064A\u0631 \u0627\u0644\u0645\u0642\u0641\u0644\u0629 \u0633\u0644\u064A\u0645\u0629");
    setStaff(STAFF_B);
    res = await GET2(
      req(void 0, `http://test.local/api?chatId=${encodeURIComponent(JID)}`),
      { params: { name: INST } }
    );
    const bBody = await data(res);
    eq(bBody.messages.records.length, 1, "\u0639\u0632\u0644 \u0627\u0644\u0645\u0633\u0627\u0631\u0627\u062A: \u0645\u0648\u0638\u0641 \u0622\u062E\u0631 \u064A\u0642\u0631\u0623 \u0627\u0644\u0631\u0633\u0627\u0626\u0644");
    res = await GET3(req(void 0, "http://test.local/api"), { params: { name: INST } });
    const bChats = await data(res);
    eq(bChats[0].lastMessage.message.conversation, "\u0633\u0631\u0651\u064A", "\u0639\u0632\u0644 \u0627\u0644\u0645\u0633\u0627\u0631\u0627\u062A: \u0627\u0644\u0645\u0639\u0627\u064A\u0646\u0629 \u0643\u0627\u0645\u0644\u0629 \u0644\u0645\u0648\u0638\u0641 \u0622\u062E\u0631");
    setStaff(STAFF_A);
    fetchCalls = [];
    res = await POST6(
      req({ to: JID, text: "\u0645\u0631\u062D\u0628\u0627" }),
      { params: { name: INST } }
    );
    eq(res.status, 423, "\u062D\u062C\u0628 \u0627\u0644\u0625\u0631\u0633\u0627\u0644: 423");
    eq(fetchCalls.filter((u) => u.includes("sendText")).length, 0, "\u062D\u062C\u0628 \u0627\u0644\u0625\u0631\u0633\u0627\u0644: \u0644\u0627 \u0646\u062F\u0627\u0621 \u0625\u0631\u0633\u0627\u0644");
    res = await POST7(
      req({ to: "963900000002@s.whatsapp.net", key: { remoteJid: JID, fromMe: false, id: "m1" } }),
      { params: { name: INST } }
    );
    eq(res.status, 423, "\u062D\u062C\u0628 \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u062A\u0648\u062C\u064A\u0647: 423 \u0644\u0644\u0645\u0635\u062F\u0631 \u0627\u0644\u0645\u0642\u0641\u0644");
    await POST2(req({ chat_jid: JID, instance: INST, pin: "4821" }));
    res = await GET2(
      req(void 0, `http://test.local/api?chatId=${encodeURIComponent(JID)}`),
      { params: { name: INST } }
    );
    const openBody = await data(res);
    eq(openBody.messages.records.length, 1, "\u0628\u0639\u062F \u0627\u0644\u0641\u0643\u0651: \u0627\u0644\u0631\u0633\u0627\u0626\u0644 \u062A\u0635\u0644 \u0645\u0646 Evolution");
  } finally {
    globalThis.fetch = realFetch;
  }
}
freshDb();
setStaff(STAFF_A);
{
  const { rpID: rpId, origin: expectedOrigin } = rpConfig();
  eq(rpId, "hub.69.62.122.89.sslip.io", "WebAuthn: \u0645\u0639\u0631\u0651\u0641 RP = \u0627\u0633\u0645 \u0645\u0636\u064A\u0641 \u0627\u0644\u0625\u0646\u062A\u0627\u062C");
  const authenticator = makeAuthenticator();
  const options = await buildRegistrationOptions(STAFF_A, "\u0645\u0648\u0638\u0641 \u0623");
  const reg = registrationResponse(authenticator, options.challenge, rpId, expectedOrigin);
  const stored = await verifyAndStoreRegistration(STAFF_A, reg, "\u062C\u0647\u0627\u0632 \u0627\u0644\u0627\u062E\u062A\u0628\u0627\u0631");
  eq(stored.ok, true, "WebAuthn: \u062A\u0633\u062C\u064A\u0644 \u0645\u064F\u0635\u0627\u062F\u0650\u0642 \u0628\u0631\u0645\u062C\u064A \u064A\u062A\u062D\u0642\u0642 \u0648\u064A\u064F\u062E\u0632\u064E\u0651\u0646");
  const creds = globalThis.__DB.credentials;
  eq(creds.length, 1, "WebAuthn: \u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0639\u062A\u0645\u0627\u062F \u0648\u0627\u062D\u062F\u0629 \u0645\u062E\u0632\u0651\u0646\u0629");
  ok(
    !("privateKey" in creds[0]) && typeof creds[0].public_key === "string" && creds[0].public_key.length > 20,
    "WebAuthn: \u0645\u0641\u062A\u0627\u062D \u0639\u0627\u0645 \u0641\u0642\u0637 \u2014 \u0644\u0627 \u062E\u0627\u0635 \u0648\u0644\u0627 \u0628\u064A\u0627\u0646\u0627\u062A \u0628\u064A\u0648\u0645\u062A\u0631\u064A\u0629"
  );
  const replay = await verifyAndStoreRegistration(STAFF_A, reg, "\u0646\u0633\u062E\u0629");
  eq(replay.ok, false, "WebAuthn: \u0625\u0639\u0627\u062F\u0629 \u0627\u0633\u062A\u062E\u062F\u0627\u0645 \u0627\u0644\u062A\u062D\u062F\u064A \u0645\u0631\u0641\u0648\u0636\u0629");
  const ao = await buildAssertionOptions(STAFF_A, "unlock");
  if (!ao.ok) throw new Error("buildAssertionOptions failed");
  const assertOptions = ao.options;
  ok(assertOptions.allowCredentials.length === 1, "WebAuthn: \u062E\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u0635\u0627\u062F\u0642\u0629 \u062A\u0642\u0635\u0631 \u0639\u0644\u0649 \u0623\u062C\u0647\u0632\u0629 \u0627\u0644\u0645\u0648\u0638\u0641");
  const assertion = assertionResponse(authenticator, assertOptions.challenge, rpId, expectedOrigin);
  const verified = await verifyAssertion(STAFF_A, "unlock", assertion);
  eq(verified.ok, true, "WebAuthn: \u0645\u0635\u0627\u062F\u0642\u0629 \u0635\u062D\u064A\u062D\u0629 \u062A\u062A\u062D\u0642\u0642");
  eq(globalThis.__DB.credentials[0].counter, 1, "WebAuthn: \u0627\u0644\u0639\u062F\u0651\u0627\u062F \u064A\u062A\u0642\u062F\u0651\u0645 \u0628\u0639\u062F \u0627\u0644\u0645\u0635\u0627\u062F\u0642\u0629");
  const other = makeAuthenticator();
  other.credId = authenticator.credId;
  const ao2 = await buildAssertionOptions(STAFF_A, "unlock");
  if (!ao2.ok) throw new Error("buildAssertionOptions failed (forged)");
  const forged = assertionResponse(other, ao2.options.challenge, rpId, expectedOrigin);
  const forgedResult = await verifyAssertion(STAFF_A, "unlock", forged);
  eq(forgedResult.ok, false, "WebAuthn: \u062A\u0648\u0642\u064A\u0639 \u0628\u0645\u0641\u062A\u0627\u062D \u0622\u062E\u0631 \u0645\u0631\u0641\u0648\u0636");
  await POST(req({ chat_jid: JID, instance: INST }));
  const snapRes = await GET(req(void 0, "http://test.local/api/conversations/locks"));
  const convId = (await data(snapRes)).data.locks[0].conversation_id;
  eq(await isWithheld(STAFF_A, convId), true, "\u0628\u0635\u0645\u0629: \u0645\u062D\u062C\u0648\u0628\u0629 \u0642\u0628\u0644 \u0627\u0644\u0641\u0643\u0651");
  const assertRoute = await Promise.resolve().then(() => (init_route(), route_exports));
  const verifyRoute = await Promise.resolve().then(() => (init_route2(), route_exports2));
  let res = await assertRoute.POST(req({ chat_jid: JID, instance: INST, purpose: "unlock" }));
  eq(res.status, 200, "\u0628\u0635\u0645\u0629: \u062E\u064A\u0627\u0631\u0627\u062A \u0645\u0635\u0627\u062F\u0642\u0629 \u0639\u0628\u0631 \u0627\u0644\u0645\u0633\u0627\u0631 200");
  const opts = await data(res);
  const resp = assertionResponse(authenticator, opts.challenge, rpId, expectedOrigin);
  res = await verifyRoute.POST(req({ chat_jid: JID, instance: INST, purpose: "unlock", response: resp }));
  eq(res.status, 200, "\u0628\u0635\u0645\u0629: \u0641\u0643\u0651 \u0627\u0644\u0642\u0641\u0644 \u0628\u0627\u0644\u0628\u0635\u0645\u0629 \u0639\u0628\u0631 \u0627\u0644\u0645\u0633\u0627\u0631 200");
  eq(await isWithheld(STAFF_A, convId), false, "\u0628\u0635\u0645\u0629: \u0627\u0644\u0641\u0643\u0651 \u0628\u0627\u0644\u0628\u0635\u0645\u0629 \u064A\u0645\u0646\u062D \u0627\u0644\u0646\u0627\u0641\u0630\u0629");
  const unlockAudit = audits().find((a) => a.action === "conversation.unlock" && a.detail?.method === "webauthn");
  ok(!!unlockAudit, "\u0628\u0635\u0645\u0629: \u062A\u062F\u0642\u064A\u0642 \u0627\u0644\u0641\u0643\u0651 \u064A\u0630\u0643\u0631 \u0627\u0644\u0637\u0631\u064A\u0642\u0629 webauthn");
  res = await POST5(req({}));
  eq(res.status, 403, "\u0625\u062B\u0628\u0627\u062A: \u062A\u0633\u062C\u064A\u0644 \u062C\u0647\u0627\u0632 \u062C\u062F\u064A\u062F \u0628\u0644\u0627 \u0625\u062B\u0628\u0627\u062A 403 (\u0647\u0648\u064A\u0629 \u0645\u0648\u062C\u0648\u062F\u0629)");
  await POST3(req({ pin: "7777" }));
  res = await POST4(req({ pin: "7777" }));
  eq(res.status, 200, "\u0625\u062B\u0628\u0627\u062A: \u0631\u0645\u0632 \u062E\u0637\u0648\u0629 \u0628\u0627\u0644\u0631\u0645\u0632 \u0627\u0644\u0635\u062D\u064A\u062D 200");
  const { stepup_token } = await data(res);
  res = await POST5(req({ stepup_token }));
  eq(res.status, 200, "\u0625\u062B\u0628\u0627\u062A: \u062E\u064A\u0627\u0631\u0627\u062A \u0627\u0644\u062A\u0633\u062C\u064A\u0644 \u0628\u0631\u0645\u0632 \u0627\u0644\u062E\u0637\u0648\u0629 200");
  res = await POST5(req({ stepup_token }));
  eq(res.status, 403, "\u0625\u062B\u0628\u0627\u062A: \u0631\u0645\u0632 \u0627\u0644\u062E\u0637\u0648\u0629 \u0644\u0627 \u064A\u064F\u0633\u062A\u062E\u062F\u0645 \u0645\u0631\u062A\u064A\u0646");
}
freshDb();
setStaff(STAFF_A);
{
  const { lockAction: lockAction2, runBulk: runBulk2 } = await Promise.resolve().then(() => (init_bulkActions(), bulkActions_exports));
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return { ok: true, status: 200, json: async () => ({ success: true }) };
  };
  const action = lockAction2(fetchFn);
  const outcome = await runBulk2(
    [
      { chat_jid: JID, instance_name: INST },
      { chat_jid: "963900000009@s.whatsapp.net", instance_name: INST }
    ],
    (t) => action(t)
  );
  eq(outcome.okCount, 2, "\u062C\u0645\u0627\u0639\u064A: \u0647\u062F\u0641\u0627\u0646 \u0646\u0627\u062C\u062D\u0627\u0646");
  eq(calls[0].url, "/api/conversations/locks", "\u062C\u0645\u0627\u0639\u064A: \u064A\u0636\u0631\u0628 \u0645\u0633\u0627\u0631 \u0627\u0644\u0623\u0642\u0641\u0627\u0644 \u0627\u0644\u062E\u0627\u062F\u0645\u064A \u0646\u0641\u0633\u0647");
  eq(calls[0].body.chat_jid, JID, "\u062C\u0645\u0627\u0639\u064A: \u0627\u0644\u062C\u0633\u0645 \u064A\u062D\u0645\u0644 jid \u0648\u0627\u0644\u062E\u0637");
}
{
  const { readFileSync } = await import("node:fs");
  const root = new URL("../../", import.meta.url).pathname;
  const migration = readFileSync(root + "db/migrations/0016_lockdb_conversation_locks_webauthn.sql", "utf8");
  for (const t of ["hub.conversation_locks", "hub.conversation_unlock_grants", "hub.staff_lock_pins", "hub.staff_webauthn_credentials"]) {
    ok(migration.includes(t), `\u0639\u0642\u062F: \u0627\u0644\u0647\u062C\u0631\u0629 \u062A\u0646\u0634\u0626 ${t}`);
  }
  ok(!migration.toLowerCase().includes("private_key"), "\u0639\u0642\u062F: \u0644\u0627 \u0645\u0641\u062A\u0627\u062D \u062E\u0627\u0635 \u0641\u064A \u0627\u0644\u0647\u062C\u0631\u0629");
  const inbox = readFileSync(root + "apps/hub-web/src/components/inbox/NativeChatInbox.tsx", "utf8");
  ok(!inbox.includes("hub_locked_chats_pins"), "\u0639\u0642\u062F: \u0645\u0633\u0627\u0631 localStorage \u0627\u0644\u0642\u062F\u064A\u0645 \u0645\u062D\u0630\u0648\u0641 \u0645\u0646 \u0627\u0644\u0635\u0646\u062F\u0648\u0642");
  ok(!inbox.includes("'1234'"), "\u0639\u0642\u062F: \u0628\u0627\u0628 1234 \u0627\u0644\u062E\u0644\u0641\u064A \u0645\u062D\u0630\u0648\u0641");
  const locksLibSrc = readFileSync(root + "apps/hub-web/src/lib/inbox/locks.ts", "utf8");
  ok(locksLibSrc.includes("createHash") || locksLibSrc.includes("scrypt"), "\u0639\u0642\u062F: \u062A\u062C\u0632\u0626\u0629 \u0627\u0644\u0631\u0645\u0632 scrypt");
}
console.log(`
LOCK-DB: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
