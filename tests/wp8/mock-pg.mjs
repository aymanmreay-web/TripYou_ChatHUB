// قاعدة وهمية لاختبارات WP8: تنفّذ أشكال استعلامات التثبيت/الأرشفة على
// حالة __DB في الذاكرة: { conversations: [], pins: [], archives: [] }.
// حدّ التثبيت (10 لكل موظف) يُنمذج هنا كما يفرضه مشغّل القاعدة حياً:
// إدراج الصف الحادي عشر يرمي خطأ ERRCODE P0010 برسالة PIN_LIMIT_EXCEEDED.
const D = () => globalThis.__DB;
let seq = 0;

async function dispatch(sql, p = []) {
  const db = D();
  const s = sql.replace(/\s+/g, ' ');

  // حلّ معرّف المحادثة مع الإنشاء عند اللزوم (CTE بنفس شكل ensureConversation)
  if (s.includes('with line as') && s.includes('insert into hub.conversations')) {
    let conv = db.conversations.find((c) => c.chat_jid === p[0]);
    if (!conv) {
      conv = {
        id: `conv-${++seq}`,
        chat_jid: p[0],
        title: p[2] || String(p[0]).split('@')[0],
        is_group: String(p[0]).endsWith('@g.us'),
      };
      db.conversations.push(conv);
    }
    return [{ id: conv.id }];
  }
  // حلّ معرّف محادثة قائمة فقط (للإزالات)
  if (s.includes('from hub.conversations') && s.includes('line_id = (select id from hub.lines')) {
    const conv = db.conversations.find((c) => c.chat_jid === p[0]);
    return conv ? [{ id: conv.id }] : [];
  }

  // ── التثبيت ──
  if (s.includes('select conversation_id from hub.conversation_pins')) {
    return db.pins
      .filter((x) => x.staff_id === p[0] && x.conversation_id === p[1])
      .map((x) => ({ conversation_id: x.conversation_id }));
  }
  if (s.includes('from hub.conversation_pins p')) {
    return db.pins
      .filter((x) => x.staff_id === p[0])
      .map((x) => {
        const c = db.conversations.find((k) => k.id === x.conversation_id);
        return {
          conversation_id: x.conversation_id,
          pinned_at: x.at,
          chat_jid: c?.chat_jid,
          title: c?.title,
          is_group: c?.is_group,
          instance: 'Master',
        };
      });
  }
  if (s.includes('insert into hub.conversation_pins')) {
    const [staffId, convId] = p;
    if (!db.pins.some((x) => x.staff_id === staffId && x.conversation_id === convId)) {
      if (db.pins.filter((x) => x.staff_id === staffId).length >= 10) {
        const err = new Error('PIN_LIMIT_EXCEEDED');
        err.code = 'P0010';
        throw err;
      }
      db.pins.push({ staff_id: staffId, conversation_id: convId, at: new Date().toISOString() });
    }
    return [];
  }
  if (s.includes('delete from hub.conversation_pins')) {
    // شكل الإلغاء الجديد (مجموعة العرض): الحذف بهوية chat_jid عبر كل
    // نسخ المحادثة — p[1] هو الـjid لا معرّف نسخة واحدة.
    if (s.includes('select id from hub.conversations where chat_jid')) {
      const jidConvIds = new Set(
        db.conversations.filter((c) => c.chat_jid === p[1]).map((c) => c.id)
      );
      db.pins = db.pins.filter((x) => !(x.staff_id === p[0] && jidConvIds.has(x.conversation_id)));
      return [];
    }
    db.pins = db.pins.filter((x) => !(x.staff_id === p[0] && x.conversation_id === p[1]));
    return [];
  }

  // ── الأرشفة ──
  if (s.includes('from hub.conversation_archives a')) {
    return db.archives
      .filter((x) => x.staff_id === p[0])
      .map((x) => {
        const c = db.conversations.find((k) => k.id === x.conversation_id);
        return {
          conversation_id: x.conversation_id,
          archived_at: x.at,
          chat_jid: c?.chat_jid,
          title: c?.title,
          is_group: c?.is_group,
          instance: 'Master',
        };
      });
  }
  if (s.includes('insert into hub.conversation_archives')) {
    const [staffId, convId] = p;
    if (!db.archives.some((x) => x.staff_id === staffId && x.conversation_id === convId)) {
      db.archives.push({ staff_id: staffId, conversation_id: convId, at: new Date().toISOString() });
    }
    return [];
  }
  if (s.includes('delete from hub.conversation_archives')) {
    db.archives = db.archives.filter((x) => !(x.staff_id === p[0] && x.conversation_id === p[1]));
    return [];
  }

  return [];
}

export async function q(sql, p = []) { return dispatch(sql, p); }
export async function getPool() { throw new Error('no pool in wp8 tests'); }
export async function withClient() { throw new Error('no client in wp8 tests'); }
export default { q, getPool, withClient };
