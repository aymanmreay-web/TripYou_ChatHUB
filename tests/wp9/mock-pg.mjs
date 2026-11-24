// قاعدة وهمية لاختبارات WP9: حالة __DB في الذاكرة —
// { lines: ['Master', ...], conversations: [{id, chat_jid, instance, title}],
//   settings: Map(key -> value), trash: [{id, entity_id, chat_jid, ...}] }.
// تُنمذج أشكال استعلامات: app_settings (قراءة/إدراج بمفتاح)، حلّ/إيجاد
// معرّف المحادثة (CTE خط WP8 + بحث بالخط)، وسجل السلة (بحث/إدراج).
const D = () => globalThis.__DB;
let seq = 0;

async function dispatch(sql, p = []) {
  const db = D();
  const s = sql.replace(/\s+/g, ' ');

  // ── app_settings ──
  if (s.includes('select value from hub.app_settings')) {
    const v = db.settings.get(p[0]);
    return v === undefined ? [] : [{ value: v }];
  }
  if (s.includes('insert into hub.app_settings')) {
    let v = p[1];
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* قيمة نصية */ } }
    db.settings.set(p[0], v);
    return [];
  }

  // ── حلّ معرّف المحادثة مع الإنشاء عند اللزوم (CTE خط WP8) ──
  if (s.includes('with line as') && s.includes('insert into hub.conversations')) {
    const [chatJid, instance, title] = p;
    if (!db.lines.includes(instance)) return [];
    let conv = db.conversations.find((c) => c.chat_jid === chatJid && c.instance === instance);
    if (!conv) {
      conv = {
        id: `conv-${++seq}`,
        chat_jid: chatJid,
        instance,
        title: title || String(chatJid).split('@')[0],
        is_group: String(chatJid).endsWith('@g.us'),
      };
      db.conversations.push(conv);
    }
    return [{ id: conv.id }];
  }
  // ── إيجاد معرّف محادثة قائمة فقط (بلا إنشاء) ──
  if (s.includes('from hub.conversations') && s.includes('line_id = (select id from hub.lines')) {
    const conv = db.conversations.find((c) => c.chat_jid === p[0] && c.instance === p[1]);
    return conv ? [{ id: conv.id }] : [];
  }

  // ── سجل السلة ──
  if (s.includes('select id from hub.trash_registry')) {
    return db.trash
      .filter((t) => t.entity_id === p[0] && t.state === 'trashed')
      .map((t) => ({ id: t.id }));
  }
  if (s.includes('insert into hub.trash_registry')) {
    db.trash.push({
      id: `trash-${++seq}`,
      entity_type: 'conversation',
      entity_id: p[0],
      chat_jid: p[1],
      title_snapshot: p[2],
      summary: p[3],
      deleted_by: p[4],
      delete_reason: 'inbox_bulk_trash',
      state: 'trashed',
    });
    return [];
  }

  return [];
}

export async function q(sql, p = []) { return dispatch(sql, p); }
export async function getPool() { throw new Error('no pool in wp9 tests'); }
export async function withClient() { throw new Error('no client in wp9 tests'); }
export default { q, getPool, withClient };
