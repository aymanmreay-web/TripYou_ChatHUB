// قاعدة وهمية لاختبارات WP7: تنفّذ أشكال استعلامات /api/contacts/check
// الأربع على حالة __DB في الذاكرة: { contacts: [], members: [] }.
const D = () => globalThis.__DB;
const digits = (v) => String(v ?? '').replace(/\D/g, '');

async function dispatch(sql, p = []) {
  const db = D();
  const s = sql.replace(/\s+/g, ' ');

  // حلّ @lid من بيانات الأعضاء
  if (s.includes('whatsapp_group_members')) {
    return db.members
      .filter((m) => m.participant_jid === p[0] && m.phone_number != null)
      .slice(0, 1)
      .map((m) => ({ phone_number: m.phone_number }));
  }
  // رقم محفوظ على صفّ المعرّف المشفّر نفسه
  if (s.includes('select primary_phone_e164 from hub.contacts')) {
    return db.contacts
      .filter((c) => c.wa_jid === p[0] && c.primary_phone_e164 != null)
      .slice(0, 1)
      .map((c) => ({ primary_phone_e164: c.primary_phone_e164 }));
  }
  // المطابقة الهاتفية متعددة الصيغ
  if (s.includes('regexp_replace')) {
    const variants = p[0] || [];
    return db.contacts
      .filter(
        (c) =>
          variants.includes(digits(c.primary_phone_e164)) ||
          variants.includes(digits(c.primary_phone)) ||
          (String(c.wa_jid || '').endsWith('@s.whatsapp.net') &&
            variants.includes(String(c.wa_jid).split('@')[0]))
      )
      .slice(0, 5);
  }
  // المطابقة الحرفية بالمعرّف (+ شرط المجموعات القديمة)
  if (s.includes('from hub.contacts') && s.includes('wa_jid = $1')) {
    return db.contacts
      .filter(
        (c) =>
          c.wa_jid === p[0] ||
          (c.entity_type === 'group' &&
            (c.primary_phone_e164 === p[0] ||
              String(c.primary_phone_e164 || '').replace('+', '').replace('@g.us', '') ===
                String(p[0]).split('@')[0]))
      )
      .slice(0, 5);
  }
  return [];
}

export async function q(sql, p = []) { return dispatch(sql, p); }
export async function getPool() { throw new Error('no pool in contacts tests'); }
export async function withClient() { throw new Error('no client in contacts tests'); }
export default { q, getPool, withClient };
