// قاعدة وهمية واعية بالجداول لاختبارات ASSIGN-FIX: تنفّذ استعلامات
// المحرك الموحد ونموذج الرؤية ومسارات القرار على حالة __DB في الذاكرة،
// مع معاملات begin/commit/rollback حقيقية الدلالة (لقطة واستعادة)
// وحقن أعطال عبر __DB.failOn (جزء من SQL يرمي خطأ).
const D = () => globalThis.__DB;

function lineById(id) { return D().lines.find((l) => l.id === id); }
function lineByInstance(name) { return D().lines.find((l) => l.instance_name === name); }
function staffById(id) { return D().staff.find((s) => s.id === id); }

function accessFacts(staffId, chatJid, instance) {
  const db = D();
  let convs = db.conversations.filter((c) => c.chat_jid === chatJid);
  if (instance) {
    const ln = lineByInstance(instance);
    convs = convs.filter((c) => ln && c.line_id === ln.id);
  }
  const lineIds = new Set(convs.map((c) => c.line_id));
  const assignees = convs.map((c) => c.assigned_staff_id).filter(Boolean);
  return {
    rows_n: convs.length,
    is_assignee: convs.some((c) => c.assigned_staff_id === staffId),
    assignee: assignees[0] ?? null,
    has_grant: db.requests.some(
      (r) => r.staff_id === staffId && r.chat_jid === chatJid && r.status === 'approved' &&
        ['read', 'read_write', 'line_reply', 'assignment'].includes(r.type)
    ),
    is_participant: db.requests.some(
      (r) => r.staff_id === staffId && r.chat_jid === chatJid && r.status === 'approved' && r.type === 'participate'
    ),
    is_supervisor: db.inboxes.some(
      (ib) => ib.supervisor_id === staffId && db.inbox_lines.some((il) => il.inbox_id === ib.id && lineIds.has(il.line_id))
    ),
    line_read: db.line_access.some((la) => la.staff_id === staffId && lineIds.has(la.line_id) && la.can_read),
    inbox_member: db.inbox_access.some(
      (ia) => ia.staff_id === staffId && db.inbox_lines.some((il) => il.inbox_id === ia.inbox_id && lineIds.has(il.line_id))
    ),
  };
}

