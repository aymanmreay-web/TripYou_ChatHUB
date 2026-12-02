import { q } from './pg';

/**
 * إدارة الصناديق (إعادة هيكلة إدارة الصناديق، المرحلة 1) — منطق مشترك بين
 * مسارات الإنشاء/التعديل/الحذف والأعضاء: تحقق الحمولة ومزامنة الروابط.
 * الحقول في الحمولة: name_ar, description, color_hex (يُخزَّن في color),
 * filter_type ('all'|'dm'|'groups'|'tags'), supervisor_id, line_ids
 * (معرّفات خطوط uuid), tag_ids (معرّفات وسوم uuid), members.
 */

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** لون افتراضي لصندوق جديد يُخزَّن في قاعدة البيانات عند غياب اللون (بيانات لا واجهة) */
export const DEFAULT_INBOX_COLOR = '#8b5cf6';

export const INBOX_FILTER_TYPES = ['all', 'dm', 'groups', 'tags'] as const;
export type InboxFilterType = (typeof INBOX_FILTER_TYPES)[number];

export interface InboxMemberInput {
  staff_id: string;
  can_reply: boolean;
  can_assign: boolean;
}

export interface InboxPayload {
  name_ar?: string;
  description?: string;
  color?: string;
  filter_type?: InboxFilterType;
  /** undefined = لا تلمس المشرف؛ null = إلغاء التعيين */
  supervisor_id?: string | null;
  supervisorProvided: boolean;
  /** undefined = لا مزامنة؛ مصفوفة (ولو فارغة) = استبدال كامل للروابط */
  line_ids?: string[];
  tag_ids?: string[];
  members?: InboxMemberInput[];
}

export type InboxPayloadResult = { ok: true; value: InboxPayload } | { ok: false; error: string };

function uuidArray(v: unknown, label: string): { ok: true; value: string[] } | { ok: false; error: string } {
  if (!Array.isArray(v)) return { ok: false, error: `${label} يجب أن تكون مصفوفة معرّفات` };
  const out: string[] = [];
  for (const x of v) {
    if (typeof x !== 'string' || !UUID_RE.test(x)) return { ok: false, error: `${label} تحتوي معرّفاً غير صالح` };
    if (!out.includes(x)) out.push(x);
  }
  return { ok: true, value: out };
}

/** تحقق حمولة إنشاء/تعديل صندوق وتطبيعها — دالة نقية قابلة للاختبار */
export function parseInboxPayload(body: any): InboxPayloadResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'جسم الطلب غير صالح' };
  }
  const out: InboxPayload = { supervisorProvided: 'supervisor_id' in body };

  if (body.name_ar !== undefined) {
    if (typeof body.name_ar !== 'string' || body.name_ar.trim().length === 0) {
      return { ok: false, error: 'اسم الصندوق مطلوب' };
    }
    out.name_ar = body.name_ar.trim();
  }
  if (body.description !== undefined) {
    out.description = body.description === null ? '' : String(body.description);
  }
  const color = body.color_hex !== undefined ? body.color_hex : body.color;
  if (color !== undefined) {
    if (typeof color !== 'string' || color.trim().length === 0) {
      return { ok: false, error: 'لون الصندوق غير صالح' };
    }
    out.color = color.trim();
  }
  if (body.filter_type !== undefined) {
    if (!INBOX_FILTER_TYPES.includes(body.filter_type)) {
      return { ok: false, error: 'نوع تصفية غير صالح — القيم المقبولة: all / dm / groups / tags' };
    }
    out.filter_type = body.filter_type;
  }
  if (out.supervisorProvided) {
    const s = body.supervisor_id;
    if (s === null || s === undefined) {
      out.supervisor_id = null;
    } else if (typeof s === 'string' && UUID_RE.test(s)) {
      out.supervisor_id = s;
    } else {
      return { ok: false, error: 'معرف المشرف غير صالح' };
    }
  }
  if (body.line_ids !== undefined) {
    const r = uuidArray(body.line_ids, 'الخطوط');
    if (!r.ok) return r;
    out.line_ids = r.value;
  }
  if (body.tag_ids !== undefined) {
    const r = uuidArray(body.tag_ids, 'الوسوم');
    if (!r.ok) return r;
    out.tag_ids = r.value;
  }
  if (body.members !== undefined) {
    if (!Array.isArray(body.members)) return { ok: false, error: 'الأعضاء يجب أن تكون مصفوفة' };
    const members: InboxMemberInput[] = [];
    for (const m of body.members) {
      if (!m || typeof m !== 'object' || typeof m.staff_id !== 'string' || !UUID_RE.test(m.staff_id)) {
        return { ok: false, error: 'عضو بمعرّف موظف غير صالح' };
      }
      members.push({
        staff_id: m.staff_id,
        can_reply: m.can_reply !== false,
        can_assign: m.can_assign === true,
      });
    }
    out.members = members;
  }
  return { ok: true, value: out };
}

/** هل الموظف موجود ونشط؟ */
export async function staffExists(staffId: string): Promise<boolean> {
  const rows = await q<{ id: string }>(
    `select id from hub.staff where id = $1::uuid and status = 'active' limit 1`,
    [staffId]
  );
  return rows.length > 0;
}

/** استبدال كامل لخطوط الصندوق (hub.inbox_lines) */
export async function syncInboxLines(inboxId: string, lineIds: string[]): Promise<void> {
  await q(`delete from hub.inbox_lines where inbox_id = $1::uuid`, [inboxId]);
  for (const lineId of lineIds) {
    await q(
      `insert into hub.inbox_lines (inbox_id, line_id) values ($1::uuid, $2::uuid)
       on conflict do nothing`,
      [inboxId, lineId]
    );
  }
}

/** استبدال كامل لوسوم الصندوق (hub.inbox_tags — ترحيل 0025) */
export async function syncInboxTags(inboxId: string, tagIds: string[]): Promise<void> {
  await q(`delete from hub.inbox_tags where inbox_id = $1::uuid`, [inboxId]);
  for (const tagId of tagIds) {
    await q(
      `insert into hub.inbox_tags (inbox_id, tag_id) values ($1::uuid, $2::uuid)
       on conflict do nothing`,
      [inboxId, tagId]
    );
  }
}

/** إدراج أعضاء ابتدائيين (إنشاء) أو upsert (تعديل) في hub.inbox_access */
export async function upsertInboxMembers(inboxId: string, members: InboxMemberInput[]): Promise<void> {
  for (const m of members) {
    await q(
      `insert into hub.inbox_access (inbox_id, staff_id, can_reply, can_assign)
       values ($1::uuid, $2::uuid, $3, $4)
       on conflict (inbox_id, staff_id) do update
         set can_reply = excluded.can_reply, can_assign = excluded.can_assign`,
      [inboxId, m.staff_id, m.can_reply, m.can_assign]
    );
  }
}
