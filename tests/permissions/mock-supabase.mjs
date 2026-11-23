// محاكاة Supabase: سلسلة عامة تعيد صفوفاً فارغة لكل الجداول كما كانت،
// باستثناء staff_signature_perms (SIG-PERM) الذي صار واعياً بالجدول:
// قراءته تأتي من __DB.sigPerms وكتابة upsert تُسجَّل فيه — لأن طبقة
// حقوق التحرير الفردية (B) تُقرأ عبر loadPerms منه أولاً، واختبار
// إصلاح تظليل الأعلام يحتاج أن يرى أثر كتابة savePerms فعلاً.
function sigPermsResult(filters, write) {
  const D = globalThis.__DB || {};
  D.sigPerms = D.sigPerms || {};
  if (write && write.staff_id) {
    D.sigPerms[write.staff_id] = {
      allowCustomEdit: write.allow_custom_edit ?? true,
      canDisable: write.can_disable ?? false,
    };
  }
  if (filters.staff_id) {
    const row = D.sigPerms[filters.staff_id];
    return row
      ? { data: { staff_id: filters.staff_id, allow_custom_edit: row.allowCustomEdit, can_disable: row.canDisable }, error: null, count: 1 }
      : { data: null, error: null, count: 0 };
  }
  const rows = Object.entries(D.sigPerms).map(([staff_id, r]) => ({
    staff_id, allow_custom_edit: r.allowCustomEdit, can_disable: r.canDisable,
  }));
  return { data: rows, error: null, count: rows.length };
}

const makeChain = (table, filters = {}, write = null) => new Proxy(function () {}, {
  get: (_, k) => {
    if (k === 'then') {
      return (res) => res(table === 'staff_signature_perms' ? sigPermsResult(filters, write) : { data: [], error: null, count: 0 });
    }
    return (...args) => {
      if (k === 'eq' && args[0] === 'staff_id') return makeChain(table, { ...filters, staff_id: args[1] }, write);
      if (k === 'upsert' && table === 'staff_signature_perms' && args[0]) return makeChain(table, filters, args[0]);
      return makeChain(table, filters, write);
    };
  },
  apply: () => makeChain(table, filters, write),
});
export const supabase = {
  auth: {
    getUser: async (token) => {
      const u = globalThis.__DB.tokens[token];
      return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'invalid' } };
    },
  },
  from: (table) => makeChain(table),
};
export const getSupabaseAdmin = () => ({ from: (table) => makeChain(table), auth: supabase.auth, storage: { from: () => makeChain() }, rpc: () => makeChain() });
export const createClient = () => supabase;
