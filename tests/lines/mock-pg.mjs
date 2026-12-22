// @task قاعدة وهمية لاختبار إنشاء خط واتس: تفوّض استعلامات الهوية
// والصلاحيات لمحاكاة الصلاحيات القائمة، وتسجّل عمليات hub.lines
// والتدقيق في globalThis.__LINES لفحص التسجيل والتراجع.
import { q as baseQ } from '../permissions/mock-pg.mjs';

export async function q(sql, p = []) {
  const s = sql.replace(/\s+/g, ' ').trim();
  const L = (globalThis.__LINES ||= { rows: [], audit: [], failInsert: false });
  if (s.startsWith('select instance_name, phone_e164 from hub.lines')) {
    return L.rows.filter(
      (r) => r.instance_name.toLowerCase() === String(p[0]).toLowerCase() || r.phone_e164 === p[1],
    );
  }
  if (s.startsWith('insert into hub.lines')) {
    if (L.failInsert) throw new Error('insert failed (mock)');
    const row = { id: 'line-' + (L.rows.length + 1), instance_name: p[0], title_ar: p[1], phone_e164: p[2] };
    L.rows.push(row);
    return [{ id: row.id }];
  }
  if (s.startsWith('delete from hub.lines')) {
    L.rows = L.rows.filter((r) => r.id !== p[0]);
    return [];
  }
  if (s.startsWith('insert into hub.audit_log')) {
    L.audit.push({ actor: p[0], action: p[1], target: p[3], detail: JSON.parse(p[4]) });
    return [];
  }
  return baseQ(sql, p);
}
export async function getPool() { return { query: async () => ({ rows: [] }) }; }
export async function withClient(fn) { return fn({ query: async () => ({ rows: [] }) }); }
export default { q, getPool, withClient };
