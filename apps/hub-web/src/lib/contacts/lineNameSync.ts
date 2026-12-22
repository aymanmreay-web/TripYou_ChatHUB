/**
 * @task مزامنة أسماء جهات ومجموعات خط عند اتصاله (متطلبات المالك 2026-12-22)
 * تجلب findContacts وfindChats والمجموعات من المحرك، وتخزّن الأسماء
 * الحقيقية في hub.contacts وhub.whatsapp_groups.subject، وتربط
 * المحادثات بجهاتها (contact_id) فتقرأ الواجهة resolved_title صحيحاً
 * فوراً على الخط الجديد وغيره. كتابة أسماء آمنة فقط: لا مساس بنصوص
 * الرسائل ولا إرسال، والاسم المحفوظ يدوياً لا يُدهَس.
 */
import { q } from '../pg';
import { evoFetch } from '../evolution';
import { upsertGroupMeta } from '../groupsSync';
import { stageLineNames, type StagedName } from './nameSyncPlan';

async function upsertContact(s: StagedName, instance: string): Promise<string | null> {
  const phone = s.phone ? `+${s.phone}` : null;
  const rows = await q<{ id: string }>(
    `with upd as (
       update hub.contacts c set
         display_name = case when c.display_name is null or c.display_name = '' or c.display_name ~ '^[0-9+\\-@ ]+$' or c.display_name like 'حساب مشفر%'
           then $3 else c.display_name end,
         full_name = case when c.full_name is null or c.full_name = '' or c.full_name ~ '^[0-9+\\-@ ]+$'
           then $3 else c.full_name end,
         avatar_url = coalesce($4, c.avatar_url),
         updated_at = now(), last_activity_at = now()
       where c.wa_jid = $1 or ($2::text is not null and c.primary_phone_e164 = $2)
       returning c.id
     ), ins as (
       insert into hub.contacts (display_name, full_name, primary_phone, primary_phone_e164, wa_jid, entity_type, source, source_detail, avatar_url, kind, created_at, updated_at, last_activity_at)
       select $3, $3, $2, $2, $1, 'individual', 'evolution', $5, $4, 'individual', now(), now(), now()
       where not exists (select 1 from upd)
         and not exists (select 1 from hub.contacts x where x.wa_jid = $1 or ($2::text is not null and x.primary_phone_e164 = $2))
       returning id
     )
     select id from upd union all select id from ins limit 1`,
    [s.jid, phone, s.name, s.avatar, instance]
  );
  return rows[0]?.id ?? null;
}

export async function syncLineNames(instance: string): Promise<{ contacts: number; groups: number }> {
  const [contacts, chats, groups] = await Promise.all([
    evoFetch<any[]>(`/chat/findContacts/${encodeURIComponent(instance)}`, { method: 'POST', body: {} }).catch(() => []),
    evoFetch<any[]>(`/chat/findChats/${encodeURIComponent(instance)}`, { method: 'POST', body: {} }).catch(() => []),
    evoFetch<any[]>(`/group/fetchAllGroups/${encodeURIComponent(instance)}?getParticipants=false`).catch(() => []),
  ]);
  const staged = stageLineNames(contacts || [], chats || [], groups || []);
  let contactCount = 0;
  let groupCount = 0;
  for (const g of Array.isArray(groups) ? groups : []) {
    if (g?.subject) { await upsertGroupMeta(g, instance).catch(() => ''); groupCount++; }
  }
  for (const s of staged) {
    try {
      if (s.isGroup) {
        await q(
          `update hub.conversations c set title = $2, updated_at = now()
            from hub.lines l where l.id = c.line_id and l.instance_name = $3
              and c.chat_jid = $1 and (c.title is null or c.title = '' or c.title ~ '^[0-9]+$')`,
          [s.jid, s.name, instance]
        );
        continue;
      }
      const contactId = await upsertContact(s, instance);
      if (!contactId) continue;
      contactCount++;
      await q(
        `update hub.conversations c set contact_id = coalesce(c.contact_id, $2),
           title = case when c.title is null or c.title = '' or c.title ~ '^[0-9+\\-@ ]+$' then $3 else c.title end,
           updated_at = now()
          from hub.lines l where l.id = c.line_id and l.instance_name = $4 and c.chat_jid = $1`,
        [s.jid, contactId, s.name, instance]
      );
    } catch (e: any) {
      console.error('[lineNameSync]', instance, s.jid, e?.message);
    }
  }
  return { contacts: contactCount, groups: groupCount };
}