async function dispatch(sql, p = []) {
  const db = D();
  if (db.failOn && sql.includes(db.failOn)) throw new Error('injected failure: ' + db.failOn);
  const s = sql.replace(/\s+/g, ' ');

  /* ─── الهوية والصلاحيات (serverAuth) ─── */
  if (s.includes('where s.auth_user_id = $1')) {
    return db.staff.filter((x) => x.status === 'active' && x.auth_user_id === p[0])
      .map((x) => ({ id: x.id, full_name: x.full_name, role_key: x.role }));
  }
  if (s.startsWith('select key from hub.permissions')) return db.allKeys.map((key) => ({ key }));
  if (s.includes('select rp.permission_key')) {
    const st = staffById(p[0]);
    return (db.rolePerms[st?.role] || []).map((permission_key) => ({ permission_key }));
  }
  if (s.includes('from hub.staff_permission_overrides')) return [];

  /* ─── نموذج الرؤية: حقائق محادثة واحدة / دفعة ─── */
  if (s.includes('count(*)::int as rows_n')) {
    const f = accessFacts(p[1], p[0], p[2]);
    return [{ rows_n: f.rows_n, is_assignee: f.is_assignee, assignee: f.assignee, has_grant: f.has_grant, is_participant: f.is_participant, is_supervisor: f.is_supervisor, line_read: f.line_read, inbox_member: f.inbox_member }];
  }
  if (s.includes('group by c.chat_jid') && s.includes('bool_or(c.assigned_staff_id = $3)')) {
    const out = [];
    for (const jid of p[0]) {
      const f = accessFacts(p[2], jid, undefined);
      const convs = db.conversations.filter((c) => c.chat_jid === jid && p[1].includes(lineById(c.line_id)?.instance_name));
      if (convs.length === 0) continue;
      out.push({ chat_jid: jid, is_assignee: f.is_assignee, assignee: f.assignee, has_grant: f.has_grant, is_participant: f.is_participant, is_supervisor: f.is_supervisor, line_read: f.line_read, inbox_member: f.inbox_member });
    }
    return out;
  }

  /* ─── نطاق الخطوط (access.ts) ─── */
  if (s.includes('from hub.line_access la') && s.includes('l.instance_name = $2')) {
    const ln = lineByInstance(p[1]);
    const row = db.line_access.find((r) => r.staff_id === p[0] && ln && r.line_id === ln.id);
    return row ? [{ can_read: row.can_read, can_send: row.can_send }] : [];
  }
  if (s.includes('select l.instance_name from hub.line_access la')) {
    return db.line_access.filter((r) => r.staff_id === p[0] && r.can_read)
      .map((r) => ({ instance_name: lineById(r.line_id)?.instance_name }));
  }

  /* ─── المحرك: جلب الطلب + حارس المنح الأجوف ─── */
  if (s.includes('from hub.line_send_requests r') && s.includes('staff_name') && s.includes('where r.id = $1')) {
    const r = db.requests.find((x) => x.id === p[0]);
    if (!r) return [];
    // created_at: للطلبات المجهزة بلا تاريخ نعيد «الآن» (طلب طازج) كما في الحي
    // حيث العمود NOT NULL — والطلبات القديمة تحمل تاريخها الصريح في التجهيزات.
    return [{ staff_id: r.staff_id, type: r.type, chat_jid: r.chat_jid, line_id: r.line_id, status: r.status, created_at: r.created_at ?? new Date().toISOString(), staff_name: staffById(r.staff_id)?.full_name ?? null, target_staff_id: r.target_staff_id ?? null, target_name: staffById(r.target_staff_id)?.full_name ?? null }];
  }
  if (s.startsWith('select can_read from hub.line_access')) {
    const row = db.line_access.find((r) => r.staff_id === p[0] && r.line_id === p[1]);
    return row ? [{ can_read: row.can_read }] : [];
  }

  /* ─── كتابات المعاملة (تُستدعى عبر العميل أيضاً) ─── */
  if (s.startsWith('update hub.line_send_requests')) {
    const r = db.requests.find((x) => x.id === p[0] && x.status === 'pending');
    if (!r) return [];
    r.status = p[1]; r.decided_by = p[2]; r.decided_at = 'now';
    return [{ staff_id: r.staff_id, type: r.type, chat_jid: r.chat_jid, line_id: r.line_id, target_staff_id: r.target_staff_id ?? null }];
  }
  if (s.includes('select distinct assigned_staff_id from hub.conversations')) {
    const set = [...new Set(db.conversations.filter((c) => c.chat_jid === p[0] && c.assigned_staff_id).map((c) => c.assigned_staff_id))];
    return set.map((assigned_staff_id) => ({ assigned_staff_id }));
  }
  if (s.includes("status in ('open', 'resolved')") && s.includes('where chat_jid = $1')) {
    for (const c of db.conversations.filter((c) => c.chat_jid === p[0])) {
      const wasResolved = c.status === 'resolved';
      c.assigned_staff_id = p[1];
      if (c.status === 'open' || wasResolved) c.status = 'in_progress';
      if (wasResolved) c.resolved_at = null;
    }
    return [];
  }
  if (s.includes('insert into hub.audit_log')) {
    if (s.includes("'conversation'")) {
      db.audit_log.push({ actor_id: p[0], action: p[1], target_type: 'conversation', target_id: p[2], detail: JSON.parse(p[3]) });
    } else {
      db.audit_log.push({ actor_id: p[0], action: p[1], target_type: p[2], target_id: p[3], detail: JSON.parse(p[4]) });
    }
    return [];
  }

  /* ─── الإشعارات ─── */
  if (s.includes('insert into public.notifications') && s.includes('values ($1, $2, $3, $4, $5, $6, $7)')) {
    db.notifications.push({ staff_id: p[0], kind: p[1], title: p[2], body: p[3], link: p[4], chat_jid: p[5], instance_name: p[6] });
    return [];
  }
  if (s.includes("select s.id, 'permission_request',")) {
    const title = p[0], body = p[1], link = p[2], chatJid = p[3];
    if (p.length >= 5) {
      const sup = staffById(p[4]);
      if (sup && sup.status === 'active') db.notifications.push({ staff_id: sup.id, kind: 'permission_request', title, body, link, chat_jid: chatJid });
    } else {
      for (const st of db.staff.filter((x) => x.status === 'active' && ['super_admin', 'admin', 'manager', 'sales_lead'].includes(x.role))) {
        db.notifications.push({ staff_id: st.id, kind: 'permission_request', title, body, link, chat_jid: chatJid });
      }
    }
    return [];
  }
  if (s.includes('link like $1')) {
    const needle = String(p[0]).replace(/%/g, '');
    return db.notifications.filter((n) => n.kind === 'permission_request' && (n.link || '').includes(needle)).map(() => ({ '?column?': 1 }));
  }

  /* ─── إشعار المعتمدين: بيانات وصفية + مشرف الصندوق ─── */
  if (s.includes('as chat_name') && s.includes('from hub.staff s')) {
    const st = staffById(p[0]);
    const ln = p[1] ? lineById(p[1]) : null;
    const conv = db.conversations.find((c) => c.chat_jid === p[2]);
    return [{ staff_name: st?.full_name || 'موظف', line_title: ln?.title_ar || ln?.instance_name || '', chat_name: conv?.title || p[2] || 'محادثة' }];
  }
  if (s.startsWith('select supervisor_id from hub.inboxes')) {
    const ib = db.inboxes.find((x) => x.id === p[0]);
    return ib ? [{ supervisor_id: ib.supervisor_id }] : [];
  }

  /* ─── مسار الطلبات: قوائم وقراءات ─── */
  if (s.includes('i.name_ar as inbox_name')) {
    return db.requests.filter((r) => r.status === 'pending').map((r) => {
      const convs = db.conversations.filter((c) => c.chat_jid === r.chat_jid && c.assigned_staff_id);
      return {
        ...r, staff_name: staffById(r.staff_id)?.full_name, line_title: lineById(r.line_id)?.title_ar,
        instance_name: lineById(r.line_id)?.instance_name, inbox_name: null, chat_name: r.chat_jid,
        target_name: staffById(r.target_staff_id)?.full_name ?? null,
        assignee_name: convs.length ? staffById(convs[0].assigned_staff_id)?.full_name ?? null : null,
      };
    });
  }
  if (s.includes('c.display_name as contact_name')) {
    return db.requests.filter((r) => r.status === 'pending').map((r) => ({
      ...r, staff_name: staffById(r.staff_id)?.full_name, line_title: lineById(r.line_id)?.title_ar,
      instance_name: lineById(r.line_id)?.instance_name, contact_name: null,
    }));
  }
  if (s.includes("r.status = 'approved' and r.type in")) {
    return db.requests.filter((r) => r.staff_id === p[0] && r.status === 'approved')
      .map((r) => ({ chat_jid: r.chat_jid, line_id: r.line_id, instance_name: lineById(r.line_id)?.instance_name, type: r.type }));
  }
  if (s.includes('from hub.line_send_grants g')) {
    return db.line_send_grants.filter((g) => g.staff_id === p[0])
      .map((g) => ({ line_id: g.line_id, instance_name: lineById(g.line_id)?.instance_name }));
  }

  /* ─── إنشاء الطلبات وحلّ الخط ─── */
  if (s.startsWith('select line_id from hub.conversations where chat_jid = $1')) {
    const c = db.conversations.find((x) => x.chat_jid === p[0]);
    return c ? [{ line_id: c.line_id }] : [];
  }
  if (s.startsWith('select id from hub.lines where instance_name = $1')) {
    const ln = db.lines.find((l) => l.instance_name === p[0] || l.title_ar === p[0]);
    return ln ? [{ id: ln.id }] : [];
  }
  if (s.startsWith('select id from hub.lines order by created_at')) {
    return db.lines.length ? [{ id: db.lines[0].id }] : [];
  }
  if (s.includes('coalesce(line_id::text')) {
    const dup = db.requests.find((r) => r.staff_id === p[0] && r.type === p[1] &&
      (r.line_id ?? null) === (p[2] ?? null) && (r.chat_jid ?? null) === (p[3] ?? null) && r.status === 'pending');
    return dup ? [{ id: dup.id }] : [];
  }
  if (s.includes("where staff_id = $1 and line_id = $2 and status = 'pending'")) {
    const dup = db.requests.find((r) => r.staff_id === p[0] && r.line_id === p[1] && r.status === 'pending');
    return dup ? [{ id: dup.id }] : [];
  }
  if (s.startsWith('insert into hub.line_send_requests')) {
    const id = 'req-' + ++db.seq;
    if (s.includes("'line_reply'")) {
      db.requests.push({ id, staff_id: p[0], type: 'line_reply', line_id: p[1], chat_jid: p[2], inbox_id: null, reason: p[3], status: 'pending', escalated: false, created_at: new Date().toISOString() });
    } else {
      db.requests.push({ id, staff_id: p[0], type: p[1], line_id: p[2], chat_jid: p[3], inbox_id: p[4], reason: p[5], status: 'pending', escalated: false, created_at: new Date().toISOString(), target_staff_id: s.includes('target_staff_id') ? (p[6] ?? null) : null });
    }
    return [{ id }];
  }
  if (s.startsWith('select inbox_id from hub.inbox_lines where line_id = $1')) {
    const il = db.inbox_lines.find((x) => x.line_id === p[0]);
    return il ? [{ inbox_id: il.inbox_id }] : [];
  }

  /* ─── المحادثات: قراءة وكتابة ─── */
  if (s.includes('json_agg')) {
    return db.conversations
      .filter((c) => p[0].includes(c.chat_jid) && p[1].includes(lineById(c.line_id)?.instance_name))
      .map((c) => ({
        chat_jid: c.chat_jid, status: c.status,
        assigned_staff_name: staffById(c.assigned_staff_id)?.full_name ?? null,
        assigned_staff_id: c.assigned_staff_id,
        resolved_title: c.title || null, avatar_url: null, tags: [],
      }));
  }
  if (s.includes('c.assigned_staff_id from hub.conversations')) {
    const ln = lineByInstance(p[1]);
    const c = db.conversations.find((x) => x.chat_jid === p[0] && ln && x.line_id === ln.id);
    return [{ assigned_staff_id: c?.assigned_staff_id ?? null }];
  }
  if (s.startsWith('with line as')) {
    const ln = lineByInstance(p[1]);
    if (!ln) return [];
    let c = db.conversations.find((x) => x.chat_jid === p[0] && x.line_id === ln.id);
    if (!c) {
      c = { id: 'conv-' + p[0], chat_jid: p[0], line_id: ln.id, assigned_staff_id: null, status: 'open', resolved_at: null, title: p[2] || p[0] };
      db.conversations.push(c);
    }
    return [{ id: c.id }];
  }
  if (s.startsWith('select assigned_staff_id from hub.conversations where id = $1')) {
    const c = db.conversations.find((x) => x.id === p[0]);
    return c ? [{ assigned_staff_id: c.assigned_staff_id }] : [];
  }
  if (s.includes("status in ('open', 'resolved')") && s.includes('where id = $1')) {
    const c = db.conversations.find((x) => x.id === p[0]);
    if (c) {
      const wasResolved = c.status === 'resolved';
      c.assigned_staff_id = p[1];
      if (p[1] && (c.status === 'open' || wasResolved)) c.status = 'in_progress';
      if (p[1] && wasResolved) c.resolved_at = null;
    }
    return [];
  }
  if (s.startsWith('select full_name from hub.staff where id = $1')) {
    const st = staffById(p[0]);
    return st ? [{ full_name: st.full_name }] : [];
  }
  if (s.startsWith('select title_ar from hub.lines where instance_name = $1')) {
    const ln = lineByInstance(p[0]);
    return ln ? [{ title_ar: ln.title_ar }] : [];
  }
  if (s.includes('nullif(c.display_name')) return [{ name: 'عميل اختبار' }];
  if (s.includes('select metadata as meta from hub.conversations')) return [{ meta: {} }];
  if (s.includes('from hub.conversation_tags ct')) return [];
  if (s.includes('c.unread_count')) {
    const ln = lineByInstance(p[1]);
    const c = db.conversations.find((x) => x.chat_jid === p[0] && ln && x.line_id === ln.id) ||
      db.conversations.find((x) => x.id === p[0]);
    if (!c) return [];
    return [{
      id: c.id, chat_jid: c.chat_jid, status: c.status, assigned_staff_id: c.assigned_staff_id,
      assigned_staff_name: staffById(c.assigned_staff_id)?.full_name ?? null,
      unread_count: 0, is_group: true, title: c.title || null, instance_name: lineById(c.line_id)?.instance_name,
    }];
  }

  /* ─── الصناديق ─── */
  if (s.includes('array_agg(distinct l.instance_name)')) {
    return db.inboxes.map((ib) => ({
      id: ib.id, name_ar: ib.name_ar || 'صندوق', color: '#8b5cf6', filter_type: 'all', sort_order: 1,
      supervisor_id: ib.supervisor_id,
      line_instances: db.inbox_lines.filter((il) => il.inbox_id === ib.id).map((il) => lineById(il.line_id)?.instance_name).filter(Boolean),
    }));
  }
  if (s.startsWith('select inbox_id from hub.inbox_access')) {
    return db.inbox_access.filter((a) => a.staff_id === p[0]).map((a) => ({ inbox_id: a.inbox_id }));
  }
  if (s.startsWith('select id, full_name from hub.staff where id = $1::uuid')) {
    const st = db.staff.find((x) => x.id === p[0] && x.status === 'active');
    return st ? [{ id: st.id, full_name: st.full_name }] : [];
  }
  if (s.startsWith('select id from hub.staff where id = $1::uuid')) {
    const st = db.staff.find((x) => x.id === p[0] && x.status === 'active');
    return st ? [{ id: st.id }] : [];
  }
  if (s.startsWith('update hub.inboxes set supervisor_id')) {
    const ib = db.inboxes.find((x) => x.id === p[0]);
    if (!ib) return [];
    ib.supervisor_id = p[1];
    return [{ id: ib.id, supervisor_id: ib.supervisor_id }];
  }

  return [];
}

export async function q(sql, p = []) { return dispatch(sql, p); }

export async function getPool() {
  return { query: async (sql, p) => ({ rows: await dispatch(sql, p) }), connect: async () => ({ query: async () => ({ rows: [] }), release() {} }) };
}

export async function withClient(fn) {
  const db = D();
  const snap = structuredClone({ requests: db.requests, conversations: db.conversations, audit_log: db.audit_log });
  const client = {
    query: async (sql, p = []) => {
      const t = sql.replace(/\s+/g, ' ').trim().toLowerCase();
      if (t === 'begin' || t === 'commit') return { rows: [] };
      if (t === 'rollback') {
        db.requests = snap.requests; db.conversations = snap.conversations; db.audit_log = snap.audit_log;
        return { rows: [] };
      }
      return { rows: await dispatch(sql, p) };
    },
    release() {},
  };
  return fn(client);
}

export default { q, getPool, withClient };
