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
    // ASSIGN-C1: حقائق المشاركين والسياسات (مرآة استعلامات SQL الجديدة)
    ...participantFacts(db, convs, staffId),
  };
}

/** حقائق §12: صفوف المشاركين النشطة + سياسة صندوق خط المحادثة (الأحدث). */
function participantFacts(db, convs, staffId) {
  const now = Date.now();
  const convIds = new Set(convs.map((c) => c.id));
  const lineIds = new Set(convs.map((c) => c.line_id));
  const active = (db.participants || []).filter(
    (p) => convIds.has(p.conversation_id) && p.staff_id === staffId && !p.removed_at &&
      (!p.expires_at || new Date(p.expires_at).getTime() > now)
  );
  const reqRows = active.filter((p) => p.source === 'request' || p.source === 'manual');
  const autoRows = active.filter((p) => p.source === 'auto_rule');
  const inboxIds = new Set(db.inbox_lines.filter((il) => lineIds.has(il.line_id)).map((il) => il.inbox_id));
  const pols = (db.inbox_policies || []).filter((x) => inboxIds.has(x.inbox_id))
    .sort((a, b) => new Date(b.updated_at || 0) - new Date(a.updated_at || 0));
  const vis = pols[0]?.visibility || {};
  return {
    part_row: reqRows.length > 0,
    part_can_send: reqRows.some((p) => p.can_send),
    part_auto_row: autoRows.length > 0,
    part_auto_can_send: autoRows.some((p) => p.can_send),
    learning_row: active.some((p) => p.source === 'learning'),
    pol_mode: vis.mode ?? null,
    pol_keep_options: vis.keep_request_options ?? true,
    pol_learning_explicit: vis.learning && vis.learning.enabled !== undefined ? String(vis.learning.enabled) : null,
    learning_listed: Array.isArray(vis.learning?.staff_ids) && vis.learning.staff_ids.includes(staffId),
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
    return [{ rows_n: f.rows_n, is_assignee: f.is_assignee, assignee: f.assignee, has_grant: f.has_grant, is_participant: f.is_participant, is_supervisor: f.is_supervisor, line_read: f.line_read, inbox_member: f.inbox_member, part_row: f.part_row, part_can_send: f.part_can_send, part_auto_row: f.part_auto_row, part_auto_can_send: f.part_auto_can_send, learning_row: f.learning_row, pol_mode: f.pol_mode, pol_keep_options: f.pol_keep_options, pol_learning_explicit: f.pol_learning_explicit, learning_listed: f.learning_listed }];
  }
  if (s.includes('group by c.chat_jid') && s.includes('bool_or(c.assigned_staff_id = $3)')) {
    const out = [];
    for (const jid of p[0]) {
      const f = accessFacts(p[2], jid, undefined);
      const convs = db.conversations.filter((c) => c.chat_jid === jid && p[1].includes(lineById(c.line_id)?.instance_name));
      if (convs.length === 0) continue;
      out.push({ chat_jid: jid, is_assignee: f.is_assignee, assignee: f.assignee, has_grant: f.has_grant, is_participant: f.is_participant, is_supervisor: f.is_supervisor, line_read: f.line_read, inbox_member: f.inbox_member, part_row: f.part_row, part_can_send: f.part_can_send, part_auto_row: f.part_auto_row, part_auto_can_send: f.part_auto_can_send, learning_row: f.learning_row, pol_mode: f.pol_mode, pol_keep_options: f.pol_keep_options, pol_learning_explicit: f.pol_learning_explicit, learning_listed: f.learning_listed });
    }
    return out;
  }

  /* ─── ASSIGN-C1: السياسات والمشاركون والأحداث والإعدادات ─── */
  if (s.startsWith('select 1 from hub.inbox_access')) {
    return db.inbox_access.some((a) => a.inbox_id === p[0] && a.staff_id === p[1]) ? [{ '?column?': 1 }] : [];
  }
  if (s.startsWith('select supervisor_id from hub.inboxes')) {
    const ib = db.inboxes.find((x) => x.id === p[0]);
    return ib ? [{ supervisor_id: ib.supervisor_id }] : [];
  }
  /* ─── ASSIGN-C3: الإسناد التلقائي + الحضور/الورديات + الإعدادات العامة ─── */
  if (s.includes('from public.app_settings')) {
    // المفتاح حرفي في SQL المحرك ('auto_assignment' / 'auto_assignment_state')
    const key = /key = '(\w+)'/.exec(s)?.[1] ?? p[0];
    const row = (db.public_settings || []).find((x) => x.key === key);
    return row ? [{ value: row.value }] : [];
  }
  if (s.startsWith('insert into public.app_settings')) {
    const key = /values \('(\w+)'/.exec(s)?.[1];
    const val = typeof p[0] === 'string' ? JSON.parse(p[0]) : p[0];
    const row = (db.public_settings || []).find((x) => x.key === key);
    if (row) row.value = val; else (db.public_settings = db.public_settings || []).push({ key, value: val });
    return [];
  }
  if (s.includes('from hub.inbox_policies where auto_assign is not null')) {
    return (db.inbox_policies || []).filter((x) => x.auto_assign && Object.keys(x.auto_assign).length > 0).map((x) => ({ inbox_id: x.inbox_id }));
  }
  if (s.includes('from hub.inbox_lines il join hub.inboxes i')) {
    return db.inbox_lines.filter((il) => il.line_id === p[0])
      .map((il) => ({ inbox_id: il.inbox_id, supervisor_id: db.inboxes.find((x) => x.id === il.inbox_id)?.supervisor_id ?? null }));
  }
  if (s.includes("coalesce(r.key, '') in ('support_agent', 'sales_lead')") || (s.includes('from hub.staff s') && s.includes('join hub.line_access la'))) {
    const agentsOnly = s.includes("coalesce(r.key, '') in");
    return db.line_access.filter((la) => la.line_id === p[0] && la.can_read)
      .map((la) => staffById(la.staff_id)).filter((st) => st && st.status === 'active' && (!agentsOnly || ['support_agent', 'sales_lead'].includes(st.role)))
      .map((st) => ({ id: st.id, full_name: st.full_name }));
  }
  if (s.startsWith('update hub.inbox_policies')) {
    const row = (db.inbox_policies || []).find((x) => x.inbox_id === p[0]);
    if (row) row.auto_assign_state = typeof p[1] === 'string' ? JSON.parse(p[1]) : p[1];
    return [];
  }
  if (s.includes('from hub.inbox_access ia') && s.includes('join hub.line_access la')) {
    // حوض السياسة: أعضاء الصندوق ∩ وصول الخط (قراءة+إرسال)
    return db.inbox_access.filter((a) => a.inbox_id === p[0])
      .filter((a) => db.line_access.some((la) => la.staff_id === a.staff_id && la.line_id === p[1] && la.can_read && la.can_send))
      .map((a) => staffById(a.staff_id)).filter((st) => st && st.status === 'active')
      .map((st) => ({ id: st.id, full_name: st.full_name, role_key: st.role }));
  }
  if (s.includes('from hub.inbox_access ia') && s.includes('left join hub.roles r')) {
    return db.inbox_access.filter((a) => a.inbox_id === p[0])
      .map((a) => staffById(a.staff_id)).filter((st) => st && st.status === 'active')
      .map((st) => ({ id: st.id, full_name: st.full_name, role_key: st.role }));
  }
  if (s.includes("set assigned_staff_id = $2, status = 'in_progress'")) {
    const c = db.conversations.find((x) => x.id === p[0]);
    if (!c || c.assigned_staff_id) return [];
    c.assigned_staff_id = p[1];
    c.status = 'in_progress';
    return [{ id: c.id }];
  }
  if (s.startsWith('insert into hub.conversation_assignment_history') && s.includes('values ($1, $2, $3, $4, null, $5, null)')) {
    db.assignment_history.push({ id: 'hist-' + (++db.seq), conversation_id: p[0], chat_jid: p[1], from_staff_id: p[2], to_staff_id: p[3], actor_id: null, reason: p[4], request_id: null, created_at: new Date().toISOString() });
    return [];
  }
  if (s.startsWith('insert into hub.conversation_assignment_history') && s.includes("'auto_reassign'")) {
    db.assignment_history.push({ id: 'hist-' + (++db.seq), conversation_id: p[0], chat_jid: p[1], from_staff_id: p[2], to_staff_id: null, actor_id: null, reason: 'auto_reassign', request_id: null, created_at: new Date().toISOString() });
    return [];
  }
  if (s.includes('from hub.conversation_assignment_history h')) {
    // مسح إعادة الإسناد: آخر إسناد آلي لكل محادثة ما زالت عند متلقيه ومفتوحة
    return (db.assignment_history || []).filter((h) => h.reason === 'auto' && h.to_staff_id)
      .map((h) => { const c = db.conversations.find((x) => x.id === h.conversation_id); return c && c.assigned_staff_id === h.to_staff_id && ['open', 'in_progress'].includes(c.status) ? { conversation_id: h.conversation_id, chat_jid: h.chat_jid, to_staff_id: h.to_staff_id, created_at: h.created_at, line_id: c.line_id, assigned_staff_id: c.assigned_staff_id, instance_name: lineById(c.line_id)?.instance_name } : null; })
      .filter(Boolean)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  if (s.includes('from hub.conversation_assignment_history') && s.includes("reason = 'auto'") && s.includes('count(*)')) {
    const out = new Map();
    for (const h of (db.assignment_history || [])) {
      if (h.reason === 'auto' && h.to_staff_id && p[0].includes(h.to_staff_id)) out.set(h.to_staff_id, (out.get(h.to_staff_id) || 0) + 1);
    }
    return [...out.entries()].map(([staff_id, n]) => ({ staff_id, n }));
  }
  if (s.includes('from hub.inbox_policy_events') && s.includes("action = 'auto_assign'") && s.includes('count(*)')) {
    const hourAgo = Date.now() - 3600_000;
    return [{ n: (db.policy_events || []).filter((e) => e.inbox_id === p[0] && e.action === 'auto_assign' && new Date(e.created_at).getTime() >= hourAgo).length }];
  }
  if (s.includes('select 1 from hub.messages')) {
    return (db.messages || []).filter((m) => m.conversation_id === p[0] && m.sent_by === p[1] && new Date(m.created_at).getTime() > new Date(p[2]).getTime()).length ? [{ '?column?': 1 }] : [];
  }
  if (s.startsWith('select * from hub.shift_templates')) return (db.shift_templates || []).map((t) => ({ ...t }));
  if (s.includes('from hub.staff_shift_assignments')) {
    return (db.staff_shift_assignments || []).filter((a) => p[0].includes(a.staff_id));
  }
  if (s.includes('from hub.staff_presence')) {
    return (db.staff_presence || []).filter((x) => p[0].includes(x.staff_id));
  }
  if (s.includes('from hub.staff_activity_log')) {
    const latest = new Map();
    for (const row of (db.staff_activity_log || []).filter((x) => p[0].includes(x.staff_id) && x.type === 'heartbeat')) {
      const cur = latest.get(row.staff_id);
      if (!cur || new Date(row.created_at) > new Date(cur.created_at)) latest.set(row.staff_id, row);
    }
    return [...latest.values()].map((x) => ({ staff_id: x.staff_id, detail: x.detail, created_at: x.created_at }));
  }
  if (s.includes("r.key = 'super_admin'")) {
    return db.staff.filter((st) => st.role === 'super_admin' && st.status === 'active').map((st) => ({ id: st.id }));
  }
  if (s.includes('count(*)::int as n from hub.conversations')) {
    const out = new Map();
    for (const c of db.conversations) {
      if (c.assigned_staff_id && p[0].includes(c.assigned_staff_id) && ['open', 'in_progress'].includes(c.status)) {
        out.set(c.assigned_staff_id, (out.get(c.assigned_staff_id) || 0) + 1);
      }
    }
    return [...out.entries()].map(([staff_id, n]) => ({ staff_id, n }));
  }
  if (s.includes("reason in ('auto','auto_reassign')")) {
    const since = new Date(p[1]).getTime();
    const out = new Map();
    for (const h of (db.assignment_history || [])) {
      if (['auto', 'auto_reassign'].includes(h.reason) && h.to_staff_id && new Date(h.created_at).getTime() >= since) {
        out.set(h.to_staff_id, (out.get(h.to_staff_id) || 0) + 1);
      }
    }
    return [...out.entries()].map(([to_staff_id, n]) => ({ to_staff_id, n }));
  }
  if (s.includes('max(created_at) as last_at')) {
    const out = new Map();
    for (const h of (db.assignment_history || [])) {
      if (h.to_staff_id && p[0].includes(h.to_staff_id)) {
        const cur = out.get(h.to_staff_id);
        if (!cur || new Date(h.created_at) > new Date(cur)) out.set(h.to_staff_id, h.created_at);
      }
    }
    return [...out.entries()].map(([staff_id, last_at]) => ({ staff_id, last_at }));
  }
  if (s.includes("action in ('auto_assign','auto_reassign')")) {
    const since = new Date(p[1]).getTime();
    return [{ n: (db.policy_events || []).filter((e) => e.inbox_id === p[0] && ['auto_assign', 'auto_reassign'].includes(e.action) && new Date(e.created_at).getTime() >= since).length }];
  }
  if (s.includes('from hub.inbox_policy_events where inbox_id = $1')) {
    return (db.policy_events || []).filter((e) => e.inbox_id === p[0])
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, p[1] || 100)
      .map((e) => ({ id: e.id, inbox_id: e.inbox_id, rule_id: e.rule_id, chat_jid: e.chat_jid, actor: e.actor, action: e.action, details: e.details, created_at: e.created_at }));
  }
  if (s.includes('line_id, contact_id from hub.conversations')) {
    const c = db.conversations.find((x) => x.id === p[0]);
    return c ? [{ id: c.id, chat_jid: c.chat_jid, line_id: c.line_id, contact_id: c.contact_id ?? null }] : [];
  }
  if (s.includes('and line_id = any($1::text[])')) {
    return db.conversations.filter((c) => p[0].includes(c.line_id) && !c.assigned_staff_id && ['open', 'in_progress'].includes(c.status))
      .slice(0, 50).map((c) => ({ id: c.id, chat_jid: c.chat_jid, line_id: c.line_id, is_group: !!c.is_group }));
  }

  if (s.includes('from hub.inbox_policies')) {
    const row = (db.inbox_policies || []).find((x) => x.inbox_id === p[0]);
    return row ? [{ inbox_id: row.inbox_id, auto_assign: row.auto_assign ?? null, auto_assign_state: row.auto_assign_state ?? null, visibility: row.visibility ?? null, first_responder: row.first_responder ?? null, updated_by: row.updated_by ?? null, updated_at: row.updated_at ?? null }] : [];
  }
  if (s.startsWith('insert into hub.inbox_policies')) {
    const col = /\(inbox_id, (\w+),/.exec(s)?.[1];
    let row = (db.inbox_policies || []).find((x) => x.inbox_id === p[0]);
    if (!row) {
      row = { inbox_id: p[0], auto_assign: null, auto_assign_state: null, visibility: null, first_responder: null };
      db.inbox_policies.push(row);
    }
    if (col) row[col] = typeof p[1] === 'string' ? JSON.parse(p[1]) : p[1];
    row.updated_by = p[2];
    row.updated_at = new Date().toISOString();
    return [{ inbox_id: row.inbox_id, auto_assign: row.auto_assign, auto_assign_state: row.auto_assign_state, visibility: row.visibility, first_responder: row.first_responder, updated_by: row.updated_by, updated_at: row.updated_at }];
  }
  if (s.startsWith('insert into hub.inbox_policy_events')) {
    db.policy_events.push({ id: 'ev-' + (++db.seq), inbox_id: p[0], rule_id: p[1], chat_jid: p[2], actor: p[3], action: p[4], details: typeof p[5] === 'string' ? JSON.parse(p[5]) : p[5], created_at: new Date().toISOString() });
    return [];
  }
  if (s.startsWith('insert into hub.conversation_participants') && s.includes('select c.id')) {
    // محرك القرار: اعتماد participate — مرآة دلالة SQL (منع صف نشط مكرر بالمصدر)
    const convs = db.conversations.filter((c) => c.chat_jid === p[3] && (p[4] == null || c.line_id === p[4]));
    for (const c of convs) {
      const dup = db.participants.some((x) => x.conversation_id === c.id && x.staff_id === p[1] && x.source === 'request' && !x.removed_at);
      if (dup) continue;
      db.participants.push({ id: 'part-' + (++db.seq), conversation_id: c.id, staff_id: p[1], source: 'request', rule_id: null, can_send: true, expires_at: null, removed_at: null, removed_by: null, granted_via_request_id: p[0], added_by: p[2], created_at: new Date().toISOString() });
    }
    return [];
  }
  if (s.includes('from hub.app_settings')) {
    const row = (db.app_settings || []).find((x) => x.key === p[0]);
    return row ? [{ value: row.value }] : [];
  }
  if (s.startsWith('insert into hub.app_settings')) {
    const val = typeof p[1] === 'string' ? JSON.parse(p[1]) : p[1];
    const row = (db.app_settings || []).find((x) => x.key === p[0]);
    if (row) row.value = val; else db.app_settings.push({ key: p[0], value: val });
    return [];
  }

  /* ─── ASSIGN-C2: قواعد الفتح + المستجيب الأول + الكنّاس ─── */
  const convRow = (c) => ({ id: c.id, chat_jid: c.chat_jid, line_id: c.line_id, is_group: !!c.is_group, assigned_staff_id: c.assigned_staff_id, status: c.status, contact_id: c.contact_id ?? null });
  if (s.includes('select distinct inbox_id from hub.inbox_auto_open_rules')) {
    return [...new Set((db.auto_open_rules || []).filter((r) => r.enabled).map((r) => r.inbox_id))].map((inbox_id) => ({ inbox_id }));
  }
  if (s.includes('from hub.inbox_auto_open_rules where id = $1')) {
    return (db.auto_open_rules || []).filter((r) => r.id === p[0] && r.inbox_id === p[1]);
  }
  if (s.includes('from hub.inbox_auto_open_rules')) {
    let rows = (db.auto_open_rules || []).filter((r) => r.inbox_id === p[0]);
    if (s.includes('and enabled = true')) rows = rows.filter((r) => r.enabled);
    return rows;
  }
  if (s.startsWith('insert into public.notifications') && s.includes('unnest')) {
    for (const sid of p[0]) db.notifications.push({ id: 'n' + (++db.seq), staff_id: sid, kind: p[1], title: p[2], body: p[3], chat_jid: p[5] });
    return [{ n: p[0].length }];
  }
  if (s.startsWith('insert into hub.inbox_auto_open_rules')) {
    const row = { id: 'rule-' + (++db.seq), inbox_id: p[0], name: p[1], enabled: p[2], mode: p[3], audience: JSON.parse(p[4]), filters: JSON.parse(p[5]), schedule: JSON.parse(p[6]), grant_ttl_hours: p[7], first_responder: p[8], first_responder_opts: JSON.parse(p[9]), priority: p[10], created_by: p[11], created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    db.auto_open_rules.push(row);
    return [row];
  }
  if (s.startsWith('update hub.inbox_auto_open_rules')) {
    const row = (db.auto_open_rules || []).find((r) => r.id === p[0] && r.inbox_id === p[1]);
    if (!row) return [];
    Object.assign(row, { name: p[2], enabled: p[3], mode: p[4], audience: JSON.parse(p[5]), filters: JSON.parse(p[6]), schedule: JSON.parse(p[7]), grant_ttl_hours: p[8], first_responder: p[9], first_responder_opts: JSON.parse(p[10]), priority: p[11], updated_at: new Date().toISOString() });
    return [row];
  }
  if (s.startsWith('delete from hub.inbox_auto_open_rules')) {
    db.auto_open_rules = (db.auto_open_rules || []).filter((r) => !(r.id === p[0] && r.inbox_id === p[1]));
    return [];
  }
  if (s.includes('count(*)::int as n from hub.conversation_participants')) {
    return [{ n: (db.participants || []).filter((x) => x.rule_id === p[0]).length }];
  }
  if (s.includes('from hub.conversation_tags')) {
    return (db.conversation_tags || []).filter((t) => t.conversation_id === p[0]).map((t) => ({ tag_id: t.tag_id }));
  }
  if (s.includes('from hub.contact_tags')) {
    return (db.contact_tags || []).filter((t) => t.contact_id === p[0]).map((t) => ({ tag_id: t.tag_id }));
  }
  if (s.includes('from hub.inbox_access ia join hub.staff s')) {
    return db.inbox_access.filter((a) => a.inbox_id === p[0])
      .map((a) => { const st = staffById(a.staff_id); return st && st.status === 'active' ? { staff_id: a.staff_id, role_key: st.role } : null; })
      .filter(Boolean);
  }
  if (s.startsWith('select staff_id from hub.line_access')) {
    const needSend = s.includes('can_send = true');
    return db.line_access.filter((la) => la.line_id === p[0] && (needSend ? la.can_send : la.can_read)).map((la) => ({ staff_id: la.staff_id }));
  }
  if (s.includes('from hub.conversation_participants') && s.includes('removed_at is null') && s.startsWith('select id, source, rule_id, can_send')) {
    const now = Date.now();
    return (db.participants || []).filter((x) => x.conversation_id === p[0] && x.staff_id === p[1] && !x.removed_at && (!x.expires_at || new Date(x.expires_at).getTime() > now))
      .map((x) => ({ id: x.id, source: x.source, rule_id: x.rule_id, can_send: x.can_send }));
  }
  if (s.startsWith('insert into hub.conversation_participants') && s.includes('values')) {
    const row = { id: 'part-' + (++db.seq), conversation_id: p[0], staff_id: p[1], source: 'auto_rule', rule_id: p[2], can_send: p[3], expires_at: p[4], removed_at: null, removed_by: null, granted_via_request_id: null, added_by: null, created_at: new Date().toISOString() };
    db.participants.push(row);
    return [row];
  }
  if (s.startsWith('update hub.conversation_participants set rule_id')) {
    const row = (db.participants || []).find((x) => x.id === p[0]);
    if (row) { row.rule_id = p[2]; row.can_send = p[3]; row.expires_at = p[4]; }
    return [];
  }
  if (s.startsWith('update hub.conversation_participants set removed_at = now()')) {
    const row = (db.participants || []).find((x) => x.id === p[0]);
    if (row && !row.removed_at) { row.removed_at = new Date().toISOString(); row.removed_by = p[1] ?? null; }
    return [];
  }
  if (s.includes('from hub.conversation_participants p') && s.includes('p.rule_id = $1')) {
    return (db.participants || []).filter((x) => x.rule_id === p[0] && x.source === 'auto_rule' && !x.removed_at)
      .map((x) => ({ id: x.id, chat_jid: db.conversations.find((c) => c.id === x.conversation_id)?.chat_jid, staff_id: x.staff_id }));
  }
  if (s.includes('from hub.conversation_participants p') && s.includes("p.source = 'auto_rule'")) {
    // إغلاق المنتهيات (closeExpiredGrants): منتهية المدة أو محادثتها محلولة
    const now = Date.now();
    return (db.participants || []).filter((x) => x.source === 'auto_rule' && !x.removed_at &&
      ((x.expires_at && new Date(x.expires_at).getTime() <= now) || db.conversations.find((c) => c.id === x.conversation_id)?.status === 'resolved'))
      .map((x) => ({ id: x.id, chat_jid: db.conversations.find((c) => c.id === x.conversation_id)?.chat_jid, inbox_id: (db.auto_open_rules || []).find((r) => r.id === x.rule_id)?.inbox_id ?? null, rule_id: x.rule_id, staff_id: x.staff_id }));
  }
  if (s.startsWith('select id, chat_jid, line_id, is_group') && s.includes('where id = $1')) {
    const c = db.conversations.find((x) => x.id === p[0]);
    return c ? [convRow(c)] : [];
  }
  if (s.includes('join hub.lines l on l.id = c.line_id') && s.includes('c.chat_jid = $1')) {
    const ln = lineByInstance(p[1]);
    const c = db.conversations.find((x) => x.chat_jid === p[0] && ln && x.line_id === ln.id);
    return c ? [convRow(c)] : [];
  }
  if (s.startsWith('select id, chat_jid, line_id, is_group') && s.includes('where chat_jid = $1')) {
    const c = db.conversations.find((x) => x.chat_jid === p[0]);
    return c ? [convRow(c)] : [];
  }
  if (s.includes('join hub.inbox_lines il on il.line_id = c.line_id') && s.includes('il.inbox_id = $1')) {
    let rows = db.conversations.filter((c) => db.inbox_lines.some((il) => il.inbox_id === p[0] && il.line_id === c.line_id));
    if (s.includes("c.status in ('open','in_progress')")) rows = rows.filter((c) => ['open', 'in_progress'].includes(c.status));
    return rows.map(convRow);
  }
  if (s.includes('set assigned_staff_id = $2 where id = $1 and assigned_staff_id is null')) {
    // CAS الاقتناص فقط — تحديثات محرك القرار شكلها مختلف (where chat_jid) فلا تتأثر
    const c = db.conversations.find((x) => x.id === p[0]);
    if (!c || c.assigned_staff_id) return [];
    c.assigned_staff_id = p[1];
    return [{ id: c.id }];
  }
  if (s.includes('set assigned_staff_id = null where id = $1 and assigned_staff_id = $2')) {
    const c = db.conversations.find((x) => x.id === p[0]);
    if (!c || c.assigned_staff_id !== p[1]) return [];
    c.assigned_staff_id = null;
    return [{ id: c.id }];
  }
  if (s.startsWith('insert into hub.conversation_assignment_history')) {
    // القيم: ($1 محادثة، $2 jid، null من، $3 إلى، $3 فاعل، 'first_responder'، null)
    db.assignment_history.push({ id: 'hist-' + (++db.seq), conversation_id: p[0], chat_jid: p[1], from_staff_id: null, to_staff_id: p[2], actor_id: p[2], reason: 'first_responder', request_id: null, created_at: new Date().toISOString() });
    return [];
  }
  if (s.includes('from hub.inbox_policy_events e')) {
    // أحداث الاقتناص لفحص الصمت: الأحدث أولاً لكل محادثة ما زالت مسندة وغير محلولة
    return (db.policy_events || []).filter((e) => e.action === 'first_responder_claim')
      .map((e) => { const c = db.conversations.find((x) => x.chat_jid === e.chat_jid); return c && c.assigned_staff_id && c.status !== 'resolved' ? { chat_jid: e.chat_jid, details: e.details, created_at: e.created_at, conv_id: c.id, assigned_staff_id: c.assigned_staff_id, status: c.status } : null; })
      .filter(Boolean)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }
  if (s.includes('from hub.messages') && s.includes('sent_by')) {
    return [{ n: (db.messages || []).filter((m) => m.chat_jid === p[0] && m.sent_by === p[1] && new Date(m.created_at).getTime() > new Date(p[2]).getTime()).length }];
  }
  if (s.startsWith('select first_responder from hub.inbox_policies')) {
    const row = (db.inbox_policies || []).find((x) => x.inbox_id === p[0]);
    return row ? [{ first_responder: row.first_responder ?? null }] : [];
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
  const snap = structuredClone({ requests: db.requests, conversations: db.conversations, audit_log: db.audit_log, participants: db.participants || [], inbox_policies: db.inbox_policies || [], policy_events: db.policy_events || [], app_settings: db.app_settings || [] });
  const client = {
    query: async (sql, p = []) => {
      const t = sql.replace(/\s+/g, ' ').trim().toLowerCase();
      if (t === 'begin' || t === 'commit') return { rows: [] };
      if (t === 'rollback') {
        db.requests = snap.requests; db.conversations = snap.conversations; db.audit_log = snap.audit_log;
        db.participants = snap.participants; db.inbox_policies = snap.inbox_policies;
        db.policy_events = snap.policy_events; db.app_settings = snap.app_settings;
        return { rows: [] };
      }
      return { rows: await dispatch(sql, p) };
    },
    release() {},
  };
  return fn(client);
}

export default { q, getPool, withClient };
