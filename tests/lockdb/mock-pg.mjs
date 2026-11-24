// بديل pg لـ LOCK-DB: يطبّق SQL القفل/الرمز/البصمة على حالة ذاكرية.
// تُقرأ الحالة من globalThis.__DB عند كل استعلام حتى تعمل __reset().
function freshState() {
  return {
    lines: new Map(), conversations: new Map(), locks: new Map(), grants: new Map(),
    pins: new Map(), credentials: [], convSeq: 100, credSeq: 1,
  };
}
if (!globalThis.__DB) globalThis.__DB = freshState();

const key = (a, b) => `${a}|${b}`;
const now = () => new Date();

async function query(text, params = []) {
  const state = globalThis.__DB;
  const sql = String(text).replace(/\s+/g, ' ').trim().toLowerCase();
  const p = params;

  // ── حلّ المحادثة (pinsArchives: ‏$1=jid و$2=instance) ──
  if (sql.startsWith('with line as') && sql.includes('insert into hub.conversations')) {
    const line = state.lines.get(p[1]);
    if (!line) return { rows: [] };
    for (const c of state.conversations.values()) {
      if (c.chat_jid === p[0] && c.line_id === line.id) return { rows: [{ id: c.id }] };
    }
    const id = `conv-${++state.convSeq}`;
    state.conversations.set(id, { id, chat_jid: p[0], line_id: line.id, status: 'open', metadata: {} });
    return { rows: [{ id }] };
  }
  if (sql.startsWith('select id from hub.conversations')) {
    const line = state.lines.get(p[1]);
    if (!line) return { rows: [] };
    for (const c of state.conversations.values()) {
      if (c.chat_jid === p[0] && c.line_id === line.id) return { rows: [{ id: c.id }] };
    }
    return { rows: [] };
  }

  // ── الأقفال ──
  if (sql.startsWith('insert into hub.conversation_locks')) {
    state.locks.set(key(p[0], p[1]), { staff_id: p[0], conversation_id: p[1], locked_at: now() });
    return { rows: [{ locked_at: now() }] };
  }
  if (sql.startsWith('delete from hub.conversation_locks')) {
    const existed = state.locks.delete(key(p[0], p[1]));
    return { rows: existed ? [{ conversation_id: p[1] }] : [] };
  }
  if (sql.startsWith('insert into hub.conversation_unlock_grants')) {
    // المعاملات: ‏$3=الطريقة، ‏$4=دقائق النافذة كنص
    const expires = new Date(Date.now() + Number(p[3]) * 60_000);
    state.grants.set(key(p[0], p[1]), { method: p[2] || 'pin', expires_at: expires });
    return { rows: [{ expires_at: expires }] };
  }
  if (sql.startsWith('delete from hub.conversation_unlock_grants')) {
    state.grants.delete(key(p[0], p[1]));
    return { rows: [] };
  }
  if (sql.includes('select l.locked_at, g.expires_at, g.method')) {
    const lock = state.locks.get(key(p[0], p[1]));
    if (!lock) return { rows: [] };
    const grant = state.grants.get(key(p[0], p[1]));
    return {
      rows: [{
        locked_at: lock.locked_at,
        expires_at: grant ? grant.expires_at : null,
        method: grant ? grant.method : null,
      }],
    };
  }
  if (sql.startsWith('select c.chat_jid from hub.conversation_locks')) {
    // المحجوبة لخطّ (withheldJidsForInstance)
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
  if (sql.includes('select l.conversation_id, c.chat_jid')) {
    // لقطة أقفالي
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
        grant_method: unlocked ? grant.method : null,
      });
    }
    return { rows };
  }

  // ── رموز القفل ──
  if (sql.startsWith('select pin_hash, failed_attempts, locked_until from hub.staff_lock_pins')) {
    const row = state.pins.get(p[0]);
    return { rows: row ? [{ ...row }] : [] };
  }
  if (sql.startsWith('insert into hub.staff_lock_pins')) {
    state.pins.set(p[0], { pin_hash: p[1], failed_attempts: 0, locked_until: null });
    return { rows: [] };
  }
  if (sql.startsWith('update hub.staff_lock_pins set failed_attempts = 0, locked_until = now()')) {
    const row = state.pins.get(p[0]);
    if (row) { row.failed_attempts = 0; row.locked_until = new Date(Date.now() + Number(p[1]) * 60_000); }
    return { rows: [] };
  }
  if (sql.startsWith('update hub.staff_lock_pins set failed_attempts = $2')) {
    const row = state.pins.get(p[0]);
    if (row) row.failed_attempts = p[1];
    return { rows: [] };
  }
  if (sql.startsWith('update hub.staff_lock_pins set failed_attempts = 0, locked_until = null')) {
    const row = state.pins.get(p[0]);
    if (row) { row.failed_attempts = 0; row.locked_until = null; }
    return { rows: [] };
  }

  // ── هوية القفل (عدّاد موحّد n) ──
  if (sql.includes('select count(*) from hub.staff_lock_pins')) {
    const creds = state.credentials.filter((c) => c.staff_id === p[0]).length;
    return { rows: [{ n: (state.pins.has(p[0]) ? 1 : 0) + creds }] };
  }

  // ── بيانات اعتماد WebAuthn ──
  if (sql.startsWith('select id, credential_id, public_key, counter')) {
    let rows = state.credentials.filter((c) => c.staff_id === p[0]);
    if (sql.includes('credential_id = $2')) rows = rows.filter((c) => c.credential_id === p[1]);
    return { rows: rows.map((c) => ({ ...c })) };
  }
  if (sql.startsWith('select id, device_label, created_at, last_used_at')) {
    const rows = state.credentials
      .filter((c) => c.staff_id === p[0])
      .map((c) => ({ id: c.id, device_label: c.device_label, created_at: c.created_at, last_used_at: c.last_used_at }));
    return { rows };
  }
  if (sql.startsWith('insert into hub.staff_webauthn_credentials')) {
    if (state.credentials.some((c) => c.credential_id === p[1])) return { rows: [] };
    const row = {
      id: `cred-${state.credSeq++}`, staff_id: p[0], credential_id: p[1], public_key: p[2],
      counter: Number(p[3]), device_label: p[4], transports: p[5], device_type: p[6],
      backed_up: p[7], created_at: now(), last_used_at: null,
    };
    state.credentials.push(row);
    return { rows: [{ id: row.id }] };
  }
  if (sql.startsWith('update hub.staff_webauthn_credentials')) {
    // المعاملات: ‏$1=معرّف الصف، ‏$2=العدّاد الجديد
    const cred = state.credentials.find((c) => c.id === p[0]);
    if (cred) { cred.counter = Number(p[1]); cred.last_used_at = now(); }
    return { rows: [] };
  }
  if (sql.startsWith('delete from hub.staff_webauthn_credentials')) {
    const idx = state.credentials.findIndex((c) => c.id === p[1] && c.staff_id === p[0]);
    if (idx < 0) return { rows: [] };
    state.credentials.splice(idx, 1);
    return { rows: [{ id: p[1] }] };
  }

  throw new Error('mock-pg: unhandled query: ' + sql.slice(0, 160));
}

export async function q(text, params) { return (await query(text, params)).rows; }
export async function q1(text, params) { return (await query(text, params)).rows[0] ?? null; }
export async function tx(fn) {
  const client = { query: async (t, p) => query(t, p) };
  return fn(client);
}
export async function withClient(fn) {
  const client = { query: async (t, p) => query(t, p) };
  return fn(client);
}
export async function getPool() {
  return { query: async (t, p) => query(t, p), connect: async () => ({ query: async (t, p) => query(t, p), release: () => {} }) };
}
export function __reset() {
  globalThis.__DB = freshState();
}
export default { query };
